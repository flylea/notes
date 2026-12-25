# 第 24 章 Middleware

## 注册 MIDDLEWARE 的两种方式

中间件可以写成函数：

```ts
import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';

export const requestIdMiddleware = (
  req: NodeRequest,
  res: NodeResponse,
  next: () => void,
) => {
  const requestId =
    req.get('x-request-id')?.slice(0, 128) ?? crypto.randomUUID();

  res.setHeader('x-request-id', requestId);
  (req as NodeRequest & { id?: string }).id = requestId;
  next();
};
```

全局挂载：

```ts
const app = await NestFactory.create(AppModule, new NodeAdapter());
app.use(requestIdMiddleware);
```

也可以写成类并实现 `NestMiddleware`：

```ts
import {
  Injectable,
  type NestMiddleware,
} from '@nestjs/common';

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(
    req: NodeRequest,
    res: NodeResponse,
    next: () => void,
  ): void {
    requestIdMiddleware(req, res, next);
  }
}
```

再通过模块的 `configure()` 限定路径：

```ts
import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
} from '@nestjs/common';

@Module({})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}
```

函数中间件没有 DI 依赖时更简单。

类中间件可以通过构造器注入日志或配置。

`forRoutes('*')` 匹配应用路由。

特定业务路由可以只排除健康检查，减少无用执行：

```ts
consumer
  .apply(RequestIdMiddleware)
  .exclude('health')
  .forRoutes('*');
```

中间件运行在路由处理上下文之外。

它适合请求 ID、原始请求头、基础计时这类所有路由都需要的处理。

它不应该依赖当前用户，因为认证守卫还没有运行。

## 细讲：03.04 Nest 的 Middleware

先看一条真实响应：


```text
HTTP/1.1 200 OK
x-request-id: 76319183-f3aa-475e-8eee-67e0df78adc0
Content-Type: application/json; charset=utf-8
Content-Length: 11

{"ok":true}
```

`x-request-id` 不是控制器写的。
它在请求进入控制器之前就加好了。
浏览器 Network 面板和服务端日志用同一个 ID，排查时能对上。
你运行时得到的 UUID 会不同。

负责这件事的代码叫中间件（middleware）。
它在请求进入 Nest 后、守卫和控制器之前执行，能读请求和响应，也能决定要不要放行。

中间件可以挂在全局，也可以只挂某条路由：

![](../../assets/p1-019-01.png)

全局中间件对所有请求生效。
路由中间件只处理匹配到的路径。

它位于请求链路的最前面：

![](../../assets/p1-019-02.png)

请求先经过中间件，再进入守卫、管道和 handler。
响应返回时，还能沿原路再执行中间件里 `next()` 后面的代码。

### 先让响应带上 x-request-id

`meeting-api/src/common/request-id.middleware.ts`

```ts
import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';
import { randomUUID } from 'node:crypto';

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: NodeRequest, res: NodeResponse, next: () => void) {
    const incoming = req.headers['x-request-id'];
    const id =
      typeof incoming === 'string' && incoming.length > 0
        ? incoming
        : randomUUID();
    (req as NodeRequest & { requestId?: string }).requestId = id;
    res.setHeader('x-request-id', id);
    next();
  }
}
```

这段代码只做三件事：读请求头、写响应头、放行。

`use()` 在每次请求进入时执行。
它先看客户端有没有带 `x-request-id`。
没带就生成一个 UUID，带了就沿用。
沿用客户端 ID 的好处是：网关、前端和服务端能记录同一个值。

这里还把 ID 挂到了 `req.requestId` 上。
拦截器要读同一个值时，从这里取；后面的统一响应会用到。

`res.setHeader()` 把 ID 写进响应头。
`next()` 表示这一层处理完了，请求继续往后走。

把中间件挂到模块上：

`meeting-api/src/dev/middleware-demo.ts`

```ts
import {
  Controller,
  Get,
  MiddlewareConsumer,
  Module,
  NestModule,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  NestNodeApplication,
  NodeAdapter,
} from '@nestjs/platform-node';
import { RequestIdMiddleware } from '../common/request-id.middleware.js';

@Controller('ping')
class PingController {
  @Get()
  ping() {
    return { ok: true };
  }
}

@Module({ controllers: [PingController] })
class DemoModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}

async function bootstrap() {
  const app = await NestFactory.create<NestNodeApplication>(
    DemoModule,
    new NodeAdapter(),
  );
  await app.listen(3103);
}
await bootstrap();
```

这段模块代码把中间件挂到所有路由。

`configure()` 在模块启动时执行一次。
`consumer.apply(RequestIdMiddleware).forRoutes('*')` 把中间件挂到所有路由。
正式项目把这段放进 `AppModule`；这里的 demo 模块只包一个控制器，方便单独启动。

![](../../assets/0304-1-middleware-position.svg)

执行：

```bash
pnpm build
node dist/dev/middleware-demo.js
```

这段命令先编译，再启动示例服务。


```text
Mapped {/ping, GET} route
Nest application successfully started
```

请求一次：

```bash
curl -i http://localhost:3103/ping
```

这次请求没有带 ID，输出和开头一样，只是 UUID 每次不同。
响应头里多了 `x-request-id`。
控制器没有改一行，`PingController.ping()` 仍然只返回 `{ ok: true }`。

客户端自己带 ID 时，中间件沿用：

```bash
curl -i -H 'x-request-id: req-123' http://localhost:3103/ping
```

这次请求带了 ID，结果如下。


```text
HTTP/1.1 200 OK
x-request-id: req-123
Content-Type: application/json; charset=utf-8
Content-Length: 11

{"ok":true}
```

### 什么时候用函数版

中间件不需要注入依赖时，可以写成函数。

`meeting-api/src/common/request-id.function.ts`

```ts
import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';
import { randomUUID } from 'node:crypto';

export function requestId(
  req: NodeRequest,
  res: NodeResponse,
  next: () => void,
) {
  const incoming = req.headers['x-request-id'];
  const id =
    typeof incoming === 'string' && incoming.length > 0
      ? incoming
      : randomUUID();
  res.setHeader('x-request-id', id);
  next();
}
```

这段函数版只做和类版相同的事。

注册方式不变：

```ts
consumer.apply(requestId).forRoutes('*');
```

这段注册代码接收函数或类。

函数版拿不到容器里的 Provider。
要读 `ConfigService`、写 `LoggerService`，就用类。
类的构造器注入和普通 Provider 一样。

### 中间件看不到什么

中间件拿得到原始请求和响应。
它拿不到最终 handler 的方法元数据，也读不到方法上的角色标记。

所以登录和权限判断放在守卫。
守卫能读到 `@Roles('admin')` 这类元数据，中间件读不到。
把权限写进中间件，只能靠路径字符串硬编码。

最直接的失败是忘记调用 `next()`：

`meeting-api/src/dev/hang.middleware.ts`

```ts
import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';

@Injectable()
export class HangMiddleware implements NestMiddleware {
  use(_req: NodeRequest, _res: NodeResponse) {
    // 故意不调用 next()
  }
}
```

这段中间件永远不会调用 `next()`。

请求会停在中间件，控制器不会执行。
浏览器一直等，最后超时：

```bash
curl -i --max-time 2 http://localhost:3104/ping
```

这次请求的结果是超时。


```text
curl: (28) Operation timed out after 2003 milliseconds with 0 bytes received
```

服务端没有报错。
日志里也看不到后续的 handler。
排查时先检查中间件有没有调用 `next()`。

另一种终止请求的方式，是在中间件里直接写响应。
这适合明确的拦截，比如维护公告。
写完响应就不要再调用 `next()`，否则后面的 handler 还会执行。

### 和前端请求拦截器对照

axios 的请求拦截器也能统一加 header。
两者包住的时机不同。

axios 拦截器在浏览器发请求之前执行，改的是即将发出的请求。
Nest 中间件在服务端收到请求之后执行，改的是已经到达的请求和即将写出的响应。

axios 拦截器可以读 localStorage，也可以被用户改掉。
服务端中间件不能当唯一鉴权。
真正的权限判断仍然要放在服务端守卫里。


中间件在请求进入控制器之前执行。
它适合加请求 ID、记原始日志这类不关心 handler 的逻辑。
记得调用 `next()`，否则请求会一直挂着；登录判断更适合放守卫，因为守卫能拿到执行上下文。

下一节看执行上下文。
守卫、拦截器和过滤器都靠它读取请求信息。

## 本章小结

本章围绕“Middleware”展开，依次讲清：注册 MIDDLEWARE 的两种方式。

## 参考链接

- [NestJS Middleware](https://docs.nestjs.com/middleware)
- [NestJS Guards](https://docs.nestjs.com/guards)
- [NestJS Interceptors](https://docs.nestjs.com/interceptors)
- [NestJS Pipes](https://docs.nestjs.com/pipes)
- [NestJS Exception Filters](https://docs.nestjs.com/exception-filters)
- [NestJS Execution Context](https://docs.nestjs.com/fundamentals/execution-context)
- [NestJS Request Lifecycle](https://docs.nestjs.com/faq/request-lifecycle)
- [Nest 中间件](https://docs.nestjs.com/middlewares)：函数式中间件、类中间件和路由范围。

---

← [第 23 章 请求处理全链路总览](23-请求处理全链路总览.md) · [返回教程目录](../../README.md) · [第 25 章 ArgumentsHost 与 ExecutionContext](25-ArgumentsHost与ExecutionContext.md) →
