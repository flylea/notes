# 11.10 用 Nest 实现 SSE 数据推送

订单状态、通知数、构建日志、AI 逐字输出，这些场景都只需要服务器把新数据推给浏览器。客户端不需要随时往服务器发消息，用 SSE 比 WebSocket 省事。

SSE 的全称是 Server-Sent Events。它是一条不结束的 HTTP 响应，服务器按固定格式往里写文本，浏览器用 `EventSource` 接收。连接走 80 或 443，能穿大多数代理，断线后浏览器会自动重连。

## 什么时候用 SSE

先看两者的方向差异。SSE 只有服务器到客户端这一条路，WebSocket 是双向的。

| 项目 | SSE | WebSocket |
| --- | --- | --- |
| 方向 | 服务器到客户端 | 双向 |
| 协议 | 普通 HTTP，响应类型是 `text/event-stream` | 握手后升级协议 |
| 断线重连 | 浏览器自带，会带 `Last-Event-ID` | 自己实现 |
| 数据格式 | UTF-8 文本 | 文本或二进制 |
| 代理 | 大多不用额外配置 | 需要支持 `Upgrade` |
| 典型场景 | 通知、进度、日志、AI 流式输出 | 聊天、协同编辑、游戏 |

判断标准只有一条：客户端需不需要随时往服务器发消息。不需要就用 SSE；需要双向或二进制，再用 WebSocket。

![SSE 的连接和事件推送过程](../../assets/1110-1-sse-flow.png)

> **图 11.10-1** SSE 由客户端发起一个 HTTP 请求，服务器保持响应打开并持续推送事件，连接关闭后客户端可以重连。来源：[Ably](https://ably.com/topic/server-sent-events)

## 最小的 @Sse 路由

Nest 用 `@Sse()` 装饰器开启 SSE。方法返回 `Observable<MessageEvent>`，框架负责把每个事件写成 SSE 格式。

```ts
import { Controller, MessageEvent, Sse } from '@nestjs/common';
import { interval, map, Observable } from 'rxjs';

@Controller('events')
export class EventsController {
  @Sse('tick')
  tick(): Observable<MessageEvent> {
    return interval(1000).pipe(
      map((seq) => ({ data: { seq, at: new Date().toISOString() } })),
    );
  }
}
```

访问 `GET /events/tick`，响应会一直开着，每秒写一条事件。`data` 传对象时 Nest 会转成 JSON。没给 `id` 时，Nest 会自动递增一个。

`MessageEvent` 有五个字段，对应 SSE 协议的几种行：

| 字段 | 作用 |
| --- | --- |
| `data` | 事件内容，对象会序列化成 JSON |
| `type` | 事件名，客户端用 `addEventListener` 监听 |
| `id` | 事件 id，重连时浏览器通过 `Last-Event-ID` 带回 |
| `retry` | 建议的重连间隔，单位毫秒 |
| `comment` | 注释行，客户端忽略，常用来做心跳 |

`interval(1000)` 是冷 Observable。两个客户端连上来，就是两个独立的定时器、两套序列。业务数据通常要广播，不能这样写。

## 广播、心跳与断线重连

一份数据源推给多个连接，用 `Subject` 做多播：

```ts
import { Injectable } from '@nestjs/common';
import { Observable, Subject } from 'rxjs';

@Injectable()
export class EventsService {
  private readonly orders = new Subject<MessageEvent>();

  publishOrderStatus(orderId: string, status: string): void {
    this.orders.next({ type: 'order', data: { orderId, status } });
  }

  orderStream(): Observable<MessageEvent> {
    return this.orders.asObservable();
  }
}
```

`Subject` 没有订阅者时，`next` 出去的消息直接丢弃。用户刚连上时想看当前状态，要在建立连接时先查一次快照，再接收增量。

空闲连接会被中间层判成卡死。Nginx 默认 `proxy_read_timeout` 是 60 秒，云负载均衡也有各自的空闲超时。心跳用注释行，不会触发客户端的 `message` 事件：

```ts
@Sse('orders')
orders(): Observable<MessageEvent> {
  return merge(
    this.events.orderStream(),
    interval(20_000).pipe(map(() => ({ comment: 'keep-alive' }))),
  );
}
```

20 到 25 秒一次比较稳，小于常见的 60 秒超时，也不会太频繁。第一条事件里可以带上 `retry: 3000`，告诉浏览器断线后 3 秒再连。

浏览器重连时会带 `Last-Event-ID` 头。想补发断线期间的事件，需要给事件一个有序 id，并把最近一段事件存在 Redis 里：

```ts
@Sse('orders')
orders(@Headers('last-event-id') lastId?: string): Observable<MessageEvent> {
  return from(this.events.replay(lastId)).pipe(
    concat(this.events.orderStream()),
  );
}
```

`replay` 从 Redis 的列表里找 `lastId` 之后的事件。缓冲区要有上限，错过太多只能让客户端刷新页面重新拉全量。多副本时 id 不能各算各的，要用 Redis `INCR` 或雪花 id。

补发可能重复。客户端按 id 去重，或者接受“至少一次”的语义。

## 断开、慢客户端与鉴权

客户端关页面后，Nest 会自动取消订阅，`interval` 这类资源会跟着释放。要在断开时做额外清理，用 `finalize`：

```ts
return this.source.pipe(
  finalize(() => this.logger.log('client disconnected')),
);
```

如果处理方法是 `async`，返回的是 `Promise<Observable>`，有一个时间差：客户端可能在 Promise 还没 resolve 时就走了，此时 Observable 不会被订阅，里面分配的会话也就没人释放。

Nest 提供 `@SseSignal()` 注入这条响应的 `AbortSignal`：

```ts
@Sse('stream')
async stream(@SseSignal() signal: AbortSignal): Promise<Observable<MessageEvent>> {
  const session = await this.openSession();

  if (signal.aborted) {
    await session.close();
    return EMPTY;
  }

  return new Observable((subscriber) => {
    const sub = session.messages$.subscribe(subscriber);
    return () => {
      sub.unsubscribe();
      void session.close();
    };
  });
}
```

这个 signal 在流正常结束、报错、客户端断开时都会 abort。所以 `signal.aborted` 只在返回 Observable 之前有意义，用来判断客户端是不是已经走了。清理函数要写成幂等的。

慢客户端是另一类问题。Observable 不能暂停，客户端读得慢，事件就在内存里堆积。等积压的数据超过 400 万个字符，Nest 会打一条警告并断开连接，客户端随后自动重连。

日志流这类高吞吐场景可以调大上限：

```ts
@Sse('build-logs', { maxPendingDataLength: 64 * 1024 * 1024 })
logs(): Observable<MessageEvent> {
  // ...
}
```

鉴权有一个限制：浏览器的 `EventSource` 不能设置 `Authorization` 头。可选的做法有三种。

1. Cookie：同域下浏览器自动带上，配合 `withCredentials: true` 和服务端 CORS 白名单；
2. 短时 query token：`/events/orders?token=xxx`，token 要短期、一次有效，因为会进访问日志；
3. 先 POST 换一张一次性票，再用票连 SSE。

连接建立后不再有请求级鉴权，所以要在连接时确定“这个用户能看哪些数据”。用户 A 连上后收到用户 B 的订单事件，是 SSE 最常见的越权事故。

## 多副本与部署

`Subject` 只在当前进程。起了 3 个副本，用户连在副本 1，事件在副本 2 产生，用户什么都收不到。

跨副本广播用 Redis pub/sub。每个副本启动时订阅同一个频道，收到消息后转成本地 `Subject`，只推给连在自己身上的客户端。

```ts
await this.subscriber.subscribe('events:orders', (message) => {
  this.events.deliver(JSON.parse(message));
});
```

Redis pub/sub 最多一次，断线期间的消息会丢。订单状态、支付结果这类不能丢的事件，用 Redis Stream 或队列，支持回放和重试。

Nginx 反代要关缓冲，并把读超时调长：

```nginx
location /api/events/ {
    proxy_pass http://api;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 3600s;
}
```

`proxy_buffering off` 是关键。开着缓冲，Nginx 会攒一批再发，实时推送就变成了批量推送。SSE 路由也不要开 gzip，压缩同样要攒数据。

HTTP/1.1 下，常见浏览器对同一个域名大约只开 6 条连接。用户同时开 6 个标签页看日志，第 7 个页面的普通接口会排队。升级 HTTP/2 能解除这个限制，或者把多个数据流合并成一条 SSE 连接，用 `type` 区分事件。

### 验收

下面这组命令假设本地已经跑着示例项目。

```bash
curl -sI localhost:3000/events/tick -H 'accept: text/event-stream' | head -8

curl -N localhost:3000/events/tick

curl -N localhost:3000/events/orders | grep --line-buffered '^:'

curl -N -H 'Last-Event-ID: 42' localhost:3000/events/orders
```

【预期输出】

```text
HTTP/1.1 200 OK
content-type: text/event-stream
cache-control: no-cache
connection: keep-alive

id: 1
data: {"seq":0,"at":"2026-12-06T08:00:00.000Z"}

id: 2
data: {"seq":1,"at":"2026-12-06T08:00:01.000Z"}
```

第一条命令确认响应类型。第二条能看到每秒一条事件。第三条在 20 秒左右出现一行以 `:` 开头的注释。第四条模拟断线重连，服务端应该先补发 id 42 之后的事件。

前端只有十几行，但要在组件卸载时关闭连接：

```ts
const source = new EventSource('/api/events/orders', {
  withCredentials: true,
});

source.addEventListener('order', (event) => {
  const payload = JSON.parse((event as MessageEvent).data);
  console.log('order changed', payload);
});

source.onerror = () => {
  if (source.readyState === EventSource.CLOSED) {
    console.warn('SSE closed');
  }
};

// 组件卸载
source.close();
```

`readyState` 为 0 表示浏览器正在重连，为 2 表示已经关闭。服务端返回 401 时浏览器也会重试，所以鉴权失败要在服务端返回一个不会再重试的状态，或者在前端主动 `close()`。

常见坑：

| 写法 | 后果 |
| --- | --- |
| 每个连接 `new Subject()` | 每个用户只收到自己的，广播失效 |
| 多副本只用进程内 Subject | 事件只到同副本的连接 |
| 没有心跳 | 代理 60 秒超时断连，前端看起来随机掉线 |
| 忘记清理订阅或定时器 | 连接断了资源还在，内存持续上涨 |
| 用 `EventSource` 传 `Authorization` 头 | 浏览器不支持，鉴权永远失败 |
| 连接建立后不再校验数据归属 | 越权广播，A 收到 B 的数据 |
| SSE 路由开 gzip | 数据被攒着，实时性消失 |
| 慢客户端不设上限 | 内存堆积，最后连服务一起拖垮 |
| 用 Redis pub/sub 传不能丢的事件 | 断线期间的消息直接丢 |

下一节用 sharp 做 GIF 压缩，处理图片逐帧解码和内存上限。

<!-- chapter-nav:start -->
---

← [11.09 实现一个短链服务](09-实现一个短链服务.md) · [返回教程目录](../../README.md) · [11.11 基于 sharp 实现 GIF 压缩工具](11-基于sharp实现gif压缩工具.md) →
<!-- chapter-nav:end -->
