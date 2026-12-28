# Middleware

Nest 里也有中间件 Middleware 的概念。
它和 Express 的 Middleware 很像，但不一样。
Nest 并不直接依赖于 Express，可以切换到别的 HTTP 请求处理库。

所以 Nest 的特性不能直接等同于 Express 的中间件。

中间件运行在请求进入路由之前。
它能读取原始请求和响应，适合记录访问日志、设置请求编号、压缩响应等通用逻辑。
这一章从 `meeting-api` 的请求编号开始，先写一个类中间件，再看它和 Guard、Interceptor 的边界。

## 写出请求编号中间件

创建中间件可以使用 CLI，也可以直接写文件：

```ts
import {
  Injectable,
  NestMiddleware,
} from '@nestjs/common';
import type {
  NodeRequest,
  NodeResponse,
} from '@nestjs/platform-node';
import { randomUUID } from 'node:crypto';

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(
    request: NodeRequest,
    response: NodeResponse,
    next: () => void,
  ): void {
    const incoming = request.headers['x-request-id'];
    const requestId =
      typeof incoming === 'string' && incoming.length > 0
        ? incoming
        : randomUUID();

    response.setHeader('x-request-id', requestId);
    console.log('before', request.method, request.url, requestId);

    next();

    console.log('after', request.method, request.url, requestId);
  }
}
```

这段代码在进入路由前生成或复用请求编号，并把它写进响应头。
`next()` 表示把请求交给下一个中间件，或者交给后面的路由处理。
`next()` 前的日志是请求进入时，后面的日志是后续处理完成返回时。

因为当前项目使用的是 `NodeAdapter`，这里可以显式导入 Node 平台的请求、响应类型。
如果没有明确平台类型，也可以按教程用 Express 的类型，但要注意项目实际使用的适配器。

不要在中间件里依赖 Express 独有的方法，否则切换到其他适配器时会失效。

## 在模块里登记中间件

中间件需要在模块的 `configure()` 中登记：

```ts
import {
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
} from '@nestjs/common';
import { RequestIdMiddleware } from './common/request-id.middleware.js';
import { RoomsModule } from './modules/rooms/rooms.module.js';

@Module({
  imports: [RoomsModule],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(RequestIdMiddleware)
      .forRoutes({
        path: 'rooms*',
        method: RequestMethod.ALL,
      });
  }
}
```

`AppModule` 实现 `NestModule` 接口，`configure()` 接收 `MiddlewareConsumer`。
`apply()` 决定使用哪个中间件，`forRoutes()` 决定应用范围。
这里只给 `rooms*` 路由加入请求编号。

![创建 Middleware 并实现 NestMiddleware](../../assets/nest-ref/f7958c3b93fb.png)

*图 1：属性 `use()` 是中间件执行入口。*

![在 AppModule 的 configure 中应用中间件](../../assets/nest-ref/345da918a8ef.png)

*图 2：模块通过 `MiddlewareConsumer` 声明中间件和匹配路由。*

还可以按请求方法细分：

```ts
consumer
  .apply(RequestIdMiddleware)
  .forRoutes({ path: 'rooms*', method: RequestMethod.GET });
```

只对 `GET` 请求生效，`POST` 创建会议室不会经过这个中间件。
如果希望全局使用，可以写 `forRoutes('*')`。

也可以在 `main.ts` 里用 `app.use(...)`，但这种方式直接操作底层 HTTP 实例，不能使用 Nest 的依赖注入，也不方便按路由配置。

## 类中间件和函数中间件的区别

中间件有两种写法。
函数形式和 Express 的 middleware 基本一致：

```ts
app.use((request, response, next) => {
  console.log(request.url);
  next();
});
```

函数形式不需要注入依赖，适合非常简单的全局处理。
类形式通过 `@Injectable()` 交给 Nest 管理，可以在构造器里注入其他 Provider：

```ts
@Injectable()
export class AuditMiddleware implements NestMiddleware {
  constructor(private readonly audit: AuditService) {}

  use(request: NodeRequest, _response: NodeResponse, next: () => void) {
    this.audit.record(request.url);
    next();
  }
}
```

如果不需要注入依赖，函数形式更短。
如果需要读取配置、写入审计服务、使用数据库连接，就应当使用类形式。

这也是 Nest 把中间件写成 class 的原因：它要把中间件放进 IoC 容器。

## 中间件和 Guard、Interceptor 的边界

中间件适合处理与具体业务无关的通用逻辑。
例如请求编号、响应头、日志、CORS。
它离 HTTP 最近，可以拿到原始请求和响应，也可以提前结束请求。
但中间件看不到最终调用的 Controller 和 handler，因此拿不到路由上的 metadata。

Guard 处理权限。
它知道当前用户能否访问目标路由，返回 `false` 时 Nest 会返回 403。
中间件不能替代 Guard，因为中间件执行时还没有解析到目标 handler，也没有读取权限声明。

Interceptor 处理 handler 前后的逻辑。
它能通过 `ExecutionContext` 拿到 Controller 和 handler，能读取 metadata，也能使用 RxJS 操作符。
所以“某个路由执行了多久”“给某个业务响应统一包一层 data”应该放在 Interceptor。

![Middleware、Guard、Pipe、Interceptor 的执行顺序](../../assets/nest-ref/f48d6254882a.png)

*图 3：Middleware 在路由匹配前执行，Guard、Pipe 和 Interceptor 随后依次进入。*

## 中间件挂起请求的排查

最常见的问题是中间件忘记调用 `next()`：

```ts
@Injectable()
export class BrokenMiddleware implements NestMiddleware {
  use(_request: NodeRequest, _response: NodeResponse, next: () => void) {
    console.log('request received');
  }
}
```

请求会停在这里，不会进入 Guard、Controller，也不会自动返回。
客户端一直等待，最后超时。

排查时看是否有 `before` 日志但没有 `after` 日志，再检查代码里有没有漏掉 `next()`。
恢复方法是在处理结束后调用 `next()`，或者在确实要提前结束时写出完整响应。

另一个问题是中间件注册在错误的模块。
`configure()` 中声明的路由必须和实际 Controller 的路径匹配。
如果路径写成 `rooms/*`，而实际路由是 `/rooms`，中间件可能不会执行。

排查时先看启动日志中的路由，再临时加一条最简单的日志，确认请求是否经过中间件。

中间件只是请求管线的最外层。
下一章看 Guard 如何在参数校验之前判断身份和权限，以及如何把处理结果分成 401 和 403。
