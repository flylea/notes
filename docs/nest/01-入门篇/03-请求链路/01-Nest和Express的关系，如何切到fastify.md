# 03.01 Nest和Express的关系，如何切到fastify

## 先从 502 说起

把 `meeting-booking` 的入口换成 `FastifyAdapter`，Pod 显示 Running，Readiness 探针也通过，容器外的请求却全部返回 502。进容器执行 `curl localhost:3000/api/health`，又是 200。

同一份代码，内外两个结果，先记住一句结论：Nest 自己不解析 HTTP，收包和写响应由适配器交给底层框架；Fastify 的 `listen` 默认只绑 `localhost`，容器外当然进不来。

三个词先分清。**适配器（HTTP adapter）**是 Nest 与底层框架之间的一层封装，Nest 只调它暴露的固定方法：注册路由、发送响应、设置响应头、读取客户端地址。**底层框架**负责监听端口、拆请求报文、写状态码，可以是 Express、Fastify，也可以是 Node 自带的 `node:http`。业务代码只应依赖前者。

两类故障都出在这层封装上：监听地址的默认值不同，底层对象的方法名也不同。业务逻辑一行没改，行为却变了。

官方文档放在这一段，读完正文再点：
- [HTTP adapter](https://docs.nestjs.com/faq/http-adapter)：默认适配器、切换方式、自定义适配器。
- [Performance](https://docs.nestjs.com/techniques/performance)：三种适配器的定位与官方基准。
- [Fastify listen](https://fastify.dev/docs/latest/Reference/Server/#listen)：`host` 默认值的出处。

## Express 不是 Nest 的一部分

`@Controller()`、`@Get()`、`@Body()` 这些写法属于 Nest 的抽象层，它们不知道底下是谁在收包。`@nestjs/platform-express` 把 Express 包成适配器，`NestFactory.create()` 不传第二个参数时就用它。

所以 Express 是默认运行时，不是框架本体。装依赖时看到 `@nestjs/platform-express`，不要理解成“Nest 内置了 Express”，它只是一个可选实现。

为什么要有这层封装？一是让编程模型稳定。控制器、守卫、管道这些概念不随底层框架变化，团队换运行时不用重学一套写法。二是让替换变简单，适配器在启动时注入，业务代码不用改。代价是封装只能覆盖常用能力，底层框架的特有能力不会自动出现在 Nest 的接口上。

可以把它想成装修：Nest 是出图纸、管流程的一方，适配器是施工队，换施工队不影响户型图。类比的边界在于，施工队至少还认同一套图纸；底层框架的能力差异更大，Express 有的方法，Fastify 可能根本没有。

| 适配器 | 包 | 底层 |
| --- | --- | --- |
| `ExpressAdapter` | `@nestjs/platform-express` | Express 5，v12 默认 |
| `FastifyAdapter` | `@nestjs/platform-fastify` | Fastify 5 |
| `NodeAdapter` | `@nestjs/platform-node` | `node:http`，v12.3 起推荐，v13 默认 |

v12 不传适配器时，Nest 会去找 `@nestjs/platform-express`，找不到就启动失败，这就是“卸了 Express 却忘了传 `new FastifyAdapter()`”那条报错的来源。v13 起默认改成 `NodeAdapter`，这条默认规则会随之变化。

![图 03.01-1 请求从 node:http 经适配器进入 Nest 管线](../../assets/0301-1-adapter-layers.svg)

> **图 03.01-1** 业务代码只依赖 Nest 抽象，适配器负责落到具体框架。

这层分离带来一个好处和一个成本。好处是能换运行时，Express、Fastify、裸 `node:http` 都能接。成本是抽象会漏底：任何绕过适配器、直接摸底层 `req`/`res` 的代码，换框架时都会露出来。

## 换 Fastify，变的是什么

先看不变的部分。模块、依赖注入、`@Controller`、`@Get`、`@Body`、`ValidationPipe`、`@UseGuards`、`@UseInterceptors`、`@Catch`、`@Version`、Swagger 装饰器，全都照常工作。

变的集中在底层对象和扩展方式：

| 维度 | ExpressAdapter | FastifyAdapter |
| --- | --- | --- |
| 请求/响应对象 | `Request` / `Response` | `FastifyRequest` / `FastifyReply` |
| 中间件拿到的对象 | Express 包装后的 req/res | 原始 Node req/res，经 `@fastify/middie` |
| 重定向 | `res.redirect(url)` | `reply.status(302).redirect(url)` |
| 扩展方式 | 中间件 | 插件，`app.register()` |
| 路由匹配 | 按声明顺序 | 按具体度 |
| 监听地址 | 默认所有网卡 | 默认 `localhost` |

表里最容易被忽略的是“中间件拿到的对象”这一行。Express 的中间件拿到的是包装过的 req/res，上面有 header()、send() 这些助手；Fastify 下由 middie 执行，拿到的是 Node 原生对象，助手方法一个都没有。同一段中间件代码，在两边可能一个能跑、一个报 undefined。

装依赖时版本要对齐，`@nestjs/platform-fastify` 12.x 配 Fastify 5.x：

```bash
pnpm add @nestjs/platform-fastify@^12.6.0 fastify@^5
pnpm add @fastify/helmet
# 启动、路由、异常过滤器都验证过，再卸 Express
pnpm remove @nestjs/platform-express
```

顺序不要反。先装新适配器、改入口、确认服务能起，最后再卸旧包。反过来做，编译阶段就找不到模块，连第一行启动日志都看不到。

入口要显式传适配器，泛型也要换：

```ts
// src/main.ts
import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';

const app = await NestFactory.create<NestFastifyApplication>(
  AppModule,
  new FastifyAdapter({ trustProxy: 'loopback' }),
);

app.setGlobalPrefix('api');
app.enableShutdownHooks();

// Fastify 默认只监听 localhost，容器里必须给 0.0.0.0
await app.listen(Number(process.env.PORT ?? 3000), '0.0.0.0');
```

三个点值得停一下。

`NestFastifyApplication` 不能省。只有它暴露 `register()`，写成 `INestApplication` 会在注册插件时编译失败。

`listen` 的第二个参数不是可选项。Fastify 默认绑 `localhost`，Docker 和 Kubernetes 里表现为“容器活着，外面进不来”。

`trustProxy` 也不是可有可无。在反向代理后面，`req.ip` 默认是代理地址，限流会把所有客户端算成一个。Fastify 5.12.1 起传数字表示不信任任何代理，要传 `'loopback'` 或具体网段。

## 抽象漏底：碰过 req/res 的代码最先坏

先量一下迁移面，不用通读文档：

```bash
rg -n "@Req\(|@Res\(|req\.|res\." src
```

命中的位置就是迁移成本，一处都没有说明业务层是干净的。这里说的“碰底层对象”，包括读 req.ip、写 res.cookie、调 res.sendStatus 这类看起来无害的写法。它们都绕过了适配器，换框架时不会有人提醒你。迁移前先把这些位置列成清单，比事后看 500 日志快得多。

最常见的坏法有两种。

第一种是控制器直接拿 `@Res()`。这段代码在 Express 下能跑，换 Fastify 后 `reply.redirect` 直接报 `is not a function`：

```ts
// 错误写法：控制器被绑死在 Express 上
@Get('legacy/bookings')
legacy(@Res() res: Response): void {
  res.redirect('/api/v1/bookings');
}
```

改成 `@Redirect()`，两个适配器都会生成标准的 `302 + Location`：

```ts
import { Controller, Get, Redirect } from '@nestjs/common';

@Controller('legacy')
export class LegacyController {
  @Get('bookings')
  @Redirect('/api/v1/bookings', 302)
  redirectToBookings(): void {
    // 返回值会被 @Redirect 忽略
  }
}
```

第二种是中间件。Nest 的中间件在 Fastify 下由 `@fastify/middie` 执行，传进来的是原始 Node `req`/`res`，不是 `FastifyRequest`。把依赖面缩到结构类型，两边都能跑：

```ts
type RequestLike = {
  headers: Record<string, string | string[] | undefined>;
};
type ResponseLike = {
  setHeader(name: string, value: string): void;
};

export const requestIdMiddleware = (
  req: RequestLike,
  res: ResponseLike,
  next: () => void,
): void => {
  const incoming = req.headers['x-request-id'];
  const requestId =
    typeof incoming === 'string' && incoming.length > 0
      ? incoming
      : crypto.randomUUID();
  req.headers['x-request-id'] = requestId;
  res.setHeader('x-request-id', requestId);
  next();
};
```

写成 `req.get('x-request-id')` 或 `res.send()`，就绑死 Express 了。原中间件用了 Express 专属 API 又不想重写，可以直接用 Fastify hook：

```ts
const fastify = app.getHttpAdapter().getInstance();
fastify.addHook('onRequest', async (request, reply) => {
  const incoming = request.headers['x-request-id'];
  const requestId =
    typeof incoming === 'string' && incoming.length > 0
      ? incoming
      : crypto.randomUUID();
  request.headers['x-request-id'] = requestId;
  reply.header('x-request-id', requestId);
});
```

`onRequest` 比中间件更早，拿到的是 `FastifyRequest`，可以放心用 Fastify 的类型和插件。代价是这段代码只属于 Fastify，换回 Express 要另写一份。选择哪条路，取决于你想让这段逻辑跟框架绑多深。

## NodeAdapter：v12.3 之后的新选项

Nest 12.3 起，官方在适配器选型上多给了一个答案。`NodeAdapter` 直接跑在 `node:http` 上，同时补了一批 Express 风格的助手：`req.get()`、`req.ip`、`res.status()`、`res.json()`、`res.redirect()`、`res.sendFile()`。

官方基准的环境是 Node 24、100 个连接、轻量路由。`NodeAdapter` 比 `ExpressAdapter` 多约 50% RPS，比 `FastifyAdapter` 多约 5%，并计划在 v13 设为默认。这些数字写在官方性能文档里，不是猜的。

入口只换两行：

```ts
import { NestNodeApplication, NodeAdapter } from '@nestjs/platform-node';

const app = await NestFactory.create<NestNodeApplication>(
  AppModule,
  new NodeAdapter({ trustProxy: 'loopback' }),
);
await app.listen(Number(process.env.PORT ?? 3000), '0.0.0.0');
```

但基准不是“必须换”的理由。适配器只占一次请求耗时的一小部分，路由里只要在等数据库，三者差距立刻被抹平。选型先看生态和兼容性，再看排名。

它的边界也明确：`res.render()`、`res.download()`、`res.format()`、`req.accepts()` 不可用；路由按具体度匹配、大小写敏感；handler 返回字符串时按 `text/plain` 发送，不是 `text/html`。从 Express 迁过去，这些地方会安静地变行为，不会报错。

怎么选？先看现有代码有没有依赖 Express 特有能力，有就留在 Express，或者换 NodeAdapter 后逐个补。再看团队是否已经在用 Fastify 插件生态，有就选 Fastify。最后才看吞吐：轻量路由的差距是几十个百分点，真实业务里一条慢查询就能盖过去。把适配器当成架构决策，不要当成性能开关。

## 插件走 register，中间件走 use

Fastify 的原生插件要在 `listen()` 之前注册，并且走 `register()`：

```ts
// src/fastify.config.ts
import helmet from '@fastify/helmet';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

export const configureFastify = async (
  app: NestFastifyApplication,
): Promise<void> => {
  await app.register(helmet);
};
```

在 `main.ts` 里 `await configureFastify(app)`，放在 `listen()` 之前。`listen()` 内部会触发 Fastify 的 `ready`，插件必须在 `ready` 之前登记完。

Express 风格的中间件仍然走 `app.use()`。裸 Fastify 实例没有这个方法，是 Nest 的 `FastifyAdapter` 用 `@fastify/middie` 补回来的。两套东西不要混：Express 风格走 `use()`，Fastify 原生走 `register()`。

插件还有一层封装语义。Fastify 默认把 register 进来的插件关进独立上下文，插件里的装饰器不会漏到外面；需要共享时，插件作者要用 fastify-plugin 显式打破封装。Nest 的 register 沿用了这套规则，所以第三方插件能不能被其他插件看见，取决于它自己的声明，不取决于你写在哪一行。

## 跑三条命令验明身份

启动服务后，第一条看 helmet 头，第二条看重定向，第三条确认底层不是 Express：

```bash
pnpm start:dev

curl -s -D - -o /dev/null http://localhost:3000/api/v1/bookings \
  | grep -iE 'HTTP/|x-content-type-options'
# 【预期输出】HTTP/1.1 200 OK
# 【预期输出】x-content-type-options: nosniff

curl -s -D - -o /dev/null http://localhost:3000/api/v1/legacy/bookings \
  | grep -iE 'HTTP/|location'
# 【预期输出】HTTP/1.1 302 Found
# 【预期输出】location: /api/v1/bookings

curl -s -D - -o /dev/null http://localhost:3000/api/v1/bookings \
  | grep -i 'x-powered-by' || echo 'no x-powered-by'
# 【预期输出】no x-powered-by
```

第三条最省事。如果打出 `x-powered-by: Express`，说明适配器根本没生效：要么 `NestFactory.create` 还在走默认，要么进程没重启。

检查点：三条命令分别得到 200、302、`no x-powered-by`；重定向的 `Location` 必须是 `/api/v1/bookings`。任何一条不符，先查入口有没有传 `new FastifyAdapter()`，再查 `listen` 的 host。

## 常见坑与收束

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 容器外 502，容器内正常 | Fastify 默认只监听 localhost | `listen(port, '0.0.0.0')` |
| `Cannot find module '@nestjs/platform-express'` | 卸了 Express 却没传适配器 | `new FastifyAdapter()` |
| `app.register is not a function` | 泛型写成了 `INestApplication` | 用 `NestFastifyApplication` |
| `reply.redirect is not a function` | 直接调了 Express 的响应对象 | `@Redirect()`，或先设状态码 |
| 中间件里 `req.get` 未定义 | middie 给的是原始 `IncomingMessage` | 读 `req.headers`，或改 hook |
| 跨域 PUT/DELETE 预检被拒 | `@fastify/cors` 默认只放行 GET/HEAD/POST | `enableCors({ methods })` |
| 上传大文件 413 | multipart 的 `fileSize` 等于 `bodyLimit` | 在适配器里放宽 limits |

再补一条部署侧的经验：入口和脚本要共用同一个创建函数。把“创建 app、注册插件、configureApp”抽出来，`main.ts`、压测脚本、巡检脚本都调它。否则迟早出现“本地 Express、线上 Fastify”这种谁都没意识到的偏差。

另外，NodeAdapter 的路由按具体度排序，Express 按注册顺序。把带参数的路由写在固定路径前面，两种运行时可能命中不同的 handler。迁移后要把这类顺序依赖重新试一遍，别只看接口有没有返回 200。

灰度时也不要在进程里按环境变量切两套适配器。两套运行时的差异会长期留在生产里，下一次发版跑的是哪套没人说得清。要灰度就在网关层按流量比例切，进程内只保留一套入口。

到这里，Nest 与 HTTP 框架的关系就清楚了：Nest 提供编程模型，适配器负责落到底层运行时。迁移的固定动作是换依赖、换入口泛型、显式 `listen` 地址、插件走 `register`，再把 `@Res()` 这类写法换掉。

下一节顺着请求往里走一步。进入 Nest 管线之前，最先碰到的是中间件。它拿得到最原始的 `req`/`res`，却不知道最终哪个 handler 会被调用；类中间件能注入 Provider，但拿不到路由元数据。这一层位置特殊，坑也集中。


<!-- chapter-nav:start -->
---

← [02.10 图解串一串Nest核心概念](../02-核心概念/10-图解串一串Nest核心概念.md) · [本章目录](README.md) · [03.02 Nest的Middleware](02-Nest的Middleware.md) →
<!-- chapter-nav:end -->
