# RxJS 与 Interceptor

控制器返回一个会议室对象，客户端却收到 `{ data: ... }`。

你还想在每个请求前后记录耗时。

这些动作发生在方法调用前后，又不想改每个控制器。

拦截器包住控制器调用。

它在调用前执行一段代码，再拿到一个可观察的结果流。

在流上添加运算符，就能在返回值发出前或完成后做事。

## 拦截器的返回值是 Observable

`next.handle()` 返回 RxJS 的 `Observable`。

不要把控制器方法返回值直接当成最终响应。

下面的拦截器记录耗时，并给普通结果套上 `data`：

```ts
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import {
  map,
  tap,
  type Observable,
} from 'rxjs';

@Injectable()
export class TimingInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    const started = Date.now();

    return next.handle().pipe(
      tap(() => {
        console.log(`耗时 ${Date.now() - started} ms`);
      }),
      map((value) => ({ data: value })),
    );
  }
}
```

这段代码先用 `tap()` 记录耗时，再用 `map()` 改变发出的值。

`map()` 只转换值，`tap()` 只观察流，两者都不主动创建新的流。

![拦截器像洋葱一样包住处理器](../../assets/0309-1-interceptor-onion.svg)

*图 7-1：请求进入时先执行拦截器前半段，返回时再沿相反顺序执行后半段。来源：原教程仓库既有本地示意图。*

## 洋葱顺序和错误处理

两个拦截器 A、B 按 `A → B → Controller` 进入。

返回值则按 `Controller → B → A` 返回。

这就是洋葱模型。

如果 A 在 `map()` 中包装对象，B 在 `map()` 中修改原始对象，最终包装里会包含 B 的结果。

任何运算符抛错，后面的 `map()` 不会继续执行。

需要统一转换错误时使用 `catchError()`：

```ts
return next.handle().pipe(
  catchError((error: unknown) => {
    if (error instanceof TimeoutError) {
      return throwError(
        () => new RequestTimeoutException('请求处理超时'),
      );
    }
    return throwError(() => error);
  }),
);
```

上面这段只转换超时错误，其余错误原样继续传递。

`throwError()` 必须接收一个返回错误的函数，才能在新的订阅中重新抛出。

![拦截器只在成功返回路径上添加统一的 data 外壳](../../assets/0310-1-response-envelope.svg)

*图 7-2：响应包装应只处理正常返回值；异常由异常过滤器接手。来源：原教程仓库既有本地示意图。*

## 常见失败是忘记返回流

`intercept()` 声明返回 `Observable`。

如果函数体写了 `next.handle().pipe(...)` 却没有 `return`，请求不会得到任何响应。

客户端会一直等待，直到连接超时。

恢复办法是补上 `return`，并只注册一次全局拦截器。

全局注册可以写：

```ts
{
  provide: APP_INTERCEPTOR,
  useClass: TimingInterceptor,
}
```

这段 provider 会在整个应用生效。

如果本地调试打印两次，先检查是否既在模块注册又调用了全局方法，导致重复执行。

## 本章小结

你现在能用 `next.handle().pipe()` 在控制器前后插入逻辑。

`map()` 改变返回值，`tap()` 观察过程，`catchError()` 处理错误。

拦截器必须返回 Observable，漏掉 `return` 会让请求没有响应。

下一节给这条流加上超时，并区分“停止等待”和“停止下游工作”。

## 参考链接

- [NestJS Interceptors](https://docs.nestjs.com/interceptors)
- [RxJS Operators](https://rxjs.dev/guide/operators)
