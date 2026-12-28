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

## 参考拆解：从零理解 WebSocket 协议与握手

实时的双向数据通信，我们一般会用 WebSocket 来做。

HTTP 的协议格式我们很清楚，就是 header、body 这些。

那 WebSocket 的协议格式是什么样的呢？

这节我们就用 Node 来实现下 WebSocket 协议的解析。

WebSocket 严格来说和 HTTP 没什么关系，是另外一种协议格式。

但是需要一次从 HTTP 到 WebSocket 的切换过程。

![图 3](../../assets/nest-ref/00399dc1fed6.webp)

*图 3：参考教程中与“WebSocket 严格来说和 HTTP 没什么关系，是另外一种协议格式。但…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/66a631eacea541b8a21077f3a70a7d30~tplv-k3u1fbpfcp-watermark.image?)。*

切换过程详细来说是这样的：

请求的时候带上这几个 header：

```text
Connection: Upgrade
Upgrade: websocket
Sec-WebSocket-Key: Ia3dQjfWrAug/6qm7mTZOg==
```

前两个很容易理解，就是升级到 websocket 协议的意思。

第三个 header 是保证安全用的一个 key。

服务端返回这样的 header：

```http
HTTP/1.1 101 Switching Protocols
Connection: Upgrade
Upgrade: websocket
Sec-WebSocket-Accept: JkE58n3uIigYDMvC+KsBbGZsp1A=
```

和请求 header 类似，Sec-WebSocket-Accept 是对请求带过来的 Sec-WebSocket-Key 处理之后的结果。

加入这个 header 的校验是为了确定对方一定是有 WebSocket 能力的，不然万一建立了连接对方却一直没消息，那不就白等了么。

那 Sec-WebSocket-Key 经过什么处理能得到 Sec-WebSocket-Accept 呢？

我用 node 实现了一下，是这样的：

```js
const crypto = require('crypto');

function hashKey(key) {
  const sha1 = crypto.createHash('sha1');
  sha1.update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11');
  return sha1.digest('base64');
}
```

也就是用客户端传过来的 key，加上一个固定的字符串，经过 sha1 加密之后，转成 base64 的结果。

这个字符串 258EAFA5-E914-47DA-95CA-C5AB0DC85B11 是固定的，不信你搜搜看：

![图 4](../../assets/nest-ref/cf5aea129813.webp)

*图 4：参考教程中与“这个字符串 258EAFA5-E914-47DA-95CA-C5AB0DC8…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ae1d0158cd7846baa748766f500df6ac~tplv-k3u1fbpfcp-watermark.image?)。*

随便找个有 websocket 的网站，比如知乎就有：

![图 5](../../assets/nest-ref/1d9287e545f5.webp)

*图 5：参考教程中与“随便找个有 websocket 的网站，比如知乎就有：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/216b4bd530414a98be20d24b48004e9c~tplv-k3u1fbpfcp-watermark.image?)。*

过滤出 ws 类型的请求，看看这几个 header，是不是就是前面说的那些。

这个 Sec-WebSocket-Key 是 wk60yiym2FEwCAMVZE3FgQ==

![图 6](../../assets/nest-ref/52f5a8806359.webp)

*图 6：参考教程中与“这个 Sec-WebSocket-Key 是 wk60yiym2FEwCAM…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/59c04c72059d4065af018e6fa569db42~tplv-k3u1fbpfcp-watermark.image?)。*

而响应的 Sec-WebSocket-Accept 是 XRfPnS+8xl11QWZherej/dkHPHM=

![图 7](../../assets/nest-ref/022b08d749d2.webp)

*图 7：参考教程中与“而响应的 Sec-WebSocket-Accept 是 XRfPnS+8xl…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/def6d4065c6a43fa9324a066df751c29~tplv-k3u1fbpfcp-watermark.image?)。*

我们算算看：

![图 8](../../assets/nest-ref/4b1d303999e7.webp)

*图 8：参考教程中与“我们算算看：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2f23d5f2866e4050bc868b8fd7f48fb0~tplv-k3u1fbpfcp-watermark.image?)。*

是不是一毛一样！

这就是 websocket 升级协议时候的 Sec-WebSocket-Key 对应的 Sec-WebSocket-Accept 的计算过程。

这一步之后就换到 websocket 的协议了，那是一个全新的协议：

勾选 message 这一栏可以看到传输的消息，可以是文本、可以是二进制：

![图 9](../../assets/nest-ref/f0b43ec61d7e.webp)

*图 9：参考教程中与“勾选 message 这一栏可以看到传输的消息，可以是文本、可以是二进制：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/619acacb8a394458a7d75fc7385891e8~tplv-k3u1fbpfcp-watermark.image?)。*

全新的协议？

那具体是什么样的协议呢？

这样的：

![图 10](../../assets/nest-ref/c12721098ceb.webp)

*图 10：参考教程中与“这样的：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f72a5f75c1964af38036e2afef51a35c~tplv-k3u1fbpfcp-watermark.image?)。*

大家习惯的 http 协议是 key:value 的 header 带个 body 的：

![图 11](../../assets/nest-ref/62d74f393365.webp)

*图 11：参考教程中与“大家习惯的 http 协议是 key:value 的 header 带个 b…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5062b7f961ab42ed9f3766ad4a8b6a3a~tplv-k3u1fbpfcp-watermark.image?)。*

它是文本协议，每个 header 都是容易理解的字符。

这样好懂是好懂，但是传输占的空间太大了。

而 websocket 是二进制协议，一个字节可以用来存储很多信息：

![图 12](../../assets/nest-ref/c4ee37470fca.webp)

*图 12：参考教程中与“而 websocket 是二进制协议，一个字节可以用来存储很多信息：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/671ce2ce334b4d68b4fdd781e132de37~tplv-k3u1fbpfcp-watermark.image?)。*

比如协议的第一个字节，就存储了 FIN（结束标志）、opcode（内容类型是 binary 还是 text）等信息。

第二个字节存储了 mask（是否有加密），payload（数据长度）。

仅仅两个字节，存储了多少信息呀！

这就是二进制协议比文本协议好的地方。

我们看到的 weboscket 的 message 的收发，其实底层都是拼成这样的格式。

![图 13](../../assets/nest-ref/d64de943aea1.webp)

*图 13：参考教程中与“我们看到的 weboscket 的 message 的收发，其实底层都是拼成…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9b136cc1654b42b4a9c1481666c01303~tplv-k3u1fbpfcp-watermark.image?)。*

只是浏览器帮我们解析了这种格式的协议数据。

这就是 weboscket 的全部流程了。

其实还是挺清晰的，一个切换协议的过程，然后是二进制的 weboscket 协议的收发。

那我们就用 Node.js 自己实现一个 websocket 服务器吧！

新建个项目：

```bash
mkdir my-websocket

cd my-websocket

npm init -y
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

在 src/ws.js 定义个 MyWebSocket 的 class：

```ts
const { EventEmitter } = require('events');
const http = require('http');

class MyWebsocket extends EventEmitter {
  constructor(options) {
    super(options);

    const server = http.createServer();
    server.listen(options.port || 8080);

    server.on('upgrade', (req, socket) => {

    });
  }
}
```

继承 EventEmitter 是为了可以用 emit 发送一些事件，外界可以通过 on 监听这个事件来处理。

我们在构造函数里创建了一个 http 服务，当 ungrade 事件发生，也就是收到了 Connection: upgrade 的 header 的时候，返回切换协议的 header。

返回的 header 前面已经见过了，就是要对 sec-websocket-key 做下处理。

![图 14](../../assets/nest-ref/76a8475961f4.webp)

*图 14：参考教程中与“返回的 header 前面已经见过了，就是要对 sec-websocket-…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bf421f86affa47a6832bff77dbc3bbb7~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1174&h=1116&s=184085&e=png&b=1f1f1f)。*

```ts
server.on('upgrade', (req, socket) => {
  this.socket = socket;
  socket.setKeepAlive(true);

  const resHeaders = [
    'HTTP/1.1 101 Switching Protocols',
    'Upgrade: websocket',
    'Connection: Upgrade',
    'Sec-WebSocket-Accept: ' + hashKey(req.headers['sec-websocket-key']),
    '',
    ''
  ].join('\r\n');
  socket.write(resHeaders);

  socket.on('data', (data) => {
    console.log(data)
  });
  socket.on('close', (error) => {
      this.emit('close');
  });
});
```

我们拿到 socket，返回上面的 header，其中 key 做的处理就是前面聊过的算法：

```js
function hashKey(key) {
  const sha1 = crypto.createHash('sha1');
  sha1.update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11');
  return sha1.digest('base64');
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

就这么简单，就已经完成协议切换了。

不信我们试试看。

新建 src/index.js，引入我们实现的 ws 服务器，跑起来：

```ts
const MyWebSocket = require('./ws');
const ws = new MyWebSocket({ port: 8080 });

ws.on('data', (data) => {
  console.log('receive data:' + data);
});

ws.on('close', (code, reason) => {
  console.log('close:', code, reason);
});
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

![图 15](../../assets/nest-ref/3b753f9d708b.webp)

*图 15：参考教程中与“新建 src/index.js，引入我们实现的 ws 服务器，跑起来：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c35e2304a71b479aba9852ba955eedd0~tplv-k3u1fbpfcp-watermark.image?)。*

然后新建这样一个 index.html：

```html
<!DOCTYPE HTML>
<html>
<body>
    <script>
        const ws = new WebSocket("ws://localhost:8080");

        ws.onopen = function () {
            ws.send("发送数据");
            setTimeout(() => {
                ws.send("发送数据 2");
            }, 3000)
        };

        ws.onmessage = function (evt) {
            console.log(evt)
        };

        ws.onclose = function () {
        };
    </script>
</body>

</html>
```

这段示例配合前面的步骤使用，可以对照下文说明观察执行结果。

用浏览器的 WebSocket api 建立连接，发送消息。

起个静态服务：
```bash
npx http-server .
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

然后浏览器访问这个 html：

这时打开 devtools 你就会发现协议切换成功了：

![图 16](../../assets/nest-ref/9353e3bfa8f1.webp)

*图 16：参考教程中与“这时打开 devtools 你就会发现协议切换成功了：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9c4a9f221d6641e89449111a4657e6cd~tplv-k3u1fbpfcp-watermark.image?)。*

这 3 个 header 还有 101 状态码都是我们返回的。

message 里也可以看到发送的消息：

![图 17](../../assets/nest-ref/29c644573ced.webp)

*图 17：参考教程中与“message 里也可以看到发送的消息：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/058fd50aafec4eb18f9d0ada62efc07d~tplv-k3u1fbpfcp-watermark.image?)。*

再去服务端看看，也收到了这个消息：

![图 18](../../assets/nest-ref/a9a6c45ef3e8.webp)

*图 18：参考教程中与“再去服务端看看，也收到了这个消息：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e9d356cfd40341a1a59fc7119b0ea509~tplv-k3u1fbpfcp-watermark.image?)。*

只不过是 Buffer 的，也就是二进制的。

接下来只要按照协议格式解析这个 Buffer，并且生成响应格式的协议数据 Buffer 返回就可以收发 websocket 数据了。

这一部分还是比较麻烦的，我们一点点来看。

![图 19](../../assets/nest-ref/17f62c383e5e.webp)

*图 19：参考教程中与“这一部分还是比较麻烦的，我们一点点来看。”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2fb528c7bc8a41cda747ebe9de2d66f9~tplv-k3u1fbpfcp-watermark.image?)。*

我们需要第一个字节的后四位，也就是 opcode。

这样写：

![图 20](../../assets/nest-ref/d27e79845907.webp)

*图 20：参考教程中与“这样写：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/34e4c466a7e14b8c8d57ed744f672d0d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=696&h=134&s=29918&e=png&b=202020)。*

```js
const byte1 = bufferData.readUInt8(0);
let opcode = byte1 & 0x0f;
```

读取 8 位无符号整数的内容，也就是一个字节的内容。

参数是偏移的字节，这里是 0。

通过位运算取出后四位，这就是 opcode 了。

然后再处理第二个字节：

![图 21](../../assets/nest-ref/33a0690be008.webp)

*图 21：参考教程中与“然后再处理第二个字节：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/229e839639814184ab2d4d928f8bdd6b~tplv-k3u1fbpfcp-watermark.image?)。*

第一位是 mask 标志位，后 7 位是 payload 长度。

可以这样取：

![图 22](../../assets/nest-ref/33e81036d567.webp)

*图 22：参考教程中与“可以这样取：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/197fb1f48fd84da3b984666c8280d092~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=870&h=444&s=83058&e=png&b=1f1f1f)。*

```js
const byte2 = bufferData.readUInt8(1);
const str2 = byte2.toString(2);
const MASK = str2[0];
let payloadLength = parseInt(str2.substring(1), 2);
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

还是用 buffer.readUInt8 读取一个字节的内容。

先转成二进制字符串，这时第一位就是 mask，然后再截取后 7 位的子串，parseInt 成数字，这就是 payload 长度了。

这样前两个字节的协议内容就解析完了。

有同学可能问了，后面咋还有俩 payload 长度呢？

![图 23](../../assets/nest-ref/08855d066218.webp)

*图 23：参考教程中与“有同学可能问了，后面咋还有俩 payload 长度呢？”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f06445633ac34228810660211b20e417~tplv-k3u1fbpfcp-watermark.image?)。*

这是因为数据不一定有多长，可能需要 16 位存长度，可能需要 32 位。

于是 websocket 协议就规定了如果那个 7 位的内容不超过 125，那它就是 payload 长度。

如果 7 位的内容是 126，那就不用它了，用后面的 16 位的内容作为 payload 长度。

如果 7 位的内容是 127，也不用它了，用后面那个 64 位的内容作为 payload 长度。

其实还是容易理解的，就是 3 个 if else。

用代码写出来就是这样的：

![图 24](../../assets/nest-ref/e41f65c4839a.webp)

*图 24：参考教程中与“用代码写出来就是这样的：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f795a70851b141e3a790f95fb610c92d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=844&h=682&s=133340&e=png&b=1f1f1f)。*

```js
let payloadLength = parseInt(str2.substring(1), 2);

let curByteIndex = 2;

if (payloadLength === 126) {
  payloadLength = bufferData.readUInt16BE(2);
  curByteIndex += 2;
} else if (payloadLength === 127) {
  payloadLength = bufferData.readBigUInt64BE(2);
  curByteIndex += 8;
}
```

这里的 curByteIndex 是存储当前处理到第几个字节的。

如果是 126，那就从第 3 个字节开始，读取 2 个字节也就是 16 位的长度，用 buffer.readUInt16BE 方法。

如果是 127，那就从第 3 个字节开始，读取 8 个字节也就是 64 位的长度，用 buffer.readBigUInt64BE 方法。

![图 25](../../assets/nest-ref/8071a101524d.webp)

*图 25：参考教程中与“如果是 127，那就从第 3 个字节开始，读取 8 个字节也就是 64 位的…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c3826c3ca5a54ed7877bbbf35d572d79~tplv-k3u1fbpfcp-watermark.image?)。*

这样就拿到了 payload 的长度，然后再用这个长度去截取内容就好了。

但在读取数据之前，还有个 mask 要处理，这个是用来给内容解密的：

![图 26](../../assets/nest-ref/61a3ee89c4bb.webp)

*图 26：参考教程中与“但在读取数据之前，还有个 mask 要处理，这个是用来给内容解密的：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/27395e22f9a64d4e84c1df5831c29af7~tplv-k3u1fbpfcp-watermark.image?)。*

读 4 个字节，就是 mask key。

再后面的就可以根据 payload 长度读出来。

![图 27](../../assets/nest-ref/07476538f8be.webp)

*图 27：参考教程中与“再后面的就可以根据 payload 长度读出来。”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a7658325b7184ca29052ab1683c31b37~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1274&h=1002&s=211039&e=png&b=1f1f1f)。*

```js
let realData = null;

if (MASK) {
  const maskKey = bufferData.slice(curByteIndex, curByteIndex + 4);
  curByteIndex += 4;
  const payloadData = bufferData.slice(curByteIndex, curByteIndex + payloadLength);
  realData = handleMask(maskKey, payloadData);
} else {
  realData = bufferData.slice(curByteIndex, curByteIndex + payloadLength);;
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

然后用 mask key 来解密数据。

这个算法也是固定的，用每个字节的 mask key 和数据的每一位做按位异或就好了：

```js
function handleMask(maskBytes, data) {
  const payload = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i++) {
    payload[i] = maskBytes[i % 4] ^ data[i];
  }
  return payload;
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

这样，我们就拿到了最终的数据！

但是传给处理程序之前，还要根据类型来处理下，因为内容分几种类型，也就是 opcode 有几种值：

```ts
const OPCODES = {
  CONTINUE: 0,
  TEXT: 1, // 文本
  BINARY: 2, // 二进制
  CLOSE: 8,
  PING: 9,
  PONG: 10,
};
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

我们只处理文本和二进制就好了：

![图 28](../../assets/nest-ref/d5f97400cef6.webp)

*图 28：参考教程中与“我们只处理文本和二进制就好了：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/771a6c91a0ca4c06b538affb5fd2a4cf~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=942&h=964&s=127832&e=png&b=1f1f1f)。*

```ts
handleRealData(opcode, realDataBuffer) {
    switch (opcode) {
      case OPCODES.TEXT:
        this.emit('data', realDataBuffer.toString('utf8'));
        break;
      case OPCODES.BINARY:
        this.emit('data', realDataBuffer);
        break;
      default:
        this.emit('close');
        break;
    }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

文本就转成 utf-8 的字符串，二进制数据就直接用 buffer 的数据。

这样，处理程序里就能拿到解析后的数据。

我们来试一下：

之前我们已经能拿到 weboscket 协议内容的 buffer 了：

![图 29](../../assets/nest-ref/7de1113cf3af.webp)

*图 29：参考教程中与“之前我们已经能拿到 weboscket 协议内容的 buffer 了：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/986ae0fe1860438089a8c4077b11086c~tplv-k3u1fbpfcp-watermark.image?)。*

而现在我们能正确解析出其中的数据：

![图 30](../../assets/nest-ref/9f5db0e13190.webp)

*图 30：参考教程中与“而现在我们能正确解析出其中的数据：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1b8c4d7d06e548e19f2a270c0911ae6e~tplv-k3u1fbpfcp-watermark.image?)。*

至此，我们 websocket 协议的解析成功了！

这样的协议格式的数据叫做 frame，也就是帧：

![图 31](../../assets/nest-ref/6762e0ee0985.webp)

*图 31：参考教程中与“这样的协议格式的数据叫做 frame，也就是帧：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7c0858debd3d456f9280491f8bd0183b~tplv-k3u1fbpfcp-watermark.image?)。*

解析可以了，接下来我们再实现数据的发送。

发送也是构造一样的 frame 格式。

定义这样一个 send 方法：

![图 32](../../assets/nest-ref/ace2d9c99231.webp)

*图 32：参考教程中与“定义这样一个 send 方法：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8a52f2e34f444b3f8be01a90fb04146e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1050&h=900&s=175121&e=png&b=1f1f1f)。*

```js
send(data) {
    let opcode;
    let buffer;
    if (Buffer.isBuffer(data)) {
      opcode = OPCODES.BINARY;
      buffer = data;
    } else if (typeof data === 'string') {
      opcode = OPCODES.TEXT;
      buffer = Buffer.from(data, 'utf8');
    } else {
      console.error('暂不支持发送的数据类型')
    }
    this.doSend(opcode, buffer);
}

doSend(opcode, bufferDatafer) {
   this.socket.write(encodeMessage(opcode, bufferDatafer));
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

根据发送的是文本还是二进制数据来对内容作处理。

然后构造 websocket 的 frame：

![图 33](../../assets/nest-ref/c28462e198b9.webp)

*图 33：参考教程中与“然后构造 websocket 的 frame：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8204b6730fea4c80afd363dd0b31fc45~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1142&h=994&s=177010&e=png&b=1f1f1f)。*

```js
function encodeMessage(opcode, payload) {
  //payload.length < 126
  let bufferData = Buffer.alloc(payload.length + 2 + 0);;

  let byte1 = parseInt('10000000', 2) | opcode; // 设置 FIN 为 1
  let byte2 = payload.length;

  bufferData.writeUInt8(byte1, 0);
  bufferData.writeUInt8(byte2, 1);

  payload.copy(bufferData, 2);

  return bufferData;
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

我们只处理数据长度小于 125 的情况。

第一个字节是 opcode，我们把第一位置 1，通过按位或的方式。

![图 34](../../assets/nest-ref/f559c8d72eb9.webp)

*图 34：参考教程中与“第一个字节是 opcode，我们把第一位置 1，通过按位或的方式。”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/321a0f569d23446c858afad9347232df~tplv-k3u1fbpfcp-watermark.image?)。*

服务端给客户端回消息不需要 mask，所以第二个字节就是 payload 长度。

分别把这前两个字节的数据写到 buffer 里，指定不同的 offset：

```js
bufferData.writeUInt8(byte1, 0);
bufferData.writeUInt8(byte2, 1);
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

之后把 payload 数据放在后面：

```js
 payload.copy(bufferData, 2);
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

这样一个 websocket 的 frame 就构造完了。

我们试一下：

![图 35](../../assets/nest-ref/c204955a47fb.webp)

*图 35：参考教程中与“我们试一下：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0803bb0e24034191973a497395c1ff56~tplv-k3u1fbpfcp-watermark.image?)。*

收到客户端消息后，每两秒回一个消息。

![图 36](../../assets/nest-ref/a463c936eb87.gif)

*图 36：参考教程中与“收到客户端消息后，每两秒回一个消息。”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cac293a1bb7f47cca0fe4743dbcc9160~tplv-k3u1fbpfcp-watermark.image?)。*

收发消息都成功了！

就这样，我们自己实现了一个 websocket 服务器，实现了 websocket 协议的解析和生成！

完整代码如下：

MyWebSocket:

```ts
//ws.js
const { EventEmitter } = require('events');
const http = require('http');
const crypto = require('crypto');

function hashKey(key) {
  const sha1 = crypto.createHash('sha1');
  sha1.update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11');
  return sha1.digest('base64');
}

function handleMask(maskBytes, data) {
  const payload = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i++) {
    payload[i] = maskBytes[i % 4] ^ data[i];
  }
  return payload;
}

const OPCODES = {
  CONTINUE: 0,
  TEXT: 1,
  BINARY: 2,
  CLOSE: 8,
  PING: 9,
  PONG: 10,
};

function encodeMessage(opcode, payload) {
  //payload.length < 126
  let bufferData = Buffer.alloc(payload.length + 2 + 0);;

  let byte1 = parseInt('10000000', 2) | opcode; // 设置 FIN 为 1
  let byte2 = payload.length;

  bufferData.writeUInt8(byte1, 0);
  bufferData.writeUInt8(byte2, 1);

  payload.copy(bufferData, 2);

  return bufferData;
}

class MyWebsocket extends EventEmitter {
  constructor(options) {
    super(options);

    const server = http.createServer();
    server.listen(options.port || 8080);

    server.on('upgrade', (req, socket) => {
      this.socket = socket;
      socket.setKeepAlive(true);

      const resHeaders = [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        'Sec-WebSocket-Accept: ' + hashKey(req.headers['sec-websocket-key']),
        '',
        ''
      ].join('\r\n');
      socket.write(resHeaders);

      socket.on('data', (data) => {
        this.processData(data);
        // console.log(data);
      });
      socket.on('close', (error) => {
          this.emit('close');
      });
    });
  }

  handleRealData(opcode, realDataBuffer) {
    switch (opcode) {
      case OPCODES.TEXT:
        this.emit('data', realDataBuffer.toString('utf8'));
        break;
      case OPCODES.BINARY:
        this.emit('data', realDataBuffer);
        break;
      default:
        this.emit('close');
        break;
    }
  }

  processData(bufferData) {
    const byte1 = bufferData.readUInt8(0);
    let opcode = byte1 & 0x0f;

    const byte2 = bufferData.readUInt8(1);
    const str2 = byte2.toString(2);
    const MASK = str2[0];

    let curByteIndex = 2;

    let payloadLength = parseInt(str2.substring(1), 2);
    if (payloadLength === 126) {
      payloadLength = bufferData.readUInt16BE(2);
      curByteIndex += 2;
    } else if (payloadLength === 127) {
      payloadLength = bufferData.readBigUInt64BE(2);
      curByteIndex += 8;
    }

    let realData = null;

    if (MASK) {
      const maskKey = bufferData.slice(curByteIndex, curByteIndex + 4);
      curByteIndex += 4;
      const payloadData = bufferData.slice(curByteIndex, curByteIndex + payloadLength);
      realData = handleMask(maskKey, payloadData);
    }

    this.handleRealData(opcode, realData);
  }

  send(data) {
    let opcode;
    let buffer;
    if (Buffer.isBuffer(data)) {
      opcode = OPCODES.BINARY;
      buffer = data;
    } else if (typeof data === 'string') {
      opcode = OPCODES.TEXT;
      buffer = Buffer.from(data, 'utf8');
    } else {
      console.error('暂不支持发送的数据类型')
    }
    this.doSend(opcode, buffer);
  }

  doSend(opcode, bufferDatafer) {
    this.socket.write(encodeMessage(opcode, bufferDatafer));
  }
}

module.exports = MyWebsocket;
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

Index：

```ts
const MyWebSocket = require('./ws');
const ws = new MyWebSocket({ port: 8080 });

ws.on('data', (data) => {
  console.log('receive data:' + data);
  setInterval(() => {
    ws.send(data + ' ' + Date.now());
  }, 2000)
});

ws.on('close', (code, reason) => {
  console.log('close:', code, reason);
});
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

html:
```html
<!DOCTYPE HTML>
<html>
<body>
    <script>
        const ws = new WebSocket("ws://localhost:8080");

        ws.onopen = function () {
            ws.send("发送数据");
            setTimeout(() => {
                ws.send("发送数据 2");
            }, 3000)
        };

        ws.onmessage = function (evt) {
            console.log(evt)
        };

        ws.onclose = function () {
        };
    </script>
</body>

</html>
```

这段示例配合前面的步骤使用，可以对照下文说明观察执行结果。

案例代码在[小册仓库](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/my-websocket)。

## 参考拆解：Nest 开发 WebSocket 服务

下面保留参考教程的完整步骤、代码和截图，用来把概念和实际操作对应起来。

代码里出现的 TypeORM、MySQL、class-validator、Passport、@nestjs/jwt、Swagger 或 Express 写法属于参考项目背景；当前项目按 NestJS 12、NodeAdapter、Zod 4 与官方认证包编写，读到旧写法时只对照思路，不直接照抄进新项目。

我们最常用的网络协议是 HTTP，它是一问一答的模式，客户端发送请求，服务端返回响应。

![图 37](../../assets/nest-ref/81861200ccb8.webp)

*图 37：参考教程中与“我们最常用的网络协议是 HTTP，它是一问一答的模式，客户端发送请求，服务端…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6da9b16984df497f885b585c1a0ae229~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1058&h=682&s=56511&e=png&b=ffffff)。*

有时候也会用 Server Sent Event，它是基于 HTTP 的，客户端发送请求，服务端返回 text/event-stream 类型的响应，可以多次返回数据。

![图 38](../../assets/nest-ref/364b5960fd04.webp)

*图 38：参考教程中与“有时候也会用 Server Sent Event，它是基于 HTTP 的，客…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8d99ee4d7ad0471db06cb16280001d77~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1294&h=832&e=png&b=ffffff)。*

但是 HTTP 不能服务端向客户端推送数据，SSE 适合一次请求之后服务端多次推送数据的场景。

类似聊天室这种，需要实时的双向通信的场景，还是得用 WebSocket。

![图 39](../../assets/nest-ref/f979515ef4c4.webp)

*图 39：参考教程中与“类似聊天室这种，需要实时的双向通信的场景，还是得用 WebSocket。”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d77dfe73e74d4fac89f8747266c01cd1~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1260&h=810&e=png&b=ffffff)。*

在 Nest 里实现 WebSocket 的服务还是很简单的。

我们创建个项目：

```bash
nest new nest-websocket
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 40](../../assets/nest-ref/e73e21a37ad8.webp)

*图 40：参考教程中与“我们创建个项目：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/72fad8b1901b45c5bb0b76b2dac096eb~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=954&h=698&s=164649&e=png&b=010101)。*

进入项目，安装用到的包：

```bash
npm i --save @nestjs/websockets @nestjs/platform-socket.io
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

然后创建个 websocket 模块：

```bash
nest g resource aaa
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 41](../../assets/nest-ref/d501235cad18.webp)

*图 41：参考教程中与“然后创建个 websocket 模块：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/935142a52e374c62859b0127dc3c8b37~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=958&h=426&s=107584&e=png&b=191919)。*

生成的代码很容易看懂：

![图 42](../../assets/nest-ref/5ced875a954c.webp)

*图 42：参考教程中与“生成的代码很容易看懂：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ee0f45755ff4410998795c9f1da2d632~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1170&h=1130&s=280664&e=png&b=1f1f1f)。*

@WebSocketGateWay 声明这是一个处理 weboscket 的类。

默认的端口和 http 服务 app.listen 的那个端口一样。

然后 @SubscribeMessage 是指定处理的消息。

通过 @MessageBody 取出传过来的消息内容。

分别声明了 find、create、update、remove 这些 CRUD 的消息类型。

具体的实现在 AaaService 里：

![图 43](../../assets/nest-ref/3e9ab4c511e4.webp)

*图 43：参考教程中与“具体的实现在 AaaService 里：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/74be7181e8674a7a9003afdd10100178~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1020&h=1008&s=182754&e=png&b=1f1f1f)。*

然后我们加一下客户端代码，跑起来试试。

添加 pages/index.html

```html
<html>
  <head>
    <script src="https://cdn.socket.io/4.3.2/socket.io.min.js" integrity="sha384-KAZ4DtjNhLChOB/hxXuKqhMLYvx3b5MlT55xPEiNmREKRzeEm+RVPlTnAn0ajQNs" crossorigin="anonymous"></script>
    <script>
      const socket = io('http://localhost:3000');
      socket.on('connect', function() {
        console.log('Connected');

        socket.emit('findAllAaa', response =>
          console.log('findAllAaa', response),
        );

        socket.emit('findOneAaa', 1, response =>
          console.log('findOneAaa', response),
        );

        socket.emit('createAaa', {name: 'guang'},response =>
          console.log('createAaa', response),
        );

        socket.emit('updateAaa',{id: 2, name: 'dong'},response =>
          console.log('updateAaa', response),
        );

        socket.emit('removeAaa', 2,response =>
          console.log('removeAaa', response),
        );
      });
      socket.on('disconnect', function() {
        console.log('Disconnected');
      });
    </script>
  </head>

  <body></body>
</html>
```

这段代码也比较容易看懂，就是用 socket.io 来连接 ws 服务端。

connect 之后，分别发送 find、remove、update 等消息。

然后在 main.ts 里支持下这个 pages 静态目录的访问：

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

把服务跑起来：

```bash
npm run start:dev
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 44](../../assets/nest-ref/8e1516633b66.webp)

*图 44：参考教程中与“把服务跑起来：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e54288524c5c458e8f1623883f190333~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1776&h=554&s=243746&e=png&b=181818)。*

浏览器访问下 http://localhost:3000

![图 45](../../assets/nest-ref/28083da7be54.webp)

*图 45：参考教程中与“浏览器访问下 http://localhost:3000”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1888dd8944bd4cd08a59579a9320e825~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=978&h=972&s=97892&e=png&b=fefefe)。*

可以看到，CRUD 方法都有了正确的响应。

在 Nest 里写 WebSocket 服务就这么简单。

那如果响应接受和返回消息不想用同样的名字呢？

这样：

![图 46](../../assets/nest-ref/c2dd819b8b0a.webp)

*图 46：参考教程中与“这样：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7a362ed2d7e74839a5f384da5de5a078~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=912&h=610&s=127164&e=png&b=202020)。*

分别指定 event 和 data。

这时候原来的代码就收不到 findAll 返回的消息了：

![图 47](../../assets/nest-ref/1f0540b29d88.webp)

*图 47：参考教程中与“这时候原来的代码就收不到 findAll 返回的消息了：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/66f6642d80544f7e8d4e93cfe4a5787c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=986&h=956&s=90176&e=png&b=fefefe)。*

因为返回的消息是 guang，可以加一下这个事件的监听：

![图 48](../../assets/nest-ref/52b12bc9b9a1.webp)

*图 48：参考教程中与“因为返回的消息是 guang，可以加一下这个事件的监听：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/296d293e676742c987b55aa8057d1905~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=806&h=482&s=97323&e=png&b=1f1f1f)。*

```js
socket.on('guang', function(data) {
    console.log('guang', data);
});
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

这样就收到消息了：

![图 49](../../assets/nest-ref/90b602c320bd.webp)

*图 49：参考教程中与“这样就收到消息了：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/46ac2ba29cbb43f0a221e5bd705bf35d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=966&h=962&s=95949&e=png&b=fefefe)。*

那如果我不是马上发送消息，而是过几秒再发呢？

这就要返回 rxjs 的 Observer 了：

![图 50](../../assets/nest-ref/8dcb59300da7.webp)

*图 50：参考教程中与“这就要返回 rxjs 的 Observer 了：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b1468d5c160148178c339270825e02e3~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1120&h=810&s=160555&e=png&b=1f1f1f)。*

```ts
@SubscribeMessage('findAllAaa')
findAll() {
    return new Observable((observer) => {
      observer.next({ event: 'guang', data: { msg: 'aaa'} });

      setTimeout(() => {
        observer.next({ event: 'guang', data: { msg: 'bbb'} });
      }, 2000);

      setTimeout(() => {
        observer.next({ event: 'guang', data: { msg: 'ccc'} });
      }, 5000);
    });
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

测试下：

可以看到，2s、5s 的时候，收到了服务端传过来的消息。

![图 51](../../assets/nest-ref/995bc976c92f.gif)

*图 51：参考教程中与“可以看到，2s、5s 的时候，收到了服务端传过来的消息。”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3e6bb22a986b4fb39c2def618eff5561~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=922&h=672&s=65781&e=gif&f=27&b=fefefe)。*

有这些就足够用了，websocket 是用来双向实时通信的。

当然，如果你想用具体平台的 api，也可以注入实例。

安装 socket.io（Nest 默认使用 socket.io 包实现 WebSocket 功能）
```bash
npm install socket.io
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 52](../../assets/nest-ref/4b3aa0862fa4.webp)

*图 52：参考教程中与“安装 socket.io（Nest 默认使用 socket.io 包实现 W…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7cf4aba85c7045d78df8519a16986f39~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1198&h=856&s=207195&e=png&b=1f1f1f)。*

```ts
@SubscribeMessage('findOneAaa')
findOne(@MessageBody() id: number, @ConnectedSocket() server: Server) {

    server.emit('guang', 666);
    return this.aaaService.findOne(id);
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

![图 53](../../assets/nest-ref/4fb6be3e43e9.webp)

*图 53：参考教程中与“安装 socket.io（Nest 默认使用 socket.io 包实现 W…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/593aa19c68f244019cab9c2455f0c933~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=816&h=762&s=58989&e=png&b=ffffff)。*

这样也可以，但是和具体的平台耦合了，不建议这样写。

除了 @ConnectedSocket 装饰器注入实例，也可以用 @WebSocketServer 注入实例：

![图 54](../../assets/nest-ref/508466860d9c.webp)

*图 54：参考教程中与“除了 @ConnectedSocket 装饰器注入实例，也可以用 @WebS…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a1d9098eaae24585b6c7701ad6a1453e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=996&h=734&s=187879&e=png&b=1f1f1f)。*

```ts
@WebSocketServer()
server: Server;

@SubscribeMessage('createAaa')
create(@MessageBody() createAaaDto: CreateAaaDto) {
    this.server.emit('guang', 777);
    return this.aaaService.create(createAaaDto);
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

![图 55](../../assets/nest-ref/5635293050e5.webp)

*图 55：参考教程中与“除了 @ConnectedSocket 装饰器注入实例，也可以用 @WebS…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/417aaf0a8e7e44fc9ef65e903f8d15a8~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=780&h=850&s=68755&e=png&b=fefefe)。*

同样，也是不建议用的。

此外，服务端也有 connected、disconnected 等生命周期函数：

![图 56](../../assets/nest-ref/22ce29206de3.webp)

*图 56：参考教程中与“此外，服务端也有 connected、disconnected 等生命周期函…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/831abbd32acd42c890ec043663ee9385~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1390&h=446&s=92366&e=png&b=1f1f1f)。*

```ts
@WebSocketGateway()
export class AaaGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect{

  handleDisconnect(client: Server) {
  }

  handleConnection(client: Server, ...args: any[]) {
  }

  afterInit(server: Server) {
  }
}
```

分别实现 OnGatewayInit、OnGatewayConnection、OnGatewayDisconnect 接口。

在生命周期函数里可以拿到实例对象。

案例代码上传了[小册仓库](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/nest-websocket)。

## 本章小结

Gateway 负责连接、事件、房间和生命周期，业务权限仍由 Guard 与 Service 判断。

令牌放在握手认证里尽早拒绝无效连接，消息进入处理器前仍要检查具体资源。

实时广播只提示状态变化，重连后以 HTTP 获取的完整状态为准。

下一篇把 Guard、Pipe、Interceptor 和异常过滤器放进 WebSocket 消息链。

## 参考链接

- [NestJS: WebSockets Gateways](https://docs.nestjs.com/websockets/gateways)
- [Socket.IO: Authentication](https://socket.io/docs/v4/middlewares/)
- [Socket.IO: Rooms](https://socket.io/docs/v4/rooms/)
