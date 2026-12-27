# 第 43 章 平台无关、独立应用上下文与 HTTP Adapter

## 独立应用上下文与平台无关性

![应用层与 HTTP 适配器](../../assets/0303-1-aop-pipeline.svg)

*图 43-2：控制器、守卫、管道和拦截器属于 Nest 的应用层；HTTP 适配器负责把具体请求和响应接到这层处理流程。*

Nest 的 Controller、Provider、Guard、Pipe、Interceptor、Filter 可以被复用到不同传输层。

同一套业务 Service 可以用在 HTTP 控制器、WebSocket 网关和微服务消息处理器上。

这种设计叫平台无关性（platform agnosticism）。

它要求业务代码不直接依赖某个框架的请求对象。

一个 Service 接受普通参数并返回普通对象，它就可以被任何入口调用。

直接读取 `req`、`res` 的代码只存在于 HTTP 适配层。

需要写通用逻辑时，使用 `ExecutionContext` 先判断 `getType()`，再切换视图。

```ts
import type { ExecutionContext } from '@nestjs/common';

export function handlerName(context: ExecutionContext): string {
  return context.getHandler().name;
}
```

`getHandler()` 和 `getClass()` 不依赖传输层，在 HTTP、WebSocket、微服务中都能用。

HTTP 专属的装饰器、状态码和响应头操作，只放在 HTTP Controller 中。

### 没有 HTTP 层的应用

命令行工具、定时任务或 Worker 可以使用：

```ts
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

const app = await NestFactory.createApplicationContext(AppModule);
```

它初始化依赖并调用 `onModuleInit()` 与 `onApplicationBootstrap()`，但不会监听端口。

也没有请求进入，所以不会触发请求管道。

结束时调用 `await app.close()`，同样会执行销毁钩子。

后续的 Redis Worker 和备份任务可以用这种方式运行，不必假装自己是 HTTP 服务。

## HTTP Adapter 是什么

Nest 不直接调用 `node:http` 或 Express 的 API。

它把请求和响应交给一个 HTTP 适配器，由适配器转换成具体库的调用。

适配器的职责包括：

- 创建底层 HTTP 服务器。
- 注册路由和中间件。
- 把请求交给 Nest 的处理管线。
- 把 Nest 返回的值写回响应对象。

![Nest 的请求管线通过 HttpAdapter 落到具体的 node:http 服务器](../../assets/0301-1-adapter-layers.svg)

*图 01.14-2：Controller、Guard、Pipe 等组件不关心底层库；适配器负责与 `node:http` 或第三方框架交互。*

Nest 提供三种适配器：

| 适配器 | 包 | 基于 |
| --- | --- | --- |
| `ExpressAdapter` | `@nestjs/platform-express` | Express |
| `FastifyAdapter` | `@nestjs/platform-fastify` | Fastify |
| `NodeAdapter` | `@nestjs/platform-node` | Node.js `node:http` |

不传适配器时，Nest 仍然默认使用 Express。

从 NestJS 12.3 开始，官方推荐使用 `NodeAdapter`。

它在这三种实现中吞吐最高，同时提供接近 Express 的请求和响应辅助方法。

到 NestJS 13，`NodeAdapter` 会成为默认适配器。

本项目从第一章开始就显式传入 `new NodeAdapter()`，为了提前适配这个变化。

### 创建应用时传入适配器

```ts
import { NestFactory } from '@nestjs/core';
import {
  NestNodeApplication,
  NodeAdapter,
} from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create<NestNodeApplication>(
  AppModule,
  new NodeAdapter(),
);
```

`NestNodeApplication` 类型提供 `NodeAdapter` 专属的方法：

- `useBodyParser()`
- `useStaticAssets()`
- `setViewEngine()`
- `setBaseViewsDir()`
- `setLocal()`
- `inject()`

不写这个泛型时，这些方法在类型上不存在。

它只影响编译期提示，运行时行为由传入的适配器决定。

### 性能差异要看业务类型

适配器只处理请求的一小部分工作。

一个需要查询 PostgreSQL 或调用第三方接口的路由，大部分时间在等待 I/O。

换成更快的适配器不会让慢查询变快。

适配器选择主要影响大量轻量路由、高并发的小响应场景。

所以不要为了追求适配器性能而跳过数据库索引和分页。

## `NodeAdapter` 与 Express 的相同点和差异

### 兼容的 Express 风格能力

`NodeAdapter` 的请求和响应对象分别是 `NodeRequest` 与 `NodeResponse`。

它们扩展自 Node.js 的 `IncomingMessage` 和 `ServerResponse`。

同时提供中间件、异常过滤器和 `@Res()` 处理器常用的方法：

- 请求：`req.get()`、`req.is()`、`req.route`、`req.ip`、`req.ips`、`req.hostname`
- 响应：`res.status()`、`res.send()`、`res.json()`、`res.set()`、`res.type()`、`res.cookie()`、`res.redirect()`、`res.sendFile()`、`res.locals`

中间件仍然使用 `(req, res, next)` 签名。

常见的 Express 中间件可以在 `NodeAdapter` 下工作，例如 `helmet`、`compression`、`cookie-parser`、`express-session`、`express-rate-limit`、`csrf-csrf`、`morgan` 和 `passport`。

文档里为 Express 与 Fastify 写出不同说明时，`NodeAdapter` 按 Express 那一套写法处理。

### 有意不同的行为

`NodeAdapter` 在几处刻意与 Express 不同：

1. 路由按具体程度匹配，不按注册顺序。
2. 路径区分大小写，路由、中间件和 `exclude()` 都一样。
3. 路由处理函数返回字符串时，以 `text/plain` 发送，不会变成 `text/html`。
4. `req.path` 是路由器实际匹配到的解码后路径。
5. 不自动添加 `ETag`；`If-None-Match`、`If-Modified-Since` 条件请求默认返回完整响应，不会自动变成 304。
6. 路由参数超过 100 个字符时不再匹配，可能落到通配符路由，或者返回 `414 URI Too Long`。
7. JSON 请求体里出现 `__proto__` 或 `constructor.prototype` 键会被拒绝并返回 400。

第 5 条对应第 9 章的条件请求例子。

在 `NodeAdapter` 下，应用需要自己比较 `If-None-Match` 与实体标签，并显式返回 304。

`res.sendFile()` 与 `useStaticAssets()` 仍然会发送 `ETag` 并支持 304。

自动 ETag 只针对静态文件和文件发送，不覆盖普通 JSON 响应。

### 不支持的 Express API

以下 Express API 在 `NodeAdapter` 中不可用：

- `res.render()`：改用 `@Render()` 装饰器。
- `res.download()`、`res.format()`、`res.attachment()`。
- `res.contentType()`：改用 `res.type()`。
- `res.jsonp()`、`res.links()`、`res.vary()`。
- `res.location()`：改用 `res.set('Location', url)`。
- `req.accepts()` 及其变体、`req.fresh`、`req.stale`、`req.host`、`req.range()`、`req.subdomains`、`req.xhr`。
- 用 `app.use()` 挂载整个 Express 应用。
- Express 的 `app.set()` 设置项：改用 `NodeAdapter` 选项，例如用 `trustProxy` 代替 `trust proxy`。

文件上传相关的 `FileInterceptor()`、其他上传拦截器与 `MulterModule` 要从 `@nestjs/platform-node` 导入，而不是 `@nestjs/platform-express`。

它们底层仍然是同一个基于 Multer 的实现，上传章节的其余写法不变。

## `NodeAdapter` 的配置选项

### 路由参数长度

```ts
new NodeAdapter({ maxParamLength: 500 });
```

默认 100。

超过限制时，请求可能匹配到通配符路由，或者得到 414。

只有确实需要长路径参数时才调大，不要把所有路由参数当作长字符串容器。

### 信任代理与客户端 IP

应用部署在 Nginx 或负载均衡后面时，TCP 连接来自代理。

此时 `req.ip` 是代理地址，`req.protocol` 是 `http`，即使客户端通过 HTTPS 访问代理。

配置可信代理由代理写入的转发头：

```ts
new NodeAdapter({ trustProxy: 'loopback' });
```

`trustProxy` 可以是：

- `true`：信任所有代理。
- 地址、网段或它们的逗号分隔字符串、数组，例如 `'loopback'`、`'10.0.0.0/8'`。
- 一个函数，接收地址与跳数，返回是否信任。

配置后，`req.ip`、`req.ips`、`req.protocol`、`req.secure`、`req.hostname` 和子域名路由会按转发头计算。

不要在生产环境盲目信任所有代理。

能直接访问应用的客户端可以伪造 `X-Forwarded-For` 头。

只列出你实际部署的代理地址。

和 Express 不同，这里传数字表示“不信任任何代理”，不会按跳数计算。

### 查询字符串解析

默认把查询字符串解析成扁平键。

`?filter[where][name]=John` 会得到一个名为 `filter[where][name]` 的键，而不是嵌套对象。

需要嵌套对象或数组时，传入解析函数：

```ts
import qs from 'qs';

new NodeAdapter({
  querystringParser: (str) => qs.parse(str),
});
```

解析函数接收不含问号的查询字符串；没有查询字符串时传入空字符串。

Zod 查询参数 Schema 要按实际解析出的形状编写。

### 请求体解析与大小限制

`NodeAdapter` 自带 `json`、`urlencoded`、`text`、`raw` 四种解析器。

它不依赖 `body-parser` 包。

解析器接受 `limit`、`inflate`、`strict`、`type` 等选项。

默认注册 `json` 与 `urlencoded` 两种解析器。

默认请求体上限是 `100kb`。

超过上限的请求返回 `413 Payload Too Large`。

需要接收更大的 JSON 请求体时：

```ts
app.useBodyParser('json', { limit: '10mb' });
```

`app` 的类型要是 `NestNodeApplication`，否则 TypeScript 找不到 `useBodyParser()`。

上传文件走 multipart，不适用 JSON 上限。

不要随意把所有接口的 JSON 上限调到几十 MB。

### JSON 原型污染防护

`json` 解析器默认拒绝带有 `__proto__` 或 `constructor.prototype` 键的请求体。

响应是 `400 Bad Request`。

如果希望删除这些键而不是拒绝请求，或者保持旧 `body-parser` 的忽略行为：

```ts
app.useBodyParser('json', {
  onProtoPoisoning: 'remove',
});
```

`onConstructorPoisoning` 使用同样的取值。

对普通业务接口，保留默认的拒绝行为更安全。

### 服务器超时

`NodeAdapter` 沿用 `http.Server` 的默认超时：

| 超时 | 默认值 | 含义 |
| --- | ---: | --- |
| `keepAliveTimeout` | 5 秒 | 空闲的长连接多久后关闭 |
| `requestTimeout` | 300 秒 | 整个请求最多等待多久 |

应用放在 Nginx 后面时，反向代理通常也有一个空闲超时。

如果应用的 `keepAliveTimeout` 比代理的空闲超时短，代理可能复用一条服务器正在关闭的连接，出现 `502 Bad Gateway`。

在调用 `listen()` 前修改底层服务器的超时：

```ts
const server = app.getHttpServer();
server.keepAliveTimeout = 72_000;
```

`72_000` 毫秒比常见的 60 秒代理超时略长。

实际值要与 Nginx 或云负载均衡的配置一起确定。

## 从应用内外访问适配器

### 应用外部

```ts
const httpAdapter = app.getHttpAdapter();
```

返回的是适配器实例。

### 在 Provider 中注入

```ts
import { Injectable } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';

@Injectable()
export class ServerEventsService {
  constructor(private readonly adapterHost: HttpAdapterHost) {}

  isListening(): boolean {
    return this.adapterHost.listening;
  }
}
```

`HttpAdapterHost` 本身不是适配器。

真正的适配器在 `adapterHost.httpAdapter` 上。

适配器继承自 `AbstractHttpAdapter`。

要拿到底层库实例，例如 Node 适配器的请求监听器：

```ts
const instance = this.adapterHost.httpAdapter?.getInstance();
```

### 监听事件

`HttpAdapterHost` 提供 `listen$` 流与 `listening` 布尔值。

```ts
import type { OnModuleInit } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';

@Injectable()
export class ListeningLogger implements OnModuleInit {
  constructor(private readonly adapterHost: HttpAdapterHost) {}

  onModuleInit(): void {
    this.adapterHost.listen$?.subscribe(() => {
      console.log('HTTP server is listening');
    });
  }
}
```

它适合记录“端口已监听”这类跨越启动阶段的日志。

不适合拿来做业务初始化。

业务初始化应使用生命周期钩子。

## 原始请求体 `rawBody`

支付回调、GitHub Webhook 这类接口需要验证签名。

签名是对“原始请求体字节”计算的，不是对解析后的 JSON 对象重新序列化再计算。

JSON 字段顺序、空格、转义都会改变字节内容。

所以需要保留一份未经解析的请求体。

### 开启 `rawBody`

```ts
import { NestFactory } from '@nestjs/core';
import {
  NestNodeApplication,
  NodeAdapter,
} from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create<NestNodeApplication>(
  AppModule,
  new NodeAdapter(),
  { rawBody: true },
);
```

前提是保留内置的全局请求体解析器。

如果创建应用时传了 `bodyParser: false`，这个功能不会工作。

默认只注册 `json` 与 `urlencoded` 解析器。

需要解析 `text/plain` 时显式注册：

```ts
app.useBodyParser('text');
```

### 在控制器中读取 `rawBody`

```ts
import {
  Controller,
  Headers,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import type { NodeRequest } from '@nestjs/platform-node';

@Controller('webhooks')
export class WebhooksController {
  @Post('payments')
  handlePayment(
    @Req() req: RawBodyRequest<NodeRequest>,
    @Headers('x-signature') signature: string,
  ) {
    const raw = req.rawBody;
    if (!raw) {
      throw new Error('missing raw body');
    }
    return this.webhooksService.verifyAndHandle(raw, signature);
  }
}
```

`RawBodyRequest<T>` 给请求类型加上 `rawBody: Buffer | undefined`。

原始请求体是 `Buffer`。

校验逻辑放进 Service：

```ts
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';

@Injectable()
export class WebhooksService {
  verifyAndHandle(raw: Buffer, signature: string): void {
    const expected = createHmac('sha256', process.env.WEBHOOK_SECRET ?? '')
      .update(raw)
      .digest('hex');

    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('invalid signature');
    }
  }
}
```

比较签名时使用 `timingSafeEqual`，避免普通字符串比较带来的时间差异。

签名验证必须在业务处理之前完成。

`rawBody` 会额外保存一份请求体副本，增加内存占用。

只对确实需要验签的路径保留原始请求体，不要在每个接口都把大请求体存两份。

## 常见错误与检查顺序

### 销毁钩子没有执行

先检查入口是否调用了 `app.enableShutdownHooks()`。

再确认运行环境是否真的发送了 `SIGTERM`。

本地强制结束进程不会触发钩子。

如果用的是 `NestFactory.createApplicationContext()`，记得在任务结束时显式 `await app.close()`。

### `app.close()` 之后进程不退出

检查是否有未清理的定时器、区间任务、数据库连接池或消息消费者。

把清理逻辑放到 `onApplicationShutdown()`，并确认相关 Promise 被等待。

不要把 `process.exit()` 当作首选修复。

### 关闭数据库后还有请求报错

检查数据库连接是在哪个钩子关闭的。

在 HTTP 服务器等待在途请求结束之前关闭连接，会让正在处理的请求失败。

把连接释放移到 `onApplicationShutdown()`。

### `@CurrentUser()` 或请求作用域 Service 上没有生命周期钩子

请求作用域对象每个请求都会重建，不会参与应用生命周期。

把需要初始化和销毁的逻辑放到单例 Provider。

### `req.ip` 永远是同一个地址

应用在代理后面时，`req.ip` 是代理地址。

检查 `NodeAdapter` 的 `trustProxy` 配置与代理的 `X-Forwarded-For` 设置。

不要直接信任所有来源。

### 返回字符串的接口 Content-Type 变成 `text/plain`

这是 `NodeAdapter` 的预期行为。

需要 JSON 或 HTML 时返回对象或显式设置 `Content-Type`。

依赖 Express 自动把字符串当 HTML 的旧代码需要调整。

### Webhook 签名总是验证失败

检查是否拿到 `req.rawBody`，以及是否对解析后的对象重新 `JSON.stringify()`。

确认请求体没有被代理或中间件改写。

确认签名算法、密钥和编码方式与发送方一致。

### 本地接口正常，生产偶发 502

检查服务器 `keepAliveTimeout` 是否短于代理的空闲超时。

检查应用关闭时间是否超过平台宽限期。

这两项会在部署章节结合 Nginx 与 Docker 一起配置。

## 本章小结

读完并跑过本章示例后，你应该能把应用启动和 HTTP 适配器拆开理解，在脚本或无 HTTP 场景复用容器。

需要记住的边界是：独立上下文必须主动关闭，否则任务和连接不会退出。

## 参考链接

- [NestJS Lifecycle events](https://docs.nestjs.com/fundamentals/lifecycle-events)
- [NestJS Platform agnosticism](https://docs.nestjs.com/fundamentals/platform-agnosticism)
- [NestJS HTTP adapters](https://docs.nestjs.com/http/performance)
- [NestJS HTTP adapter FAQ](https://docs.nestjs.com/faq/http-adapter)
- [NestJS Raw body](https://docs.nestjs.com/faq/raw-body)
- [NestJS Keep-Alive connections](https://docs.nestjs.com/faq/keep-alive-connections)
- [NestJS Standalone applications](https://docs.nestjs.com/standalone-applications)
- [HTTP 适配器](https://docs.nestjs.com/http/performance)：Nest 平台适配器的职责和替换方式。
- [Node HTTP](https://nodejs.org/api/http.html)：底层 `IncomingMessage` 和 `ServerResponse` 对象。
