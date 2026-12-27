# WebSocket Gateway 基础

预订审批完成后，在线页面需要立即看到会议室状态变化。

客户端一直发 HTTP 请求询问状态会浪费请求，服务端也无法在事件发生时主动通知。

WebSocket 建立一条长期双向连接，客户端和服务端都能随时发送消息。

NestJS 用 Gateway 组织连接、消息和广播，并复用模块、依赖注入与请求处理组件。

![Gateway 与 HTTP 服务共用端口，Socket.IO 房间把消息发给相关连接](../../assets/47-ws-rooms.png)

*图 1：Gateway 监听长连接，业务 Service 不关心连接细节，只把变化交给房间广播。*

## 创建 Gateway 并接入应用

项目已经安装 `@nestjs/websockets`、`@nestjs/platform-socket.io` 与 `socket.io`。

`@WebSocketGateway()` 不传端口时复用 HTTP 服务的同一端口。

```ts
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

@WebSocketGateway({
  cors: { origin: ['http://localhost:5173'] },
})
export class MeetingGateway implements OnGatewayInit {
  @WebSocketServer()
  private server!: Server;

  constructor(private readonly handshake: AuthHandshake) {}

  afterInit(server: Server): void {
    this.handshake.register(server);
  }
}
```

上面这段代码先声明 Gateway 和连接级鉴权入口。

`afterInit()` 时 Socket.IO Server 已经创建，可以在这里注册握手中间件。

`@WebSocketServer()` 让 Nest 注入当前服务器，不能在构造器里提前读取它。

CORS 只限制浏览器来源，不能替代令牌验证。

Gateway 本身是 Provider，必须在模块里登记，否则不会监听连接。

```ts
@Module({
  providers: [MeetingGateway, AuthHandshake],
  exports: [MeetingGateway],
})
export class RealtimeModule {}
```

上面的模块把 Gateway 交给容器，`AppModule` 还要导入 `RealtimeModule`。

如果 Gateway 没有被任何模块引用，Nest 不会为它创建连接服务。

## 处理事件并加入房间

`@SubscribeMessage('meeting:join')` 监听客户端事件。

`@MessageBody()` 读取载荷，`@ConnectedSocket()` 读取当前连接。

```ts
@SubscribeMessage('meeting:join')
async joinRoom(
  @MessageBody() payload: { roomId?: unknown },
  @ConnectedSocket() client: Socket,
): Promise<{ ok: boolean; room?: string }> {
  if (typeof payload.roomId !== 'string' || payload.roomId.length === 0) {
    return { ok: false };
  }

  const room = `room:${payload.roomId}`;
  await client.join(room);
  return { ok: true, room };
}
```

这段处理器先检查载荷，再让连接加入对应房间。

Socket.IO 的 room 是进程内逻辑分组，加入后 `server.to(room).emit()` 只发给该组连接。

真实业务在加入房间前还要检查当前用户有没有查看这个会议室的权限。

处理器返回的对象会作为确认回调结果发给客户端。

客户端发消息时传入回调，才能收到这个返回结果。

```ts
const socket = io('http://localhost:3000', {
  auth: { token: accessToken },
  transports: ['websocket'],
});

socket.emit('meeting:join', { roomId: 'room-1' }, (result) => {
  console.log(result);
});
```

客户端把访问令牌放在 `auth`，不要放进 URL 查询参数，避免进入代理访问日志。

## 握手鉴权与消息权限

握手阶段应尽早拒绝没有有效令牌的连接。

在 `server.use()` 中验证访问令牌，把用户写到 `socket.data.user`。

![握手中间件先验证连接身份，消息级 Guard 再检查资源权限](../../assets/47-ws-auth.png)

*图 2：连接鉴权和消息鉴权是两个层次，握手成功不代表可以查看任何会议室。*

`handleConnection()` 是连接建立后的通知回调，它不等待异步校验完成。

不要只在这个回调里校验令牌，客户端可能在回调完成前就发送业务事件。

每条业务消息仍要经过 Guard 或 Service 检查资源和动作权限。

广播只发送变化标识，不把完整用户对象或敏感字段推给房间。

客户端收到变化后，再通过 HTTP 接口获取当前有权查看的完整数据。

## 断开、重连与多实例

Socket.IO 客户端会自动重连。

服务端在 `handleDisconnect()` 中清理由这个连接创建的定时器和临时状态。

重连后的连接不会恢复服务端已经清理的状态，客户端需要在 `connect` 事件里重新加入房间。

```ts
socket.on('connect', () => {
  socket.emit('meeting:join', { roomId: 'room-1' });
});

socket.on('connect_error', (error) => {
  console.error('握手失败', error.message);
});
```

上面的客户端在每次连接成功后重新发出加入房间事件。

连接中断期间服务端不会补发事件，重要状态仍以数据库和 HTTP 查询为准。

多实例部署时，房间成员分布在各自进程里，单靠 `server.to(room)` 找不到其他实例的连接。

后面的 WebSocket Adapter 会解释共享 Adapter 怎样转发广播。

## 常见失败与恢复

客户端无法连接时，先检查端口、反向代理的 Upgrade 支持、CORS 和传输方式。

握手返回 `Unauthorized` 时，检查客户端是否把 token 放在 `auth`。

能连接但收不到房间广播时，检查加入的房间名、加入是否成功以及多实例是否配置共享 Adapter。

事件处理器没有返回确认时，检查事件名是否完全一致，客户端是否传了回调。

连接反复断开时，检查代理空闲超时与 Socket.IO 心跳时间。

## 本章小结

Gateway 负责连接、事件、房间和生命周期，业务权限仍由 Guard 与 Service 判断。

令牌放在握手认证里尽早拒绝无效连接，消息进入处理器前仍要检查具体资源。

实时广播只提示状态变化，重连后以 HTTP 获取的完整状态为准。

下一篇把 Guard、Pipe、Interceptor 和异常过滤器放进 WebSocket 消息链。

## 参考链接

- [NestJS: WebSockets Gateways](https://docs.nestjs.com/websockets/gateways)
- [Socket.IO: Authentication](https://socket.io/docs/v4/middlewares/)
- [Socket.IO: Rooms](https://socket.io/docs/v4/rooms/)
