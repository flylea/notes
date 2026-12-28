# WebSocket 的 Filter、Pipe、Guard 与 Interceptor

WebSocket 连接建立后，客户端可以继续发送各种事件。

连接时已经验证过身份，并不意味着每条消息都合法，也不意味着用户可以操作任意会议室。

一条消息进入 Gateway 前还要完成认证复核、参数校验、权限判断和日志记录。

Nest 的 Guard、Pipe、Interceptor 和 Filter 同样适用于 WebSocket，只是异常类型和执行上下文不同。

![一条 WebSocket 消息依次经过 Guard、Pipe、Interceptor 和 Gateway 处理器](../../assets/0349-1-ws-pipeline.svg)

*图 1：连接身份从握手中读取，消息流程在 Gateway 处理器前继续执行参数与权限检查。*

## 用 Guard 检查连接和资源权限

握手阶段已经写入 `socket.data.user`。

消息级 Guard 从 WebSocket 上下文读取当前连接。

```ts
import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { WsException } from '@nestjs/websockets';
import type { Socket } from 'socket.io';

@Injectable()
export class WsAuthenticatedGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const client = context.switchToWs().getClient<Socket>();
    if (!client.data.user) {
      throw new WsException('请先登录');
    }
    return true;
  }
}
```

这段 Guard 只确认当前连接有用户，不判断用户能否查看某个会议室。

资源级权限要在处理器中拿到 `roomId` 后，通过 Service 检查。

`WsException` 会把错误转成 WebSocket 错误事件或确认回调，HTTP 的 `UnauthorizedException` 不总适合直接跨传输层复用。

## 用 Pipe 校验消息载荷

客户端发来的 JSON 没有被 Zod 校验，字段可能缺失或类型错误。

WebSocket Pipe 的职责与 HTTP Pipe 相同：转换数据，校验失败就抛出 `WsException`。

```ts
import { Injectable, type PipeTransform } from '@nestjs/common';
import { WsException } from '@nestjs/websockets';
import { z } from 'zod';

const joinRoomSchema = z.object({
  roomId: z.string().min(1).max(64),
});

@Injectable()
export class JoinRoomPipe implements PipeTransform {
  transform(value: unknown): z.infer<typeof joinRoomSchema> {
    const parsed = joinRoomSchema.safeParse(value);
    if (!parsed.success) {
      throw new WsException('会议室参数无效');
    }
    return parsed.data;
  }
}
```

上面的 Pipe 把未知输入收敛成确定的 `roomId` 字符串。

校验在进入业务 Service 前执行，非法消息不会到达数据库。

错误消息只告诉客户端输入无效，不返回内部结构或堆栈。

## 组合拦截器和异常过滤器

Interceptor 可以记录消息耗时，或者把返回值加工成统一结构。

Filter 在消息处理失败时生成错误事件。

```ts
@SubscribeMessage('meeting:join')
@UseGuards(WsAuthenticatedGuard)
@UsePipes(JoinRoomPipe)
@UseInterceptors(LogMessageInterceptor)
@UseFilters(WsExceptionFilter)
async join(
  @MessageBody() payload: { roomId: string },
  @ConnectedSocket() client: Socket,
) {
  const user = client.data.user as { id: string };
  await this.roomAccess.assertCanView(user.id, payload.roomId);
  await client.join(`room:${payload.roomId}`);
  return { ok: true, room: `room:${payload.roomId}` };
}
```

这段处理器先通过消息 Guard 和 Pipe，再执行资源权限与加入房间。

顺序很重要：未授权连接不能先进入房间再等待后续检查。

处理器返回的对象作为确认结果，Interceptor 可以在这里统一加时间或字段。

`@UseFilters()` 负责把 `WsException` 转成客户端能理解的错误事件。

不要把一个处理器监听所有事件，再根据载荷内容写大量 `if`。

按领域命名事件，让每条消息对应一个明确契约。

![消息权限与房间广播都以连接为边界，错误不会变成 HTTP 状态行](../../assets/47-ws-auth.png)

*图 2：连接身份在握手写入，消息进入处理器前继续检查认证、输入格式和资源归属。*

## 确认、错误与重试边界

处理器返回 `false` 或 `0` 仍然会作为确认值发出。

只有返回 `undefined` 或 `null` 时，才相当于没有确认。

需要异步确认时使用 `@Ack()`，成功后手动调用回调。

客户端超时并不代表服务端停止执行，写操作仍要依靠业务幂等或唯一约束。

日志要记录连接 ID、事件名、用户 ID 和错误码，不记录访问令牌和消息中的隐私内容。

## 常见失败与恢复

未登录连接也能发消息时，检查 Guard 是否挂在具体处理器上，以及握手是否真的写入了用户。

消息一直报参数错误时，检查 Pipe 使用的 Schema 与客户端发送字段是否一致。

客户端只看到通用错误时，检查 Filter 是否把 `WsException` 转成明确错误事件。

错误事件不断重复时，检查客户端是否在错误回调里自动重发同一消息。

## 把 HTTP 的校验思路迁移到 WebSocket 消息

WebSocket 的 handler 同样会经过 Guard、Pipe 和 Filter，只是拿到的上下文不再是 HTTP 请求和响应。

先写一个连接守卫检查客户端是否带着有效用户信息：

```ts
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Socket } from 'socket.io';

type WsRequest = Socket & { data: { user?: { id: string; role: string } } };

@Injectable()
export class WsAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const client = context.switchToWs().getClient<WsRequest>();
    if (!client.data.user) {
      throw new UnauthorizedException('请先登录');
    }
    return true;
  }
}
```

这段守卫从 `switchToWs()` 读取当前客户端连接，认证信息通常在握手阶段写进 `client.data`。

在网关方法上挂载守卫和过滤器：

```ts
import { UseFilters, UseGuards } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { Socket } from 'socket.io';

@WebSocketGateway({ namespace: '/rooms' })
export class RoomsGateway {
  @UseGuards(WsAuthGuard)
  @SubscribeMessage('room:join')
  join(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { roomId: string },
  ): { roomId: string } {
    client.join(`room:${payload.roomId}`);
    return { roomId: payload.roomId };
  }
}
```

上面的网关会在执行 `join()` 之前运行 `WsAuthGuard`，未登录时直接拒绝这次消息。

消息体校验同样不能省略，服务端要把 `payload.roomId` 当作不可信输入，用 Zod Schema 解析后再 `join`。

解析失败时抛出 `WsException`，让过滤后的错误事件回到客户端，而不是让整个连接断开。

客户端收到错误后应显示提示并允许重试，服务端则要在日志里记录消息名、客户端编号和失败原因。

如果错误没有回到客户端，先检查是否把 HTTP 的 `ExceptionFilter` 直接挂到了 WebSocket 网关，WebSocket 需要走 `WsException` 对应的处理路径。

## 本章小结

WebSocket 复用 Nest 的请求处理组件，但上下文和异常类型改为消息模型。

握手确认身份，消息 Guard 复核身份，Pipe 校验载荷，Service 检查资源权限。

返回值和错误都要形成明确事件契约，写操作不能因为客户端重试而重复执行。

下一篇比较 Socket.IO、`ws` 和 Redis Adapter，解释多实例广播为什么需要额外的共享连接。

## 参考链接

- [NestJS: WebSockets Guards](https://docs.nestjs.com/websockets/guards)
- [NestJS: WebSockets Exception Filters](https://docs.nestjs.com/websockets/exception-filters)
- [NestJS: WebSockets Pipes](https://docs.nestjs.com/websockets/pipes)
- [NestJS: WebSockets Interceptors](https://docs.nestjs.com/websockets/interceptors)
