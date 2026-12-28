# 完整追踪：从装饰器到一次 Controller 调用

前面十三篇把类型擦除、装饰器、元数据、依赖容器、启动扫描、请求管线和作用域分别拆开看过。

现在把镜头拉远，跟着一条真实请求走完全程。

请求是管理员用 `POST /api/rooms` 新建会议室，成功时返回 `201`，请求体缺字段时返回 `400`。

观察重点有两个：启动阶段写下的元数据在哪一层被读取，出错时请求停在哪一步。

![从装饰器登记到 POST /api/rooms 被 Controller 调用的完整路径](../assets/0514-1-decorator-to-controller.svg)

*图 1：上半部分是模块导入与启动扫描，下半部分是请求到达后的执行链，橙色虚线表示启动时准备的信息被哪一层读取。*

## 启动时：装饰器把信息写进元数据

`RoomsController` 的 `create` 方法带着四层装饰器。

```ts
@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Can(RoomPolicy, 'manage')
  @ApiBearerAuth('access-token')
  @Post()
  @ApiOperation({ summary: '新建会议室（ADMIN）' })
  create(@Body({ schema: createRoomSchema }) dto: CreateRoomInput) {
    return this.roomsService.create(dto);
  }
}
```

这段代码在模块导入时执行所有装饰器，写下四组信息。

`@Controller('rooms')` 把路径前缀写到 `RoomsController` 构造函数上。

`@Post()`、`@Can(RoomPolicy, 'manage')` 和 `@ApiOperation(...)` 把请求方法、授权策略和文档描述写到 `create` 方法函数上。

`@Body({ schema: createRoomSchema })` 把“第 0 个参数从请求体取值并按这个 Schema 校验”写进方法的参数元数据。

构造器参数 `roomsService: RoomsService` 让编译器生成 `design:paramtypes: [RoomsService]`，容器据此注入实例。

`RoomsService` 内部通过 `@Inject(PRISMA)` 拿到数据库客户端，这一步在启动时完成。

`AppModule` 里还有两个全局组件。

`APP_INTERCEPTOR` 把 `ResponseInterceptor` 登记为所有路由的后置包装器。

`APP_FILTER` 把 `AllExceptionsFilter` 登记为所有路由的异常出口。

`NestFactory.create` 扫描这些类，把路由信息送进路由表，把 Provider 送进容器并完成实例化。

`app.listen` 触发 `registerRouter`，把路由表交给 `NodeAdapter`，启动阶段到此结束。

从这一刻起，装饰器不会再次运行，按请求工作的是它们留下的元数据。

## 请求到达：沿处理层读取元数据

客户端发出 `POST /api/rooms`，请求头带 `Authorization: Bearer <access-token>`，请求体是合法 JSON。

`NodeAdapter` 收到请求并交给 Nest，后面的步骤按固定顺序执行。

第一步是中间件，`helmet` 写入安全响应头，`requestIdMiddleware` 生成或复用请求编号。

编号写进 `request.id`，也写进响应头 `x-request-id`，后面所有日志和错误响应都用它。

第二步是路由匹配，路由器按 `POST /api/rooms` 找到 `RoomsController.create` 这个处理函数。

第三步是守卫，全局守卫按顺序检查限流、认证和授权。

认证守卫验证访问令牌并得到当前用户，授权守卫读 `create` 方法上的 `@Can(RoomPolicy, 'manage')`，调用策略判断角色。

角色不是管理员时，守卫抛出 `ForbiddenException`，请求停在这里，后面的管道和控制器都不执行。

第四步是拦截器前置，`ResponseInterceptor` 调用 `next.handle()`，拿到控制器方法的结果流。

第五步是管道，`StandardSchemaValidationPipe` 读取第 0 个参数上的 `createRoomSchema`。

请求体字段齐全且格式正确时，管道返回转换后的 `dto`，参数校验通过。

第六步是控制器，`create(dto)` 调用 `roomsService.create(dto)`，Service 通过数据库客户端写入一行并返回新会议室。

第七步是拦截器后置，`map` 把返回对象包成 `{ data: room }`，文件流则原样放行。

最后 `NodeAdapter` 把包装后的对象写成 `201 Created` 响应，并带上之前写好的 `x-request-id` 响应头。

这条成功路径上，每一层都只使用启动时已经准备好的元数据或实例。

## 失败请求：在哪一层停下

把请求体改成缺少 `capacity` 和 `location` 的 `{"name":"A"}`，其他条件不变。

中间件、路由匹配、守卫、拦截器前置照常执行，请求到达管道。

`StandardSchemaValidationPipe` 按 `createRoomSchema` 校验失败，抛出 `BadRequestException`。

管道之后的控制器和 Service 不会执行，数据库没有任何写入。

异常离开管道后进入 `AllExceptionsFilter`，过滤器从 `HttpException` 取得状态码 `400` 和字段级消息。

响应体是统一错误结构：`statusCode`、`message`、`error`、`code` 和 `requestId`。

`requestId` 与响应头里的 `x-request-id` 相同，客户端反馈问题时可以直接提供这个值。

如果换成一个普通用户的令牌，请求会在授权守卫处停下，响应 `403`，同样带着 `requestId`。

如果没有令牌或者令牌已过期，认证守卫返回 `401`，请求更早停下。

三种失败的对比可以放在一张表里。

| 停止位置 | 触发条件 | 状态码 | Service 是否执行 |
| --- | --- | --- | --- |
| 认证守卫 | 没有令牌或令牌失效 | `401` | 否 |
| 授权守卫 | 已登录但不是管理员 | `403` | 否 |
| 校验管道 | 请求体缺字段或类型不对 | `400` | 否 |
| Service | 数据库写入失败 | `500` | 执行到抛异常处 |

最后一行的回滚和重试要看事务边界，异常过滤器只负责生成响应，不负责撤销已经提交的操作。

## 用 requestId 把日志读成一条线

本地复现时保存响应头里的 `x-request-id`。

服务端日志按同一个 `requestId` 过滤，就能把入口访问日志、业务 Service 日志和异常堆栈串起来。

![一条失败请求和一条成功请求在 requestId 关联下的路径对比](../assets/0514-2-request-id-trace.svg)

*图 2：两条请求都从中间件拿到编号，失败请求停在管道并由过滤器写错误体，成功请求经过 Service 后由拦截器包装返回。*

项目里 Service 如果只是普通 `Logger`，日志不会自动带上 `requestId`。

需要自动关联时，把 `requestId` 放进 `AsyncLocalStorage` 并提供读取方法，或者在调用时显式传参。

日志中不要记录 `Authorization`、完整请求体和重置密码令牌。

异常日志记录完整堆栈，返回给客户端的 `500` 响应只保留通用消息，避免泄露内部细节。

## 常见失败与恢复

请求返回 `400` 时先读 `message` 数组，里面会指出字段名和失败原因。

按提示补齐字段后重发，确认状态码变成 `201`，不要用关闭校验管道来绕过问题。

请求返回 `401` 时检查 `Authorization` 头的格式和令牌是否过期，重新登录或刷新令牌后再试。

请求返回 `403` 时检查当前用户角色是不是 `ADMIN`，这是权限判断，换令牌比改接口更合适。

响应里没有 `requestId` 或结构与文档不一致，检查 `AllExceptionsFilter` 有没有通过 `APP_FILTER` 全局注册。

响应成功但返回值形状变了，检查 `ResponseInterceptor` 是否把对象包了一层 `{ data }`，前端按约定读取 `data` 字段。

## 用 requestId 串起一次失败请求的三层日志

先写一个请求编号拦截器，在进入 Controller 前把编号放进响应头，同时写入请求对象。

```ts
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';
import { tap } from 'rxjs';

@Injectable()
export class RequestIdInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const http = context.switchToHttp();
    const request = http.getRequest<NodeRequest & { requestId?: string }>();
    const response = http.getResponse<NodeResponse>();
    const requestId = randomUUID();
    request.requestId = requestId;
    response.setHeader('x-request-id', requestId);

    return next.handle().pipe(
      tap({
        next: () => console.log(requestId, 'success'),
        error: (error) => console.error(requestId, error.message),
      }),
    );
  }
}
```

这段拦截器会为每个请求生成编号，响应头里可以拿到同一个编号，排查时把前端反馈的编号复制到日志里搜索即可。

异常过滤器也应该读取 `request.requestId` 并放进统一错误响应，这样客户端拿到的错误体和日志才能对应。

如果响应头里有编号但日志里没有，说明异常发生在拦截器注册之前，检查中间件或全局前置逻辑。

追踪顺序时不要只看最终错误体，还要对照启动日志里的路由表、守卫是否放行、管道是否改写参数，才能定位是哪一层改变了请求。

## 本章小结

初始化按模块扫描、实例化、登记路由表的顺序完成，请求按中间件、守卫、拦截器、管道、控制器、拦截器、适配器的顺序执行。

装饰器只在类定义时写一次元数据，运行时各层读取元数据完成路由匹配、授权、参数校验和响应包装。

请求在某一层失败时，后面的层不再执行，异常统一交给过滤器生成带 `requestId` 的错误响应。

到这里，深入篇从类型擦除一路走到了完整调用路径。

下一篇进入实战篇，把内存版会议室 API 接到 PostgreSQL，用 Prisma 保存数据，再处理事务、并发、队列、文件和部署。

## 参考链接

- [NestJS: Request lifecycle](https://docs.nestjs.com/faq/request-lifecycle)
- [NestJS: Guards](https://docs.nestjs.com/guards)
- [NestJS: Pipes](https://docs.nestjs.com/pipes)
- [NestJS: Exception filters](https://docs.nestjs.com/exception-filters)
- [NestJS: Interceptors](https://docs.nestjs.com/interceptors)
