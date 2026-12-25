# 第 47 章 WebSocket Gateway 与实时通信

HTTP 请求由客户端发起，服务端处理后返回响应。

会议室预订审批、临时占用通知、后台任务进度这些变化，往往发生在用户没有刷新页面的时候。客户端需要保持一条长连接，服务端在事件发生后主动推送。

WebSocket 提供双向长连接。NestJS 用 Gateway 组织连接、消息和广播，并复用模块、依赖注入、Guard、Pipe、Interceptor 与异常过滤器。

## SSE、轮询与 WebSocket 怎么选

| 方式 | 方向 | 连接形态 | 适合的场景 |
| --- | --- | --- | --- |
| 短轮询 | 客户端反复请求 | 每次独立 HTTP | 更新少、实现最简单 |
| SSE | 服务端到客户端单向推送 | 一条 HTTP 响应流 | 进度、日志、通知、模型流式输出 |
| WebSocket | 双向随时发送 | 协议升级后的长连接 | 实时协作、聊天、信令、频繁交互 |

如果只是会议室预订成功后通知页面刷新，SSE 更简单，也更容易穿过代理。需要客户端持续发送光标位置、聊天消息或在线状态时，WebSocket 才更合适。

不要把 WebSocket 当成“更强的 HTTP”。它不提供 HTTP 的请求方法、状态码和自然的重连语义，连接鉴权、心跳、重连和消息顺序都要自己设计。

![WebSocket 房间隔离](../../assets/47-ws-rooms.png)

*图 47-1：Gateway 与 HTTP 服务共用端口，服务端通过 Socket.IO 房间把消息发给相关连接（本教程自绘）。*

## 安装与第一个 Gateway

本教程使用 Socket.IO 适配器：

```bash
pnpm add @nestjs/websockets @nestjs/platform-socket.io socket.io
pnpm add -D @types/socket.io-client
```

`@nestjs/websockets` 提供装饰器和平台抽象，`@nestjs/platform-socket.io` 把 Nest 的消息处理器接到 Socket.IO 服务器。

创建一个 Gateway：

```ts
// src/realtime/meeting.gateway.ts
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';

@WebSocketGateway({
  cors: { origin: 'http://localhost:8080' },
})
export class MeetingGateway {
  @WebSocketServer()
  server!: Server;

  @SubscribeMessage('meeting:ping')
  ping(@MessageBody() payload: { at: string }) {
    return { ok: true, echo: payload.at };
  }
}
```

`@WebSocketGateway()` 不传端口时与 HTTP 服务共用同一个端口。传入 `{ namespace: 'meeting' }` 时，`@WebSocketServer()` 注入的是 Namespace，不是根 Server；本章先使用根命名空间。

Gateway 本质上是一个 Provider。必须在模块里登记，Nest 才会创建它：

```ts
// src/realtime/realtime.module.ts
import { Module } from '@nestjs/common';
import { MeetingGateway } from './meeting.gateway.js';

@Module({
  providers: [MeetingGateway],
  exports: [MeetingGateway],
})
export class RealtimeModule {}
```

如果 Gateway 没有被任何模块引用，它不会监听连接。把 `RealtimeModule` 导入 `AppModule` 后启动：

```bash
pnpm start:dev
```

日志里出现 Gateway 已初始化的记录，并且 HTTP 端口可以正常访问，说明它已经挂到同一个服务上。

## 消息处理器与确认回调

`@SubscribeMessage('meeting:ping')` 监听客户端发送的事件名。

`@MessageBody()` 取消息载荷，`@ConnectedSocket()` 取当前 Socket 连接。处理器返回值会作为确认（ack）返回给客户端：

```ts
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { Socket } from 'socket.io';

@WebSocketGateway()
export class MeetingGateway {
  @SubscribeMessage('meeting:join')
  joinRoom(
    @MessageBody() payload: { roomId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const roomName = `room:${payload.roomId}`;
    void client.join(roomName);
    return { ok: true, room: roomName };
  }
}
```

客户端收到 ack 要传第三个参数：

```ts
import { io } from 'socket.io-client';

const socket = io('http://localhost:3000');

socket.emit('meeting:join', { roomId: 'room-1' }, (response) => {
  console.log(response);
});
```

不返回任何值时，可以省略 ack。返回 `false` 或 `0` 仍然会发送确认；返回 `undefined` 或 `null` 才相当于不确认。

需要手动决定何时确认时，用 `@Ack()`：

```ts
import { Ack, MessageBody, SubscribeMessage } from '@nestjs/websockets';

@SubscribeMessage('meeting:approve')
approve(
  @MessageBody() payload: { bookingId: string },
  @Ack() ack: (result: { accepted: boolean; bookingId: string }) => void,
) {
  void this.approvals.approve(payload.bookingId).then(() => {
    ack({ accepted: true, bookingId: payload.bookingId });
  });
}
```

使用 `@Ack()` 后，Nest 不再自动把返回值当作确认，必须自己调用 `ack()`。

## 一次返回多个事件

确认回调只调用一次。需要向客户端连续发送多个事件时，返回 `WsResponse`：

```ts
import { MessageBody, SubscribeMessage, WsResponse } from '@nestjs/websockets';

@SubscribeMessage('meeting:status')
status(@MessageBody() payload: { roomId: string }): WsResponse<unknown> {
  return {
    event: 'meeting:status-changed',
    data: { roomId: payload.roomId, state: 'available' },
  };
}
```

客户端必须另外监听 `meeting:status-changed`：

```ts
socket.on('meeting:status-changed', (payload) => {
  console.log(payload);
});
```

处理器也可以返回 `Observable<WsResponse<...>>`，每发出一个值就向客户端推送一次。但连接断开后要确保 Observable 被取消，否则内部定时器会继续运行。

## 生命周期：afterInit、connection 与 disconnect

Gateway 支持三个生命周期接口：

```ts
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';

@WebSocketGateway()
export class PresenceGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  afterInit(server: Server) {
    server.use((socket, next) => {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('Unauthorized'));
      next();
    });
  }

  handleConnection(client: Socket) {
    client.emit('presence:connected', { clientId: client.id });
  }

  handleDisconnect(client: Socket) {
    console.log(`disconnected: ${client.id}`);
  }
}
```

`afterInit()` 适合注册连接级中间件；`handleConnection()` 是连接建立后的通知回调，不应当作可靠的鉴权闸门。Nest 不会等待异步的 `handleConnection()` 结束再处理消息，客户端可能在回调完成之前就发出业务事件。

连接级拒绝应该放在 `server.use()` 或 Socket.IO 的 `allowRequest` 中；每条消息的权限则由 Guard 负责。

NestJS 12 还支持请求作用域的 Gateway Provider：每个连接拥有独立的实例，直到连接断开才销毁。它适合保存该连接的临时状态，但会提高每个连接的内存和实例化成本，默认仍使用单例。

## 鉴权：握手时尽早拒绝

访问令牌通常放在 `socket.handshake.auth`，不要放在 URL 查询参数里，避免出现在代理访问日志中。

```ts
// src/realtime/presence.gateway.ts
import { Injectable } from '@nestjs/common';
import type { Server, Socket } from 'socket.io';
import { AuthTokenService } from '../auth/auth-token.service.js';

@Injectable()
export class AuthHandshake {
  constructor(private readonly tokens: AuthTokenService) {}

  register(server: Server): void {
    server.use(async (socket: Socket, next) => {
      const raw = socket.handshake.auth?.token;

      if (typeof raw !== 'string' || raw.length === 0) {
        return next(new Error('Unauthorized'));
      }

      try {
        socket.data.user = await this.tokens.verifyAccessToken(raw);
        next();
      } catch {
        next(new Error('Unauthorized'));
      }
    });
  }
}
```

在 `afterInit(server)` 中调用 `this.authHandshake.register(server)`。`AuthTokenService` 的完整实现属于后面的认证部分，这里的职责边界已经明确：握手只负责验证连接身份，不负责判断某个会议室是否允许查看。

![WebSocket 鉴权流程](../../assets/47-ws-auth.png)

*图 47-2：握手中间件尽早拒绝未登录连接，Guard 再检查每条消息和资源归属（本教程自绘）。*

每个消息处理器之前仍然要加 Guard：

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
      throw new WsException('Unauthorized');
    }
    return true;
  }
}
```

Gateway 支持 `@UseGuards()`、`@UsePipes()`、`@UseInterceptors()` 和异常过滤器。Guard 失败时抛 `WsException`，而不是 HTTP 的 `UnauthorizedException`。

## 房间与资源归属

Socket.IO 的 room 是进程内的逻辑分组。客户端加入 `room:room-1` 后，`server.to('room:room-1').emit()` 只会发给该群的连接。

但“能连上服务器”不等于“能查看这个会议室”。加入房间前要向业务 Service 查询权限：

```ts
import { WsException } from '@nestjs/websockets';
import type { Socket } from 'socket.io';

@SubscribeMessage('meeting:join')
async joinRoom(
  @MessageBody() payload: { roomId: string },
  @ConnectedSocket() client: Socket,
) {
  const parsed = JoinRoomSchema.safeParse(payload);
  if (!parsed.success) {
    throw new WsException('Invalid room payload');
  }

  const user = client.data.user as { id: string };
  const allowed = await this.roomAccess.canView(user.id, parsed.data.roomId);

  if (!allowed) {
    throw new WsException('Forbidden');
  }

  const room = `room:${parsed.data.roomId}`;
  await client.join(room);
  return { ok: true, room };
}
```

`JoinRoomSchema` 可以是项目统一使用的 Zod Schema，具体校验规则与第 33 章一致。不要把校验放在客户端；客户端可以修改任何发出的 JSON。

新预订创建后，服务端通知这个房间：

```ts
notifyBookingChanged(booking: { id: string; roomId: string }) {
  this.server.to(`room:${booking.roomId}`).emit('booking:changed', {
    bookingId: booking.id,
    roomId: booking.roomId,
  });
}
```

消息只带必要标识，客户端收到后再通过 HTTP 获取有权查看的完整数据。不要在广播里塞完整用户对象或敏感字段。

## 多实例与 Redis Adapter

单实例时，Socket.IO 的房间成员表存在进程内存里。

部署多个 NestJS 实例后，用户 A 连到实例 1，用户 B 连到实例 2；如果直接 `server.to(room).emit()`，实例 1 不知道实例 2 上的连接，消息可能送不到。

这时要给 Socket.IO 配置共享 Pub/Sub 的 Adapter。常见做法是 Redis Adapter，后续 Redis 部分会配置实际连接。启用后，各实例仍然各自维护本机连接，Adapter 负责把广播转发给其他实例。

如果允许客户端降级到 HTTP long-polling，负载均衡还需要会话黏性（sticky session）；只使用 `transports: ['websocket']` 可以减少这一项要求，但会失去回退能力。

## 断开、重连与可靠性边界

客户端断线时，Socket.IO 会尝试重连；服务端需要清理自己维护的定时器和在线状态。`handleDisconnect()` 是清理入口，但不要只依赖它处理所有业务状态，因为进程崩溃时不会执行该回调。

重要事实必须落数据库，实时消息只是一条“有新变化”的提示。客户端重连后重新获取当前状态，才能弥补断线期间丢失的消息。

如果要求“每条通知必须送达且不重复”，就要使用第 48 章的事件边界或第 102 章的消息队列，不能把 Socket.IO 的内存广播当队列。

## 常用选项与命令速查

| 选项或方法 | 作用 | 注意 |
| --- | --- | --- |
| `@WebSocketGateway(port, options)` | 创建 Gateway 并选择端口/适配器 | 不传端口时复用 HTTP 端口 |
| `namespace: 'events'` | 将连接分到 Socket.IO 命名空间 | `@WebSocketServer()` 类型变为 Namespace |
| `@SubscribeMessage('name')` | 订阅客户端事件 | 返回值作为 ack |
| `@MessageBody('id')` | 只提取载荷中的字段 | 类型是开发者约定，不自动校验 |
| `@ConnectedSocket()` | 获取当前连接 | 用 `client.data` 保存连接级信息 |
| `@WebSocketServer()` | 获取 Socket.IO Server/Namespace | 用于广播和房间操作 |
| `client.join(room)` | 加入房间 | 加入前检查资源权限 |
| `client.leave(room)` | 离开房间 | 断开或切换房间时清理 |
| `server.to(room).emit()` | 向房间广播 | 多实例需要共享 Adapter |

客户端连接时至少检查三件事：地址和命名空间是否正确、传输方式是否被代理允许、握手鉴权是否返回明确错误。服务端排查时先看连接是否建立，再看握手中间件是否调用 `next()`，最后检查事件名和 ack 回调是否一致。

## 在会议室项目中的位置

实时相关代码集中在 `src/realtime/`：Gateway 只负责连接、房间和事件；权限判断委托给 `RoomAccessService`；预订写入仍由 `BookingsService` 完成。

`BookingsService` 成功提交事务后，可以调用 `MeetingGateway.notifyBookingChanged()`，或更解耦地发布 `booking.created` 事件，由监听器调用 Gateway。无论哪种方式，实时通知失败都不能撤销已经提交的预订。

## 把完整 Gateway 串起来

真实项目里的 Gateway 需要同时处理连接、加入房间、退出房间和业务广播：

```ts
// src/realtime/meeting.gateway.ts
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { AuthHandshake } from './auth-handshake.js';
import { RoomAccessService } from './room-access.service.js';

type JoinPayload = { roomId: string };

@WebSocketGateway({
  cors: { origin: ['http://localhost:8080'] },
  transports: ['websocket'],
})
export class MeetingGateway implements OnGatewayInit {
  @WebSocketServer()
  private server!: Server;

  constructor(
    private readonly authHandshake: AuthHandshake,
    private readonly roomAccess: RoomAccessService,
  ) {}

  afterInit(server: Server): void {
    this.authHandshake.register(server);
  }

  @SubscribeMessage('meeting:join')
  async join(
    @MessageBody() payload: JoinPayload,
    @ConnectedSocket() client: Socket,
  ) {
    const roomId = payload?.roomId;
    if (typeof roomId !== 'string' || roomId.length === 0) {
      return { ok: false, error: 'INVALID_ROOM_ID' };
    }

    const user = client.data.user as { id: string } | undefined;
    if (!user) return { ok: false, error: 'UNAUTHENTICATED' };

    const allowed = await this.roomAccess.canView(user.id, roomId);
    if (!allowed) return { ok: false, error: 'FORBIDDEN' };

    await client.join(roomName(roomId));
    return { ok: true, room: roomName(roomId) };
  }

  @SubscribeMessage('meeting:leave')
  async leave(
    @MessageBody() payload: JoinPayload,
    @ConnectedSocket() client: Socket,
  ) {
    await client.leave(roomName(payload.roomId));
    return { ok: true };
  }

  bookingChanged(booking: { id: string; roomId: string }): void {
    this.server.to(roomName(booking.roomId)).emit('booking:changed', {
      bookingId: booking.id,
      roomId: booking.roomId,
    });
  }
}

function roomName(roomId: string): string {
  return `room:${roomId}`;
}
```

`afterInit()` 只调用连接级注册器，不在 Gateway 构造器里触碰 `this.server`，因为 Socket.IO Server 尚未就绪。`join()` 先检查身份与资源权限，再调用 `client.join()`；顺序反了会让未授权连接先进入房间，哪怕之后立刻踢出也可能收到一条并发广播。

`@WebSocketGateway` 的第二个参数会传给 Socket.IO Server 构造器。常用选项如下：

| 选项 | 作用 | 典型用途 |
| --- | --- | --- |
| `cors.origin` | 允许握手的网页来源 | 明确列出前端域名 |
| `transports` | 限定传输方式 | `['websocket']` 可省去 polling 的粘性会话问题 |
| `path` | Socket.IO 握手路径 | 与负载均衡路由规则保持一致 |
| `pingInterval` | 心跳发送间隔 | 移动网络与省电策略下单独调整 |
| `pingTimeout` | 多久没响应视为断开 | 太长会延迟在线状态更新 |
| `maxHttpBufferSize` | 单个消息的最大字节数 | 防止超大载荷拖垮进程 |

`cors.origin` 只决定浏览器是否允许发起跨域连接，不替代令牌验证。把 `origin` 写成 `true` 或回显任意来源，会让其他站点也能建立连接。

## 事件、广播和返回值

`client.emit()` 是点对点发送，只给当前连接；`this.server.to(room).emit()` 是广播，给房间内的连接。

两者的拦截器行为不同：处理器返回值会经过 Nest 的拦截器与序列化流程，直接调用 `client.emit()` 绕过了这些拦截器。需要统一脱敏或按用户裁剪响应时，应通过处理器返回 `WsResponse`，不要到处直接 `emit`。

客户端事件名要带领域前缀，例如 `meeting:join`、`meeting:leave`、`booking:changed`。不要依赖一个 `message` 事件，把多种结构塞进去再靠 `if` 猜。事件名和载荷结构就是实时接口的契约。

一个处理器也可以等待异步操作：

```ts
@SubscribeMessage('meeting:join')
async join(
  @MessageBody() payload: { roomId: string },
  @ConnectedSocket() client: Socket,
) {
  await this.roomAccess.assertCanView(client.data.user.id, payload.roomId);
  await client.join(`room:${payload.roomId}`);
  return { ok: true };
}
```

Socket.IO 允许客户端设置确认超时。如果服务端处理慢，客户端可能超时，但服务端仍继续执行。涉及写入的实时事件要和 HTTP 一样使用幂等键和唯一约束，否则客户端重试会重复创建动作。

## 客户端重连和在线状态

客户端的 Socket.IO client 默认会自动重连，但重连不会自动恢复服务端内存中的房间之外的状态。客户端应监听 `connect`、`disconnect` 和 `connect_error`：

```ts
const socket = io('https://api.example.com', {
  auth: { token: accessToken },
  transports: ['websocket'],
});

socket.on('connect', () => {
  socket.emit('meeting:join', { roomId: 'room-1' });
});

socket.on('disconnect', (reason) => {
  console.warn('disconnected', reason);
});

socket.on('connect_error', (error) => {
  console.error('handshake failed', error.message);
});
```

客户端重连后要重新加入房间；如果令牌已过期，应在连接前刷新访问令牌，或者重新建立 Socket 连接。把令牌放在一个长期连接里并不会让它自动续期。

服务端不应把“在线用户列表”只保存在 Gateway 的数组里。多实例、断网重连和进程崩溃都会让它不一致。在线状态需要单独建模，接受“最终一致”，并在用户可以重新打开页面时从 HTTP API 恢复。

如果业务需要知道“连接是否还活着”，Socket.IO 的心跳会触发 `disconnect`。如果业务只要“页面是否看得到”，可以让客户端定时发送 `meeting:heartbeat`，并在服务端设置过期时间；心跳频率要低于限流阈值，不要每秒发几十条。

## 失败边界与先检查什么

- 客户端连不上：检查 CORS、反向代理是否支持 WebSocket 升级、端口是否发布、`transports` 是否与代理一致。
- 握手返回 `Unauthorized`：检查客户端是否把 token 放到 `auth`，服务端是否在 `afterInit` 里注册了 `server.use()`。
- 客户端收不到确认：检查事件名是否完全一致，处理器是否返回了值时，客户端是否传了 ack 回调。
- 能收到连接却收不到业务广播：检查 `join` 是否成功、房间名前缀是否一致、多个实例是否忘了配置共享 Adapter。
- 收到重复消息：检查客户端是否重复 `connect` 后重复加入，是否把可重试操作放进了非幂等实时事件。
- 代理日志频繁断开：检查 `pingInterval`、`pingTimeout` 与代理空闲超时是否配合，是否需要开启 WebSocket 透传。

## 在会议室项目中的位置

实时层只负责连接和推送，不承担数据主流程。`MeetingGateway` 可以独立测试事件契约，但本章不引入自动化测试，开发时用浏览器控制台和 `curl` 的 HTTP 请求交叉检查。

如果后续接入多个实例，先保证房间权限和消息幂等正确，再配置 Redis Adapter。不要一开始为了“实时”就把每个预订写入都广播给所有用户；绝大多数页面只需要“房间有新状态”，详细数据仍然通过 HTTP 获取。

## 本章小结

Gateway 是声明了 `@WebSocketGateway()` 的 Provider，必须在模块 `providers` 中登记。`@SubscribeMessage()` 接收事件，`@MessageBody()` 取载荷，`@ConnectedSocket()` 取连接，`@WebSocketServer()` 用于广播。

握手阶段通过 `server.use()` 尽早验证令牌；消息和资源权限仍由 Guard 与业务 Service 检查。`handleConnection()` 是通知回调，不是可靠鉴权闸门。

房间解决消息分组，不解决数据权限和多实例共享。生产环境要考虑重连、心跳、Redis Adapter、状态重取和消息丢失边界。

## 参考链接

- [NestJS 官方文档：WebSockets Gateways](https://docs.nestjs.com/websockets/gateways)
- [NestJS 官方文档：WebSockets Guards](https://docs.nestjs.com/websockets/guards)
- [Socket.IO 官方文档：Rooms](https://socket.io/docs/v4/rooms/)
- [Socket.IO 官方文档：Authentication](https://socket.io/docs/v4/middlewares/)
- [Socket.IO 官方文档：Redis Adapter](https://socket.io/docs/v4/redis-adapter/)

---

← [第 46 章 SSE 服务端推送](46-SSE服务端推送.md) · [返回教程目录](../../README.md) · [第 48 章 事件驱动与 @nestjs/event-emitter](../02-异步与后台任务/48-事件驱动与EventEmitter.md) →
