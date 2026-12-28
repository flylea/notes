# RxJS 与 Interceptor

RxJS 是一个组织异步逻辑的库。
它有很多 Operator，可以极大简化异步逻辑的编写。
它由数据源产生数据，经过一系列 Operator 的处理，最后传给接收者。
这个数据源叫做 observable。

## Observable 先解决什么问题

先看一段最小的 RxJS：

```ts
import { of, filter, map } from 'rxjs';

of(1, 2, 3)
  .pipe(map((x) => x * x))
  .pipe(filter((x) => x % 2 !== 0))
  .subscribe((value) => console.log(value));
```

这段代码把 `1、2、3` 依次变成平方，再过滤掉偶数。
`map` 负责转换，`filter` 负责筛选。
异步逻辑复杂时，把它拆成 Operator 组合，比在回调里嵌套判断更容易读。

如果只处理一次请求返回，RxJS 看起来有点重。
但 Nest 的 Interceptor 会拿到 `Observable`，而且可能面对流式响应、多个事件和取消信号。
理解 `next.handle()` 是 Interceptor 的基础。

## Interceptor 的目标是包住 handler

Interceptor 可以实现 `NestInterceptor`，实现 `intercept()` 方法。
调用 `next.handle()` 就会调用目标 Controller：

```ts
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';

@Injectable()
export class TimingInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    const startedAt = Date.now();

    return next.handle().pipe(
      tap(() => {
        console.log(`耗时 ${Date.now() - startedAt}ms`);
      }),
    );
  }
}
```

这段代码在 handler 执行前记录时间，在返回后通过 `tap` 打印耗时。
`tap` 不修改数据，只额外执行一段逻辑。
它适合日志、缓存写入、指标记录这类副作用。

![Interceptor 像洋葱一样包住 handler](../../assets/0309-1-interceptor-onion.svg)

*图 1：请求先进入 Interceptor 的前半段，响应再从后半段返回。*

## 用 map 包装响应

`map` 可以改变 Controller 的返回值：

```ts
import { map } from 'rxjs';

@Injectable()
export class ResponseEnvelopeInterceptor
  implements NestInterceptor
{
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return next.handle().pipe(
      map((data) => ({
        success: true,
        data,
      })),
    );
  }
}
```

这段代码把每个成功响应包成 `{ success: true, data }`。
异常不会进入 `map` 的成功分支，会由 ExceptionFilter 处理。
因此响应外壳要明确约定：正常响应用统一字段，错误响应由过滤器单独定义。
如果已经用了全局异常过滤器，不要让 Interceptor 也捕获异常并返回成功外壳。

![统一响应包装只处理成功返回值](../../assets/0310-1-response-envelope.svg)

*图 2：`map` 只处理正常返回的数据，错误路径交给异常过滤器。*

如果接口返回文件流，`ResponseEnvelopeInterceptor` 会把流对象包进 JSON，最终破坏下载。
所以响应包装应当加作用域，或者只用于 JSON API，不要让全局拦截器处理所有响应。

## catchError 和错误边界

Controller 可能抛出错误，这些错误会被 ExceptionFilter 处理。
在交给过滤器之前，Interceptor 可以先用 `catchError` 记录日志：

```ts
import { catchError, throwError } from 'rxjs';

return next.handle().pipe(
  catchError((error: unknown) => {
    this.logger.error('handler failed', error as Error);
    return throwError(() => error);
  }),
);
```

这段代码只记录错误，再把原错误继续抛出。
RxJS 7 之后 `throwError` 接收一个工厂函数，不要写成 `throwError(error)`。
如果不重新抛出，客户端可能收到 200 和空响应，日志里却只有一次错误，问题很难排查。

## 注册拦截器和执行顺序

拦截器可以挂在路由、Controller 上，也可以全局注册：

```ts
@UseInterceptors(TimingInterceptor)
@Get()
list() {
  return this.roomsService.list();
}
```

局部注册的拦截器可以注入依赖。
如果用 `app.useGlobalInterceptors(new TimingInterceptor())`，实例是手动创建的，构造器依赖不会从容器注入。
需要依赖注入时，应当在模块里用 `APP_INTERCEPTOR`：

```ts
{
  provide: APP_INTERCEPTOR,
  useClass: TimingInterceptor,
}
```

这段 Provider 配置让 Nest 创建拦截器并注入依赖。
多个拦截器的执行顺序是请求进入时从外到内，响应返回时从内到外。
全局拦截器先进入，路由拦截器后进入；返回时路由拦截器先执行，全局拦截器最后执行。

## 常见失败与恢复

最常见的问题是 `next.handle()` 返回的 Observable 没有被返回：

```ts
intercept(_context: ExecutionContext, next: CallHandler) {
  next.handle().pipe(tap(() => console.log('done')));
}
```

这段代码会丢掉返回值，Controller 的结果不会回到客户端。
恢复方法是把 `next.handle().pipe(...)` 返回出去，或者使用 `async` 时确保最终返回 Observable。

另一个问题是把异常吞掉。
如果希望在 Interceptor 里记录错误，捕获后仍然要 `throwError(() => error)`。
如果希望把某个错误转换成业务异常，要明确只在特定错误类型上转换，不要把所有 500 都改成 200。

最后要区分 Interceptor 与 Middleware。
Interceptor 能拿到 `ExecutionContext`，能通过 `Reflector` 读取 Controller 和 handler 上的元数据，也能使用 RxJS Operator。
Middleware 看不到具体 handler。
所以业务响应结构、路由级耗时和元数据读取，放在 Interceptor 比放在 Middleware 更合适。

下一章继续用 `timeout` 和取消信号处理慢请求，避免客户端的等待时间无限增长。
