# WebSocketAdapter：Socket.IO、ws 与 Redis Adapter

Gateway 只描述事件和生命周期，不直接绑定某一种 WebSocket 协议库。

NestJS 通过 WebSocket Adapter 创建服务器、接管连接并把消息交给 Gateway。

项目默认使用 Socket.IO Adapter，后面接入多个实例时再讨论 Redis 广播 Adapter。

![NestJS 的 Gateway 通过 Adapter 连接到 Socket.IO、ws 或共享广播实现](../../assets/0301-1-adapter-layers.svg)

*图 1：应用层只依赖 Gateway 抽象，具体连接、房间和事件格式由 Adapter 实现。*

## 选择 Socket.IO 还是 ws

Socket.IO 自带房间、命名空间、确认回调、心跳和浏览器重连。

`ws` 更接近标准 WebSocket，依赖少，但房间管理和重连策略需要应用自己实现。

会议室需要按房间广播和浏览器断线重连，因此默认选择 Socket.IO。

在 `main.ts` 中显式安装与 HTTP 服务共用的适配器。

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
app.useWebSocketAdapter(new IoAdapter(app));
await app.listen(3000);
```

这段入口把 Socket.IO Adapter 绑定到当前应用实例。

传入 `app` 让 Adapter 复用 HTTP 服务器和关闭流程。

如果使用 `ws`，项目要安装 `@nestjs/platform-ws` 并改用 `WsAdapter`。

两种 Adapter 的 Gateway 装饰器写法相近，但协议、房间和客户端事件语义并不相同。

不要把 Socket.IO 客户端的 `emit` 和 `socket.on` 直接拿来连接纯 `ws` 服务。

## 多实例为什么需要 Redis Adapter

单个 Nest 进程的房间成员表保存在本机内存里。

实例 A 收到预订变更后调用 `server.to('room:r1').emit()`，只能找到连接在实例 A 的客户端。

连接在实例 B 的客户端没有收到消息，因为 B 不知道 A 刚发生了广播。

Redis Adapter 会让每个实例把广播消息发布到共享 Redis，其他实例订阅后再发给本机连接。

![多个应用实例通过 Redis 交换房间广播，客户端仍只连接一个实例](../../assets/0350-1-redis-adapter.svg)

*图 2：共享 Adapter 负责实例间广播，业务状态仍以数据库为准，Redis 不保存完整页面数据。*

Adapter 运行在主从发布订阅通道上，发送消息后不等待离线客户端。

客户端断线期间广播会丢失，重连后需要用 HTTP 快照补齐状态。

它不是消息队列，不能保证“每个用户必须收到且只收到一次”。

需要可靠通知时把事件写数据库或进入队列，再让在线通道只负责提示。

## 使用共享 Adapter 的边界

启用 Redis Adapter 前要安装对应的 Socket.IO Redis Adapter 包和 Redis 客户端。

每个实例都必须连接同一个 Redis，并使用相同的 key 前缀。

生产部署还要处理 Redis 断线、重连和 Adapter 关闭。

Socket.IO 的 HTTP long-polling 模式依赖会话黏性，负载均衡要开启 sticky session。

只使用 `transports: ['websocket']` 可以省掉 polling 的黏性要求，但客户端失去降级手段。

## 常见失败与恢复

单实例正常、扩容后部分用户收不到消息时，检查所有实例是否都启用同一个共享 Adapter。

本机广播正常但跨实例失败时，检查 Redis 地址、频道前缀和网络连通性。

Redis 断开期间不要等待广播自动补齐，重连后让客户端重新获取状态。

应用关闭时同时关闭 WebSocket 服务、Adapter 和 Redis 连接，避免 goroutine 或连接泄漏。

## 本章小结

Adapter 决定底层 WebSocket 库和广播实现，Gateway 只处理应用事件。

Socket.IO 适合当前会议室房间模型，`ws` 需要自行实现更多连接管理。

Redis Adapter 解决多实例广播扇出，不保证离线消息和业务数据一致性。

下一篇作为选读，介绍在需要服务端输出 HTML 时怎样接入 MVC 和模板。

## 参考链接

- [NestJS: WebSockets Adapters](https://docs.nestjs.com/websockets/adapter)
- [Socket.IO: Redis Adapter](https://socket.io/docs/v4/redis-adapter/)
- [Socket.IO: Using multiple nodes](https://socket.io/docs/v4/using-multiple-nodes/)
