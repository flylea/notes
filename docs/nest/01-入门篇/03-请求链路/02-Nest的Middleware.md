# 03.02 Nest的Middleware

## 同一请求，三条一样的日志

访问日志里出现三条 `POST /api/bookings`，时间戳只差几十毫秒。用户侧看到的是同一场会被重复预订三次，运维侧看到的是三条匿名记录：没有请求 ID，没有耗时，也没有响应状态。

错误响应里其实有 `requestId`，那是异常过滤器加的；访问日志里没有。两个地方各写各的，串不起来。

要解决这件事，得在请求进入路由之前先贴一个编号，并在响应结束时把结果记下来。这个位置就是中间件。

## 中间件站在路由之前

**中间件（middleware）**是一个函数，签名是 `(req, res, next)`。它在路由匹配之前执行，拿到原始的请求和响应对象，可以改请求、写响应头，也可以提前结束响应。

如果既不结束响应，也不抛错，就必须调用一次 `next()`。不调用，请求会一直挂在门口，直到客户端超时；调用两次，后面的中间件和 handler 会跑两遍，日志里就出现两条重复记录。

`next()` 放行的是这条处理链上的下一站，不是最终那个 handler。

中间件执行时，Nest 还没算出请求会命中哪个 Controller、哪个方法。

所以它读不到 `@Roles()` 这类方法上的元数据，也拿不到 `@Body()` 解析后的 DTO。

这两样东西都要等路由选中之后才存在，谁先谁后由管线决定，写代码的人改不了。

可以把它想成小区门口的岗亭：门卫能看证件、登记来访、劝返可疑人员，但他不知道你住几号楼几单元。类比的边界在于，岗亭至少知道小区里有几栋楼；中间件连“这栋楼存不存在”都还不知道，路由是它之后才匹配的。

它和另外四类组件的分工，一张表能说清：

| 位置 | 什么时候执行 | 能拿到什么 | 典型用途 |
| --- | --- | --- | --- |
| Middleware | 路由匹配之前 | 原始 req/res、注入的 Provider | 请求 ID、访问日志、CORS |
| Guard | 路由匹配之后、管道之前 | ExecutionContext、路由元数据 | 登录校验、角色判断 |
| Pipe | 参数进入 handler 之前 | 参数值、参数元数据 | 类型转换、DTO 校验 |
| Interceptor | handler 前后 | ExecutionContext、返回值流 | 统一响应、超时、缓存 |
| ExceptionFilter | 有异常抛出时 | 异常对象、ArgumentsHost | 统一错误结构 |

这张表只要记住一条分界线：中间件在路由匹配之前，其余四种都在之后。

分界线决定了你能拿到什么，也决定了出错时哪些组件接得住。

![图 03.02-1 中间件在请求管线里的位置](../../assets/0302-1-middleware-position.svg)

> **图 03.02-1** 中间件之前只有 HTTP 适配器，之后才有路由、守卫和管道。

官方文档：
- [Middleware](https://docs.nestjs.com/middleware)：函数与类两种写法、`forRoutes` 和 `exclude`。
- [Express middleware](https://expressjs.com/en/guide/using-middleware.html)：中间件模型的原始定义。

## 函数版能做什么，缺什么

项目里已经有一个函数版：

```ts
// src/common/middleware/request-id.middleware.ts
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const requestIdMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const incoming = req.header('x-request-id');
  const requestId =
    incoming !== undefined && incoming.length <= 128
      ? incoming
      : randomUUID();
  (req as { id?: string }).id = requestId;
  res.setHeader('x-request-id', requestId);
  next();
};
```

它在 `main.ts` 里通过 `app.use(requestIdMiddleware)` 挂到所有请求上。逻辑做对了两件事：上游带了 `x-request-id` 就复用，网关、前端、下游能串成一条链路；没带就生成 UUID，保证每个请求都有编号。

但它只解决了编号，没解决记录。响应头里有了 ID，访问日志里仍然什么都没有。

更麻烦的是 `app.use()` 是平台级注册。它进不了 Nest 的依赖注入容器，读不到 `ConfigService`，也没法按 Controller 或路由排除健康检查。要补上这些，得换成类中间件。

`app.use()` 并非没有用处。全局只需要一个固定动作、又不依赖配置时，它比类中间件少一层声明，启动阶段就能挂上。判断标准与哪种写法更高级无关，先看这段逻辑要不要参与依赖注入、要不要按路由裁剪。两个都不要，函数版更直接。

## 换成类：能注入依赖，也能划范围

类中间件带 `@Injectable()`，实现 `NestMiddleware` 接口。Nest 用模块的注入器创建它，所以构造器里可以正常注入 Provider。

`NestMiddleware` 只有一个必须实现的方法 `use`，签名里的 `next` 由适配器传入。类里可以写构造器、私有字段、辅助方法，这些在函数版里只能靠闭包模拟。需要按请求保存状态时，类也更清楚：状态放局部变量，随请求结束一起释放，不会串到下一次请求。

```ts
// src/common/middleware/request-log.middleware.ts
import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,64}$/;

@Injectable()
export class RequestLogMiddleware implements NestMiddleware {
  private readonly logger = new Logger(RequestLogMiddleware.name);

  constructor(private readonly config: ConfigService) {}
  use(req: IncomingMessage & { id?: string }, res: ServerResponse, next: () => void): void {
    const incoming = req.headers['x-request-id'];
    const candidate = Array.isArray(incoming) ? incoming[0] : incoming;
    req.id =
      candidate !== undefined && REQUEST_ID_PATTERN.test(candidate)
        ? candidate
        : randomUUID();
    res.setHeader('x-request-id', req.id);
    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
      this.logger.log(
        JSON.stringify({
          requestId: req.id,
          nodeEnv: this.config.get<string>('NODE_ENV'),
          method: req.method,
          path: req.url,
          statusCode: res.statusCode,
          durationMs: Number(durationMs.toFixed(1)),
        }),
      );
    });
    next();
  }
}
```

几个设计点值得停一下。

参数类型用 `IncomingMessage` 和 `ServerResponse`，不用 Express 的 `Request` 和 `Response`。Nest 中间件拿到的是适配器传进来的原始 Node 对象，Express 和 Fastify 都是。代价是用不了 `req.header()` 这种助手，只能读 `req.headers`。

入站的 ID 不能无条件信任。它来自客户端，可以带换行、可以超长，直接写进日志就是日志注入。正则同时限制字符集和长度，不合法就换成新的 UUID。

耗时必须等 `finish` 事件。`next()` 是同步返回的，它返回时 handler 可能还没开始跑，此刻算出来的耗时不具参考价值。

`res.setHeader` 要放在 `next()` 之前。响应头一旦发给客户端就改不了了。

注入 `ConfigService` 是为了让日志带上环境字段。不需要这个字段时，这个类写成函数就够了；需要 DI 的时候，类中间件才是正确选择。

## configure() 决定它守哪几栋楼

中间件写完不会自动生效，要在模块的 `configure()` 里声明挂载范围。让 `AppModule` 实现 `NestModule`：

```ts
// src/app.module.ts
import {
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { RequestLogMiddleware } from './common/middleware/request-log.middleware.js';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(RequestLogMiddleware)
      .exclude('health', 'health/*splat')
      .forRoutes({ path: '*splat', method: RequestMethod.ALL });
  }
}
```

这段链式调用读起来像一句话：把 `RequestLogMiddleware` 应用到所有路由，但健康检查除外。

`forRoutes()` 的写法决定作用范围。传 Controller 类，等于这个控制器下的所有路由；传字符串，按路径前缀匹配；传对象，可以再限定 HTTP 方法；传 `'*splat'`，匹配所有带至少一段路径的路由。

`exclude()` 里的路径不包含全局前缀。项目里 `app.setGlobalPrefix('api')`，健康检查实际是 `/api/health`，这里要写 `'health'`，写成 `'api/health'` 会匹配不到。这个差异很隐蔽，配错了不会报错，只会发现排除没生效。

排查时先打印实际注册的路径，再对照全局前缀，比反复改字符串快。

`exclude()` 支持通配符，但通配符的写法和 path-to-regexp 的版本绑定，升级依赖后要重新验证一次。

还要把 `main.ts` 里原来的 `app.use(requestIdMiddleware)` 删掉。否则同一个请求会被两版中间件各处理一次，响应头被覆盖，日志也会重复。

## 跑一遍：排除、透传、拦截

启动后先看被排除的健康检查：

```bash
pnpm start:dev

curl -i http://localhost:3000/api/health
# 【预期输出】HTTP/1.1 200 OK
# 【预期输出】没有 x-request-id 响应头
```

没有 `x-request-id`，说明 `exclude()` 生效了。再看一个需要登录的接口：

```bash
curl -i http://localhost:3000/api/bookings
# 【预期输出】HTTP/1.1 401 Unauthorized
# 【预期输出】x-request-id: 4b7e2f1a-9c3d-4e8a-b6f0-2d5c7a1e9b33
# 【预期输出】{"statusCode":401,"message":"Unauthorized","requestId":"4b7e2f1a-..."}
```

响应头和错误体里的 `requestId` 是同一个值。前者由中间件写，后者由全局异常过滤器从请求对象上取，两处共用一份数据。

再试上游传 ID 和非法 ID：

```bash
curl -i -H 'x-request-id: trace-demo-0001' http://localhost:3000/api/bookings
# 【预期输出】x-request-id: trace-demo-0001

curl -i -H 'x-request-id: bad id with spaces' http://localhost:3000/api/bookings
# 【预期输出】x-request-id 被替换成新的 UUID
```

第一种原样透传，第二种因为包含空格、不满足正则，被换成新 ID。

服务端日志应该是一行一条：

```text
[Nest] 51233 - 2026/11/06 18:20:35 LOG [RequestLogMiddleware] {"requestId":"4b7e2f1a-...","environment":"development","method":"GET","path":"/api/bookings","statusCode":401,"durationMs":2.4}
```

401 也有日志，这一点很重要。中间件在路由和守卫之前执行，失败请求同样会被记录；线上排查时，真正有用的大多是这些没成功的日志。

检查点：健康检查没有 `x-request-id`；普通接口有；上游合法 ID 被原样保留；含空格的 ID 被替换；日志只有一行，且 `statusCode` 是 401。任何一条不符，先查 `exclude()` 有没有带全局前缀，再查 `app.use()` 是否已经删掉。

## 函数还是类，以及生产里的坑

判断标准只有一条：这段逻辑需不需要容器里的东西。需要读配置、写审计表、调限流服务，就用类；只是给所有响应加一个固定头，函数就够：

```ts
export const noStore = (
  _req: unknown,
  res: { setHeader(name: string, value: string): void },
  next: () => void,
): void => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};
```

在 `main.ts` 里 `app.use(noStore)` 即可。它没有依赖，也不需要按路由排除，用 `app.use()` 最省事。

多个中间件按 `apply()` 里的顺序执行，先记日志再设缓存头，和反过来写，结果可能不同。顺序由你声明，Nest 不猜。声明顺序也决定了谁能读到谁写的数据：后一个中间件能读到前一个挂在请求对象上的字段，反过来读不到。

| 现象 | 原因 | 怎么处理 |
| --- | --- | --- |
| 请求一直挂着 | 某个分支没调用 `next()`，或调了两次 | 保证每条路径只调用一次 |
| 注入的服务是 undefined | 用 `app.use(new XxxMiddleware())` 手动实例化 | 改成 `consumer.apply(XxxMiddleware)` |
| `exclude('api/health')` 不生效 | 排除路径不含全局前缀 | 写 `exclude('health')` |
| 启动报 `Missing parameter name` | path-to-regexp v8 不接受裸 `*` | 改成 `*splat` |
| `health/*splat` 排不掉 `/health` | 命名通配符至少要匹配一段路径 | 把 `health` 和 `health/*splat` 都写上 |
| Fastify 下 `req.header` 未定义 | 拿到的是原始 Node 请求 | 读 `req.headers` |
| 支付回调验签失败 | 默认 body parser 已消费原始 body | 关闭全局 bodyParser，先挂 raw 解析 |
| 中间件抛异常，返回结构却是默认的 | 方法级、控制器级过滤器接不到 | 用 `APP_FILTER` 注册全局过滤器 |

再补三条不显眼但绕不开的边界。

异步中间件要 `await`。`use()` 声明成 `async` 后，里面的 Promise 必须被 await 或 return，否则 reject 不会被 Nest 捕获，客户端只能看到连接被重置。

中间件要保持薄。查数据库、拉用户权限这类事会让静态资源请求也付出一次 IO，而且拿不到 `@Roles()` 元数据。那是守卫的活。

中间件里直接 `throw`，不要 `next(error)`。Nest 的异常层接的是抛出的异常，`next(error)` 在部分适配器下会绕开过滤器，返回框架默认错误页。

到这里，每个请求都有了贯穿响应头、错误体和访问日志的 ID，健康检查也不会被日志刷屏。但客户端拿到的成功响应还是各写各的：列表返回数组，详情返回对象，分页又套一层。下一节用拦截器把响应结构统一起来。


<!-- chapter-nav:start -->
---

← [03.01 Nest和Express的关系，如何切到fastify](01-Nest和Express的关系，如何切到fastify.md) · [本章目录](README.md) · [03.03 RxJS和Interceptor](03-RxJS和Interceptor.md) →
<!-- chapter-nav:end -->
