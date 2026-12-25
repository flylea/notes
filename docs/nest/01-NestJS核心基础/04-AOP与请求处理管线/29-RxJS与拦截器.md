# 第 29 章 RxJS 与拦截器

## 拦截器怎样包住控制器

一个只记录耗时的拦截器可以写成：

```ts
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { tap, type Observable } from 'rxjs';

@Injectable()
export class TimingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(TimingInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const start = Date.now();
    const request = context.switchToHttp().getRequest<{ method?: string; url?: string }>();

    return next.handle().pipe(
      tap(() => {
        this.logger.log(`${request.method ?? ''} ${request.url ?? ''} ${Date.now() - start}ms`);
      }),
    );
  }
}
```

`next.handle()` 返回控制器执行后的 Observable。前面的代码相当于“进入前”，`pipe(tap(...))` 相当于“返回后”。把这段逻辑和其他全局拦截器一起放进 `AppModule`：

```ts
providers: [
  { provide: APP_INTERCEPTOR, useClass: TimingInterceptor },
  { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
]
```

`APP_INTERCEPTOR`、`APP_GUARD`、`APP_FILTER` 和 `APP_PIPE` 都通过 provider 注册为全局组件。全局组件的顺序会影响执行结果，尤其是认证和授权的先后。官方认证包和授权包会按模块导入顺序安排守卫，第 97、99 章会专门处理。

## 拦截器的进入与退出

拦截器接收一个 `Observable`：

```ts
intercept(
  context: ExecutionContext,
  next: CallHandler,
) {
  return next.handle().pipe(map(...));
}
```

`next.handle()` 还没有执行控制器。

它返回描述后续处理结果的 Observable。

`.pipe()` 注册的操作符在订阅后依次执行。

常用操作：

| 操作 | 用途 | 注意点 |
| --- | --- | --- |
| `tap` | 观察成功值，不修改 | 适合耗时日志 |
| `map` | 转换返回值 | 响应包装常见 |
| `catchError` | 在拦截器层处理错误 | 不要吞掉未处理业务异常 |
| `finalize` | 成功或失败都会执行 | 适合释放计时资源 |
| `timeout` | 限制等待时间 | 超时要对应可取消操作 |

例如统一响应外壳：

```ts
return next.handle().pipe(
  map((value) => {
    if (value instanceof StreamableFile) {
      return value;
    }
    return { data: value };
  }),
);
```

拦截器不应直接写响应对象。

否则后续拦截器、异常处理和框架序列化无法正常工作。

需要设置响应头时使用 `@Res({ passthrough: true })` 或注入 `HttpAdapterHost` 之类的专门组件。

## 多个拦截器为什么像洋葱

两个全局拦截器：

```ts
providers: [
  { provide: APP_INTERCEPTOR, useClass: LoggingInterceptor },
  { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
]
```

进入时先执行 `LoggingInterceptor` 的进入逻辑。

再执行 `ResponseInterceptor` 的进入逻辑。

然后进入控制器。

返回时相反：

```text
Logging before
  Response before
    Controller
  Response after
Logging after
```

这就是“洋葱模型”的具体顺序。

如果外层拦截器把返回值包装成字符串，内层再包装成对象，最终结构会叠加。

每个全局拦截器都要明确自己是否修改数据。

计时、审计这类观察型逻辑不要改变返回值。

包装和序列化只由一个拦截器负责。

## 细讲：03.09 拦截器：包住 handler 的返回值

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

本章围绕“RxJS 与拦截器”展开，依次讲清：拦截器怎样包住控制器、拦截器的进入与退出、多个拦截器为什么像洋葱。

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

---

← [第 28 章 自定义参数装饰器](28-自定义参数装饰器.md) · [返回教程目录](../../README.md) · [第 30 章 请求超时与取消](30-请求超时与取消.md) →
