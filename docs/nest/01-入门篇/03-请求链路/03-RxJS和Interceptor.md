# 03.03 RxJS和Interceptor

## 一个列表页，三种返回形状

同一个列表页，调 `/api/rooms` 拿到裸数组，调 `/api/bookings` 拿到 `{ items, meta }`，统计接口又返回 `{ data: ... }`。前端只好写一个 `res.data ?? res.items ?? res` 的兼容函数，每接一个接口补一层。

另一件事更急。数据库连接池打满的那几分钟，`GET /api/bookings` 一直挂着，浏览器转到 30 秒，网关先返回 504。用户以为按钮没点，又点了一次，连接池恢复后重复预订就来了。

这两个问题都不该由每个 Controller 自己解决。响应长什么样、一次请求最多等多久，是横跨所有 handler 的规则，复制到几十个方法里，改一次要动几十处。

先给结论：拦截器包在 handler 外面，能在执行前后加逻辑，也能改写返回值。它拿得到这次命中了哪个方法，拿得到 handler 返回的那串值，所以适合做统一响应、超时、缓存这类横切规则。

## Observable 是还没到齐的一串值

平时写函数，调用完就有结果：`add(1, 2)` 立刻得到 3。有些值不是这样。请求发出去了，响应可能 20 毫秒后到，也可能 3 秒后才到；SSE 会持续推很多条；WebSocket 一次可能回多条消息。这些都可以看成“一串之后才会到的值”。

RxJS 把这种安排叫 **Observable**。不要把它当成数组：数组里的值已经到齐，随时能取长度、能倒序遍历；Observable 里的值还没发生，你只能先写好“到了以后怎么处理”。

处理这串值有三方角色，可以想成一台净水器：

- 水源负责产生值，可能是一次 HTTP 请求的返回，也可能是定时器或 WebSocket 消息。
- 滤芯负责加工，`map` 换值、`filter` 挑值、`catchError` 接错误，这些步骤叫**操作符**。
- 水龙头负责消费，拧开才出水；在 RxJS 里，这个动作叫**订阅**，方法是 `subscribe()`。

类比的边界在于，净水器关掉龙头水就停了；Observable 取消订阅只是不再接收值，上游的数据库查询、下游 HTTP 请求不一定跟着停。

所以代码里会看到两种写法。`.pipe(...)` 只负责把加工步骤串起来，不启动任何东西；真正开闸的是 `subscribe()`。Nest 拿到 `intercept()` 的返回值之后，会替你订阅。你要做的是把管子接好，不要自己开水。

这也是最常见的坑：在拦截器里手动 `subscribe()`，等于你开了一次龙头，Nest 又开一次，handler 会执行两遍，日志里出现两行。

这串值还有两个脾气。它是冷的，同一份安排每订阅一次就从头跑一遍。它会有始有终，值可以一个接一个来，也可以中途报错，或者正常结束；报错后后面的加工步骤不再执行，错误顺着管道往回找 `catchError`。

这一节只需要五个操作符：

| 操作符 | 作用 | 什么时候用 |
| --- | --- | --- |
| `map` | 把流里的值换成另一个值 | 包装响应、裁剪字段 |
| `tap` | 看一眼值，不改变它 | 记日志、打点 |
| `catchError` | 捕获错误，换一条流继续 | 把底层错误翻译成 HTTP 异常 |
| `timeout` | 超过时限没发出值就报错 | 给 handler 设上限 |
| `finalize` | 成功、失败、取消都执行 | 清理计时器、关闭连接 |

`tap` 的 `next` 回调只在成功时触发，handler 抛错时不会进去。要在错误路径也执行，用 `finalize`，或者给 `tap` 传一个带 `error` 回调的观察者对象。

注意 `.pipe()` 和 Nest 的 Pipe 组件同名不同物，后者下一节讲。

## 拦截器包在 handler 外面

写一个拦截器，就是写一个类：带 `@Injectable()`，实现 `NestInterceptor`，并实现 `intercept()`：

```ts
intercept(context: ExecutionContext, next: CallHandler): Observable<unknown>
```

`next.handle()` 是“继续往下走、执行 handler”的开关，返回一个 Observable。handler 的返回值从这个流里出来，你在流上挂操作符，等于在返回之后、响应发出之前插一段逻辑。

如果 `intercept()` 里根本没调用 `next.handle()`，handler 一次都不会执行。实现缓存拦截器时会故意这么做，忘记调用时接口“莫名其妙返回空”也是这个原因。

多个拦截器叠在一起是洋葱模型。先注册的在外层，前置代码最先执行，`map` 最后执行。像给包裹套两层包装纸：最外层先包，最后拆。

![图 03.03-1 两个拦截器套在 handler 外面的执行顺序](../../assets/0303-1-interceptor-onion.svg)

> **图 03.03-1** 响应包装在外层，超时在内层，超时预算只覆盖 handler。

官方文档：
- [Observable](https://rxjs.dev/guide/observable)：流是什么、为什么订阅后才开始跑。
- [Operators](https://rxjs.dev/guide/operators)：`map`、`tap`、`catchError` 怎么串。
- [Interceptors](https://docs.nestjs.com/interceptors)：`CallHandler` 与 `next.handle()`。

## 统一成功响应

打开 `meeting-booking` 的 `src/common/interceptors/response.interceptor.ts`：

```ts
import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from '@nestjs/common';
import { map, type Observable } from 'rxjs';

export interface ApiResponse<T> {
  data: T;
  meta?: unknown;
}

const isPaginated = (value: unknown): value is { items: unknown[]; meta: unknown } =>
  typeof value === 'object' && value !== null &&
  Array.isArray((value as { items?: unknown }).items) &&
  typeof (value as { meta?: unknown }).meta === 'object';

@Injectable()
export class ResponseInterceptor implements NestInterceptor<unknown, ApiResponse<unknown>> {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<ApiResponse<unknown>> {
    return next.handle().pipe(
      map((payload: unknown) =>
        isPaginated(payload)
          ? { data: payload.items, meta: payload.meta }
          : { data: payload },
      ),
    );
  }
}
```

`map` 的回调接收 handler 的返回值。普通接口包成 `{ data }`；分页接口把 `{ items, meta }` 拆成 `{ data: items, meta }`。

类型守卫不是装饰。只判断 `typeof payload === 'object'` 会把任何对象都当成分页数据，列表接口返回一个普通对象时就会被误拆。

写完后用 `APP_INTERCEPTOR` 注册成全局拦截器：

```ts
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ResponseInterceptor } from './common/interceptors/response.interceptor.js';

@Module({
  providers: [{ provide: APP_INTERCEPTOR, useClass: ResponseInterceptor }],
})
export class AppModule {}
```

`useClass` 让 Nest 通过容器创建实例，拦截器能注入 `ConfigService`、`Logger`。换成 `app.useGlobalInterceptors(new ResponseInterceptor())` 也能生效，但实例是你在模块外 `new` 的，注入不进去，测试时也不好替换。

跑一次健康检查，返回会多一层 `data`：

```bash
curl -s http://localhost:3000/api/health | jq
# 【预期输出】{"data":{"status":"ok","timestamp":"...","uptime":37}}
```

再看不带 token 的预订列表，返回 401，结构里没有 `data`。这不是漏了。错误走异常过滤器，`map` 只处理成功值，抛出的异常不会经过它。硬把 401 也包成 `{ data }`，前端反而要多判断一层。

还有一种情况会让包装失效：handler 用了 `@Res()` 自己 `res.json()`。此时响应控制权已经交出去，拦截器改不了写出去的响应。改用 `@Res({ passthrough: true })`，或者干脆别用 `@Res()`。

## 给 handler 加一条时间上限

超时不能靠 `setTimeout` 加 `res.end()`。那样只是让客户端早点断开，handler 还在跑，数据库连接也不会释放。RxJS 的 `timeout` 至少会取消订阅，让上游知道没人要结果了。

```ts
import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  RequestTimeoutException,
} from '@nestjs/common';
import { TimeoutError, catchError, throwError, timeout, type Observable } from 'rxjs';

const HANDLER_TIMEOUT_MS = 3000;

@Injectable()
export class TimeoutInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      timeout({ each: HANDLER_TIMEOUT_MS }),
      catchError((error: unknown) =>
        error instanceof TimeoutError
          ? throwError(() => new RequestTimeoutException('处理超时，请稍后重试'))
          : throwError(() => error),
      ),
    );
  }
}
```

`timeout({ each: 3000 })` 的语义是“距离上一次发出值超过 3 秒就报错”。普通 JSON 接口只发一次值，所以它等于给 handler 设了 3 秒上限；拿它包 SSE 时，`each` 限制的是两条消息之间的最大间隔，不是总时长。要分别限制首字节和后续间隔，写 `timeout({ first: 1000, each: 3000 })`。

`catchError` 里最后那句原样抛回是整段代码最贵的一行。少了它，404、400、数据库错误会全部变成 408，前端会以为所有失败都是超时。只有 `TimeoutError` 才翻译，其余原样交给异常过滤器。

注册顺序决定包裹顺序：

```ts
providers: [
  { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
  { provide: APP_INTERCEPTOR, useClass: TimeoutInterceptor },
],
```

先注册的在外层。响应包装在外，超时在内，超时预算只覆盖 handler，不覆盖后面的序列化。

## 跑一次，看 408 和 404 的分界

在 `AppController` 里临时加两个公开路由，一个慢、一个抛 404：

```ts
@Public()
@Get('slow')
async slow(): Promise<{ finishedAt: string }> {
  await delay(5000);
  return { finishedAt: new Date().toISOString() };
}

@Public()
@Get('missing')
async missing(): Promise<never> {
  await delay(50);
  throw new NotFoundException('这条记录不存在');
}
```

先请求慢接口：

```bash
curl -s -o /tmp/slow.json -w '%{http_code} %{time_total}\n' \
  http://localhost:3000/api/slow
# 【预期输出】408 3.004
```

按上面的配置，3 秒左右就返回，不是 5 秒；多出来的几毫秒是连接和序列化。响应体是 `{ statusCode: 408, message: "处理超时，请稍后重试", error: "Request Timeout", requestId }`。

再请求会抛 404 的接口：

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/missing
# 【预期输出】404
```

404 没被改写成 408，说明 `catchError` 的分支判断生效了。如果这里也返回 408，先检查 `TimeoutError` 是不是从 `rxjs` 导入的，再从别的路径导入会让 `instanceof` 失败；然后检查 `catchError` 里是不是漏了原样抛回。

超时响应同样不会被包成 `{ data }`。它走异常过滤器，结构是 `{ statusCode, message, error, requestId }`，和 401 一致。成功和失败各用一种结构，前端按 HTTP 状态码分流即可。

验证完把 `slow` 和 `missing` 两个路由删掉。它们只用来确认边界，留在生产代码里没有意义。

检查点：慢接口约 3 秒返回 408；404 接口返回 404；两者响应体都没有 `data` 字段。任何一条不符，先查拦截器注册顺序，再查 `catchError` 的类型判断。

## 三种挂法与生产里会踩的坑

挂载方式有三种。方法级写在 handler 上，只影响一个方法；控制器级写在 Controller 上，影响这个控制器下的所有 handler；全局用 `APP_INTERCEPTOR` 或 `app.useGlobalInterceptors()`，前者能注入依赖，后者不能。

方法级适合一次性逻辑，比如某个导出接口要禁用缓存。全局适合响应包装、超时这种所有接口都要的规则。不要把业务判断塞进全局拦截器，再靠 URL 前缀区分，那会把全局拦截器变成第二张路由表。

| 现象 | 原因 | 怎么处理 |
| --- | --- | --- |
| 接口一直不返回 | `intercept` 忘了 `return next.handle()` | 必须返回 Observable |
| handler 执行两次 | 拦截器里手动 `subscribe()` | 只组装管道，订阅交给框架 |
| 所有 404 都变成 408 | `catchError` 没区分错误类型 | 用 `instanceof TimeoutError` 判断 |
| 返回值没被包装 | handler 用了 `@Res()` | 改 `@Res({ passthrough: true })` |
| 超时后数据库还在执行 | `timeout` 只取消订阅 | 把 `AbortSignal` 传进下游调用 |
| SSE 几秒就断 | 把 `each` 当成总时长 | 用 `first` 单独限制首字节 |
| 所有 Controller 变成请求作用域 | 全局拦截器注入了 REQUEST 作用域的 Provider | 从 ExecutionContext 取请求数据 |

还有两个边界，排障时容易忽略。

408 的语义并不完美。HTTP 里的 408 原本表示服务端等客户端发送请求超时，不是 handler 执行超时。应用内部用 408 很常见，但前面有网关时，网关更常用 504 表示上游超时。选一个，在错误码文档里写清楚，别让前端同时猜两个。

`timeout` 不会自动把取消信号传下去。它只是不再等结果，handler 里的 Promise、数据库查询、下游 HTTP 请求仍在跑。生产里要把 `AbortSignal` 从请求一路传到这些调用，否则超时只是把问题从客户端挪到了服务端。

响应结构收口之后，入口还有一个更隐蔽的问题：`@Param('id') id: number` 这句类型标注在运行时完全不存在，`id` 仍然是字符串。下一节从这个问题开始，把内置 `Parse*` 管道和自定义管道拆开讲清楚。


<!-- chapter-nav:start -->
---

← [03.02 Nest的Middleware](02-Nest的Middleware.md) · [本章目录](README.md) · [03.04 内置Pipe和自定义Pipe](04-内置Pipe和自定义Pipe.md) →
<!-- chapter-nav:end -->
