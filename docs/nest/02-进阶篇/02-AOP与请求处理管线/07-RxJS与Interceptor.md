# RxJS 与 Interceptor

控制器返回一个会议室对象，客户端却需要统一的 `{ data, meta? }` 外壳。

每个请求还想记录处理耗时。

这些工作都发生在处理器执行前后。

把它们写进每个控制器方法，又会重复很多次。

拦截器可以包住整个处理器调用。

它先执行进入处理器前的逻辑，再接收一个表示返回结果的数据流。

在数据流上添加操作，就能修改返回值、记录耗时和转换错误。

## 拦截器为什么拿到 Observable

控制器方法可以同步返回对象，也可以返回 Promise。

还可能在执行过程中抛错。

拦截器需要同时处理这三种情况。

Nest 因此把处理器结果统一包装成 RxJS 的 `Observable`。

`next.handle()` 会触发后面的处理器，并返回结果流。

拦截器的返回值也必须是 Observable。

如果拦截器没有返回流，Nest 就无法知道响应什么时候完成。

先看一个最小拦截器。

```ts
import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Observable } from 'rxjs';

@Injectable()
export class PassThroughInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return next.handle();
  }
}
```

这段拦截器代码没有做任何修改。

它调用 `next.handle()` 后把结果流原样返回。

`intercept()` 的第一个参数是当前执行上下文。

可以用它读取控制器、方法和元数据。

第二个参数 `next` 是通往处理器和后一个拦截器的入口。

## 用 tap 记录耗时

`tap()` 适合观察数据流，不改变流里的值。

下面的拦截器记录一次请求从进入处理器到返回结果用了多久。

```ts
import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  Logger,
  type NestInterceptor,
} from '@nestjs/common';
import {
  tap,
  type Observable,
} from 'rxjs';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(LoggingInterceptor.name);

  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    const startedAt = Date.now();
    const controller = context.getClass().name;
    const handler = context.getHandler().name;

    return next.handle().pipe(
      tap({
        next: () => {
          this.logger.log(
            `${controller}.${handler} 耗时 ${Date.now() - startedAt} ms`,
          );
        },
        error: (error: unknown) => {
          this.logger.warn(
            `${controller}.${handler} 失败，耗时 ${Date.now() - startedAt} ms`,
            error instanceof Error ? error.message : String(error),
          );
        },
      }),
    );
  }
}
```

上面的拦截器在请求开始时记录时间和方法名称。

处理器成功返回时，`next` 回调打印耗时。

处理器抛错时，`error` 回调打印失败耗时。

`tap()` 只观察事件，不会修改响应内容。

耗时日志适合放在 `finally` 语义的位置，确保成功和失败都能记录。

## 用 map 改变返回值

`map()` 用于把流里的值转换成另一种形状。

下面的拦截器把普通结果放进 `data`。

```ts
import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import {
  map,
  type Observable,
} from 'rxjs';

@Injectable()
export class DataEnvelopeInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<{ data: unknown } | StreamableFile> {
    return next.handle().pipe(
      map((payload: unknown) => {
        if (payload instanceof StreamableFile) {
          return payload;
        }

        return { data: payload };
      }),
    );
  }
}
```

处理器返回 `{ id: 'r1' }` 时，客户端收到 `{ data: { id: 'r1' } }`。

处理器返回 `StreamableFile` 时，拦截器跳过包装，文件内容可以原样发送。

`map()` 只在成功路径上执行。

处理器抛出异常时，错误事件继续向下游传递，不会进入这个 `map()` 的成功回调。

![拦截器像洋葱一样包住处理器](../../assets/0309-1-interceptor-onion.svg)

*图 7-1：请求进入时先执行拦截器前半段，返回时再沿相反顺序执行后半段。*

## 两个拦截器的执行顺序

假设拦截器 A 和 B 依次注册。

调用顺序是 A 进入、B 进入、Controller、B 返回、A 返回。

这是洋葱模型。

A 修改的是 B 处理以后的结果。

B 修改的是 Controller 的原始结果。

如果 A 负责统一响应外壳，B 负责字段转换，最终客户端收到的内容会同时经过两层转换。

注册顺序不同，结果也不同。

全局拦截器可以通过 `APP_INTERCEPTOR` 注册。

```ts
import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { LoggingInterceptor } from './common/logging.interceptor.js';
import { ResponseInterceptor } from './common/response.interceptor.js';

@Module({
  providers: [
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ResponseInterceptor,
    },
  ],
})
export class AppModule {}
```

上面的两个拦截器会作用于每个接口。

计时拦截器记录外层耗时。

响应拦截器负责把业务结果整理成统一结构。

如果日志里看到同一个拦截器打印两次，检查是否同时使用模块注册和 `app.useGlobalInterceptors()`。

两种方式都会各注册一次。

## 用 catchError 转换错误

拦截器可以观察错误，但不应该把每个错误都吞掉。

`catchError()` 适合把一种明确的错误转换成另一种。

```ts
import {
  RequestTimeoutException,
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import {
  TimeoutError,
  catchError,
  throwError,
  timeout,
  type Observable,
} from 'rxjs';

@Injectable()
export class TimeoutInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return next.handle().pipe(
      timeout(3000),
      catchError((error: unknown) => {
        if (error instanceof TimeoutError) {
          return throwError(
            () => new RequestTimeoutException('请求处理超时'),
          );
        }

        return throwError(() => error);
      }),
    );
  }
}
```

上面的拦截器最多等待 3 秒。

超过时间时，`timeout()` 发出 `TimeoutError`。

`catchError()` 把它换成 408 异常。

其他错误通过 `throwError(() => error)` 原样传回。

如果不返回 Streamable，`throwError` 需要传入一个返回错误的函数。

这样每次订阅时才会创建一个新的错误对象。

## 响应外壳和流式响应

全局响应拦截器需要识别特殊响应类型。

普通 JSON 对象应该放进 `data`。

分页结果可以把 `items` 放进 `data`，把分页信息放进 `meta`。

`StreamableFile` 和手动写入的响应必须跳过。

否则文件内容会被转换成 JSON 对象。

![拦截器只在成功返回路径上添加统一 data 外壳](../../assets/0310-1-response-envelope.svg)

*图 7-2：响应包装只处理正常 JSON 返回值，异常由异常过滤器接手。*

## 常见失败与恢复

拦截器里写了很多逻辑却没有任何响应，先检查有没有 `return next.handle().pipe(...)`。

漏掉 `return` 时，`intercept()` 返回 `undefined`。

Nest 没法订阅结果，客户端会一直等待。

如果响应被包装两次，检查是否有两个全局响应拦截器。

或者控制器已经返回 `{ data: ... }`，拦截器又包了一层。

统一约定只让一层负责外壳。

如果拦截器只处理成功却漏掉错误日志，使用 `tap({ next, error })` 或 `finalize()`。

`finalize()` 会在完成或失败时执行。

如果文件下载返回 JSON，检查拦截器有没有跳过 `StreamableFile`、SSE 和已经发送的响应。

## 参考拆解：RxJS 操作符与 Interceptor

RxJS 是一个组织异步逻辑的库，它有很多 operator，可以极大的简化异步逻辑的编写。

它是由数据源产生数据，经过一系列 operator 的处理，最后传给接收者。

这个数据源叫做 observable。

比如这样：

```ts
import { of, filter, map } from 'rxjs';

of(1, 2, 3)
.pipe(map((x) => x * x))
.pipe(filter((x) => x % 2 !== 0))
.subscribe((v) => console.log(`value: ${v}`));
```

用 node 跑一下，结果如下：

![图 8](../../assets/nest-ref/0cb35563e094.png)

*图 8：参考教程中与“用 node 跑一下，结果如下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3c0d7a255bb84cee9c3cd29cc2dfd009~tplv-k3u1fbpfcp-watermark.image?)。*

这里 node 能直接解析 esm 需要在 package.json 里设置 type 为 module：

![图 9](../../assets/nest-ref/bc735ea986d7.png)

*图 9：参考教程中与“这里 node 能直接解析 esm 需要在 package.json 里设置…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/454464cf6765412198523a9c33ff6faf~tplv-k3u1fbpfcp-watermark.image?)。*

这就是 map、filter 的 operator 的作用。

还是很容易理解的。

有同学说，这样的逻辑自己写也行呀。

那这种呢：

```ts
import { of, scan, map } from 'rxjs';

const numbers$ = of(1, 2, 3);

numbers$
  .pipe(
    scan((total, n) => total + n),
    map((sum, index) => sum / (index + 1))
  )
  .subscribe(console.log);
```

scan 是计数，map 是转换，结果如下：

![图 10](../../assets/nest-ref/031b22a34d97.png)

*图 10：参考教程中与“scan 是计数，map 是转换，结果如下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f53b914317474cb88ead3a21ac30d19c~tplv-k3u1fbpfcp-watermark.image?)。*

或者是节流、防抖：

```ts
import { fromEvent, throttleTime } from 'rxjs';

const clicks = fromEvent(document, 'click');
const result = clicks.pipe(throttleTime(1000));

result.subscribe(x => console.log(x));
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

```ts
import { fromEvent, debounceTime } from 'rxjs';

const clicks = fromEvent(document, 'click');
const result = clicks.pipe(debounceTime(1000));
result.subscribe(x => console.log(x));
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

有同学说，这些逻辑都很简单呀，完全可以自己写。

没错，一般异步逻辑自己写也行。

但是架不住 RxJS 的 operator 多呀，组合起来可以实现非常复杂的异步逻辑处理。

可以在官网文档看到[所有的 operator](https://rxjs.dev/guide/operators#creation-operators-1)。

所以说，如果异步逻辑复杂度高了，那上 RxJS 收益还是很高的，异步逻辑的编写就变成了 operator 的组合，少写很多代码。

感受到为啥要用 RxJS 了么？

也是因为这个原因，Nest 的 interceptor 集成了 RxJS，可以用它来处理响应。

当然，也有人觉得这里没必要用 RxJS。

但既然 Nest 支持了，我们就用用看，基于那一堆 operator 确实是能简化异步逻辑的。

创建一个测试项目：

```bash
nest new interceptor-test -p npm
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

进入目录执行 nest g interceptor：

```bash
nest g interceptor aaa --flat --no-spec
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

我们可以这样实现接口耗时统计：

```ts
import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';

@Injectable()
export class AaaInterceptor implements NestInterceptor {

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const now = Date.now();
    return next
      .handle()
      .pipe(
        tap(() => console.log(`After... ${Date.now() - now}ms`)),
      );
  }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

tap operator 不会改变数据，只是额外执行一段逻辑。

在 handler 上启用 interceptor：

![图 11](../../assets/nest-ref/2953e790d96a.png)

*图 11：参考教程中与“在 handler 上启用 interceptor：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9d9bd2a014e840de8bbd782c4caee1cc~tplv-k3u1fbpfcp-watermark.image?)。*

然后浏览器访问 <http://localhost:3000>

![图 12](../../assets/nest-ref/b15888a6bb22.png)

*图 12：参考教程中与“然后浏览器访问 <http://localhost:3000>”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9c65983ca7714b7d9e13effcedc5f474~tplv-k3u1fbpfcp-watermark.image?)。*

就会看到打印的耗时数据：

![图 13](../../assets/nest-ref/4cf39a9f8a22.png)

*图 13：参考教程中与“就会看到打印的耗时数据：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/20b6ebab0a034cc4beeddc4e2d846557~tplv-k3u1fbpfcp-watermark.image?)。*

或者全局启用这个 interceptor：

![图 14](../../assets/nest-ref/ad5e8e795991.png)

*图 14：参考教程中与“或者全局启用这个 interceptor：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/13609d5a22d346f08ac3844c3dbe1395~tplv-k3u1fbpfcp-watermark.image?)。*

路由级别和全局级别的 interceptor 还是有区别的，路由级别的可以注入依赖，而全局的不行：

![图 15](../../assets/nest-ref/4b02a15496f0.png)

*图 15：参考教程中与“路由级别和全局级别的 interceptor 还是有区别的，路由级别的可以注…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3a509b7937904912b0617d540ed6b544~tplv-k3u1fbpfcp-watermark.image?)。*

![图 16](../../assets/nest-ref/661c0c1bf62b.png)

*图 16：参考教程中与“路由级别和全局级别的 interceptor 还是有区别的，路由级别的可以注…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a5eb833551804c0aa7ab24f4fc2d148d~tplv-k3u1fbpfcp-watermark.image?)。*

我们再来使用下别的 RxJS operator：

其实适合在 Nest 的 interceptor 里用的 operator 还真不多，也就这么几个：

### map

再生成一个 interceptor：

```bash
nest g interceptor map-test --flat --no-spec
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

使用 map operator 来对 controller 返回的数据做一些修改：

```ts
import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { map, Observable } from 'rxjs';

@Injectable()
export class MapTestInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    return next.handle().pipe(map(data => {
      return {
        code: 200,
        message: 'success',
        data
      }
    }))
  }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

在 controller 里引入下：

![图 17](../../assets/nest-ref/6766eecb1a0b.png)

*图 17：参考教程中与“在 controller 里引入下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dc01fd3012b9483ca01bee46570cd8e0~tplv-k3u1fbpfcp-watermark.image?)。*

跑下试试：

![图 18](../../assets/nest-ref/23398b6263ec.png)

*图 18：参考教程中与“跑下试试：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/47a71b3069394bf49aecc524731ba47f~tplv-k3u1fbpfcp-watermark.image?)。*

现在返回的数据就变成了这样。

map 算是在 nest interceptor 里必用的 rxjs operator 了

### tap

再生成个 interceptor

```bash
nest g interceptor tap-test --flat --no-spec
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

使用 tap operator 来添加一些日志、缓存等逻辑：

```ts
import { AppService } from './app.service';
import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';

@Injectable()
export class TapTestInterceptor implements NestInterceptor {
  constructor(private appService: AppService) {}

  private readonly logger = new Logger(TapTestInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    return next.handle().pipe(tap((data) => {

      // 这里是更新缓存的操作，这里模拟下
      this.appService.getHello();

      this.logger.log(`log something`, data);
    }))
  }
}
```

因为还没讲到缓存那块，这里就调用 service 方法模拟了下。

日志记录我们用的 nest 内置的 Logger，在 controller 返回响应的时候记录一些东西。

![图 19](../../assets/nest-ref/cef2cc07293f.png)

*图 19：参考教程中与“日志记录我们用的 nest 内置的 Logger，在 controller …”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ed609e29fa88415ea2bed46de8884f4e~tplv-k3u1fbpfcp-watermark.image?)。*

浏览器访问这个接口，会打印日志：

![图 20](../../assets/nest-ref/1c0e1f245e14.png)

*图 20：参考教程中与“浏览器访问这个接口，会打印日志：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b82fffddcb744bbd932b63ad47f8b72d~tplv-k3u1fbpfcp-watermark.image?)。*

![图 21](../../assets/nest-ref/0d71837284f7.png)

*图 21：参考教程中与“浏览器访问这个接口，会打印日志：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7fda80ddff2f4c989f1b866102a577b6~tplv-k3u1fbpfcp-watermark.image?)。*

这里我们用的是 Nest 内置的 Logger，所以打印格式是这样的。

### catchError

controller 里很可能会抛出错误，这些错误会被 exception filter 处理，返回不同的响应，但在那之前，我们可以在 interceptor 里先处理下。

生成 interceptor：

```bash
nest g interceptor catch-error-test --flat --no-spec
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

使用 catchError 处理抛出的异常：

```ts
import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { catchError, Observable, throwError } from 'rxjs';

@Injectable()
export class CatchErrorTestInterceptor implements NestInterceptor {
  private readonly logger = new Logger(CatchErrorTestInterceptor.name)

  intercept (context: ExecutionContext, next: CallHandler): Observable<any> {
    return next.handle().pipe(catchError(err => {
      this.logger.error(err.message, err.stack)
      return throwError(() => err)
    }))
  }
}
```

这里我们就是日志记录了一下，当然你也可以改成另一种错误，重新 throwError。

在 controller 里用一下：

![图 22](../../assets/nest-ref/690295930ebc.png)

*图 22：参考教程中与“在 controller 里用一下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fb5fbe5adee840e8b58211dd6c849b55~tplv-k3u1fbpfcp-watermark.image?)。*

浏览器访问下，可以看到返回 500 的错误：

![图 23](../../assets/nest-ref/77455e749665.png)

*图 23：参考教程中与“浏览器访问下，可以看到返回 500 的错误：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e74998be76c3424b9fa81b6a546a50b8~tplv-k3u1fbpfcp-watermark.image?)。*

打印了两次错误：

![图 24](../../assets/nest-ref/f5a4142d2484.png)

*图 24：参考教程中与“打印了两次错误：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/74d1cc1f61c84b6786bcbc117ea1284b~tplv-k3u1fbpfcp-watermark.image?)。*

一次是我们在 interceptor 里打印的，一次是 exception filter 打印的。

其实我们能看到这个 500 错误，就是内置的 exception filter 处理的：

![图 25](../../assets/nest-ref/77455e749665.png)

*图 25：参考教程中与“其实我们能看到这个 500 错误，就是内置的 exception filte…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e74998be76c3424b9fa81b6a546a50b8~tplv-k3u1fbpfcp-watermark.image?)。*

对应的 Nest 源码如下：

![图 26](../../assets/nest-ref/ac9ebdc60d9f.png)

*图 26：参考教程中与“对应的 Nest 源码如下：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2198e6aae4344a2c9b64bc0fa5734b60~tplv-k3u1fbpfcp-watermark.image?)。*

![图 27](../../assets/nest-ref/87b398b25f57.png)

*图 27：参考教程中与“对应的 Nest 源码如下：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a9eccf5302f942c2b8ac6c9075e92987~tplv-k3u1fbpfcp-watermark.image?)。*

## 本章小结

你现在能用 `next.handle().pipe()` 在 Controller 前后插入逻辑。

`tap()` 观察过程，`map()` 改变返回值，`catchError()` 转换错误。

拦截器必须返回 Observable，多个拦截器按注册顺序形成洋葱结构。

下一节给结果流加上超时，并解释为什么只停止等待还不够。

## 参考链接

- [NestJS Interceptors](https://docs.nestjs.com/interceptors)
- [RxJS Operators](https://rxjs.dev/guide/operators)
- [RxJS Observable](https://rxjs.dev/guide/observable)
