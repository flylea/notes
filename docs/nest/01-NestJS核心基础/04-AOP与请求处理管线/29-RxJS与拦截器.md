# 第 29 章 RxJS 与拦截器

## 拦截器：包住 handler 的返回值

请求 `/bookings/bk_1001`，handler 返回的是：

```ts
{ id: 'bk_1001', remark: '周会' }
```

这段是 handler 的返回值。
客户端收到的却是：


```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
Content-Length: 43

{"data":{"id":"bk_1001","remark":"周会"}}
```

外面多了一层 `data`。
这一层由拦截器（interceptor）加上。

拦截器包住 handler。
请求进入 handler 前，它先执行一段；handler 返回后，它再执行一段。

![](../../assets/0309-1-interceptor-onion.svg)

拦截器里的 `next.handle()` 返回 Observable：

![](../../assets/p1-024-01.png)

Observable 可以先不执行。
谁订阅，谁才开始接收结果。
Nest 负责最后订阅，所以控制器里不用写 `subscribe()`。

想在返回路径上改数据，用 `map`：

![](../../assets/p1-024-02.png)

`map` 收到 handler 的返回值，返回一个新的值。
原来的对象不会被改掉，返回给客户端的是新对象。

### 先写包装拦截器

`meeting-api/src/dev/wrap-response.interceptor.ts`

```ts
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { map, type Observable } from 'rxjs';

@Injectable()
export class WrapResponseInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return next.handle().pipe(map((data) => ({ data })));
  }
}
```

这段代码只做一件事：把 handler 的返回值包进 `{ data }`。
`next.handle()` 继续执行 handler，返回一个 `Observable`。
`map` 在结果出来时改形状。

`Observable` 可以先理解成“还没到齐的一串值”。
Nest 负责订阅它。
你只负责组装管道，不要自己把流消费掉。

### 挂到控制器上

`meeting-api/src/dev/interceptor-demo.ts`

```ts
import {
  Controller,
  Get,
  Module,
  UseInterceptors,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  NestNodeApplication,
  NodeAdapter,
} from '@nestjs/platform-node';
import { TimingInterceptor } from './timing.interceptor.js';
import { WrapResponseInterceptor } from './wrap-response.interceptor.js';

@Controller('bookings')
@UseInterceptors(WrapResponseInterceptor, TimingInterceptor)
class BookingsController {
  @Get('bk_1001')
  findOne() {
    return { id: 'bk_1001', remark: '周会' };
  }
}

@Module({ controllers: [BookingsController] })
class DemoModule {}

async function bootstrap() {
  const app = await NestFactory.create<NestNodeApplication>(
    DemoModule,
    new NodeAdapter(),
  );
  await app.listen(3109);
}
await bootstrap();
```

这段模块代码挂了两个拦截器。
`WrapResponseInterceptor` 在外层，`TimingInterceptor` 在内层。
handler 仍然返回业务对象，不用自己拼 `data`。

执行：

```bash
pnpm build
node dist/dev/interceptor-demo.js
```

这段命令先编译，再启动拦截器示例。

请求：

```bash
curl -i http://localhost:3109/bookings/bk_1001
```

这次请求的结果和开头一致。
响应体是 `{"data":{"id":"bk_1001","remark":"周会"}}`。
服务端日志还会多一行耗时：


```text
[timing] findOne 0ms
```

耗时每次不同，读到 0ms 或 1ms 都正常。

### 耗时拦截器怎么记

`meeting-api/src/dev/timing.interceptor.ts`

```ts
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { finalize, type Observable } from 'rxjs';

@Injectable()
export class TimingInterceptor implements NestInterceptor {
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    const startedAt = Date.now();
    return next.handle().pipe(
      finalize(() => {
        console.log(
          `[timing] ${context.getHandler().name} ${Date.now() - startedAt}ms`,
        );
      }),
    );
  }
}
```

这段代码在请求进入时记开始时间。
`finalize` 注册收尾动作。
handler 正常返回或抛异常，`finalize` 都会执行。

只在 `map` 里记耗时不够。
异常时 `map` 不执行，失败请求就没有耗时日志。

### 顺序和订阅

多个拦截器按注册顺序套娃。
先注册的在外层，请求先进入它，返回时最后离开它。

`WrapResponseInterceptor` 先注册，所以它包住 `TimingInterceptor`。
`TimingInterceptor` 记到的时间只覆盖 handler，不包含外层包装。

不要手动 `subscribe()`：

```ts
intercept(context: ExecutionContext, next: CallHandler) {
  next.handle().subscribe((data) => {
    console.log(data);
  });
}
```

这段代码没有返回 `Observable`。
Nest 收不到完成信号，响应可能一直挂着。

要观察值就用 `tap`。
要把 Observable 转成 Promise，就用 `lastValueFrom`，并把结果返回出去。
拦截器的职责是把 `next.handle()` 返回的流继续交给 Nest。

前端 axios 的响应拦截器也改返回值。
差别是：axios 拦截器改的是 HTTP 响应；Nest 拦截器包住的是 handler 的返回值，后面还可以继续经过其他拦截器。


`next.handle()` 返回一个 Observable，拦截器可以在它前面和后面加逻辑。
用 `tap` 观察值，用 `finalize` 记耗时，用 `lastValueFrom` 转成 Promise。
手动 `subscribe()` 后不返回，请求会挂住。

下一节把 `{ data }` 和 `requestId` 合进一个统一成功响应。

## 本章小结

读完并跑过本章示例后，你应该能用拦截器包住处理方法，处理前后耗时、响应转换和清理。

需要记住的边界是：拦截器必须释放流、订阅和计时资源。


## 参考链接

- [NestJS Middleware](https://docs.nestjs.com/middleware)
- [NestJS Guards](https://docs.nestjs.com/guards)
- [NestJS Interceptors](https://docs.nestjs.com/interceptors)
- [NestJS Pipes](https://docs.nestjs.com/pipes)
- [NestJS Exception Filters](https://docs.nestjs.com/exception-filters)
- [NestJS Execution Context](https://docs.nestjs.com/fundamentals/execution-context)
- [NestJS Request Lifecycle](https://docs.nestjs.com/faq/request-lifecycle)
- [Nest 拦截器](https://docs.nestjs.com/interceptors)：`intercept()` 和 `next.handle()`。
- [RxJS 概览](https://rxjs.dev/guide/overview)：Observable 和操作符的基本概念。
- [Learn RxJS](https://www.learnrxjs.io/)：按操作符分类的社区教程。
