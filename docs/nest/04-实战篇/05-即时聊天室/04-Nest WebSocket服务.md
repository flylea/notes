# Nest WebSocket 服务

我们最常用的网络协议是 HTTP，它是一问一答的模式，客户端发送请求，服务端返回响应。

![图 173-1](../../assets/nest-ref/81861200ccb8.webp)

*图 173-1：参考项目的界面、终端或操作结果。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6da9b16984df497f885b585c1a0ae229~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

有时候也会用 Server Sent Event，它是基于 HTTP 的，客户端发送请求，服务端返回 text/event-stream 类型的响应，可以多次返回数据。

![图 173-1](../../assets/nest-ref/364b5960fd04.webp)

*图 173-1：参考项目的界面、终端或操作结果。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8d99ee4d7ad0471db06cb16280001d77~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

但是 HTTP 不能服务端向客户端推送数据，SSE 适合一次请求之后服务端多次推送数据的场景。

类似聊天室这种，需要实时的双向通信的场景，还是得用 WebSocket。

![图 173-1](../../assets/nest-ref/f979515ef4c4.webp)

*图 173-1：参考项目的界面、终端或操作结果。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d77dfe73e74d4fac89f8747266c01cd1~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

在 Nest 里实现 WebSocket 的服务还是很简单的。

我们创建个项目：

```bash
nest new nest-websocket
```

![图 173-1](../../assets/nest-ref/e73e21a37ad8.webp)

*图 173-1：参考项目的界面、终端或操作结果。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/72fad8b1901b45c5bb0b76b2dac096eb~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

进入项目，安装用到的包：

```bash
npm i --save @nestjs/websockets @nestjs/platform-socket.io
```

然后创建个 websocket 模块：

```bash
nest g resource aaa
```

![图 173-1](../../assets/nest-ref/d501235cad18.webp)

*图 173-1：参考项目的界面、终端或操作结果。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/935142a52e374c62859b0127dc3c8b37~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

生成的代码很容易看懂：

![图 173-1](../../assets/nest-ref/5ced875a954c.webp)

*图 173-1：参考项目的界面、终端或操作结果。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ee0f45755ff4410998795c9f1da2d632~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

@WebSocketGateWay 声明这是一个处理 weboscket 的类。

默认的端口和 http 服务 app.listen 的那个端口一样。

然后 @SubscribeMessage 是指定处理的消息。

通过 @MessageBody 取出传过来的消息内容。

分别声明了 find、create、update、remove 这些 CRUD 的消息类型。

具体的实现在 AaaService 里：

![图 173-1](../../assets/nest-ref/3e9ab4c511e4.webp)

*图 173-1：参考项目的界面、终端或操作结果。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/74be7181e8674a7a9003afdd10100178~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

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

```javascript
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

把服务跑起来：

```bash
npm run start:dev
```

![图 173-1](../../assets/nest-ref/8e1516633b66.webp)

*图 173-1：参考项目的界面、终端或操作结果。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e54288524c5c458e8f1623883f190333~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

浏览器访问下 http://localhost:3000

![图 173-1](../../assets/nest-ref/28083da7be54.webp)

*图 173-1：参考项目的界面、终端或操作结果。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1888dd8944bd4cd08a59579a9320e825~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

可以看到，CRUD 方法都有了正确的响应。

在 Nest 里写 WebSocket 服务就这么简单。

那如果响应接受和返回消息不想用同样的名字呢？

这样：

![图 173-1](../../assets/nest-ref/c2dd819b8b0a.webp)

*图 173-1：参考项目的界面、终端或操作结果。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7a362ed2d7e74839a5f384da5de5a078~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

分别指定 event 和 data。

这时候原来的代码就收不到 findAll 返回的消息了：

![图 173-1](../../assets/nest-ref/1f0540b29d88.webp)

*图 173-1：参考项目的界面、终端或操作结果。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/66f6642d80544f7e8d4e93cfe4a5787c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

因为返回的消息是 guang，可以加一下这个事件的监听：

![图 173-1](../../assets/nest-ref/52b12bc9b9a1.webp)

*图 173-1：参考项目的界面、终端或操作结果。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/296d293e676742c987b55aa8057d1905~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

```javascript
socket.on('guang', function(data) {
    console.log('guang', data);
});
```

这样就收到消息了：

![图 173-1](../../assets/nest-ref/90b602c320bd.webp)

*图 173-1：参考项目的界面、终端或操作结果。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/46ac2ba29cbb43f0a221e5bd705bf35d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

那如果我不是马上发送消息，而是过几秒再发呢？

这就要返回 rxjs 的 Observer 了：

![图 173-1](../../assets/nest-ref/8dcb59300da7.webp)

*图 173-1：参考项目的界面、终端或操作结果。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b1468d5c160148178c339270825e02e3~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

```javascript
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

测试下：

可以看到，2s、5s 的时候，收到了服务端传过来的消息。

![图 173-1](../../assets/nest-ref/995bc976c92f.gif)

*图 173-1：参考项目的界面、终端或操作结果。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3e6bb22a986b4fb39c2def618eff5561~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

有这些就足够用了，websocket 是用来双向实时通信的。

当然，如果你想用具体平台的 api，也可以注入实例。

安装 socket.io（Nest 默认使用 socket.io 包实现 WebSocket 功能）

```bash
npm install socket.io
```

![图 173-1](../../assets/nest-ref/4b3aa0862fa4.webp)

*图 173-1：参考项目的界面、终端或操作结果。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7cf4aba85c7045d78df8519a16986f39~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

```javascript
@SubscribeMessage('findOneAaa')
findOne(@MessageBody() id: number, @ConnectedSocket() server: Server) {

    server.emit('guang', 666);
    return this.aaaService.findOne(id);
}
```

![图 173-1](../../assets/nest-ref/4fb6be3e43e9.webp)

*图 173-1：参考项目的界面、终端或操作结果。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/593aa19c68f244019cab9c2455f0c933~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

这样也可以，但是和具体的平台耦合了，不建议这样写。

除了 @ConnectedSocket 装饰器注入实例，也可以用 @WebSocketServer 注入实例：

![图 173-1](../../assets/nest-ref/508466860d9c.webp)

*图 173-1：参考项目的界面、终端或操作结果。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a1d9098eaae24585b6c7701ad6a1453e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

```javascript
@WebSocketServer()
server: Server;

@SubscribeMessage('createAaa')
create(@MessageBody() createAaaDto: CreateAaaDto) {
    this.server.emit('guang', 777);
    return this.aaaService.create(createAaaDto);
}
```

![图 173-1](../../assets/nest-ref/5635293050e5.webp)

*图 173-1：参考项目的界面、终端或操作结果。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/417aaf0a8e7e44fc9ef65e903f8d15a8~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

同样，也是不建议用的。

此外，服务端也有 connected、disconnected 等生命周期函数：

![图 173-1](../../assets/nest-ref/22ce29206de3.webp)

*图 173-1：参考项目的界面、终端或操作结果。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/831abbd32acd42c890ec043663ee9385~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

```javascript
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

这节我们学习了 Nest 实现 WebSocket 服务。

需要用到 @nestjs/websockets 和 @nestjs/platform-socket.io 包。

涉及到这些装饰器：

- @WebSocketGateWay：声明这是一个处理 weboscket 的类。

- @SubscribeMessage：声明处理的消息。

- @MessageBody：取出传过来的消息内容。

- @WebSocketServer：取出 Socket 实例对象

- @ConnectedSocket：取出 Socket 实例对象注入方法

客户端也是使用 socket.io 来连接。

如果想异步返回消息，就通过 rxjs 的 Observer 来异步多次返回。

整体来说，Nest 里用 WebSocket 来做实时通信还是比较简单的。

## 参考链接

- [Nest 通关秘籍案例代码](https://github.com/QuarkGluonPlasma/nestjs-course-code)
- [NestJS 官方文档](https://docs.nestjs.com/)
