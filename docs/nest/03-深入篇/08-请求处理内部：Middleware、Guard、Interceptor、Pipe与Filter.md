# 请求处理内部：Middleware、Guard、Interceptor、Pipe 与 Filter

向 `POST /api/rooms` 发一个带管理员令牌的请求，接口返回 `201` 和包装后的会议室数据。

同一个请求去掉令牌，返回 `401`；换成普通用户，返回 `403`；字段少一个，返回 `400`。

四种结果来自请求管线上的不同层，每一层只负责一件事。

Middleware 改请求和响应，Guard 决定能不能继续，Interceptor 在方法前后各拿一次机会，Pipe 校验参数，Filter 统一失败响应。

这一章按一条请求真实经过的顺序，把五类组件放回它们的位置。

![一次 POST /api/rooms 请求经过中间件、守卫、拦截器、管道、控制器、服务与过滤器](../assets/0508-1-request-pipeline-order.svg)

*图 1：正常请求依次经过处理层从中下返回，任何一层抛出的异常都转到右下角的异常过滤器。*

## 先看整个顺序

Nest 官方文档把请求处理顺序列为固定流程。

第一层是中间件，它在路由匹配前后都可以运行，能访问原始的请求和响应对象。

第二层是守卫，它决定当前请求有没有资格进入路由方法。

第三层是拦截器，在 `next.handle()` 之前执行进入逻辑，在 Observable 发出值之后执行返回逻辑。

第四层是管道，把参数转换成控制器方法想要的类型，并在转换失败时抛出异常。

最后是控制器方法本身，它调用 Service 完成业务，再把结果交给拦截器和适配器写成响应。

异常发生时，异常过滤器负责把异常转成 HTTP 响应。

![不同处理层失败后请求停在不同的位置，最终都进入异常过滤器](../assets/0508-2-failure-exits.svg)

*图 2：守卫拒绝不会进入管道，管道拒绝不会进入服务，它们的异常都由异常过滤器统一格式化。*

## Middleware 在请求进入路由前运行

中间件是普通的函数或实现 `NestMiddleware` 的类，签名接近 Express 的 `(req, res, next)`。

项目用全局中间件给每个请求写请求编号。

```ts
export const requestIdMiddleware = (
  request: NodeRequest,
  response: NodeResponse,
  next: () => void,
): void => {
  const incoming = request.get('x-request-id');
  const requestId =
    incoming && incoming.length <= 128 ? incoming : randomUUID();

  (request as RequestWithId).id = requestId;
  response.setHeader('x-request-id', requestId);
  next();
};
```

这段代码在 `request` 上写入 `id`，并把同一个值放进响应头。

`next()` 告诉适配器继续处理，没有调用 `next()` 请求就会停在这里。

中间件拿不到 `ExecutionContext`，也不知道最终命中哪个控制器方法。

它适合做所有请求都要做的通用处理，例如请求编号、访问日志开始时间、基础安全头。

中间件里抛出的异常不会进入 Nest 的异常过滤器，它由底层适配器处理。

需要 `{ statusCode, message, error, code, requestId }` 格式的错误响应时，不要依赖全局过滤器捕获中间件异常。

## Guard 决定请求能否继续

守卫实现 `CanActivate` 接口，`canActivate` 返回布尔值或 Promise、Observable。

它拿到的是 `ExecutionContext`，可以通过 `switchToHttp().getRequest()` 读取当前请求。

项目里新建会议室的路由写了 `@Can(RoomPolicy, 'manage')`。

```ts
@Policy()
export class RoomPolicy {
  manage(user: AuthUser | null): boolean {
    return user?.role === Role.ADMIN;
  }
}
```

上面的策略只判断当前用户是不是管理员。

认证守卫先验证访问令牌，并把用户信息放进请求对象。

授权守卫再调用 `RoomPolicy.manage`，返回 `false` 时抛出 `ForbiddenException`。

带 `@Public()` 的列表和详情接口会跳过认证守卫，所以未登录也能浏览会议室。

守卫在管道之前执行，权限不够的请求不会进入校验，也不会进入控制器。

守卫返回 `false` 时 Nest 自动抛出 `ForbiddenException`，响应状态码是 `403`。

守卫抛出 `UnauthorizedException` 时响应状态码是 `401`，两者在排查时要分清。

守卫只适合“能不能做这件事”的判断，已经进入方法之后的数据检查放进管道或 Service。

## Interceptor 在方法前后各拿一次机会

拦截器实现 `NestInterceptor`，`intercept` 收到 `ExecutionContext` 和 `CallHandler`。

`next.handle()` 返回一个 Observable，它代表控制器方法执行后的结果流。

`next.handle()` 之前的代码是前置逻辑，对返回的 Observable 调用 `pipe` 是后置逻辑。

项目的 `ResponseInterceptor` 负责统一成功响应。

```ts
@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(
      map((payload: unknown) => {
        if (payload instanceof StreamableFile) {
          return payload;
        }
        return { data: payload };
      }),
    );
  }
}
```

这段代码拿到控制器返回的 `payload`，普通数据包成 `{ data }`，文件流原样放行。

`map` 只在方法成功返回值时运行，方法抛异常时 Observable 进入错误通道，直接交给异常过滤器。

所以不要指望拦截器的 `map` 去改写错误响应，错误响应归过滤器。

拦截器可以包住整个方法执行过程，适合做耗时统计、缓存读取、统一响应格式。

多个拦截器会形成嵌套结构，先进入的外层拦截器最后拿到结果。

## Pipe 把参数变成可信输入

管道实现 `PipeTransform`，`transform(value, metadata)` 返回转换后的值或抛出异常。

项目的控制器在参数装饰器上挂 Zod Schema。

```ts
@Post()
create(@Body({ schema: createRoomSchema }) dto: CreateRoomInput) {
  return this.roomsService.create(dto);
}
```

`main.ts` 里注册了全局 `StandardSchemaValidationPipe`，它读取 `createRoomSchema` 校验请求体。

校验通过时，控制器收到的是转换后的 `dto`；校验失败时抛出 `BadRequestException`，状态码为 `400`。

管道只处理当前参数，比守卫更靠近方法，比控制器更早发现输入问题。

守卫通过之后管道失败，业务 Service 不会被调用，数据库不会写入任何数据。

除了全局管道，参数级的 `@Param('id', { schema: z.uuid() })` 只影响单个参数。

管道里不要做数据库查询，它属于参数转换层，做了会让非业务参数也承担副作用。

## Filter 统一失败响应

异常过滤器实现 `ExceptionFilter`，用 `@Catch()` 声明捕获范围。

项目的 `AllExceptionsFilter` 通过 `APP_FILTER` 全局注册。

```ts
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<NodeResponse>();
    const request = context.getRequest<RequestWithId>();
    const status = exception instanceof HttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;

    if (response.headersSent) {
      return;
    }
    response.status(status).json({
      statusCode: status,
      message: status >= 500 ? 'Internal Server Error' : String(exception),
      error: STATUS_CODES[status] ?? 'Error',
      code: status >= 500 ? 'INTERNAL_ERROR' : `HTTP_${status}`,
      requestId: request.id ?? 'unknown',
    });
  }
}
```

上面这段代码是对真实过滤器的精简版本，保留了状态码判断、响应已发送检查和响应体字段。

真实过滤器还会解析 `HttpException.getResponse()` 里的 `message`、`error` 和自定义 `code`。

状态码大于等于 `500` 时，它在服务端记录完整堆栈，给客户端的消息只保留通用文本。

错误响应里保留 `requestId`，前端报错时可以把编号发回来对应服务端日志。

过滤器只生成响应，不负责回滚事务、释放连接或撤销已经完成的操作。

这些清理工作要在 Service 的事务、Provider 生命周期或异常抛出之前安排。

## ExecutionContext 与 ArgumentsHost 的分工

守卫和拦截器用 `ExecutionContext`，异常过滤器用 `ArgumentsHost`。

`ExecutionContext` 继承自 `ArgumentsHost`，额外提供 `getHandler()` 和 `getClass()`。

`host.switchToHttp()` 返回 HTTP 专用的对象，里面有 `getRequest()` 和 `getResponse()`。

HTTP 请求使用这套写法，WebSocket 和 RPC 需要选择对应的上下文切换方法。

`context.getHandler()` 返回当前路由方法函数，反射读元数据时用它当宿主。

`context.getClass()` 返回当前控制器构造函数，读取类级别的元数据时用它。

组件应该尽量只依赖 `ExecutionContext` 和普通参数，避免直接依赖某个适配器库的类型。

这样同一个守卫或管道可以在 HTTP 控制器与 WebSocket 网关之间复用。

## 常见失败与恢复

新建会议室返回 `401`，先检查请求头有没有 `Authorization: Bearer <token>`。

换成管理员登录拿到的令牌，再发一次请求，状态码应变成 `201`。

普通用户拿到 `403` 属于授权拒绝，检查当前账号的 `role` 是不是 `ADMIN`。

自定义守卫出现意外的 `403`，检查 `canActivate` 每条分支是不是都写了 `return`。

函数末尾没有返回值时得到 `undefined`，`undefined` 在布尔判断里为假，请求会被拒绝。

校验失败返回 `400` 时，检查请求体字段和 Schema 是否对应，以及全局管道有没有注册。

响应体不是统一格式时，先看 `AllExceptionsFilter` 有没有通过 `APP_FILTER` 或 `useGlobalFilters` 注册。

如果过滤器里抛出二次异常，服务端日志会出现 `headersSent` 相关提示，检查 `response.headersSent` 判断是否提前返回。

## 用洋葱模型理解 Interceptor 的先后顺序

Interceptor 调用 `next.handle()` 时会拿到一个表示后续处理的 Observable，订阅它之前只是配置阶段。

```ts
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { tap } from 'rxjs';

@Injectable()
export class TraceInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    console.log('before', context.getHandler().name);
    return next.handle().pipe(
      tap({
        next: () => console.log('after', context.getHandler().name),
        error: (error) => console.log('error', error.message),
      }),
    );
  }
}
```

这段拦截器先打印 `before`，Controller 和 Service 执行完后，再打印 `after` 或 `error`。

它不会改变处理结果，只负责记录，`tap` 返回的 Observable 仍然把原始值传给下游。

如果写成 `return next.handle().pipe(tap(...), map(() => undefined))`，客户端就收不到原本的数据。

异常路径也会经过 `error` 回调，所以记录耗时时要同时处理成功和失败两种情况。

常见错误是没有返回 Observable，导致 Nest 无法继续处理请求，接口会一直挂起直到超时。

排查这类问题先看请求是否进入 Controller，再看拦截器是否 `return next.handle()`，以及是否订阅了结果。

## 本章小结

一条请求按 Middleware、Guard、Interceptor、Pipe、Controller、Interceptor、Filter 的顺序经过处理。

守卫决定能不能进入，管道决定参数是否可信，拦截器包住方法执行，过滤器负责最终的失败响应。

每一层只做自己那一步，错误在哪一层停下，后面的层就不会执行。

下一篇看 Provider 的作用域，理解为什么有些组件每个请求都会重新创建，以及它们在什么时候释放。

## 参考链接

- [NestJS: Middleware](https://docs.nestjs.com/middleware)
- [NestJS: Guards](https://docs.nestjs.com/guards)
- [NestJS: Interceptors](https://docs.nestjs.com/interceptors)
- [NestJS: Pipes](https://docs.nestjs.com/pipes)
- [NestJS: Exception filters](https://docs.nestjs.com/exception-filters)
