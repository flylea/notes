# AsyncLocalStorage 与请求上下文

请求进入 `BookingsService` 后，日志想带上 `requestId` 和当前用户 ID。
如果每个方法都多加两个参数，业务签名很快会被追踪需求占满；把值存到 Service 的实例字段也不行，因为 Service 默认是单例，两个并发请求会互相覆盖。
`AsyncLocalStorage` 给一段异步执行过程绑定一份独立存储，同一个实例里同时处理 20 个请求，每个请求读到的都是自己的那一份。

它来自 Node 内置模块 `node:async_hooks`，不需要额外安装包，也不要求把调用链上的 Provider 都改成请求作用域。
在 Nest 里把它包成一个可注入的 Provider，业务类只依赖这个 Provider，不直接碰 `AsyncLocalStorage` 的 API。

![AsyncLocalStorage 把入口上下文沿 Promise 和异步回调传递](../../assets/0342-1-als-context.svg)

*图 1：两个并发请求各自进入一次 storage.run()，后续 Service、日志和异步回调读取各自独立的 store。*

## 把上下文封装成 Provider

新建 `src/common/context/request-context.ts`，把底层存储在类里私有化。

```ts
import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';

export interface RequestStore {
  requestId: string;
  userId?: string;
  jobId?: string;
}

@Injectable()
export class RequestContext {
  private readonly storage = new AsyncLocalStorage<RequestStore>();

  run<T>(store: RequestStore, callback: () => T): T {
    return this.storage.run(store, callback);
  }

  get(): RequestStore | undefined {
    return this.storage.getStore();
  }
}
```

把 `RequestContext` 加进 `AppModule` 的 `providers`，其他模块就能注入；模块多的时候单独建一个 `@Global()` 的 `RequestContextModule` 并导出它。
`RequestContext` 本身是单例，整个进程共用一个 `AsyncLocalStorage` 实例。
每次调用 `run()` 传入的 `store` 只会绑定到这次回调及其派生出的异步操作，`get()` 按当前执行位置返回对应的那一个。
在 HTTP 请求之外调用 `get()`，比如启动脚本或定时任务里，会得到 `undefined`，所以读取时要用可选链或提前判断。

不要为了拿上下文把依赖链上的 Service 改成 `Scope.REQUEST`。
请求作用域的 Provider 会沿注入关系往上传染，持有它的 Controller 和依赖者都变成按请求创建，而日志字段只需要一个单例加 `AsyncLocalStorage` 就能拿到。
同样不要用 `enterWith()` 图省事，它会把 store 留给当前同步执行后面才创建的异步资源，请求边界不清晰；`run()` 的作用范围跟着回调走，更安全。

## 在请求入口进入上下文

项目的 `main.ts` 已经通过 `app.use(requestIdMiddleware)` 给每个请求写了 `request.id`。
上下文中间件放在它后面，直接复用这个编号，不再解析一次请求头。

```ts
const requestContext = app.get(RequestContext);

app.use(requestIdMiddleware);
app.use((request: RequestWithId, _response: NodeResponse, next: () => void) => {
  requestContext.run({ requestId: request.id }, next);
});
```

`app.get(RequestContext)` 从 Nest 容器里取出 Provider 实例，把这个函数注册到 `requestIdMiddleware` 后面。
`next()` 作为 `run()` 的回调传进去，后续的路由、守卫、拦截器、管道、Controller、Service 和异常过滤器都在这次 `run()` 的同步调用栈和它派生的异步操作里执行。
如果写成先调用 `requestContext.run(store, () => undefined)`，再单独调用 `next()`，`next()` 已经跑在上下文之外，后面所有日志的 `requestId` 都会是 `undefined`。

需要把当前用户也放进去时，在认证完成、拿到 `user` 之后补一行。

```ts
const store = this.context.get();
if (store) {
  store.userId = user.id;
}
```

这里修改的是当前请求那一份 store，并发中的其他请求互不影响。
接入位置必须在 Service 读取之前，例如认证完成后的全局拦截器里；如果你用的认证包没有提供稳定的扩展点，宁可在日志调用处显式传 `userId`，也不要去读它内部的私有字段。
`userId` 只在需要时写入，既不参与权限判断，也不替代 `request.user` 或 `@CurrentUser()`。

## 在 Service 和日志里读取

有了请求上下文，Service 只需要注入 `RequestContext`，日志字段从当前 store 取。

```ts
import { Injectable, Logger } from '@nestjs/common';
import { RequestContext } from '../../common/context/request-context.js';

@Injectable()
export class BookingAudit {
  private readonly logger = new Logger(BookingAudit.name);

  constructor(private readonly context: RequestContext) {}

  created(bookingId: string): void {
    const store = this.context.get();
    this.logger.log({
      event: 'booking.created',
      bookingId,
      requestId: store?.requestId,
      userId: store?.userId,
    });
  }
}
```

日志对象里的 `requestId` 和 `userId` 来自当前异步过程，调用 `created(bookingId)` 的 Controller 和 Service 都不用改参数列表。
`store` 为 `undefined` 时字段也是 `undefined`，不要在业务代码里随便填一个 `'unknown'` 掩盖问题；出现这种情况说明调用不在请求内，或者入口没有建立上下文，应该按后台任务或脚本的场景显式建一个上下文。
后台任务没有 HTTP 请求时，可以在 store 里放 `jobId`，字段含义保持清楚，别把任务编号伪装成请求编号。

这一章只做到“业务代码主动读”。要让 Nest 自己打印的启动日志、路由日志、异常日志也自动带上 `requestId`，需要把日志输出接到自定义适配器，并在适配器里读取同一个 `RequestContext`；下一章用 Winston 做的就是这件事。

## 异步边界与后台任务

`async`/`await`、Promise 回调、`setTimeout`、`setInterval` 这些在 `run()` 内部创建的异步资源会继承当时的 store。
但上下文只存在于当前进程的内存里，交给 Worker 线程、子进程、消息队列或者另一个服务之后，对方拿不到这个 store。

需要把工作交给后台时，先在当前上下文里把关联字段取出来，写进任务载荷。

```ts
const store = this.context.get();

await this.jobQueue.add('send-booking-mail', {
  jobId: randomUUID(),
  bookingId: booking.id,
  requestId: store?.requestId,
});
```

消费端拿到的是普通 JSON 数据，要在自己的入口重新建立上下文，再把原请求的编号一起放进去。

```ts
@Injectable()
export class MailJobRunner {
  constructor(
    private readonly context: RequestContext,
    private readonly mailer: Mailer,
  ) {}

  async run(job: { jobId: string; bookingId: string; requestId?: string }): Promise<void> {
    await this.context.run(
      { jobId: job.jobId, requestId: job.requestId ?? job.jobId },
      async () => {
        await this.mailer.sendBookingConfirmed(job.bookingId);
      },
    );
  }
}
```

`jobId` 标识这一次任务执行，`requestId` 用来回连触发它的原始请求；任务不是由 HTTP 请求触发的，比如每晚清理过期预订，就让 `requestId` 等于 `jobId`，日志里至少有一个编号可查。
定时任务每一次执行都是一次新的 `run()`，不要在模块初始化时生成一个固定编号给所有批次共用。

还有些代码会在请求里创建一个 5 秒后的 `setTimeout` 去发通知，哪怕响应已经返回，那个回调仍然带着当前 store；这样做虽然能读到编号，但回调闭包和 store 会一起多活 5 秒，量大时白白占用内存，更稳妥的做法还是把数据交给明确的后台任务。

跨服务调用是另一层问题。
`AsyncLocalStorage` 只在当前进程里保存值，不会自动生成 traceId、采样策略或跨度关系。
需要把一次预订请求在认证服务、会议室 API、通知服务里的过程串起来时，要把 W3C Trace Context 的 `traceparent` 写进下游请求头，由 OpenTelemetry 这类 SDK 负责生成和传播。

![OpenTelemetry 把应用产生的 traces、metrics、logs 交给 Collector 再分发到后端](../../assets/2101-1-otel-pipeline.svg)

*图 2：进程内的 AsyncLocalStorage 只负责日志关联；跨服务的追踪由 OpenTelemetry SDK 产生 span，经 OTLP 交给 Collector 分发到 Jaeger、Tempo 或日志平台。*

两套机制可以同时存在：日志需要 `requestId`，分布式追踪需要 `traceId` 和 `spanId`，它们都靠“把当前执行上下文自动带到下游”这个思路工作，但生命周期和传播方式不同。

## 上下文丢失或串数据时怎么查

所有业务日志的 `requestId` 都是 `undefined`，先看 `run()` 的回调有没有包住 `next()`。
再确认中间件注册顺序在 `requestIdMiddleware` 之后，并且上下文中间件真的执行到了；在入口函数里打一条 `console.log(request.id)` 能快速区分是编号没生成，还是 store 没建立。

只有某些异步回调里丢失编号，检查那段代码是不是把回调交给了会复用执行资源的第三方库或线程池。
可以在边界处把需要的字段提前取出来，作为参数传过去；回调里确实需要 `this.context.get()` 时，用 `this.context.run(store, callback)` 重新包一层，前提是 `store` 是普通对象，且你清楚它会在什么时机执行。
不要把一个还在变化的 store 对象交给延迟很久的任务，里面的 `userId` 可能被后续逻辑修改，传快照更稳。

两个并发请求的日志串到同一个 `requestId` 或同一个 `userId`，几乎都是把状态存到了单例字段上。
检查 `RequestContext` 里有没有 `currentStore` 之类的成员变量，检查有没有在不同请求间复用同一个 `store` 对象；每次 `run()` 都应该传入新创建的对象字面量。
如果日志里 `userId` 一直是空而 `requestId` 正常，说明写 `userId` 的位置在读取之后，比如某个更早执行的拦截器或守卫里已经在记日志，把日志挪到认证完成之后即可。

长连接或定时器里创建于请求上下文的 store 可能存活很久，排查内存增长时注意这类回调是否一直持有请求对象和大数组。
`AsyncLocalStorage` 只该存 `requestId`、`userId`、`jobId` 和少量追踪字段，不要把整个 `req`、`res`、查询结果或文件 Buffer 放进去。

进程崩溃或重启后上下文立刻消失，任何需要持久化的业务状态都必须已经写进数据库。
上下文负责让日志和追踪能对上号，它不承担订单状态、登录态或重试进度这类业务数据。
