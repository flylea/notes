# Middleware

前端排查一次失败请求时，浏览器 Network 面板里只有地址和状态码。

服务端日志却可能有几百行。

你希望两边用同一个编号对上日志，这个编号必须在进入控制器之前生成。

中间件就是在路由处理前执行的一层函数。

它可以读请求、写响应头，也可以决定是否把请求继续交给下一个处理者。

它运行在守卫、拦截器、管道和控制器之前。

## 写一个请求编号中间件

`meeting-api/src/common/request-id.middleware.ts`

```ts
import { randomUUID } from 'node:crypto';
import {
  Injectable,
  type NestMiddleware,
} from '@nestjs/common';
import type {
  NodeRequest,
  NodeResponse,
} from '@nestjs/platform-node';

type RequestWithId = NodeRequest & { id?: string };

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(
    request: RequestWithId,
    response: NodeResponse,
    next: () => void,
  ): void {
    const incoming = request.headers['x-request-id'];
    const header = Array.isArray(incoming) ? incoming[0] : incoming;
    const id = header?.slice(0, 128) || randomUUID();

    request.id = id;
    response.setHeader('x-request-id', id);
    next();
  }
}
```

这段代码优先使用客户端传来的请求头，并限制长度。

没有合法请求头时，它生成一个 UUID。

编号同时写到请求对象和响应头，后面的守卫、控制器和日志都能读取。

`next()` 必须调用，否则请求会停在这里，客户端一直等不到响应。

## 在模块里决定应用范围

让根模块实现 `NestModule`。

```ts
import {
  Module,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import { RequestIdMiddleware } from './common/request-id.middleware.js';
import { RoomsController } from './modules/rooms/rooms.controller.js';

@Module({})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(RequestIdMiddleware)
      .forRoutes(RoomsController);
  }
}
```

这段配置把中间件挂到 `RoomsController` 的全部路由上。

请求 `/rooms` 时，响应会出现 `x-request-id`。

如果中间件需要作用于更多控制器，把类名继续加入 `forRoutes()`，或编写单独的路由匹配器。

只挂到控制器不会改变控制器里的任何方法。

![中间件在守卫和控制器之前执行](../../assets/0304-1-middleware-position.svg)

*图 4-1：中间件位于请求管线的外层，可以读取原始请求和响应。来源：原教程仓库既有本地示意图。*

## 中间件不能替代守卫

中间件运行得早，但此时还没有验证用户身份。

如果你在中间件里读取 `request.user`，通常得到 `undefined`。

把“是否需要管理员”写进中间件，会逼你重新实现登录和角色判断。

中间件适合与身份无关的请求处理，例如请求编号、压缩、基础头检查和计时。

身份检查放到守卫，参数处理放到管道。

![中间件、守卫和管道在管线中的先后位置](../../assets/0303-1-aop-pipeline.svg)

*图 4-2：中间件先执行，守卫后执行；中间件能做的身份判断不应越过这个顺序。来源：原教程仓库既有本地示意图。*

如果请求没有响应头，先确认模块是否实现了 `NestModule`，再确认 `.apply()` 后有没有调用 `forRoutes()`。

只定义了中间件类但没有在模块里注册，Nest 不会自动执行它的 `use()`。

恢复时在 `configure()` 中登记，再重启应用并请求控制器。

## 本章小结

你现在能写一个 `NestMiddleware`，并在模块里把它挂到指定控制器。

中间件读取原始请求，适合无身份的通用准备工作。

它早于守卫执行，不能拿来做登录和权限判断。

下一节用守卫把“能继续请求”和“角色足够”拆成两个检查。

## 参考链接

- [NestJS Middleware](https://docs.nestjs.com/middleware)
