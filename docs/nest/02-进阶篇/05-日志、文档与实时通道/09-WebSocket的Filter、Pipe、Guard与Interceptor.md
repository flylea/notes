# WebSocket 的 Filter、Pipe、Guard 与 Interceptor

上一章的房间加入在正常消息下已经可用，但故意发一个不合法的 `roomId`，客户端收到的 `exception` 事件里只有一句 `Internal server error`。
发一个格式正确但不存在的 UUID，结果也一样，看不出是参数错了还是会议室不存在。

问题出在 WebSocket 消息走的处理管线与 HTTP 不同：HTTP 的全局异常过滤器不会自动接管 WebSocket 异常。
这一章在已有 Gateway 上补齐异常转换、消息级认证授权、限流边界、确认回调和日志拦截器。

![WebSocket 消息依次经过 Guard、Pipe、Interceptor 与 Gateway 处理器](../../assets/0349-1-ws-pipeline.svg)

*图 1：一条消息依次经过 Guard、Pipe、Interceptor 和处理器；全局 Guard 与 Pipe 会作用到 WebSocket，全局 `APP_FILTER` 不会。*

## 为什么 WebSocket 里看不到 HTTP 错误信息

Nest 的 `WsContextCreator` 会为每条消息执行守卫、管道和拦截器，这和 HTTP 路由使用的是同一套全局增强器。
所以项目在 `main.ts` 里注册的 `StandardSchemaValidationPipe` 会对 `@MessageBody({ schema })` 生效，`AuthenticationGuard` 也会在每条消息上重新认证。

但 WebSocket 的 `ExceptionFiltersContext.getGlobalMetadata()` 返回空数组，`AppModule` 里通过 `APP_FILTER` 注册的 `AllExceptionsFilter` 不会处理 Socket.IO 消息。
异常最终落到 `WsExceptionsHandler` 继承的 `BaseWsExceptionFilter`，它只认识 `WsException`；管道抛出的 `BadRequestException` 和 `RoomsService` 抛出的 `NotFoundException` 都被当成未知异常，统一回一句 `Internal server error`。

解决办法是在 Gateway 上挂一个 WebSocket 自己的异常过滤器，把 `HttpException` 的响应体转换成 `WsException` 可以携带的结构。

新建 `src/realtime/ws-exception.filter.ts`，继承 `BaseWsExceptionFilter` 并覆盖 `handleError()`。

```ts
import { Catch, HttpException, Injectable } from '@nestjs/common';
import { BaseWsExceptionFilter, WsException } from '@nestjs/websockets';

@Catch()
@Injectable()
export class WsExceptionFilter extends BaseWsExceptionFilter {
  constructor() {
    super({ includeCause: false });
  }

  override handleError<TClient extends { emit?: Function; send?: Function }>(
    client: TClient,
    exception: unknown,
    cause: { pattern: string; data: unknown } | undefined,
  ): void {
    if (exception instanceof HttpException) {
      const response = exception.getResponse();
      const details =
        typeof response === 'string'
          ? { message: response }
          : (response as Record<string, unknown>);

      super.handleError(
        client,
        new WsException({
          status: 'error',
          ...details,
          statusCode: exception.getStatus(),
        }),
        cause,
      );
      return;
    }

    super.handleError(client, exception, cause);
  }
}
```

`BadRequestException` 的 `getResponse()` 里有 `message` 和 `error`，`NotFoundException` 也一样。
过滤器把它们连状态码一起转成 `{ status: 'error', message, statusCode }`。

`includeCause: false` 关掉了 `BaseWsExceptionFilter` 默认附加的 `cause` 字段。
`cause` 会把客户端发来的原始 `data` 再回显一遍，客户端不需要靠它才能知道哪里错了，敏感载荷也不该被原样送回。

过滤器只处理 `HttpException`，已经抛出的 `WsException` 仍按原有逻辑处理。
业务代码在 WebSocket 场景里可以继续抛带业务字段的 `WsException`。

这里没有把 `RoomsService` 改成抛 `WsException`，因为同一个 Service 还要给 HTTP 接口使用。
让 HTTP 服务继续抛 `NotFoundException`，在 Gateway 这一层用过滤器转换成 WebSocket 错误，业务层就不用知道调用方是浏览器、HTTP 客户端还是 WebSocket。

这是分层的边界：传输格式的差异留在传输层处理，资源不存在这件事只交一次给业务层判断。

把过滤器挂到 Gateway 类上，类里的所有消息处理器都会经过它。

```ts
@UseFilters(WsExceptionFilter)
@WebSocketGateway()
@Can(AccountPolicy, 'authenticated')
export class MeetingGateway {
  // 其余代码与上一章一致
}
```

客户端发送 `{ "roomId": "not-a-uuid" }`，`exception` 事件里的 `message` 会变成类似 `roomId: Invalid UUID` 的校验信息，`statusCode` 是 400。
发送一个格式正确但不存在的 UUID，`statusCode` 会是 404，`message` 是 `会议室不存在`。

确认过滤器真的在起作用，可以临时去掉类上的 `@UseFilters()` 再发一次同样的消息，对比两次 `exception` 事件的 `message` 和 `statusCode`。

## Guard、Pipe 和 @Can 的顺序

一条消息进入 Gateway 处理器前，顺序是全局守卫、控制器和处理器上的守卫、参数管道、拦截器、处理器。
项目里 `AuthenticationGuard` 和 `AuthorizationGuard` 都是全局守卫，`@Can(AccountPolicy, 'authenticated')` 写在 Gateway 类上，在每条消息到达处理器之前执行。

`AuthenticationGuard` 会在每条消息上重新读取凭证并查找用户，所以令牌过期或用户记录被删除，下一条消息就会失败；它不会因为连接建立时成功过一次就永久放行。

`@Can()` 还可以带 `args` 解析器，在守卫阶段从 `ExecutionContext` 读取参数。
解析器在管道之前运行，拿到的 `roomId` 是客户端发来的原始值，不是 Zod 校验后的字符串。

假设以后为会议室增加一个 `view` 策略，写成 `@Can(RoomPolicy, 'view', (context) => [context.switchToWs().getData<{ roomId?: unknown }>()?.roomId])`，策略参数就必须按 `unknown` 防御，不能假设它一定是 UUID。
更稳妥的做法是让 `@Can()` 只回答“当前用户有没有这个动作的资格”，把“这个会议室是否存在、是否允许订阅”留到管道校验之后的 Service 调用里。

项目现有的 `RoomPolicy` 只有 `manage`，所以这里的 `joinRoom()` 用 `@Can(AccountPolicy, 'authenticated')` 检查登录，再在处理器里调用 `RoomsService.findById(payload.roomId)`。
顺序上已经是 Guard 检查身份、Pipe 校验载荷、处理器查资源，资源不存在时由刚才的过滤器转换成 404。

如果把 `RoomsService.findById()` 移到 `@Can()` 的解析器里，错误会发生在管道之前，Zod 还没校验的字符串会直接进数据库查询，还会让本应返回 400 的请求先得到 403 或 404。

### 全局 ThrottlerGuard 对 WebSocket 的影响

项目的 `AppModule` 还注册了全局 `ThrottlerGuard`，它同样会拦截 WebSocket 消息。
`ThrottlerGuard` 内部通过 `context.switchToHttp()` 取请求和响应。
到了 WebSocket 上下文，这两个位置变成了 Socket.IO 连接和消息载荷。

它拿不到 HTTP 请求上的 `req.ip`，同一个处理器下所有调用者会共用 `undefined` 作为追踪键。
`setResponseHeader()` 又把消息载荷当成响应对象，载荷是 `null` 或 `undefined` 时，读取 `.header` 会直接抛错。

这意味着某个客户端连续调用 `room:join`，其他用户的 `room:join` 也会一起被限流。
它不会消耗 HTTP 路由的额度，因为限流键除了追踪键，还带着 Gateway 类和处理器名。

如果 WebSocket 不需要沿用 HTTP 的按 IP 限流，在 `ThrottlerModule.forRootAsync()` 的配置里按上下文跳过 WebSocket。

```ts
ThrottlerModule.forRootAsync({
  inject: [ConfigService],
  useFactory: (config: ConfigService) => [
    {
      ttl: config.get<number>('throttle.ttl') ?? 60_000,
      limit: config.get<number>('throttle.limit') ?? 100,
      skipIf: (context) => context.getType() === 'ws',
    },
  ],
}),
```

`skipIf` 收到的是当前 `ExecutionContext`，返回 `true` 表示这次不执行限流。
如果 WebSocket 也需要限流，单独写一个能读取 `context.switchToWs().getClient()` 的守卫，按用户 ID 或连接 ID 计数，不要直接复用只认识 HTTP 请求和响应的 `ThrottlerGuard`。

这是接入 WebSocket 时最容易忽略的一类问题：某个增强器在 HTTP 上运行正常，不代表它在 `ws` 上下文里也能按原意工作。

## 返回值、确认回调和异常事件

`@SubscribeMessage()` 处理器有三种把结果送回给客户端的方式，选错一种，客户端就会一直等不到回调。
默认情况下，处理器返回非 `null` 的值，Socket.IO Adapter 会把它作为确认结果发送给客户端的回调；`false` 和 `0` 也算有效返回值。
只有返回 `undefined` 或 `null` 时，框架不会调用确认回调。

如果返回的是带 `event` 和 `data` 字段的对象，Adapter 会把它当作一条新的服务端事件发出去，而不是当作确认结果。

![返回值、手动确认、异常事件三条出口](../../assets/0509-1-ws-ack-error.svg)

*图 2：返回非 `null` 值会自动确认；使用 `@Ack()` 改为手动调用回调；抛出异常由过滤器转成 `exception` 事件。*

需要等业务写入完成后再确认，或者想在多个步骤之间控制确认时机时，使用 `@Ack()` 参数装饰器。
`@Ack()` 会告诉框架这个处理器要自己调用确认回调，框架不再根据返回值自动发送。
手动确认必须且只能调用一次。
提前 `return` 而忘了 `ack()`，客户端会一直等到超时；在多个分支里重复调用，后一次不会补发，但代码也不应该依赖这种未定义行为。

确认回调不是事务的一部分，数据库写入成功和 ack 送达客户端之间可能断网；客户端超时重试同一个操作时，写接口仍然要靠唯一约束、幂等键或“只有待审批才能通过”的状态条件防止重复执行。

异常事件和确认回调是两条不同的通道。
处理器抛出的 `WsException` 或 `HttpException` 经 `WsExceptionFilter` 处理后，会以 `exception` 事件发给客户端；确认回调不会被调用，所以客户端不要只写 `emit` 的回调函数而漏掉 `socket.on('exception', ...)`。

如果连接在 `handleConnection()` 阶段就被断开，客户端收到的是 `disconnect`，不是 `exception`，这两种失败同样需要分开处理。

## 给消息加日志拦截器

消息级日志可以放在拦截器里，记录事件名、连接 ID、用户 ID 和耗时，同时不改变处理器返回值。

新建 `src/realtime/ws-logging.interceptor.ts`，使用 `context.switchToWs().getPattern()` 和 `getClient()` 读取上下文。

```ts
import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  Logger,
  type NestInterceptor,
} from '@nestjs/common';
import { tap, type Observable } from 'rxjs';
import type { Socket } from 'socket.io';

@Injectable()
export class WsLoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(WsLoggingInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const ws = context.switchToWs();
    const client = ws.getClient<Socket>();
    const pattern = ws.getPattern();
    const startedAt = Date.now();

    return next.handle().pipe(
      tap({
        next: () => {
          this.logger.log(`${pattern} client=${client.id} ${Date.now() - startedAt}ms`);
        },
        error: (error: unknown) => {
          const reason = error instanceof Error ? error.message : String(error);
          this.logger.warn(`${pattern} client=${client.id} 失败：${reason}`);
        },
      }),
    );
  }
}
```

`tap` 只观察而不改写数据流，成功时记录耗时，失败时记录原因，异常仍会继续交给异常过滤器。
不要在日志里打印整个 `payload` 或 `client.handshake.auth`，令牌和用户输入的载荷都不应该落到日志里。

把 `@UseInterceptors(WsLoggingInterceptor)` 加到 Gateway 类上，所有消息处理器都会记录一条日志。
如果处理器返回的是 Observable，拦截器会包在 Observable 外层；如果处理器是异步函数，`next.handle()` 会把它转成 Observable 再进入 `tap`。

加上日志后可以确认一件事：Guard 拒绝、Pipe 校验失败和处理器抛错都会进入同一个 `WsExceptionsHandler`，但只有通过前置守卫的消息才会进入拦截器，因此日志里看不到 401 或 403 的拒绝请求。

需要审计拒绝原因时，在 `AuthenticationGuard` 或授权策略的事件里记录，不要期望消息拦截器兜底。

## 常见失败与恢复

`exception` 事件里的 `message` 还是 `Internal server error`。
先检查 `@UseFilters(WsExceptionFilter)` 有没有挂在 Gateway 类上，再确认抛出的异常确实是 `HttpException` 或 `WsException`。

如果过滤器已经挂上但业务字段还是丢了，检查自定义异常是不是继承了 `Error` 而没有走 `WsException`。
`BaseWsExceptionFilter` 不会把任意 `Error` 的字段发给客户端。

客户端收到 400 但不知道哪个字段错，把 `exception` 事件完整打印出来。
看看 `message` 是字符串还是字符串数组，Zod 与 `StandardSchemaValidationPipe` 会把字段路径放在错误信息前面。

如果客户端发的是字符串而不是对象，先看 Zod Schema 是否期望对象，再确认 Socket.IO 客户端有没有把载荷序列化成 JSON 对象。

消息返回 403，检查 Gateway 类上有没有 `@Can()`，以及 `AuthenticationGuard` 是否在每条消息上运行；不要只看连接建立时的日志。

如果连接认证成功但消息依然 401，检查令牌是否已经过期；WebSocket 消息级守卫会在每次调用时重新验证，不会沿用连接建立时的用户信息。

客户端收不到确认回调，先确认处理器有没有返回 `undefined` 或提前 `return`；如果使用了 `@Ack()`，确认每条分支都调用了 `ack()` 一次。

如果客户端不停收到 429，检查是不是全局 `ThrottlerGuard` 对所有 WebSocket 调用者共用了同一个追踪键，在 `ThrottlerModule` 的配置里用 `skipIf` 排除，或者换成 WebSocket 专用限流。

下一章会换一个角度：同一条消息为什么能在多个 Node.js 进程之间广播，`IoAdapter` 和 `WsAdapter` 各自负责什么，以及多实例部署时为什么需要 Redis Adapter。
