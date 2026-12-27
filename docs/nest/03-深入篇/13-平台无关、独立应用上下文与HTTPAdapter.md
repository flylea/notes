# 平台无关、独立应用上下文与 HTTPAdapter

`main.ts` 创建应用时显式传入了 `new NodeAdapter()`，项目里却没有一处导入 Express。

Controller 里没有调用 `res.end()`，Service 接受普通参数、返回普通对象。

同一套 Service 既能被 HTTP 请求调用，也能被命令行脚本直接取出使用。

这种让业务代码不绑定具体传输方式的安排叫平台无关性，负责把 HTTP 请求接进来的组件叫 HTTP 适配器。

这一章看 Nest 怎样隔离底层 HTTP 库、怎样只启动依赖容器而不监听端口，以及项目使用的 `NodeAdapter` 有哪些需要知道的行为。

![Nest 应用层依赖 HttpAdapter 抽象，Express、Fastify、NodeAdapter 是三种实现](../assets/0513-1-adapter-layers.svg)

*图 1：应用层只认识适配器接口，换 HTTP 库不会改动 Controller、Guard 或 Service。*

## 业务代码为什么不依赖 HTTP 库

Nest 的 Controller、Provider、Guard、Interceptor、Pipe、Filter 可以在 HTTP、WebSocket 等入口之间复用。

需要直接读取请求对象的代码只放在 HTTP 控制器或 HTTP 专用组件里。

`RoomsService` 接受 `QueryRoomsInput`，返回 `PaginatedResult<RoomRow>`，不认识 `Request` 和 `Response`。

同一份业务逻辑被 HTTP 控制器调用时，参数来自请求体或查询串。

以后被定时任务或 WebSocket 调用时，参数由对应入口构造出来，Service 不需要修改。

需要写通用组件时，用 `ExecutionContext` 先判断请求类型，再选择对应的上下文。

```ts
import type { ExecutionContext } from '@nestjs/common';

export function entryKind(context: ExecutionContext): string {
  return context.getType();
}
```

这段代码在 HTTP 请求里返回 `'http'`，在 WebSocket 消息里返回 `'ws'`。

`context.getHandler()` 和 `context.getClass()` 不依赖传输层，在各类入口下都能使用。

HTTP 专属的状态码、响应头和 Cookie 操作只放在 HTTP 控制器里。

## 只启动依赖容器的独立应用上下文

命令行导出、数据修复脚本、后台 Worker 不需要监听端口，也不想启动 HTTP 路由。

`NestFactory.createApplicationContext(AppModule)` 只创建依赖容器并执行生命周期钩子，不会创建服务器。

在 `apps/nest_example/src/dev/export-rooms.ts` 建一个导出脚本。

```ts
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { RoomsService } from '../modules/rooms/rooms.service.js';

const app = await NestFactory.createApplicationContext(AppModule);
const rooms = app.get(RoomsService);
const page = await rooms.findAll({ page: 1, pageSize: 10 });

console.log(JSON.stringify(page.items, null, 2));
await app.close();
```

上面这段脚本取出 `RoomsService`，直接调用列表方法并打印结果。

它不会经过守卫、管道或拦截器，因为没有 HTTP 请求进入，那些组件根本没有机会运行。

`onModuleInit` 和 `onApplicationBootstrap` 会照常执行，这一点与完整 HTTP 应用相同。

执行 `pnpm tsx src/dev/export-rooms.ts`，终端打印前十条会议室数据。

脚本结束时调用 `await app.close()`，触发 `onApplicationShutdown`，让数据库连接池正常关闭。

不调用 `close` 时，连接池可能保持打开，进程看起来卡住不退出。

![HTTP 应用和独立应用上下文共用依赖容器，差别在有没有 HTTP 接入层](../assets/0513-2-http-vs-standalone.svg)

*图 2：两种创建方式共享同一套 Provider 和生命周期钩子，独立上下文没有适配器、路由表和请求管线。*

## HTTPAdapter 的职责

Nest 核心不直接调用 `node:http` 或某个 Web 框架的 API。

它把请求交给一个 HTTP 适配器，由适配器完成四类工作。

第一类是创建底层 HTTP 服务器，例如 `http.createServer()`。

第二类是注册路由、解析中间件和静态资源处理器。

第三类是把收到的请求交给 Nest 的请求管线，并把方法返回值写回响应。

第四类是提供 `reply`、`status`、`getInstance` 这些 Nest 调用的统一方法。

Nest 官方提供三种适配器。

| 适配器 | 包 | 底层 |
| --- | --- | --- |
| `ExpressAdapter` | `@nestjs/platform-express` | Express |
| `FastifyAdapter` | `@nestjs/platform-fastify` | Fastify |
| `NodeAdapter` | `@nestjs/platform-node` | Node.js `node:http` |

项目入口选择了 `NodeAdapter`，并传出明确的泛型 `NestNodeApplication`。

```ts
import { NestFactory } from '@nestjs/core';
import { NestNodeApplication, NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create<NestNodeApplication>(
  AppModule,
  new NodeAdapter(),
);
```

上面这个泛型让 `app` 带上 `useBodyParser()`、`useStaticAssets()`、`setViewEngine()` 这些 `NodeAdapter` 专属方法。

不写泛型时这些方法在类型上不存在，运行时行为仍由传入的适配器决定。

适配器只处理 HTTP 接入这一层，数据库查询和外部接口调用才是慢请求的主要来源。

换一个适配器不会让慢 SQL 变快，适配器差异主要体现在大量轻量路由和高并发小响应上。

## NodeAdapter 兼容什么、有意改了什么

`NodeAdapter` 的请求和响应类型是 `NodeRequest` 与 `NodeResponse`，分别扩展自 `IncomingMessage` 和 `ServerResponse`。

它提供了中间件、异常过滤器和 `@Res()` 常用的 Express 风格方法：

- 请求对象：`req.get()`、`req.is()`、`req.ip`、`req.ips`、`req.hostname`、`req.route`
- 响应对象：`res.status()`、`res.send()`、`res.json()`、`res.set()`、`res.type()`、`res.cookie()`、`res.redirect()`、`res.sendFile()`、`res.locals`

常见的 Express 中间件可以在它下面使用，例如 `helmet`、`compression`、`cookie-parser`、`morgan`。

文档里为 Express 和 Fastify 分别写两种写法时，`NodeAdapter` 按 Express 那一套处理。

它在几处刻意和 Express 不同，写代码时要记住。

| 行为 | `NodeAdapter` | 对代码的影响 |
| --- | --- | --- |
| 路由匹配 | 按具体程度匹配，不按注册顺序 | 静态路径优先于 `:id` |
| 路径大小写 | 区分大小写 | `/api/Rooms` 与 `/api/rooms` 是两条路由 |
| 返回字符串 | 以 `text/plain` 发送 | 想要 JSON 时返回对象，不靠适配器猜 |
| 普通 JSON 响应 | 不自动生成 `ETag`，条件请求默认返回完整响应 | 需要 304 时在业务里比较标签并显式设置 |
| 静态文件与 `sendFile` | 仍会生成 `ETag` 并支持 `304` | 自动 ETag 只覆盖文件响应 |
| 路由参数长度 | 默认超过 100 个字符不匹配 | 会落到通配路由或得到 `414` |
| JSON 原型污染 | 含 `__proto__` 或 `constructor.prototype` 的请求体被拒绝 | 返回 `400` |

以下 Express API 在 `NodeAdapter` 里不可用：

- `res.render()`：改用 `@Render()` 装饰器
- `res.download()`、`res.format()`、`res.attachment()`
- `res.location()`：改用 `res.set('Location', url)`
- `req.accepts()` 及其变体、`req.fresh`、`req.stale`、`req.host`、`req.range()`、`req.subdomains`、`req.xhr`
- 用 `app.use()` 挂载整个 Express 应用
- `app.set()` 设置项：改用 `NodeAdapter` 的构造选项，例如 `trustProxy` 代替 `trust proxy`

文件上传相关的 `FileInterceptor()` 与 `MulterModule` 要从 `@nestjs/platform-node` 导入，不从 `@nestjs/platform-express` 导入。

## NodeAdapter 的常用配置项

配置项通过 `new NodeAdapter({ ... })` 传入，全部写在入口文件创建应用的位置。

路由参数默认长度上限是 100 个字符，只有确实需要长路径参数时才调大。

```ts
new NodeAdapter({ maxParamLength: 500 });
```

这段配置把路径参数上限提高到 500 个字符，普通业务路由不需要这样设置。

部署在 Nginx 或负载均衡后面时，TCP 连接来自代理，`req.ip` 默认是代理地址。

配置可信代理后，`req.ip`、`req.protocol`、`req.secure` 和 `req.hostname` 会按转发头计算。

```ts
new NodeAdapter({ trustProxy: 'loopback' });
```

`trustProxy` 可以写地址、网段、逗号分隔的字符串、数组或判断函数。

`'loopback'` 只信任本机回环地址，适合 Nginx 和应用在同一台机器上的部署。

传数字 `0` 表示不信任任何代理，与 Express 用数字表示跳数不同。

生产环境不要写成 `trustProxy: true`，能直接连到应用的客户端可以伪造 `X-Forwarded-For`。

查询字符串默认解析成扁平键，`?filter[where][name]=John` 得到的是一个带方括号的完整键名。

需要嵌套对象或数组时传入解析函数。

```ts
import qs from 'qs';

new NodeAdapter({
  querystringParser: (value) => qs.parse(value),
});
```

上面这段把查询串解析交给 `qs`，Zod 查询参数 Schema 要按解析后的形状来写。

`NodeAdapter` 自带 `json`、`urlencoded`、`text`、`raw` 四种解析器，默认启用 `json` 和 `urlencoded`。

默认请求体上限是 `100kb`，超过时返回 `413 Payload Too Large`。

需要接收更大的 JSON 请求体时在入口里调整。

```ts
app.useBodyParser('json', { limit: '10mb' });
```

这段配置只影响 JSON 请求体，上传文件走 multipart，有独立的上限。

不要把所有接口的 JSON 上限都调到几十 MB，按实际接口单独设置更安全。

JSON 解析器默认拒绝携带 `__proto__` 或 `constructor.prototype` 的请求体，返回 `400`。

希望删除这些键而不是拒绝请求时，可以设置 `onProtoPoisoning: 'remove'`，普通业务接口保留默认拒绝行为。

`NodeAdapter` 沿用 `http.Server` 的默认超时：`keepAliveTimeout` 为 5 秒，`requestTimeout` 为 300 秒。

应用在 Nginx 后面时，如果应用的空闲超时比代理短，代理会复用正在关闭的连接并得到 `502 Bad Gateway`。

```ts
const server = app.getHttpServer();
server.keepAliveTimeout = 72_000;
await app.listen(3000);
```

上面这段把空闲长连接保留 72 秒，比常见的 60 秒代理超时略长。

具体数值要和代理配置一起确定，不能只看应用这一侧。

## 在 Provider 里访问适配器和原始请求体

需要读取适配器状态时注入 `HttpAdapterHost`，真正的适配器在 `httpAdapter` 属性上。

```ts
import { Injectable } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';

@Injectable()
export class ServerStatusService {
  constructor(private readonly adapterHost: HttpAdapterHost) {}

  isListening(): boolean {
    return this.adapterHost.listening;
  }
}
```

这段代码通过 `listening` 判断服务器是否已经绑定端口。

`adapterHost.httpAdapter.getInstance()` 返回底层 HTTP 服务器实例，适配器继承自 `AbstractHttpAdapter`。

验证第三方 Webhook 签名时，需要对原始请求体计算哈希，不能在 JSON 解析之后再序列化。

创建应用时传入 `rawBody: true`，Nest 会在解析请求体时保留一份原始字节。

```ts
const app = await NestFactory.create<NestNodeApplication>(
  AppModule,
  new NodeAdapter(),
  { rawBody: true },
);
```

这段配置让每个请求多保存一份原始请求体，只有确实需要验签的接口才值得开启。

在控制器里用 `RawBodyRequest` 读取 `rawBody`。

```ts
import { type RawBodyRequest, Controller, Post, Req } from '@nestjs/common';
import type { NodeRequest } from '@nestjs/platform-node';

@Controller('webhooks')
export class WebhooksController {
  @Post('payment')
  receive(@Req() request: RawBodyRequest<NodeRequest>) {
    const raw = request.rawBody;
    if (!raw) {
      throw new BadRequestException('缺少原始请求体');
    }
    return { received: raw.length };
  }
}
```

这段代码读取的是未经 JSON 解析的 Buffer，签名算法直接对它计算摘要。

`request.rawBody` 为 `undefined` 通常说明没有开启 `rawBody` 选项，或者请求不是由 Express 风格解析器读取的。

## 常见失败与恢复

终端里隔一段时间出现 `502 Bad Gateway`，应用日志里对应请求却已经处理完成。

先检查代理的 `keepalive_timeout` 和应用服务器的 `keepAliveTimeout`，把应用的超时调得比代理略长。

修改后同时重启应用和代理，用连续请求压一会儿确认 `502` 不再出现。

所有用户的 `req.ip` 都是同一个地址，检查 `trustProxy` 是否配置成了实际代理的地址段。

配置成 `true` 会让伪造头生效，恢复时改成明确地址或网段。

接口返回的字符串被浏览器当纯文本显示，把返回值改成对象，或者用 `res.json()` 明确发送 JSON。

文件上传代码报 `FileInterceptor is not exported` 或方法不存在，检查导入来源是不是 `@nestjs/platform-node`。

独立上下文脚本运行结束不退出，检查有没有调用 `await app.close()`，以及清理逻辑里有没有未完成的定时器。

## 本章小结

平台无关性来自业务代码只依赖普通参数和返回值，HTTP 专属代码留在控制器与组件里。

独立应用上下文只创建依赖容器和生命周期钩子，适合脚本、Worker 和定时任务，结束时必须调用 `app.close()`。

`NodeAdapter` 基于 `node:http`，提供接近 Express 的方法，也有路由匹配、ETag、路径大小写等有意差异。

`trustProxy`、`maxParamLength`、请求体上限和服务器超时需要按部署环境设置，`rawBody` 选项为签名验证保留原始字节。

下一篇把整条线索收拢，沿着一次真实的会议室请求，把装饰器、元数据、容器和请求管线串成完整调用路径。

## 参考链接

- [NestJS: HTTP adapter](https://docs.nestjs.com/faq/http-adapter)
- [NestJS: Standalone applications](https://docs.nestjs.com/standalone-applications)
- [NestJS: Raw body](https://docs.nestjs.com/faq/raw-body)
- [Node.js: HTTP](https://nodejs.org/api/http.html)
