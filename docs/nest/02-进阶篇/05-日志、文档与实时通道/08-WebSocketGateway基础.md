# WebSocket Gateway 基础

预订审批通过后，正在浏览器里看会议室日历的人需要马上看到状态变化。
如果页面每隔几秒调用一次 HTTP 接口询问，大多数请求拿到的都是没有变化的旧数据，服务端也没法在状态改变的那一刻主动通知页面。

WebSocket 建立一条长期双向连接，服务端可以在事件发生时把变化推给在线页面。
NestJS 用 Gateway 把连接生命周期、事件处理器和 Socket.IO 服务器组织起来，其他模块仍然只依赖 Service。

![Gateway 与 HTTP 服务共用端口，Socket.IO 房间把消息发给相关连接](../../assets/0508-1-ws-rooms.svg)

*图 1：HTTP 接口写完数据库后通知 Gateway，Gateway 按房间广播变化；只有加入该房间的连接才会收到消息。*

这一章在 `meeting-api` 里新增一个 `RealtimeModule`，让登录用户可以加入某个会议室的房间，并接收该会议室的预订变化通知。
项目依赖里已经安装了 `@nestjs/websockets`、`@nestjs/platform-socket.io` 和 `socket.io`，还不需要改 `package.json`。

先把正常路径跑通，再解释连接认证和消息权限为什么必须分两层处理。

## 把 Gateway 接进项目

Gateway 本质上是一个 Provider，类上带 `@WebSocketGateway()` 装饰器，并由 Nest 在启动时扫描出来。
新建 `src/realtime/meeting.gateway.ts`，先声明一个不带端口的 Gateway。

不传端口时，Socket.IO 服务器复用当前 HTTP 服务的端口，客户端仍然连接 `http://localhost:3000`。

```ts
import { CurrentUser, WsAuthenticator } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { z } from 'zod';
import type { AuthUser } from '../common/types/auth-user.js';
import { RoomsService } from '../modules/rooms/rooms.service.js';
import { AccountPolicy } from '../modules/users/account.policy.js';

const joinRoomSchema = z.object({ roomId: z.uuid() });
type JoinRoomInput = z.infer<typeof joinRoomSchema>;

@WebSocketGateway()
@Can(AccountPolicy, 'authenticated')
export class MeetingGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(MeetingGateway.name);

  @WebSocketServer()
  private server!: Server;

  constructor(
    private readonly wsAuth: WsAuthenticator,
    private readonly roomsService: RoomsService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    const result = await this.wsAuth.authenticateConnection(client);
    if (result) {
      this.logger.log(`WebSocket 已认证：${client.id}`);
    }
  }

  handleDisconnect(client: Socket): void {
    this.logger.log(`WebSocket 已断开：${client.id}`);
  }

  @SubscribeMessage('room:join')
  async joinRoom(
    @MessageBody({ schema: joinRoomSchema }) payload: JoinRoomInput,
    @ConnectedSocket() client: Socket,
    @CurrentUser() user: AuthUser,
  ): Promise<{ room: string }> {
    await this.roomsService.findById(payload.roomId);
    const room = `room:${payload.roomId}`;
    await client.join(room);
    this.logger.log(`用户 ${user.id} 加入 ${room}`);
    return { room };
  }

  notifyRoomChanged(roomId: string): void {
    this.server
      .to(`room:${roomId}`)
      .emit('room:changed', { roomId, changedAt: new Date().toISOString() });
  }
}
```

`@WebSocketGateway()` 让 Nest 知道这个类需要创建 Socket.IO 连接，`@WebSocketServer()` 再把创建好的服务器实例注入 `server` 字段。
这个字段在构造器执行时还没有值，不要在构造器里读取 `server`；需要等服务器初始化完成后再访问它，或者在 `afterInit(server)` 钩子里拿参数。

`handleConnection()` 和 `handleDisconnect()` 是连接生命周期钩子，`@SubscribeMessage('room:join')` 才是业务消息入口。

`joinRoom()` 里的 `@MessageBody({ schema })` 会读取客户端载荷并挂上 Zod Schema，`@ConnectedSocket()` 拿到当前 Socket.IO 连接，`@CurrentUser()` 拿到这条消息对应的登录用户。

只有 Gateway 类还不够，它必须被某个模块登记为 Provider，而且那个模块要被 `AppModule` 导入。
否则 Nest 不会扫描到这个类，端口上也不会有 Socket.IO 服务。

```ts
import { Module } from '@nestjs/common';
import { RoomsModule } from '../modules/rooms/rooms.module.js';
import { MeetingGateway } from './meeting.gateway.js';

@Module({
  imports: [RoomsModule],
  providers: [MeetingGateway],
  exports: [MeetingGateway],
})
export class RealtimeModule {}
```

把 `RealtimeModule` 加进 `AppModule` 的 `imports` 数组后，应用启动时就会创建 Gateway。
`WsAuthenticator` 由全局的 `AuthenticationModule` 导出，不需要在 `RealtimeModule` 里重复导入；`RoomsService` 则来自这里显式导入的 `RoomsModule`。

这里导出 `MeetingGateway`，是给后续 `BookingsService` 注入它并在审批完成后调用 `notifyRoomChanged()` 留的入口；当前先把 Gateway 和模块跑通。

`@Can(AccountPolicy, 'authenticated')` 写在类上，对 Gateway 里的每条消息都生效。
这一步很容易漏掉：项目注册了全局的 `AuthorizationGuard`，Gateway 的处理器如果没有 `@Can()`、`@Can.Anyone()` 或 `@Public()`，默认会被拒绝。

如果照抄了一个不带 `@Can()` 的 Gateway，连接能建立，发消息却总收到 403，原因就在这里。

Socket.IO 的默认握手路径是 `/socket.io`，它挂在 HTTP 服务器上，不受 `app.setGlobalPrefix('api')` 影响。
HTTP 接口仍走 `/api/rooms`，WebSocket 握手在同一端口的 `/socket.io`，两者不是同一个路径。

## 客户端怎样连接并加入房间

浏览器使用 `socket.io-client` 连接，把访问令牌放在 `auth` 字段里。
Socket.IO 握手时会把这个对象放到服务端的 `socket.handshake.auth`，项目里的 `JwtBearerProvider` 会从这里读取 token。

```js
import { io } from 'socket.io-client';

const socket = io('http://localhost:3000', {
  auth: { token: accessToken },
  transports: ['websocket'],
});

socket.on('connect', () => {
  socket.emit('room:join', { roomId }, (result) => {
    if (result?.room) {
      console.log('已加入', result.room);
      return;
    }
    console.error('加入失败', result);
  });
});

socket.on('exception', (error) => {
  console.error('服务端拒绝', error);
});

socket.on('disconnect', (reason) => {
  console.warn('连接断开', reason);
});
```

客户端在每次 `connect` 事件里重新发 `room:join`，因为断线重连会创建一条新的 Socket.IO 连接，服务端不会记得上一条连接加入过哪些房间。

`emit()` 的第三个参数是确认回调，服务端处理器返回的对象会通过它送回客户端；如果处理器抛出异常，确认回调不会被调用，错误会走 `exception` 事件。
这也是为什么客户端要同时监听 `exception`，不能只等确认回调。

按客户端代码检查 `result?.room` 时，回调里实际拿到的是 `{ data: { room } }`。
全局 `ResponseInterceptor` 会把非 `StreamableFile` 的返回值包装成 `{ data }`，WebSocket 处理器的返回值也被包了一层。

服务端加入房间成功，客户端却找不到 `result.room`，于是走了失败分支。

给 `ResponseInterceptor` 的 `intercept()` 加一个上下文判断，让非 HTTP 请求直接返回原始值。
HTTP 接口仍然使用原来的包装逻辑，只跳过 WebSocket、RPC 等不是 HTTP 的执行上下文。

```ts
intercept(
  context: ExecutionContext,
  next: CallHandler,
): Observable<ApiResponse<unknown> | StreamableFile> {
  if (context.getType() !== 'http') {
    return next.handle();
  }

  return next.handle().pipe(
    map((payload: unknown): ApiResponse<unknown> | StreamableFile => {
      // 原有包装逻辑不变
    }),
  );
}
```

全局 Guard、Pipe 和 Interceptor 会作用到所有执行上下文，不管它们当初是不是只为 HTTP 写的。
`ResponseInterceptor` 只是第一处需要区分上下文的地方，下一章还会遇到全局 `ThrottlerGuard` 和全局异常过滤器在 WebSocket 下的不同表现。

token 放在 `auth` 里，不要拼进连接地址的查询参数。
查询参数会进入代理、网关和访问日志，令牌一旦落盘就很难彻底追回。

`transports: ['websocket']` 表示跳过 HTTP long-polling 直接升级连接，部署环境如果要求只走 WebSocket，这个选项也能避免代理上的轮询兼容问题。

## 连接认证与消息认证为什么要分开

`handleConnection()` 在 Socket.IO 完成握手之后执行，它是连接建立的通知，不是浏览器升级请求的拦截点。
Nest 也不会在 `handleConnection()` 上执行 Guard，所以项目在钩子内部调用 `WsAuthenticator.authenticateConnection(client)` 主动认证。

这个方法不会向调用方抛异常：令牌缺失或无效时，它会断开当前连接；认证服务本身出错时，它会记录日志并断开连接，避免未处理的 Promise 拒绝把 Node.js 进程带崩。

![连接建立后认证，每条消息再重新认证与授权](../../assets/0508-2-ws-auth-flow.svg)

*图 2：`WsAuthenticator` 在连接建立后完成认证，全局 `AuthenticationGuard` 在每条业务消息上重新验证令牌，`AuthorizationGuard` 再检查 `@Can()` 策略。*

连接建立时的认证只解决“这条连接有没有合法身份”，不能代替房间和资源权限。
用户点进任意一个会议室时，都要检查这个会议室是否存在；以后如果要限制某些角色只能查看特定会议室，也要在 `joinRoom()` 或它调用的 Service 里检查，而不是在 `handleConnection()` 里做一次就结束。

`joinRoom()` 必须先调用 `RoomsService.findById(payload.roomId)`，再执行 `client.join()`。
顺序反了，连接会先进入房间，后续检查抛出异常时还留在房间里。

`@Can(AccountPolicy, 'authenticated')` 只检查“当前消息有登录用户”，它不读取会议室 ID，也不判断某个会议室是否允许订阅。
把资源检查放在拿到 `roomId` 之后的 Service 调用里，策略才不会被参数解析顺序卡住。

下一章会解释 `@Can()` 的 `args` 解析器为什么仍然不应该承担这种记录级检查。

认证失败时的客户端表现取决于失败发生在哪一步。
令牌格式错误、过期或签名不符，`WsAuthenticator` 会主动断开连接，Socket.IO 客户端可能先收到 `connect`，随后收到 `disconnect`，断开原因是 `io server disconnect`。

所以页面不要在 `connect` 事件里立刻把状态标成“已登录”，而要等 `room:join` 的确认回调成功；如果是代理层拒绝升级，客户端拿到的则是 `connect_error`，需要检查代理的 Upgrade 配置。

## 房间广播与数据一致性

Socket.IO 的 room 是进程内的逻辑分组，`client.join('room:xxx')` 只把当前连接加入这个组的内存表。
之后调用 `server.to('room:xxx').emit('room:changed', payload)`，服务器只把事件发给这一组里的连接，不会串到其他会议室。

这个房间表保存在当前 Node.js 进程里，服务重启或客户端重连后都需要重新加入，客户端在 `connect` 时重新 `room:join` 就补上了这一步。

预订状态变化发生在 `BookingsService` 里，不在 Gateway 里。
正确的时机是在数据库事务提交成功之后再调用 `this.meetingGateway.notifyRoomChanged(updated.roomId)`；如果在事务里先广播，后面的步骤回滚了，页面就会先收到一条从未发生过的变化。

`notifyRoomChanged()` 只发送 `roomId` 和 `changedAt`，不把完整预订记录、用户邮箱或审批备注塞进广播载荷。
客户端收到变化标识后，再用现有的 HTTP 接口重新获取有权查看的数据，这样 HTTP 接口的鉴权和序列化规则仍然是唯一的出口。

`server.to(room).emit()` 不会等到客户端确认收到就返回，也不会为离线连接保存消息。
页面断线期间的变化不会补发，重连后重新 `room:join` 只恢复订阅，不会恢复历史事件；需要补齐状态时，客户端重新请求一次 HTTP 快照。

多实例部署时，每个进程只有自己的房间表，实例 A 上的 `server.to()` 找不到连在实例 B 上的客户端；这个问题在 WebSocket Adapter 那一章用共享适配器解决。

## 常见失败与恢复

客户端一直停在 `connect_error`，先确认 URL 的端口和协议是否正确，再检查反向代理有没有转发 Upgrade 和 Connection 头。
如果只是浏览器跨域连接失败，检查 Gateway 的 `cors` 配置是否包含页面来源；`app.enableCors()` 只影响 HTTP 路由，不会自动作用到 Socket.IO 握手。

代理层的 WebSocket 配置可以对照 [Nginx 常见业务场景](../../../nginx/11-常见业务场景.md) 检查。

连接成功后立刻断开，检查客户端有没有把 token 放在 `auth.token`，以及 token 是否过期。
`handleConnection()` 里没有拿到认证结果时，连接已经被 `WsAuthenticator` 断开了，不要再继续把这条连接当成已登录连接使用。

如果日志里反复出现认证服务异常，检查 `JwtBearerProvider` 是否已经通过 `AuthenticationModule` 注册，以及数据库或用户查询是否抛错。

消息发出去没有任何响应，依次检查事件名是否完全一致、Gateway 是否注册在模块的 `providers` 里、`AppModule` 是否导入了该模块，以及客户端有没有传确认回调。

如果返回的是 403 而不是没有响应，检查 Gateway 或处理器上是否缺少 `@Can()`、`@Can.Anyone()` 或 `@Public()`。

能加入房间但收不到广播，先确认广播的房间名和加入时的房间名是不是同一个字符串，例如一边写 `room:${id}`、另一边写 `${id}`，两边永远匹配不上。

单实例正常、扩容后部分用户收不到，说明请求落到了没有该连接的实例，需要启用 WebSocket Adapter 一章介绍的共享 Adapter。

下一章沿着一条 `room:join` 消息，把 Guard、Pipe、Interceptor 和 Filter 的执行顺序、异常转换和手动确认串起来。
