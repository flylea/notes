# 第 46 章 SSE 服务端推送

## 只更新页面状态时不必建立双向连接

用户停留在会议室列表页时，另一名同事可能刚刚完成了预订。

页面需要收到“这间会议室状态变了”，却不需要通过同一条连接继续上传数据。
这类只有服务端发消息、客户端持续接收的场景，可以用 Server-Sent Events（SSE）。

SSE 复用普通 HTTP 连接，响应正文保持打开，服务端每发生一次变化就写出一条事件。
与双向通信的 WebSocket 相比，它不需要协议升级，浏览器也能在断线后自动重连。

先看双向连接怎样建立：

![](../../assets/p1-121-01.png)

首先通过 HTTP 切换协议，服务端返回 101 的状态码后，就代表协议切换成功。

*图 46-1：WebSocket 先通过 HTTP 完成协议升级，之后双方可以随时发送消息。*

之后就是 WebSocket 格式数据的通信了，一方可以随时向另一方推送消息。

HTTP 的 SSE 不升级协议，它只保持一个响应流：

![](../../assets/p1-121-02.png)

服务端返回的 `Content-Type` 是 `text/event-stream`。
这是一个流，可以多次返回内容。

Server Sent Event 就是通过这种消息来随时推送数据。

*图 46-2：普通 HTTP 请求在响应结束后关闭；SSE 响应由服务端持续写入，直到任一方断开。*

可能你是第一次听说 SSE，但你肯定用过基于它的应用。

比如你用的 CI/CD 平台，它的日志是实时打印的。

那它是如何实时传输构建日志的呢？

明显需要一段一段地传输，这种一般就是用 SSE 来推送数据。

再比如说 ChatGPT，它回答一个问题时不会一次性给全，内容会一部分一部分地加载。

这也是基于 SSE。

![](../../assets/p1-121-03.gif)

![](../../assets/p1-121-04.png)

或者这个 AI 聊天产品：

![](../../assets/p1-121-05.png)

![](../../assets/p1-121-06.png)

知道了什么是 SSE 以及它的应用，我们来自己实现一下吧。

创建 Nest 项目：

```bash
pnpm dlx @nestjs/cli@12 new sse-test \
  --package-manager pnpm \
  --skip-tests \
  --no-observe \
  --skills none
```

这段命令创建 `sse-test` 项目。

![](../../assets/p1-121-07.png)

把它跑起来：

```bash
pnpm start:dev
```

这段命令启动后端，确认 SSE 接口能连上。

![](../../assets/p1-121-08.png)

访问 `http://localhost:3000`，可以看到 `hello world`，代表服务器跑成功了：

![](../../assets/p1-121-09.png)

然后在 `AppController` 添加一个 `stream` 接口：

![](../../assets/p1-121-10.png)

这里用 `@Sse` 标识 event stream 接口，不用 `@Get`、`@Post` 那套装饰器。

`src/app.controller.ts`

```ts
import { Controller, MessageEvent, Sse } from '@nestjs/common';
import { Observable } from 'rxjs';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Sse('stream')
  stream(): Observable<MessageEvent> {
    return new Observable((observer) => {
      observer.next({ data: { msg: 'aaa' } });

      const bbb = setTimeout(() => {
        observer.next({ data: { msg: 'bbb' } });
      }, 2000);

      const ccc = setTimeout(() => {
        observer.next({ data: { msg: 'ccc' } });
      }, 5000);

      return () => {
        clearTimeout(bbb);
        clearTimeout(ccc);
      };
    });
  }
}
```

返回的是一个 `Observable` 对象，然后内部用 `observer.next` 返回消息。

可以返回任意的 JSON 数据。

我们先返回了一个 `aaa`，过了 2 秒返回了 `bbb`，过了 5 秒返回了 `ccc`。

`return () => ...` 是清理函数。
浏览器断开连接时，Nest 会取消订阅，这里把两个定时器清掉，避免连接关了还在后台跑。

然后写个前端页面。

创建一个 React 项目：

```bash
pnpm create vite-plus sse-test-frontend --template react-ts
cd sse-test-frontend
pnpm install
```

这段命令依次创建前端项目、进入目录并安装依赖。

![](../../assets/p1-121-11.png)

在 `src/App.tsx` 里写如下代码：

```tsx
import { useEffect } from 'react';

function App() {
  useEffect(() => {
    const eventSource = new EventSource('http://localhost:3000/stream');

    eventSource.onmessage = ({ data }) => {
      console.log('New message', JSON.parse(data));
    };

    return () => {
      eventSource.close();
    };
  }, []);

  return <div>hello</div>;
}

export default App;
```

这个 `EventSource` 是浏览器原生 API，就是用来获取 SSE 接口的响应的。
它会把每次消息传入 `onmessage` 的回调函数。

我们在 Nest 服务开启跨域支持：

![](../../assets/p1-121-12.png)

`src/main.ts`

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
app.enableCors();
await app.listen(process.env.PORT ?? 3000);
```

`app.enableCors()` 让 `http://localhost:5173` 的页面能请求 `http://localhost:3000/stream`。
如果没有这行，浏览器会报 CORS 错误，`EventSource` 收不到任何消息。

然后把 React 项目 `src/main.tsx` 里的 `<StrictMode>` 删掉，它会导致额外的渲染和重复连接：

![](../../assets/p1-121-13.png)

执行 `pnpm dev`：

```bash
pnpm dev
```

因为 3000 端口被 Nest 占用了，Vite 会跑在 5173：

![](../../assets/p1-121-14.png)

浏览器访问下：

![](../../assets/p1-121-15.gif)

看到一段段的响应了没？

这就是 Server Sent Event。

在 DevTools 里可以看到，响应的 `Content-Type` 是 `text/event-stream`：

![](../../assets/p1-121-16.png)

然后在 EventStream 里可以看到每一次收到的消息：

![](../../assets/p1-121-17.png)

这样，服务端就可以随时向网页推送消息了。

那它兼容性怎么样呢？

可以在 [MDN 的 EventSource 兼容性说明](https://developer.mozilla.org/zh-CN/docs/Web/API/EventSource#%E6%B5%8F%E8%A7%88%E5%99%A8%E5%85%BC%E5%AE%B9%E6%80%A7) 看到：

![](../../assets/p1-121-18.png)

除了 IE、Edge 外，其他浏览器都没任何兼容问题。

基本是可以放心用的。

那用在哪呢？

一些只需要服务端推送的场景就特别适合 Server Sent Event。

比如这个站内信：

![](../../assets/p1-121-19.png)

这种推送用 WebSocket 就没必要了，可以用 SSE 来做。

那连接断了怎么办呢？

不用担心，浏览器会自动重连。

这点和 WebSocket 不同，WebSocket 如果断开之后是需要手动重连的，而 SSE 不用。

再比如说日志的实时推送。

我们来请求一下。

`tail -f` 命令可以实时看到文件的最新内容：

![](../../assets/p1-121-20.gif)

我们通过 `child_process` 模块启动这个命令，然后监听它的 stdout 输出：

```ts
import { spawn } from 'node:child_process';

const childProcess = spawn('tail', ['-f', './log']);

childProcess.stdout.on('data', (msg) => {
  console.log(msg.toString());
});
```

这段代码用 `spawn` 起一个 `tail -f` 进程，持续读取日志。

用 Node 执行它：

![](../../assets/p1-121-21.gif)

然后添加一个 SSE 的接口：

```ts
@Sse('stream2')
stream2(): Observable<MessageEvent> {
  const childProcess = spawn('tail', ['-f', './log']);

  return new Observable((observer) => {
    childProcess.stdout.on('data', (msg) => {
      observer.next({ data: { msg: msg.toString() } });
    });

    return () => {
      childProcess.kill();
    };
  });
}
```

这段代码把日志进程的输出包装成 SSE 流。

监听到新的数据之后，把它返回给浏览器。

浏览器连接这个新接口：

![](../../assets/p1-121-22.png)

请求一下：

![](../../assets/p1-121-23.gif)

可以看到，浏览器收到了实时的日志。

很多构建日志都是通过 SSE 的方式实时推送的。

日志之类的只是文本，那如果是二进制数据呢？

二进制数据在 Node 里是通过 `Buffer` 存储的。

```ts
import { readFileSync } from 'node:fs';

const buffer = readFileSync('./package.json');

console.log(buffer);
```

这段代码同步读取 `package.json`，打印出 Buffer。

![](../../assets/p1-121-24.png)

而 `Buffer` 有个 `toJSON` 方法：

![](../../assets/p1-121-25.png)

这样不就可以通过 SSE 的接口返回了么？

试一下：

```ts
@Sse('stream3')
stream3(): Observable<MessageEvent> {
  return new Observable((observer) => {
    const json = readFileSync('./package.json').toJSON();
    observer.next({ data: { msg: json } });
  });
}
```

这段代码读取文件内容，通过 SSE 一次性推给浏览器。

![](../../assets/p1-121-26.png)

![](../../assets/p1-121-27.png)

确实可以。

也就是说，基于 SSE，除了可以推送文本外，还可以推送任意二进制数据。

服务端实时推送数据，除了用 WebSocket 外，还可以用 HTTP 的 Server Sent Event。

只要 HTTP 返回 `Content-Type` 为 `text/event-stream` 的 header，就可以通过 stream 的方式多次返回消息了。

它传输的是 JSON 格式的内容，可以用来传输文本或者二进制内容。

我们通过 Nest 实现了 SSE 的接口，用 `@Sse` 装饰器标识方法，然后返回 `Observable` 对象就可以了。
内部可以通过 `observer.next` 随时返回数据。

前端使用 `EventSource` 的 `onmessage` 来接收消息。

这个 API 的兼容性很好，除了 IE 外可以放心地用。

它的应用场景有很多，比如站内信、构建日志实时展示、ChatGPT 的消息返回等。

再遇到需要消息推送的场景，不要直接上 WebSocket，也许 Server Sent Event 更合适。

## SSE 报文到底长什么样

SSE 是纯文本协议。
一个事件由若干字段行组成，最后用空行结束：

```text
id: 42
event: booking.changed
retry: 3000
data: {"bookingId":"b-1","roomId":"room-1"}
data: {"state":"approved"}

```

`data` 可以出现多行，客户端会把它们用换行拼起来；对象类型的 `data` 在 NestJS 里会被序列化成 JSON。
`event` 决定客户端触发哪个事件监听器，`id` 会保存为 `Last-Event-ID`，`retry` 提示浏览器重连前的等待毫秒数，`comment` 以冒号开头，常用于心跳。

NestJS 的 `MessageEvent` 结构正好对应这些字段：

```ts
export interface MessageEvent {
  data?: string | object;
  id?: string;
  type?: string;
  retry?: number;
  comment?: string;
}
```

不指定 `id` 时，Nest 会生成递增的 ID。
这个 ID 只用于客户端重连时带回，不代表业务事件一定被持久化了。
要支持断线续传，服务端必须额外保存事件历史，看到 `Last-Event-ID` 后补发遗漏事件。

SSE 响应头应该包含：

```text
Content-Type: text/event-stream
Cache-Control: no-cache
Connection: keep-alive
```

Nest 的 `@Sse()` 会自动设置 `text/event-stream`。
不要再加 `Content-Length`，因为响应长度在流结束前未知，写入固定长度会截断后续事件。

## 用 Subject 驱动会议室事件流

真实服务不会在 `@Sse` 方法里直接 `setTimeout`。
常见做法是创建一个进程内 `Subject`，业务事件发生时调用 `next()`：

```ts
// src/realtime/booking-stream.service.ts
import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Subject } from 'rxjs';

export type BookingStreamMessage = {
  bookingId: string;
  roomId: string;
  state: 'created' | 'approved' | 'cancelled';
};

@Injectable()
export class BookingStreamService implements OnModuleDestroy {
  private readonly subject = new Subject<BookingStreamMessage>();

  readonly events$ = this.subject.asObservable();

  publish(message: BookingStreamMessage): void {
    this.subject.next(message);
  }

  onModuleDestroy(): void {
    this.subject.complete();
  }
}
```

Controller 返回一个按条件过滤的流：

```ts
import { Controller, MessageEvent, Param, Sse } from '@nestjs/common';
import { filter, map } from 'rxjs';
import { BookingStreamService } from './booking-stream.service.js';

@Controller('rooms')
export class RoomStreamController {
  constructor(private readonly stream: BookingStreamService) {}

  @Sse(':roomId/bookings/stream')
  bookingStream(@Param('roomId') roomId: string) {
    return this.stream.events$.pipe(
  filter((message) => message.roomId === roomId),
      map((message) => ({
        id: message.bookingId,
        type: 'booking',
        data: message,
      })),
    );
  }
}
```

`Observable` 要尽早取消。
浏览器关闭连接时 Nest 会退订，`filter` 和 `map` 不需要手写清理；如果流内部启动了定时器或数据库游标，就必须在 teardown 或 `finalize()` 中释放。

## 心跳、清理和慢客户端

代理服务器可能因为空闲而断开连接。
可以定期发送注释作为心跳：

```ts
import { interval, merge, map, finalize } from 'rxjs';

const heartbeat$ = interval(15_000).pipe(
  map(() => ({ comment: 'keep-alive' })),
);

return merge(
  this.stream.events$.pipe(map((message) => ({ data: message }))),
  heartbeat$,
).pipe(
  finalize(() => {
    console.log('SSE client disconnected');
  }),
);
```

`comment` 字段不会触发客户端的 `onmessage`，但能维持连接并让代理看到流量。
心跳间隔要小于代理的空闲超时，例如 Nginx 的 `proxy_read_timeout` 默认是 60 秒，15 秒或 25 秒心跳更安全。

如果客户端消费速度跟不上，事件会堆在 Node.js 内存里。
NestJS 对 `@Sse()` 有待发送数据上限，超过约 4 百万字符会记录警告并断开慢连接。
高吞吐的日志流可以调整 `maxPendingDataLength`，但更根本的做法是降低推送频率、按需订阅或在客户端侧做采样。

```ts
@Sse('bookings/stream', {
  maxPendingDataLength: 64 * 1024 * 1024,
})
bookingEvents() {
  return this.stream.events$;
}
```

## 自定义头、状态码与 `@SseSignal`

SSE 也支持设置响应头。
用 `@Header()` 声明静态头：

```ts
import { Header } from '@nestjs/common';

@Header('Cache-Control', 'no-cache, no-transform')
@Header('X-Accel-Buffering', 'no')
@Sse('booking-log')
bookingLog() {
  return this.logs$;
}
```

`X-Accel-Buffering: no` 告诉 Nginx 不要缓冲这个响应。
没有该头时，Nginx 可能把多条 SSE 消息积攒后才转发，用户会看到“等很久突然一次性出现”。

NestJS 12.1.3 之后，`@Sse()` 会发送处理器或拦截器在流开始前设置的状态码和响应头。
需要动态设置时使用 passthrough 的 `@Res()`：

```ts
import { Res, Sse } from '@nestjs/common';
import type { Response } from 'express';

@Sse('booking-stream')
bookingStream(@Res({ passthrough: true }) res: Response) {
  res.status(202);
  res.header('x-stream-version', '1');
  return this.stream.events$;
}
```

NestJS 12 还提供 `@SseSignal()`，它表示响应生命周期。
异步创建会话或打开数据库游标时，如果客户端在 Promise 完成前断开，Observable 尚未被订阅，teardown 不会执行；使用 signal 可以补上这个缺口：

```ts
import { EMPTY, Observable } from 'rxjs';
import { MessageEvent, Sse, SseSignal } from '@nestjs/common';

@Sse('booking-stream')
async bookingStream(
  @SseSignal() signal: AbortSignal,
): Promise<Observable<MessageEvent>> {
  const resource = await this.openStreamResource();

  if (signal.aborted) {
    await resource.close();
    return EMPTY;
  }

  return new Observable((subscriber) => {
    const reader = resource.read();
    reader.on('data', (data) => subscriber.next({ data }));

    return () => {
      reader.stop();
      void resource.close();
    };
  });
}
```

`signal` 会在客户端断开、流完成或流报错时中止。
清理逻辑可能被多次触发，因此关闭资源的函数要幂等。

## 登录用户如何订阅自己的通知

浏览器的 `EventSource` 不能自定义任意请求头，因此不能像 `fetch` 一样直接加 `Authorization: Bearer ...`。

可选方案有两种：

- 同源 Cookie 认证：EventSource 自动携带同源 Cookie，服务端用现有会话/访问令牌 Guard 识别用户。
- 非同源场景使用短时一次性的流令牌：通过 HTTP 接口换取只用于 SSE 的短时 token，再放在查询字符串里，并限制过期时间和用途。

不要把长期 JWT 放在 URL 查询参数里，它会进入代理日志。
也不要把 SSE 连接当成“已经认证”的充分条件；Controller 仍要绑定 Guard，并在订阅前验证用户是否有权查看对应会议室。

```ts
@UseGuards(AuthenticatedGuard)
@Sse(':roomId/bookings/stream')
bookingStream(
  @CurrentUser() user: CurrentUserData,
  @Param('roomId') roomId: string,
) {
  return this.stream.eventsForUser(user.id, roomId);
}
```

流开始后用户权限发生变化怎么办？
长连接不会自动重新跑一次 Guard。
敏感数据可以在每次消息发出前检查版本号或重新确认权限，也可以在权限变更时主动关闭相关连接。
高安全场景应缩短订阅生命周期，要求客户端重新建立连接。

## 断线重连与事件恢复

浏览器遇到网络错误会自动重连，并带上最后收到的 `Last-Event-ID`。
这能恢复传输，但不能恢复服务端已经丢弃的历史事件。

如果需要“重连后补齐遗漏订单通知”，服务端要实现事件日志：

1. 每个事件有单调递增 ID 或业务版本号。
2. 客户端保存最后确认的 ID。
3. 重连请求带上 `Last-Event-ID`，服务端从游标后读取并补发。
4. 超过保留窗口时，返回一个全量刷新提示，客户端改为 HTTP 重新加载。

进程内 `Subject` 没有持久化能力。
Redis Stream 或数据库事件表才能保存可恢复的事件。
不要把 SSE 的自动重连误解成可靠消息队列。

客户端可以监听 `error` 并决定关闭或刷新：

```ts
const source = new EventSource('/api/rooms/room-1/bookings/stream');

source.addEventListener('booking', (event) => {
  const payload = JSON.parse(event.data);
  console.log(payload.bookingId);
});

source.onerror = () => {
  console.warn('SSE disconnected, browser will retry');
};
```

自定义 `type: 'booking'` 后，客户端要用 `addEventListener('booking', ...)`，不能再只听 `onmessage`；没有 `event` 字段的默认消息才触发 `onmessage`。

## SSE 与 WebSocket 的生产边界

SSE 适合服务端到客户端的单向消息。
它运行在普通 HTTP 之上，天然经过认证、压缩、代理和日志；但浏览器对同一域名的 HTTP/1.1 并发连接数有限，页面开多个长连接时可能占满额度，HTTP/2 下情况好得多。

SSE 文本协议不能把任意二进制原样“推送成图片”或“流式视频帧”；能发送的是经 JSON、Base64 或文本编码的数据。
需要二进制双向传输时用 WebSocket 或 HTTP 分块下载，不要为了复用 SSE 把大二进制强行塞进 JSON。

代理部署需要检查：

- Nginx `proxy_buffering off` 或响应头 `X-Accel-Buffering: no`。
- `proxy_read_timeout` 大于心跳间隔。
- 负载均衡不要对 SSE 做响应压缩，压缩会改变分块边界。
- 上游连接保持与并发数限制，避免成千上万长连接耗尽文件描述符。

## 在会议室项目中的位置

`BookingStreamService` 在预订事件发生后发布消息；`RoomStreamController` 用 Guard 验证用户身份，再订阅对应房间的流。
SSE 只负责把变化推给页面，预订是否成功仍以数据库事务的结果为准。

单实例的进程内 Subject 适合作为起点；多实例部署时，需要 Redis Stream 或 Pub/Sub 作为跨进程事件源，SSE Controller 只订阅当前实例上的客户端。
无论哪种方式，客户端重连后都可以通过 HTTP 获取最新完整状态。

## 本章小结

读完并跑过本章示例后，你应该能用 SSE 持续推送会议室变化，并正确处理心跳、断开和清理。

需要记住的边界是：SSE 是单向通道，连接数会占用服务端资源。


## 参考链接

- [NestJS Server-Sent Events](https://docs.nestjs.com/http/server-sent-events)
- [MDN EventSource](https://developer.mozilla.org/zh-CN/docs/Web/API/EventSource)
- [MDN 使用服务器发送事件](https://developer.mozilla.org/zh-CN/docs/Web/API/Server-sent_events/Using_server-sent_events)
