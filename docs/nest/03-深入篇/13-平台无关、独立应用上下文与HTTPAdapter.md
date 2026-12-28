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

这里的 `trustProxy` 可以写地址、网段、逗号分隔的字符串、数组或判断函数。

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

需要读取适配器状态时注入 `HttpAdapterHost`，实际适配器在 `httpAdapter` 属性上。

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

## 参考拆解：Nest 与 Express 的关系及平台适配器

下面保留参考教程的完整步骤、代码和截图，用来把概念和实际操作对应起来。

代码里出现的 TypeORM、MySQL、class-validator、Passport、@nestjs/jwt、Swagger 或 Express 写法属于参考项目背景；当前项目按 NestJS 12、NodeAdapter、Zod 4 与官方认证包编写，读到旧写法时只对照思路，不直接照抄进新项目。

前面我们用的 Nest 的 request、response 对象都是 Express 的，而且 Nest 也支持 Express 的中间件机制。

那 Nest 和 Express 是什么关系呢？

Express 是一个处理请求、响应的库，它是这样用的：

```js
const express = require('express')
const cookieParser = require('cookie-parser')
const cookieValidator = require('./cookieValidator')

const app = express()

async function validateCookies (req, res, next) {
  await cookieValidator(req.cookies)
  next()
}

app.use(cookieParser())

app.use(validateCookies)

app.use((err, req, res, next) => {
  res.status(400).send(err.message)
})

app.listen(3000)
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

通过 use 一个个中间件来处理请求、返回响应。

这种调用链叫做洋葱模型：

![图 3](../assets/nest-ref/a64f57f66546.png)

*图 3：参考教程中与“这种调用链叫做洋葱模型：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5dd1dde7a5ac42f194ee6c3c13dfbf2f~tplv-k3u1fbpfcp-watermark.image?)。*

基于中间件能完成各种功能。

但是 Express 只是一个处理请求的库，并没有提供组织代码的架构能力，代码可能写成各种样子。

所以企业级开发，我们会用对它封装了一层的库，比如 Nest。

Nest 提供了 IOC、AOP 等架构特性，规定了代码组织的形式，而且对 websocket、graphql、orm 等各种方案都提供了开箱即用的支持。

也就是说，用 Node 写一个 http 服务有三个层次：

*   直接使用 http、https 的模块
*   使用 express、koa 这种库
*   使用 Nest 这种企业级框架

就像写 java 你还会直接处理 http 请求并手动集成各种方案么？

不会，会直接用 Spring 这种成熟的企业级开发框架。

同样的道理，Nest 就是 node 生态里的 Spring。

但是 Nest 也没有和 Express 强耦合，它做了一层抽象：

定义了 [HttpServer 的 interface](https://github.com/nestjs/nest/blob/d352e6f138bc70ff33cccf830053946d17272b82/packages/common/interfaces/http/http-server.interface.ts#L21C1-L85)：

![图 4](../assets/nest-ref/2d9a21fc0567.png)

*图 4：参考教程中与“定义了 HttpServer 的 interface：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/737f4e28b4e04a0681338bbbaa91ec72~tplv-k3u1fbpfcp-watermark.image?)。*

然后封装了 [AbstractHttpAdapter 的 abstract class](https://github.com/nestjs/nest/blob/d352e6f138bc70ff33cccf830053946d17272b82/packages/core/adapters/http-adapter.ts#L12C1-L131)：

![图 5](../assets/nest-ref/bbd1e85ced83.png)

*图 5：参考教程中与“然后封装了 AbstractHttpAdapter 的 abstract c…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2aedd2108f5948558b48e32515f09eff~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1288&h=1016&s=800739&e=png&b=1f1f1f)。*

之后分别提供了 express 和 fastify 的实现：

![图 6](../assets/nest-ref/26481fa7b012.png)

*图 6：参考教程中与“之后分别提供了 express 和 fastify 的实现：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/45563511aff34a8890efb03088db5d12~tplv-k3u1fbpfcp-watermark.image?)。*

![图 7](../assets/nest-ref/8bab69b9b7f0.png)

*图 7：参考教程中与“之后分别提供了 express 和 fastify 的实现：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ac036845aabe45e1ae942da5e3f28d83~tplv-k3u1fbpfcp-watermark.image?)。*

Adapter 是适配器的意思，也就是说 Nest 内部并没有直接依赖任何一个 http 处理的库，只是依赖了抽象的接口，想用什么库需要实现这些接口的适配器。

你可以用 express，也可以灵活的切换成 fastify，对 Nest 没有任何影响。

![图 8](../assets/nest-ref/267642f86ae3.png)

*图 8：参考教程中与“你可以用 express，也可以灵活的切换成 fastify，对 Nest …”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0785a342c5be4bb281be14a2392748b1~tplv-k3u1fbpfcp-watermark.image?)。*

这俩适配器分别在 @nestjs/platform-express 和 @nestjs/platform-fastify 的包里：

![图 9](../assets/nest-ref/5d87054b683e.png)

*图 9：参考教程中与“这俩适配器分别在 @nestjs/platform-express 和 @n…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/79700acb386b4273a64e0731f2ef9434~tplv-k3u1fbpfcp-watermark.image?)。*

默认用的是 platform-express 的包：

![图 10](../assets/nest-ref/9cc4881727c5.png)

*图 10：参考教程中与“默认用的是 platform-express 的包：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dec436a6d1b240cb8a44649d300dedcf~tplv-k3u1fbpfcp-watermark.image?)。*

下面我们切换到 fastify 试试看：

```bash
nest new fastify-test -p npm
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

同样，先用 @nestjs/cli 创建个 nest 项目

![图 11](../assets/nest-ref/a0d0abe1c386.png)

*图 11：参考教程中与“同样，先用 @nestjs/cli 创建个 nest 项目”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9ad59bc066ef4152b2fa2951ac583be1~tplv-k3u1fbpfcp-watermark.image?)。*

然后把它跑起来：

```bash
nest start --watch
```

浏览器访问 <http://localhost:3000> 看到 hello world 就是服务跑成功了：

![图 12](../assets/nest-ref/e55cadd2540f.png)

*图 12：参考教程中与“浏览器访问 <http://localhost:3000> 看到 hello…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/310458702e914659a54a8cd5c94dee41~tplv-k3u1fbpfcp-watermark.image?)。*

现在用的是默认的 express，我们切换到 fastify 试试看：

安装 fastify 和 @nestjs/platform-fastify：

```bash
npm install fastify @nestjs/platform-fastify
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

然后修改下 Nest 创建的方式：

![图 13](../assets/nest-ref/3681666edb26.png)

*图 13：参考教程中与“然后修改下 Nest 创建的方式：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4a243dd5577b42d9b105ccf0beb765bf~tplv-k3u1fbpfcp-watermark.image?)。*

改成这样：

![图 14](../assets/nest-ref/5e37682c38f4.png)

*图 14：参考教程中与“改成这样：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/58a860f3c9c24c5d85c3837518c309e9~tplv-k3u1fbpfcp-watermark.image?)。*

这个 FastifyAdapter 前面讲过，传入这个 adapter 之后，就切换到了 fastify 平台。

这里你还可以再传一个类型参数：

![图 15](../assets/nest-ref/8b9ad94941e6.png)

*图 15：参考教程中与“这里你还可以再传一个类型参数：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1c1767014d83455cb69862c28cc74238~tplv-k3u1fbpfcp-watermark.image?)。*

这样返回的 app 就会提示 fastify 平台特有的方法了：

![图 16](../assets/nest-ref/07a8060d309d.png)

*图 16：参考教程中与“这样返回的 app 就会提示 fastify 平台特有的方法了：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9b91dd5b6f85435db7b79a84c59713ce~tplv-k3u1fbpfcp-watermark.image?)。*

这也是为什么之前我们要传入 NestExpressApplication 才有 useStaticAssets 方法：

![图 17](../assets/nest-ref/aca779ac1d57.png)

*图 17：参考教程中与“这也是为什么之前我们要传入 NestExpressApplication 才…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/13a07116cbc949369f1c32c95b33b41a~tplv-k3u1fbpfcp-watermark.image?)。*

然后在 controller 里可以注入 fastify 的 request 和 reply 对象：

```ts
import { Controller, Get, Request, Response } from '@nestjs/common';
import { FastifyReply, FastifyRequest } from 'fastify';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(@Request() request: FastifyRequest, @Response() reply: FastifyReply) {
    reply.header('url', request.url)
    reply.send('hello')
  }
}
```

我们注入了 fastify 的 request 和 reply 对象，然后用它来设置 header 发送响应：

![图 18](../assets/nest-ref/27fa844bef40.png)

*图 18：参考教程中与“我们注入了 fastify 的 request 和 reply 对象，然后用…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/aa142f5c756945e9821982873126f59b~tplv-k3u1fbpfcp-watermark.image?)。*

![图 19](../assets/nest-ref/a4417da7b31a.png)

*图 19：参考教程中与“我们注入了 fastify 的 request 和 reply 对象，然后用…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1dd35f0b9ea64bac906d18f72b48bd5c~tplv-k3u1fbpfcp-watermark.image?)。*

这里要注意的是一旦用 @Response 注入了响应对象，就不能通过 return 的方式来返回响应内容了，需要手动调用 res.send。

这点用 express 时也是一样。

很容易理解，因为你可能在方法里用 resposne 对象发送数据了，那如果 Nest 再把返回值作为响应内容，不就冲突了么？

当然，你也可以这样做：

![图 20](../assets/nest-ref/dfd7e42371fd.png)

*图 20：参考教程中与“当然，你也可以这样做：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5873e1f9eb3d44b5a6e930a75e9525b4~tplv-k3u1fbpfcp-watermark.image?)。*

传个 passthrough 参数，代表不会在方法里自己发送响应内容。

这样返回值就生效了：

![图 21](../assets/nest-ref/d7f997d8ee38.png)

*图 21：参考教程中与“这样返回值就生效了：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/80828b7f572a43958e6e33e0d265da46~tplv-k3u1fbpfcp-watermark.image?)。*

最后，我们来思考下为什么 Nest 要做能够轻松切换 http 处理库呢？

因为 Nest 的核心还是在于 IOC、AOP 这些架构特性，像 express、fastify 只不过是请求、响应的方法不同而已，区别并不大。

如果强依赖于 express，万一有更好的 http 处理库怎么办？

这种加一层抽象和适配器的方式，能让 Nest 更加通用、灵活，有更强的扩展性。

案例代码在[小册仓库](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/fastify-test)。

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
