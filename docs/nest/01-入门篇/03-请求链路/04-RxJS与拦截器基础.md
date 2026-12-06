# 03.04 RxJS 与拦截器基础

三个接口都返回同一种结构：


```json
{ "data": { "id": "bk_1001" } }
```

在每个 Controller 里手动包一层，很快就会漏。拦截器可以在 handler 返回后统一改结果。

Nest 的拦截器用 RxJS 的 `Observable` 表示返回值。先把它理解成“还没到齐的一串值”，不要一上来背操作符。

![图 03.04-1 两个拦截器套在 handler 外面](../../assets/0304-1-interceptor-onion.svg)

> **图 03.04-1** 先进入的拦截器在外层，返回时最后执行；拦截器只组装管道，订阅交给 Nest。

## 最小拦截器


```ts
@Injectable()
export class WrapResponseInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      map((data) => ({ data })),
    );
  }
}
```

`next.handle()` 继续执行 handler，返回一个 `Observable`。`map` 在结果出来时把它包进 `{ data }`。

挂到控制器：


```ts
@UseInterceptors(WrapResponseInterceptor)
@Controller('bookings')
export class BookingController {}
```

`@UseInterceptors()` 把拦截器挂在这个控制器的所有 handler 上。请求进入 handler 前，拦截器先拿到 `CallHandler`；handler 返回后，`map` 才把结果包成 `{ data }`。控制器不用自己拼包装层，返回值保持业务对象即可。

请求 `/bookings/bk_1001`，响应从：

【预期输出】

```json
{ "id": "bk_1001", "remark": "周会" }
```

变成：

【预期输出】

```json
{ "data": { "id": "bk_1001", "remark": "周会" } }
```

两段 JSON 的差别只在最外层多了一个 `data`。业务字段没有改名，也没有丢字段，因此前端可以只改读取路径，不用改每个字段的类型。统一响应格式的价值就在这里：调用方只需要认识一种外壳。

## 记录耗时


```ts
intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
  const start = Date.now();
  return next.handle().pipe(
    finalize(() => {
      console.log(`${context.getHandler().name} ${Date.now() - start}ms`);
    }),
  );
}
```

这段在请求进入时记下开始时间，再用 `finalize` 注册收尾动作。`finalize` 不管 handler 正常返回还是抛异常都会执行，所以成功和失败都能记到耗时。`context.getHandler().name` 用来区分是哪一个方法慢，排查时比只打一个总耗时更有用。

`finalize` 在正常返回和异常路径都会执行，适合收尾。不要只在 `map` 里记耗时，因为异常时 `map` 不会执行。

## 拦截器的顺序

多个拦截器按注册顺序套娃。先注册的在外层，请求先进入它，返回时最后离开它。

全局拦截器的顺序还要看模块导入顺序。排查顺序问题时，先看注册位置，不要猜装饰器书写顺序。

## 不要手动 subscribe

下面这种写法看起来能工作，但容易脱离 Nest 的返回链路：


```ts
intercept(context: ExecutionContext, next: CallHandler) {
  next.handle().subscribe((data) => {
    console.log(data);
  });
}
```

这里手动订阅后没有返回 `Observable`，Nest 不知道结果什么时候完成，响应就可能一直挂着。拦截器的职责是把 `next.handle()` 返回的流继续交回去；要观察值就用 `tap`，要等 Promise 就用 `lastValueFrom` 并返回结果，不要自己把流消费掉。

`subscribe` 之后没有把 Observable 返回给 Nest，响应不会进入正常的完成流程。需要把异步结果转成 Promise 时，用 `lastValueFrom`，并把它返回出去。

## 你现在能做什么

- 用拦截器统一包装返回值
- 用 `finalize` 记录成功和失败路径的耗时
- 理解 `next.handle()` 返回的是 Observable
- 避免在拦截器里手动 `subscribe` 后不返回

下一节只处理成功响应，不把超时逻辑塞进同一个拦截器。

<!-- chapter-nav:start -->
---

← [03.03 Guard 基础：判断请求是否继续](03-Guard基础.md) · [返回教程目录](../../README.md) · [03.05 统一成功响应](05-统一成功响应.md) →
<!-- chapter-nav:end -->
