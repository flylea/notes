# WebSocketAdapter：Socket.IO、ws 与 Redis Adapter

单实例运行时，`MeetingGateway` 的 `server.to('room:xxx').emit()` 能把预订变化推给所有加入了房间的浏览器。
把 `meeting-api` 扩成两个实例后，用户 A 连在实例一、用户 B 连在实例二，审批请求落在实例一，B 的页面很可能一直收不到通知。
原因不在 Gateway 的事件名，而在 Socket.IO 的房间成员表只存在各自进程的内存里。
这一章从 Adapter 这一层解释连接和广播由谁实现，以及多实例部署时怎样把广播接到共享的 Redis 上。

![Gateway 描述消息处理，连接、房间与广播交给 WebSocketAdapter](../../assets/0510-1-ws-adapter-layers.svg)

*图 1：Gateway 描述消息处理，`IoAdapter` 负责 Socket.IO 的连接、房间和广播；共享 Redis Adapter 挂在 `IoAdapter` 上，Gateway 的房间调用不变，换成 `WsAdapter` 时依赖 Socket.IO 的房间和确认逻辑需要重写。*

## Adapter 负责什么

Gateway 上的 `@WebSocketGateway()`、`@SubscribeMessage()` 和 `@WebSocketServer()` 都只是 Nest 定义的元数据。
真正创建服务器、接收连接、把消息交给处理器、在连接关闭时清理资源的，是实现了 `WebSocketAdapter` 接口的适配器。

`IoAdapter` 把 Gateway 接到 Socket.IO 的 `Server` 上，`WsAdapter` 把它接到 `ws` 库，后续要讲的 Redis Adapter 也是挂在 `IoAdapter` 之上。

项目已经安装了 `@nestjs/platform-socket.io`，Nest 在启动时会自动加载 `IoAdapter`。
不传任何配置时，默认值已经够房间加入和普通广播使用，但默认值不一定适合生产流量，也可能需要在 `main.ts` 里显式指定适配器。
在创建应用之后、调用 `listen()` 之前安装自定义选项。

```ts
import { IoAdapter } from '@nestjs/platform-socket.io';

const app = await NestFactory.create(AppModule, new NodeAdapter());

app.useWebSocketAdapter(
  new IoAdapter(app, {
    maxConcurrentMessages: 200,
    maxWaitingMessages: 2000,
  }),
);

await app.listen(port, '0.0.0.0');
```

`IoAdapter` 接收当前应用实例后，会复用它的 HTTP 服务器和关闭流程，不需要再单独监听一个端口。
两个选项都在限制同一个客户端对同一个事件的并发量。

`maxConcurrentMessages` 默认是 1000，表示同一事件最多同时处理 1000 条消息，后面的消息进入等待；`maxWaitingMessages` 默认是 10000，等待队列超过上限时，服务器会断开这个客户端并记录一条警告日志。
这两个上限防的是一个客户端连续发送大量慢消息把内存堆满，不是用来限制不同用户之间的总流量。

显式传入 `IoAdapter` 还有一个容易遇到的限制：同一个 HTTP 服务器上，两个 Gateway 的 `path` 不能互相嵌套。
例如一个 Gateway 用默认的 `/socket.io`，另一个用 `/ws` 可以；一个用 `/ws`，另一个用 `/ws/admin` 会在启动时报错。

engine.io 会接管所有以该路径开头的握手请求，嵌套路径会让两个服务器争抢同一个连接。
需要区分业务域时用命名空间（`namespace`），或者改成 `/ws` 和 `/ws-admin` 这种不嵌套的路径。

如果项目里根本没有安装 `@nestjs/platform-socket.io` 也没有安装其他适配器包，Nest 启动找不到适配器会直接报错，不会静默地让 Gateway 失效。

所以排查“Gateway 没有监听”时，先看启动日志里有没有适配器加载失败，再检查模块有没有注册 Gateway。

## Socket.IO 与 ws 怎么选

`IoAdapter` 使用 Socket.IO，开箱提供房间（room）、命名空间、确认回调、心跳、浏览器自动重连和 HTTP long-polling 降级。
项目里的 `client.join()`、`server.to()` 和客户端 `emit()` 回调都依赖 Socket.IO 的这些能力，会议室的房间广播很自然地落在它上面。

`WsAdapter` 使用 `ws` 库，协议更接近浏览器原生 WebSocket，依赖更少，但房间、确认回调、心跳和重连策略都要应用自己实现。

项目当前只安装了 Socket.IO 平台包，没有安装 `@nestjs/platform-ws`。
要切换到 `ws`，先安装平台包和 `ws` 本身，再把入口里的适配器换成 `WsAdapter`。

```bash
pnpm add @nestjs/platform-ws ws
```

安装完成后，在入口文件里把适配器换成 `WsAdapter`。
模块注册方式不变，但 Gateway 里依赖 Socket.IO 的 `client.join()` 和 `import type { Server, Socket } from 'socket.io'` 都要跟着改。

```ts
import { WsAdapter } from '@nestjs/platform-ws';

app.useWebSocketAdapter(new WsAdapter(app));
```

换适配器不是只改一行导入，客户端也要从 `socket.io-client` 换成原生 `WebSocket` 或其他 `ws` 客户端。
房间分发、消息确认和断线重连的逻辑都要重新写。
这张表可以帮助判断当前功能是否值得切换。

| 能力 | Socket.IO（IoAdapter） | 原生 ws（WsAdapter） |
| --- | --- | --- |
| 房间广播 | 内置 `join`、`to`、`emit` | 需要自己维护连接集合 |
| 确认回调 | 处理器返回值自动确认或 `@Ack()` | 需要自己定义消息 ID 和应答格式 |
| 心跳与断线检测 | 内置心跳、自动重连 | 需要自己实现 |
| 传输降级 | polling 与 WebSocket | 只有 WebSocket |
| 当前项目 | 已安装 | 未安装 |

会议室需要按房间广播、客户端断线后自动重连，继续使用 Socket.IO 更省事。
如果外部系统只支持标准 WebSocket，或者连接数很少、只想控制协议细节，再考虑 `WsAdapter`；不要为了“协议更原生”把现有客户端代码全部重写。

## 多实例部署时的共享 Adapter

一个 Socket.IO 服务器在进程内维护一份“房间名到连接集合”的表。
实例一收到 `server.to('room:xxx').emit()` 时，它只查自己进程里的表，连接在实例二的浏览器不在表里，所以收不到。

如果负载均衡把不同用户的连接分到不同实例，同一个房间的成员会分散在两个进程里，单靠 `server.to()` 无法跨进程广播。

共享 Redis Adapter 的做法是：每个实例把广播消息发布到一个 Redis Pub/Sub 频道，其他实例订阅这个频道，收到后只把消息发给本机对应房间里的连接。
客户端仍然只连接其中一个实例，不需要知道其他实例的地址；房间成员表仍然各自维护，Redis 只负责在实例之间转发广播。

![多个 Nest 实例通过 Redis 发布订阅交换房间广播](../../assets/0350-1-redis-adapter.svg)

*图 2：客户端 A 和 B 分别连接实例一和实例二，实例一把广播发布到 Redis 频道，实例二收到后推给本机的房间成员；Redis 不保存离线消息。*

在 `IoAdapter` 上接入 Redis Adapter，需要先安装 Socket.IO 的 Redis 适配器包。
项目已经安装了 `ioredis`，不需要再装一个 Redis 客户端库；安装新包前先确认它的 peerDependencies 支持当前使用的 `ioredis` 主版本。

```bash
pnpm add @socket.io/redis-adapter
```

接入时的最小 Adapter 子类如下，项目当前没有安装 `@socket.io/redis-adapter`，把依赖装上之后再加入入口。
它继承 `IoAdapter`，在 `createIOServer()` 创建好 Socket.IO 服务器后，把服务器使用的 adapter 工厂换成 Redis 版本。

```ts
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';
import type { Server, ServerOptions } from 'socket.io';

export class RedisIoAdapter extends IoAdapter {
  private adapterFactory?: ReturnType<typeof createAdapter>;
  private pubClient?: Redis;
  private subClient?: Redis;

  async connectToRedis(url: string): Promise<void> {
    const pubClient = new Redis(url, { lazyConnect: true });
    const subClient = pubClient.duplicate();
    await Promise.all([pubClient.connect(), subClient.connect()]);
    this.pubClient = pubClient;
    this.subClient = subClient;
    this.adapterFactory = createAdapter(pubClient, subClient);
  }

  override createIOServer(port: number | undefined, options?: ServerOptions): Server {
    const server = super.createIOServer(port, options) as Server;
    if (this.adapterFactory) {
      server.adapter(this.adapterFactory);
    }
    return server;
  }

  override async dispose(): Promise<void> {
    await Promise.allSettled([this.pubClient?.quit(), this.subClient?.quit()]);
    await super.dispose();
  }
}
```

发布客户端和订阅客户端必须是两条独立的 Redis 连接。
订阅连接进入 Pub/Sub 模式后不能再执行普通的 Redis 命令。

`connectToRedis()` 在 `app.listen()` 之前执行，保证 `createIOServer()` 运行时 `adapterFactory` 已经准备好。
入口代码改成这样，Redis 地址继续从 `ConfigService` 读取，不要硬编码。

```ts
const adapter = new RedisIoAdapter(app);
await adapter.connectToRedis(config.getOrThrow<string>('redis.url'));
app.useWebSocketAdapter(adapter);
await app.listen(port, '0.0.0.0');
```

`dispose()` 会在应用关闭时退出两条 Redis 连接，`super.dispose()` 负责关闭 Socket.IO 服务器。
如果漏掉这一步，进程退出时 Redis 连接可能还挂着，重启部署时会在 Redis 上看到残留连接。

项目里的 `RedisService` 是为统计缓存设计的，未配置 `REDIS_URL` 时会降级成空操作。
WebSocket 多实例不能这样降级，Redis 不可用时跨实例广播就停了，需要监控和告警。

## 共享 Adapter 不能解决什么

Redis Adapter 只负责把在线实例之间的广播转发出去，它不保存离线消息。
客户端断线期间触发的事件不会排队，重连后也不会补发；页面恢复连接后应该重新通过 HTTP 请求一次会议室和预订列表，拿到当前状态。

它也不是消息队列，不提供“每个用户必须收到且只收到一次”的保证；真正需要可靠通知的业务，要把事件写入数据库或消息队列，在线通道只用来提示客户端去拉取。

如果 Socket.IO 还启用了 HTTP long-polling，负载均衡必须开启会话黏性（sticky session）。
这样同一个客户端的多次轮询请求才会落到同一个实例。

只使用 `transports: ['websocket']` 可以避免轮询阶段要求黏性，但客户端也就失去了 polling 降级能力；网络环境里有只能走 HTTP 代理的用户时，要提前确认他们能否建立 WebSocket。
反向代理除了要转发 WebSocket 的 Upgrade 头，还要把空闲超时设置得长于 Socket.IO 的心跳间隔，否则代理会先断开连接。

多实例验证时，分别用两个端口启动同一份应用，连接同一个 PostgreSQL 和 Redis。
浏览器 A 连接 `http://localhost:3001` 并加入某个会议室，浏览器 B 连接 `http://localhost:3002` 加入同一个会议室；通过 `3001` 的 HTTP 接口审批一条预订，观察两个页面的 `room:changed` 事件。

如果 A 收到了而 B 没收到，先确认两个实例都用了同一个 RedisIoAdapter、同一个 Redis 地址和同一个 key 前缀，再检查 Redis 的网络连通性。

## 常见失败与恢复

单实例时广播正常，部署两个实例后部分用户收不到消息，先确认每个实例都调用了 `app.useWebSocketAdapter()` 并连接同一个 Redis，而不是只有其中一个实例改了入口。
如果本机日志里能看到发布，但另一个实例没有收到，检查两个实例的 Redis 地址、数据库编号和适配器 key 前缀是否一致，再确认 Redis Pub/Sub 频道没有被网络策略拦截。

启动时报 `A gateway on path ... cannot share the HTTP server`，检查两个 Gateway 的 `path` 是否互相嵌套，改成命名空间或平级路径。
如果启动时报找不到适配器，检查 `@nestjs/platform-socket.io` 是否安装，以及 `import` 路径是否和已有依赖版本匹配。

客户端频繁被断开，日志里出现 `Disconnecting a client with more than "maxWaitingMessages"`，说明某个事件的处理速度跟不上发送速度。
先检查处理器里有没有慢查询或同步阻塞操作，再考虑调大 `maxWaitingMessages`；单纯调大上限只能把内存压力推迟，不能解决处理不过来。

通过代理访问时浏览器控制台报 WebSocket 握手失败，对照 [Nginx 常见业务场景](../../../nginx/11-常见业务场景.md) 检查 Upgrade、Connection 和超时配置。
只改了负载均衡但没有开启黏性会话时，轮询请求可能落到不同实例，表现为连接反复重建或房间状态时有时无；要么开启黏性会话，要么明确只使用 `transports: ['websocket']`。

Redis 断开期间广播会停止，不要把广播当成唯一的数据来源。
页面收不到推送时提供手动刷新入口，Redis 恢复后让客户端重新拉取状态；应用关闭时确认 `dispose()` 执行，避免重启后旧连接和 Pub/Sub 订阅残留。

下一章换一个输出方向：不返回 JSON，而是让 Nest 用模板引擎直接生成 HTML 页面，并观察全局 `ResponseInterceptor` 在视图渲染时还会带来什么影响。
