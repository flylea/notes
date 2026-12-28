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

## 参考拆解：基于 Socket.IO room 实现群聊

下面保留参考教程的完整步骤、代码和截图，用来把概念和实际操作对应起来。

代码里出现的 TypeORM、MySQL、class-validator、Passport、@nestjs/jwt、Swagger 或 Express 写法属于参考项目背景；当前项目按 NestJS 12、NodeAdapter、Zod 4 与官方认证包编写，读到旧写法时只对照思路，不直接照抄进新项目。

上节学了 Nest 里如何创建 WebSocket 服务，这节我们实现下群聊功能。

微信我们可以在不同的群聊里聊天：

![图 3](../../assets/nest-ref/b6112f0294dd.gif)

*图 3：参考教程中与“微信我们可以在不同的群聊里聊天：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/78cbd671d30a44b493f1a22db475bd8a~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1856&h=990&s=850849&e=gif&f=43&b=fbfbfb)。*

如何实现这种功能呢？

这就要用到 socket.io 的 room 功能了。

socket.io 支持加入房间：

```js
socket.join('room666')
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

可以向对应房间发消息：

```js
serveer.to("room666").emit("新成员加入了群聊")
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

![图 4](../../assets/nest-ref/dbc4c1354e90.png)

*图 4：参考教程中与“可以向对应房间发消息：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d03109a9ec564ea2b9e5d272177fd954~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1116&h=652&s=46037&e=png&b=ffffff)。*

这样就实现了群聊功能。

我们来写一下：

```bash
nest new group-chat-room
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 5](../../assets/nest-ref/4f6c7a80cc48.png)

*图 5：参考教程中与“我们来写一下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7a38bb4f1a794b37a96bf10b8f6eef67~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=928&h=686&s=165382&e=png&b=010101)。*

进入项目，安装 websocket 的包：
```bash
npm i --save @nestjs/websockets @nestjs/platform-socket.io socket.io
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

然后创建个 websocket 模块：

```bash
nest g resource chatroom
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 6](../../assets/nest-ref/b5a71ecdb4ca.png)

*图 6：参考教程中与“然后创建个 websocket 模块：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b18987ef24a54aa5afd4c4aab283fe32~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=934&h=474&s=117958&e=png&b=191919)。*

注意，选择生成 WebSockets 类型的代码。

这样，基于 websocket 的 crud 代码就生成了：

![图 7](../../assets/nest-ref/eb25cee0e983.png)

*图 7：参考教程中与“这样，基于 websocket 的 crud 代码就生成了：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dac03b2dffcc4a268b907255fe039d19~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1334&h=1122&s=300426&e=png&b=1f1f1f)。*

这些我们上节写过。

在 main.ts 里支持下 pages 这个静态目录的访问：

```ts
import { NestApplication, NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { NestExpressApplication } from '@nestjs/platform-express';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.useStaticAssets('pages');
  await app.listen(3000);
}
bootstrap();
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

创建 pages/index.html

![图 8](../../assets/nest-ref/7b266c158477.png)

*图 8：参考教程中与“创建 pages/index.html”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3e13557d0dc1493eaad999b4db1b120f~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1916&h=796&s=240370&e=png&b=1d1d1d)。*

```html
<html>
  <head>
    <script src="https://cdn.socket.io/4.3.2/socket.io.min.js"></script>
    <script>
      const socket = io('http://localhost:3000');
      socket.on('connect', function() {
        console.log('Connected');

        socket.emit('findAllChatroom', function(data) {
            console.log('allChatroom', data);
        });
      });
      socket.on('disconnect', function() {
        console.log('Disconnected');
      });
    </script>
  </head>

  <body></body>
</html>

```

这段示例配合前面的步骤使用，可以对照下文说明观察执行结果。

把服务跑起来：

```bash
npm run start:dev
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 9](../../assets/nest-ref/234d9d619b03.png)

*图 9：参考教程中与“把服务跑起来：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dc04833e63b140d680fd6fe8d08cb6e4~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1936&h=512&s=243151&e=png&b=181818)。*

浏览器访问下：

![图 10](../../assets/nest-ref/e5bfc8820b8e.png)

*图 10：参考教程中与“浏览器访问下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bfb531bba221417dbe04ee68446e476c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1052&h=694&s=60891&e=png&b=ffffff)。*

![图 11](../../assets/nest-ref/1dd9a35efd02.png)

*图 11：参考教程中与“浏览器访问下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/aa24591ddcc24477a58710e6ea42c3f3~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=904&h=410&s=77022&e=png&b=1f1f1f)。*

打印了返回的消息。

然后我们实现下房间的功能：

```ts
import { MessageBody,SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway()
export class ChatroomGateway {
  @WebSocketServer() server: Server;

  @SubscribeMessage('joinRoom')
  joinRoom(client: Socket, room: string): void {
    console.log(room);
    client.join(room);
    this.server.to(room).emit('message', `新用户加入了 ${room} 房间`);
  }

  @SubscribeMessage('sendMessage')
  sendMessage(client: Socket, payload: any): void {
    console.log(payload);
    this.server.to(payload.room).emit('message', payload.message);
  }
}
```

添加一个 joinRoom 的路由，它接收 room 参数，把 client 加入对应房间。

然后给这个房间发送一个欢迎消息。

然后加一个 sendMessage 的路由，接收房间和消息，可以给对应 room 发送消息。

之前我们都是这样取消息：

![图 12](../../assets/nest-ref/1ac343e0b600.png)

*图 12：参考教程中与“之前我们都是这样取消息：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/04b029daad2f4cc69293547155b04335~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=494&h=122&s=32664&e=png&b=202020)。*

这两种是等价写法：

![图 13](../../assets/nest-ref/fa308da39874.png)

*图 13：参考教程中与“这两种是等价写法：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6164cd253d0144168db2937de8c714e6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1044&h=430&s=105891&e=png&b=1f1f1f)。*

然后我们在客户端也加入 room 功能：

```ts
<html>
  <head>
    <script src="https://cdn.socket.io/4.3.2/socket.io.min.js"></script>
    <script>
        const roomName = prompt('输入群聊名');
        if(roomName) {
            const socket = io('http://localhost:3000');
            socket.on('connect', function() {
                console.log('Connected');

                socket.emit('joinRoom', roomName);

                socket.on('message', (message) => {
                    console.log('收到来自房间的消息:', message);
                });

                socket.emit('sendMessage', { room: roomName, message: 'Hello, everyone!' });
            });
            socket.on('disconnect', function() {
                console.log('Disconnected');
            });
        } else {
            alert('请输入群聊名');
        }
    </script>
  </head>

  <body></body>
</html>
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

进入页面首先输入群聊名，然后加入对应房间，并发一个消息。

测试下：

打开页面，进入 aaa 房间，发送了一条消息：
![图 14](../../assets/nest-ref/d5ea9130b994.gif)

*图 14：参考教程中与“打开页面，进入 aaa 房间，发送了一条消息：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8b2fa67c8c6f470da1a228e4c516e99f~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2330&h=1190&s=391234&e=gif&f=33&b=fefefe)。*

再打开一个页面，进入 aaa 房间：

![图 15](../../assets/nest-ref/11f9c62ab73b.gif)

*图 15：参考教程中与“再打开一个页面，进入 aaa 房间：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0a36abc648794055abf56bb79f3555f2~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2330&h=1190&s=345205&e=gif&f=30&b=fefefe)。*

这时候之前那个房间就有 2 条消息了：

![图 16](../../assets/nest-ref/dfc3ef2778e2.png)

*图 16：参考教程中与“这时候之前那个房间就有 2 条消息了：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ad962768273b4329addecc1ac6ac7c20~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1046&h=518&s=76599&e=png&b=fefefe)。*

再打开一个页面，进入 bbb 房间，这时候之前的 aaa 房间并没有收到消息：

![图 17](../../assets/nest-ref/3c0d3dd13dba.gif)

*图 17：参考教程中与“再打开一个页面，进入 bbb 房间，这时候之前的 aaa 房间并没有收到消息…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9ce2856443d94522b05ab45a17aec725~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2330&h=1190&s=332133&e=gif&f=46&b=fefefe)。*

这样，群聊房间功能就实现了。

我们再完善一下：

首先 payload 都传入 room 和 nickName。

![图 18](../../assets/nest-ref/fbf9cc366dbc.png)

*图 18：参考教程中与“首先 payload 都传入 room 和 nickName。”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e1dd912e7b1a409eb56ff2781656c6ef~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1664&h=1028&s=277622&e=png&b=1f1f1f)。*

```ts
import { MessageBody,SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway()
export class ChatroomGateway {
  @WebSocketServer() server: Server;

  @SubscribeMessage('joinRoom')
  joinRoom(client: Socket, payload: any): void {
    console.log(payload.roomName);
    client.join(payload.roomName);
    this.server.to(payload.roomName).emit('message', {
      nickName: payload.nickName,
      message: `${payload.nickName} 加入了 ${payload.roomName} 房间`
    });
  }

  @SubscribeMessage('sendMessage')
  sendMessage(@MessageBody() payload: any): void {
    console.log(payload);
    this.server.to(payload.room).emit('message', { nickName: payload.nickName, message: payload.message});
  }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

然后改下 client：

```ts
<html>
  <head>
    <script src="https://cdn.socket.io/4.3.2/socket.io.min.js"></script>
  </head>
  <body>

    <div id="messageBox">
    </div>

    <input id="messageInput"/>
    <button id="sendMessage">发送</button>

    <script>
        const messageBox = document.getElementById('messageBox');
        const messageInput = document.getElementById('messageInput');
        const sendMessage = document.getElementById('sendMessage');

        const roomName = prompt('输入群聊名');
        const nickName = prompt('输入昵称');
        if(roomName && nickName) {
            const socket = io('http://localhost:3000');
            socket.on('connect', function() {
                console.log('Connected');

                socket.emit('joinRoom', { roomName, nickName});

                socket.on('message', (payload) => {
                    console.log('收到来自房间的消息:', payload);

                    const item = document.createElement('div');
                    item.className = 'message'
                    item.textContent = payload.nickName + ':  ' + payload.message;
                    messageBox.appendChild(item);
                });
            });

            sendMessage.onclick = function() {
                socket.emit('sendMessage', { room: roomName, nickName, message: messageInput.value });
            }

            socket.on('disconnect', function() {
                console.log('Disconnected');
            });
        }
    </script>
  </body>
</html>
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

进入页面输入群聊名和昵称。

加上 messageBox 用于显示消息。

在输入框输入内容，点击的时候发送消息。

测试下：

打开一个页面发消息：

![图 19](../../assets/nest-ref/db687ca50d51.gif)

*图 19：参考教程中与“打开一个页面发消息：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ce82af4dff494d04a83d7b240c88028b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2330&h=1190&s=535450&e=gif&f=68&b=fdfdfd)。*

再打开一个页面：

![图 20](../../assets/nest-ref/dbe8b17db9d0.gif)

*图 20：参考教程中与“再打开一个页面：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f013372d705049edaa8491c710beb7ee~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2330&h=1190&s=499130&e=gif&f=70&b=fdfdfd)。*

可以看到，另一个页面也收到消息了，因为这俩在一个房间。

我们进入其他房间发消息试试：

![图 21](../../assets/nest-ref/934b6d597dc7.gif)

*图 21：参考教程中与“我们进入其他房间发消息试试：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/92661f053938417bb5e3e4e3af905a03~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2330&h=1190&s=353709&e=gif&f=70&b=fdfdfd)。*

这时候另外两个页面就没收到消息了：

![图 22](../../assets/nest-ref/8eb5df479ee9.png)

*图 22：参考教程中与“这时候另外两个页面就没收到消息了：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/70802698f41d4d85a2784aa8f1f5ba4a~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=748&h=370&s=41575&e=png&b=fefefe)。*

因为在不同房间。

代码在[小册仓库](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/group-chat-room)。

## 本章小结

Adapter 决定底层 WebSocket 库和广播实现，Gateway 只处理应用事件。

Socket.IO 适合当前会议室房间模型，`ws` 需要自行实现更多连接管理。

Redis Adapter 解决多实例广播扇出，不保证离线消息和业务数据一致性。

下一篇作为选读，介绍在需要服务端输出 HTML 时怎样接入 MVC 和模板。

## 参考链接

- [NestJS: WebSockets Adapters](https://docs.nestjs.com/websockets/adapter)
- [Socket.IO: Redis Adapter](https://socket.io/docs/v4/redis-adapter/)
- [Socket.IO: Using multiple nodes](https://socket.io/docs/v4/using-multiple-nodes/)
