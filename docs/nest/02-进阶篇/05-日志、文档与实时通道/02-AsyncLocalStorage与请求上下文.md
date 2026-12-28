# AsyncLocalStorage 与请求上下文

请求进入 Service 后，需要记录当前用户和 `requestId`。

如果把这两个值加进每个方法参数，业务签名会被日志需求占满。

`AsyncLocalStorage` 为一次异步调用链保存独立数据，同一进程里的并发请求不会互相覆盖。

![AsyncLocalStorage 把入口上下文沿 Promise 和异步回调传递](../../assets/0342-1-als-context.svg)

*图 1：入口开启一次异步上下文，后续 Service、数据库回调和定时器读取同一份值。*

## 建立一个可注入的请求上下文

把 `AsyncLocalStorage` 封装成 Provider，业务类就能通过依赖注入读取。

```ts
import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';

export interface RequestStore {
  requestId: string;
  userId?: string;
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

这段 Provider 里的 `run()` 只在回调触发的异步链路中保存这份值。

`get()` 在 HTTP 请求里返回当前上下文，在没有建立 store 的普通脚本或后台任务里返回 `undefined`。

不要把这个 Provider 写成全局单例可变字段，否则并发请求会互相覆盖。

`AsyncLocalStorage` 实例可以共用，每次 `run()` 创建的存储相互隔离。

## 在请求入口开启上下文

中间件读取请求 ID，创建 `RequestStore`，再调用 `next()`。

```ts
import { randomUUID } from 'node:crypto';
import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';
import { RequestContext } from './request-context.js';

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  constructor(private readonly context: RequestContext) {}

  use(
    request: NodeRequest,
    response: NodeResponse,
    next: () => void,
  ): void {
    const raw = request.headers['x-request-id'];
    const incoming = Array.isArray(raw) ? raw[0] : raw;
    const requestId =
      typeof incoming === 'string' && incoming.length <= 128
        ? incoming
        : randomUUID();

    response.setHeader('x-request-id', requestId);
    this.context.run({ requestId }, next);
  }
}
```

这段中间件把 `next()` 放进 `run()` 的回调里。

之后的 Guard、Pipe、Controller、Service 和过滤器都在同一条异步链路中执行。

如果写成 `this.context.run(store, () => undefined); next()`，`next()` 已经跑出上下文，后面只能读到 `undefined`。

需要把用户 ID 加进上下文时，在认证 Guard 中更新当前 store。

```ts
const store = this.context.get();
if (store) store.userId = user.id;
```

上面的更新只修改当前请求对应的 store，不会影响另一个并发请求。

## 在 Service 和日志中使用

业务代码注入 `RequestContext` 后，不需要接收请求对象。

```ts
@Injectable()
export class BookingAudit {
  private readonly logger = new Logger(BookingAudit.name);

  constructor(private readonly context: RequestContext) {}

  created(bookingId: string): void {
    const store = this.context.get();
    this.logger.log({
      event: 'booking.created',
      bookingId,
      requestId: store?.requestId ?? 'background',
      userId: store?.userId,
    });
  }
}
```

上面的日志字段来自当前异步上下文，调用方不需要再传 `requestId`。

`requestId` 缺失时不要把 `'unknown'` 当目标状态。

HTTP 请求应在入口建立上下文，后台任务应在 Worker 入口建立自己的 `jobId`。

## 异步边界与后台任务

`Promise`、`await`、网络回调和大多数 Node.js 异步 API 会继承当前上下文。

把所有任务交给第三方连接池、子进程、Worker 线程或消息队列后，上下文不会自动跨进程传递。

启动后台任务前要读取需要的字段，并显式写入任务载荷。

```ts
const store = this.context.get();
await this.queue.add('send-booking-mail', {
  bookingId: booking.id,
  requestId: store?.requestId,
});
```

上面的任务载荷把原请求 ID 带给消费者。

消费者进入自己的任务上下文后，同时记录 `jobId` 和原 `requestId`。

不要从后台任务里临时调用 `RequestContext.get()`，那里没有 HTTP store，只能得到 `undefined`。

定时任务每分钟执行一次时，每次执行才是一份独立任务。

把同一个 `jobId` 当成一次执行标识，不能把它当成进程启动时生成的永久 ID。

![日志和追踪上下文沿 HTTP、数据库和后台任务传递](../../assets/2101-1-otel-pipeline.svg)

*图 2：进程内上下文负责日志关联，跨服务追踪还要把 Trace Context 写进下游请求。*

需要跨服务追踪时，把 W3C Trace Context 放进下游请求头。

`AsyncLocalStorage` 本身不创建 trace，也不控制采样和跨度关系。

## 失败时怎样检查

业务日志里的 `requestId` 全是 `undefined` 时，先确认 `next()` 是否在 `run()` 回调里执行。

如果只有异步回调里丢失，检查回调是否被交给了不继承上下文的执行器。

调用外部服务时，可以在发出请求前快照 store，再把关联字段写进请求头。

如果用户 ID 在 Guard 之前被读取，检查 Guard 与 Controller 的执行顺序。

Guard 之后的 Controller 和 Service 才会看到 Guard 写入更新。

进程崩溃时上下文立即消失，关键业务状态不能只存在于 `AsyncLocalStorage`。

需要持久化的记录写数据库，上下文只用于本次调用链的日志和关联。

## 用结构化日志输出请求编号

有了请求上下文以后，可以在统一日志适配器里自动带上 `requestId`，业务代码不需要到处传参。

```ts
import { Inject, Injectable, LoggerService } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';

export type RequestStore = { requestId: string };

@Injectable()
export class ContextLogger implements LoggerService {
  constructor(
    private readonly storage: AsyncLocalStorage<RequestStore>,
  ) {}

  log(message: unknown): void {
    const store = this.storage.getStore();
    console.log(
      JSON.stringify({ level: 'info', requestId: store?.requestId, message }),
    );
  }

  error(message: unknown): void {
    const store = this.storage.getStore();
    console.error(
      JSON.stringify({ level: 'error', requestId: store?.requestId, message }),
    );
  }
}
```

这段适配器只从 `AsyncLocalStorage` 读取当前请求的编号，因此同一个日志函数在 HTTP 请求、定时任务和脚本里都能安全调用。

在 HTTP 请求里，中间件通过 `storage.run({ requestId }, next)` 把编号放进上下文。

如果某个回调丢失了请求编号，先检查是否把回调交给了不带上下文传播的第三方队列或 `setTimeout`，这些边界需要显式把编号作为参数传过去。

## 后台任务不要依赖请求上下文

定时任务和队列消费者没有 HTTP 请求，调用 `storage.getStore()` 会得到 `undefined`。

后台任务的日志应当自己生成任务编号，例如 `jobId`，不要复用已经结束的请求编号。

如果必须在异步调用中传递上下文，可以在进入队列时把 `requestId` 写入任务数据，消费时重新建立新的 `AsyncLocalStorage` 作用域。

排查上下文丢失时，先确认入口是否只调用了一次 `storage.run()`，再确认异步库版本是否支持 AsyncLocalStorage 的上下文传播。

## 本章小结

`AsyncLocalStorage` 把 `requestId` 和当前用户沿异步调用链传播。

上下文由入口创建，中间件必须把 `next()` 放进 `run()` 的回调。

跨进程任务和后台 Worker 要显式传递关联 ID，并在自己的入口创建新上下文。

下一篇把 Nest 日志接口接到 Winston，继续使用同一份结构化字段和脱敏规则。

## 参考链接

- [NestJS: Async Local Storage](https://docs.nestjs.com/recipes/async-local-storage)
- [Node.js: AsyncLocalStorage](https://nodejs.org/api/async_context.html#class-asynclocalstorage)
