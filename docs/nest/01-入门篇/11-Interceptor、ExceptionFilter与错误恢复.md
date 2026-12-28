# Interceptor、ExceptionFilter 与错误恢复

上一章用 Pipe 在参数进入 handler 之前做校验和转换。
现在会议室接口还缺两件每个请求都会遇到的事：记录一次请求从进入到返回花了多久，以及让所有错误都按同一种结构返回。
这一章沿同一条会议室请求，先看 Interceptor 怎样包住 handler，再看 ExceptionFilter 怎样接管异常，最后把两者接到项目里。

## Interceptor 为什么和 RxJS 绑在一起

RxJS 是一个组织异步逻辑的库，它有很多 operator，可以极大简化异步逻辑的编写。
它由数据源产生数据，经过一系列 operator 的处理，最后传给接收者。
这个数据源叫做 observable。
比如这样：

```ts
import { of, filter, map } from 'rxjs';

of(1, 2, 3)
  .pipe(map((x) => x * x))
  .pipe(filter((x) => x % 2 !== 0))
  .subscribe((v) => console.log(`value: ${v}`));
```

用 Node.js 跑一下，结果如下：

![](../assets/nest-ref/0cb35563e094.png)

*图 1：参考教程运行 `map`、`filter` 示例的输出，只留下奇数并平方。*

Node.js 能直接解析 ESM，需要在 `package.json` 里把 `type` 设为 `module`。

![](../assets/nest-ref/bc735ea986d7.png)

*图 2：在 `package.json` 里设置 `"type": "module"`。*

这就是 `map` 和 `filter` 这类 operator 的作用。
还是很容易理解的。
有同学说，这样的逻辑自己写也行呀。
那这种呢：

```ts
import { of, scan, map } from 'rxjs';

const numbers$ = of(1, 2, 3);

numbers$
  .pipe(
    scan((total, n) => total + n),
    map((sum, index) => sum / (index + 1)),
  )
  .subscribe(console.log);
```

`scan` 是计数，`map` 是转换，结果如下：

![](../assets/nest-ref/031b22a34d97.png)

*图 3：`scan` 累计后交给 `map` 计算平均值。*

或者是节流、防抖：

```ts
import { fromEvent, throttleTime } from 'rxjs';

const clicks = fromEvent(document, 'click');
const result = clicks.pipe(throttleTime(1000));

result.subscribe((x) => console.log(x));
```

```ts
import { fromEvent, debounceTime } from 'rxjs';

const clicks = fromEvent(document, 'click');
const result = clicks.pipe(debounceTime(1000));
result.subscribe((x) => console.log(x));
```

这里的节流和防抖只是从侧面说明 operator 可以组合，和会议室接口无关。
有同学说，这些逻辑也很简单，完全可以自己写。
没错，一般异步逻辑自己写也行。
但是架不住 RxJS 的 operator 多，组合起来可以实现非常复杂的异步逻辑处理。
可以在官网文档看到[所有的 operator](https://rxjs.dev/guide/operators#creation-operators-1)。
所以说，如果异步逻辑复杂度高了，上 RxJS 的收益还是很高的，异步逻辑的编写就变成了 operator 的组合，少写很多代码。

Nest 的 Interceptor 就集成了 RxJS，可以用它来处理响应。
当然，也有人觉得这里没必要用 RxJS。
但既然 Nest 支持了，我们就先掌握常用写法。
在 Interceptor 里用得到的 operator 其实不多，最常见的是 `map`、`tap`、`catchError` 和 `timeout`。

## 先写一个耗时统计 Interceptor

Interceptor 可以在 Controller 方法执行前后插入逻辑。
它适合记录耗时、转换返回值或包装响应结构。
Nest 调用 `intercept()` 时会把 `next.handle()` 传进来。
不调用 `next.handle()`，后面的 handler 就不会执行。
调用它以后，handler 的结果会放进一个 `Observable` 返回，Nest 再订阅这个结果并生成 HTTP 响应。

在开始改项目之前，先看参考教程里最小的耗时统计写法：

```ts
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';

@Injectable()
export class AaaInterceptor implements NestInterceptor {
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<any> {
    const now = Date.now();
    return next.handle().pipe(
      tap(() => console.log(`After... ${Date.now() - now}ms`)),
    );
  }
}
```

这段代码在调用 `next.handle()` 前后记录时间。
`tap` operator 不会改变数据，只是额外执行一段逻辑。
在 handler 上启用 Interceptor：

![](../assets/nest-ref/2953e790d96a.png)

*图 4：参考教程在 handler 上使用 `@UseInterceptors`。*

然后浏览器访问 <http://localhost:3000>：

![](../assets/nest-ref/b15888a6bb22.png)

*图 5：访问参考项目的示例接口。*

就会看到打印的耗时数据：

![](../assets/nest-ref/4cf39a9f8a22.png)

*图 6：参考项目控制台打印的 `After...` 耗时。*

或者全局启用这个 Interceptor：

![](../assets/nest-ref/ad5e8e795991.png)

*图 7：在 `main.ts` 里使用 `app.useGlobalInterceptors(new AaaInterceptor())`。*

路由级别和全局级别的 Interceptor 还是有区别的，路由级别的可以注入依赖，而全局手动 `new` 出来的不行：

![](../assets/nest-ref/4b02a15496f0.png)

*图 8：参考教程里 Interceptor 注入 `AppService` 的写法。*

![](../assets/nest-ref/661c0c1bf62b.png)

*图 9：创建 `AaaInterceptor` 时报错，提示它不是已知的 provider。*

现在把最小例子换成 `meeting-api` 里的真实日志。
新建 `src/common/logging.interceptor.ts`：

```ts
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { tap, type Observable } from 'rxjs';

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
        error: () => {
          this.logger.warn(
            `${controller}.${handler} 执行失败，耗时 ${Date.now() - startedAt} ms`,
          );
        },
      }),
    );
  }
}
```

`context.getClass()` 返回当前 Controller 类，`context.getHandler()` 返回当前 handler 方法。
日志里带上这两个名字，出现慢请求时才知道该看哪个接口。
`tap` 的成功回调和错误回调都只是观察，不修改响应内容。
`next.handle()` 继续调用后面的 Pipe 和 Controller。

如果只想先看会议室接口，可以在 `RoomsController` 上加 `@UseInterceptors(LoggingInterceptor)`。
但更推荐把全局 Interceptor 注册成 `APP_INTERCEPTOR`：

```ts
import { APP_INTERCEPTOR } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { LoggingInterceptor } from './common/logging.interceptor.js';
import { RoomsModule } from './rooms/rooms.module.js';

@Module({
  imports: [RoomsModule],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
  ],
})
export class AppModule {}
```

这段配置把 `LoggingInterceptor` 交给 Nest 容器实例化。
`APP_INTERCEPTOR` 是一个全局注册 token，不需要再在 `main.ts` 里手动 `new`。
后面如果 Interceptor 要注入配置对象或服务，构造函数里的依赖就能正常解析。

参考教程里的 `tap` 示例也通过注入 `AppService` 记录日志：

```ts
import { AppService } from './app.service';
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';

@Injectable()
export class TapTestInterceptor implements NestInterceptor {
  constructor(private appService: AppService) {}

  private readonly logger = new Logger(TapTestInterceptor.name);

  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<any> {
    return next.handle().pipe(
      tap((data) => {
        // 这里是更新缓存的操作，这里模拟下
        this.appService.getHello();
        this.logger.log('log something', data);
      }),
    );
  }
}
```

这个参考示例的重点是构造函数里的依赖注入。
`tap` 回调真正做的事情只是调用 `getHello()` 和打印日志，换成会议室项目里的缓存更新或审计服务也一样。

![](../assets/nest-ref/cef2cc07293f.png)

*图 10：参考教程在 `tap` 里调用已注入的 `AppService`。*

浏览器访问这个接口，会打印日志：

![](../assets/nest-ref/1c0e1f245e14.png)

*图 11：`tap` 在 handler 返回后记录日志。*

这里用的是 Nest 内置的 Logger，所以打印格式是这样的。

![](../assets/nest-ref/0d71837284f7.png)

*图 12：Nest 内置 Logger 的输出格式。*

用 `APP_INTERCEPTOR` 注册，Interceptor 就能参与依赖注入。
手动 `app.useGlobalInterceptors(new LoggingInterceptor())` 也能工作，但只适合没有依赖的对象。
如果在 `RoomsController` 上已经加了 `@UseInterceptors(LoggingInterceptor)`，改用 `APP_INTERCEPTOR` 后要把它删掉，否则同一个请求会打印两次耗时。

## map 和 catchError：改数据之前先想清楚

`map` operator 用来对 Controller 返回的数据做一些修改：

```ts
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { map, Observable } from 'rxjs';

@Injectable()
export class MapTestInterceptor implements NestInterceptor {
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<any> {
    return next.handle().pipe(
      map((data) => ({
        code: 200,
        message: 'success',
        data,
      })),
    );
  }
}
```

这段代码把 handler 返回的 `data` 包进 `{ code, message, data }`。
`map` 只在值成功返回时执行，异常不会经过这里，而是继续往 ExceptionFilter 走。

在 Controller 里引入并使用：

![](../assets/nest-ref/6766eecb1a0b.png)

*图 13：参考教程在 `AppController` 上使用 `MapTestInterceptor`。*

跑一下试试：

![](../assets/nest-ref/23398b6263ec.png)

*图 14：经过 `map` 后响应多了一层 `code`、`message` 和 `data`。*

`map` 算是在 Nest Interceptor 里必用的 RxJS operator 了。
不过这里有一个实际项目里的判断：参考教程的示例可以把所有响应包成三层，是因为它从第一个接口就统一这样返回。
`meeting-api` 前面几章一直直接返回 `Room` 对象和数组，错误响应也用了 `{ statusCode, message, error }`。
如果现在突然套一个 `{ code, message, data }`，客户端要同时处理两套结构，过滤器里的错误格式也得跟着改。
所以这一章只把 `map` 当作“改响应结构”的工具，不在 `meeting-api` 里启用 `MapTestInterceptor`。

Controller 里很可能抛出错误，这些错误会被 ExceptionFilter 处理并返回不同的响应。
在它们进入 ExceptionFilter 之前，可以用 `catchError` 先处理一下：

```ts
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { catchError, Observable, throwError } from 'rxjs';

@Injectable()
export class CatchErrorTestInterceptor implements NestInterceptor {
  private readonly logger = new Logger(CatchErrorTestInterceptor.name);

  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<any> {
    return next.handle().pipe(
      catchError((err) => {
        this.logger.error(err.message, err.stack);
        return throwError(() => err);
      }),
    );
  }
}
```

这里只是日志记录了一下，当然你也可以改成另一种错误，重新 `throwError`。
注意 RxJS 7 的 `throwError` 接收一个工厂函数，要写成 `throwError(() => err)`，不要写成已经被移除的 `throwError(err)`。

![](../assets/nest-ref/690295930ebc.png)

*图 15：参考教程在 Controller 里触发一个异常。*

浏览器访问下，可以看到返回 500 的错误：

![](../assets/nest-ref/77455e749665.png)

*图 16：异常经过内置 ExceptionFilter 后返回 500。*

打印了两次错误：

![](../assets/nest-ref/f5a4142d2484.png)

*图 17：一次是 Interceptor 打印的，一次是 ExceptionFilter 打印的。*

一次是我们自己在 Interceptor 里打印的，一次是 ExceptionFilter 打印的。
这也提醒我们，同一个错误不要在每个切面都记录一遍。
当前 `meeting-api` 把未处理异常的堆栈统一放在 `HttpExceptionFilter` 里记录，`LoggingInterceptor` 只记录耗时，不再重复打印错误栈。

## timeout：超时后请求不一定真的停下

接口如果长时间没返回，要给用户一个接口超时的响应，这时候就可以用 `timeout` operator。

```ts
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  RequestTimeoutException,
} from '@nestjs/common';
import {
  catchError,
  Observable,
  throwError,
  timeout,
  TimeoutError,
} from 'rxjs';

@Injectable()
export class TimeoutInterceptor implements NestInterceptor {
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<any> {
    return next.handle().pipe(
      timeout(3000),
      catchError((err) => {
        if (err instanceof TimeoutError) {
          return throwError(() => new RequestTimeoutException());
        }
        return throwError(() => err);
      }),
    );
  }
}
```

`timeout` 操作符会在 3 秒没收到消息的时候抛一个 `TimeoutError`。
然后用 `catchError` 处理一下，如果是 `TimeoutError`，就返回 `RequestTimeoutException`，内置的 ExceptionFilter 会把它处理成对应的 408 响应。
其余错误就直接 `throwError` 抛出去。

![](../assets/nest-ref/00fd0f25cf37.png)

*图 18：参考教程在 Controller 里使用 `TimeoutInterceptor`。*

浏览器访问后返回 408 响应：

![](../assets/nest-ref/2b21261810ff.png)

*图 19：请求超过 3 秒后返回 408。*

这里有一个参考教程没有展开的坑：`timeout` 只结束“等待结果”这条订阅，不会自动取消 handler 里已经开始的 Promise、数据库写入或文件操作。
如果 `POST /rooms` 在 3 秒后返回了 408，后端可能仍在继续创建会议室。
所以 `timeout` 适合读接口或能安全重试的操作。
写接口如果真的加了超时，就要在业务里确认这次写入是否已经提交，或者让客户端带幂等键重试。
当前 `meeting-api` 先只给 Interceptor 记录耗时，不盲目给所有写接口套 3 秒超时。

## ExceptionFilter 接管异常

ExceptionFilter 是在 Nest 应用抛异常的时候，捕获它并返回一个对应的响应。
比如路由找不到时返回 404：

![](../assets/nest-ref/57ba1e7d551b.png)

*图 20：路由不存在时内置 ExceptionFilter 返回 404。*

服务端报错时返回 500：

![](../assets/nest-ref/53741c72ba25.png)

*图 21：未捕获的服务端错误返回 500。*

参数的错误返回 400：

![](../assets/nest-ref/b18a6a1bdfba.png)

*图 22：参数校验失败时返回 400。*

这些都是 ExceptionFilter 做的事情。
那么，如果我们想自定义异常时返回的响应格式呢？
这种就要自定义 ExceptionFilter 了。
在 `meeting-api` 里新建 `src/common/http-exception.filter.ts`：

```ts
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { NodeResponse } from '@nestjs/platform-node';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<NodeResponse>();

    if (response.headersSent) {
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();
      const body =
        typeof payload === 'string'
          ? { message: payload }
          : (payload as Record<string, unknown>);
      const message = body.message ?? exception.message;
      const error =
        typeof body.error === 'string' ? body.error : exception.name;

      response.status(status).json({
        statusCode: status,
        message,
        error,
      });
      return;
    }

    this.logger.error(
      '未处理的异常',
      exception instanceof Error ? exception.stack : String(exception),
    );
    response.status(500).json({
      statusCode: 500,
      message: '服务器内部错误',
      error: 'Internal Server Error',
    });
  }
}
```

这段过滤器先检查响应是否已经发出，再把 HTTP 异常和未知异常分开处理。
`@Catch()` 不限定异常类型，所有异常都会进入 `catch()`。
先检查 `headersSent`，避免在响应已经发出以后再次写入。
`HttpException` 是 Nest 内置 HTTP 异常的基类，`BadRequestException`、`UnauthorizedException`、`NotFoundException`、`ConflictException` 都是它的子类。

![](../assets/nest-ref/bcfe920c9503.png)

*图 23：参考教程列出的 Nest HTTP 异常继承关系，它们都继承自 `HttpException`。*

只写 `@Catch(BadRequestException)` 时，其他异常仍然是默认格式。
改成 `@Catch(HttpException)` 后，所有 HTTP 异常都会被处理。
而 `@Catch()` 还能兜住普通 `Error`，所以我们选它来保证 500 也不会漏出去。
从 `exception.getResponse()` 取到的内容可能是字符串，也可能是对象。
代码先统一成对象，再取 `message` 和 `error`，这样业务异常和内置异常能共用同一个输出结构。

### 校验错误的 message 是数组

参考教程在使用 `ValidationPipe` 时遇到一个问题：自定义过滤器拦截了所有 `HttpException`，但没有兼容校验错误的响应，提示信息就丢了。

![](../assets/nest-ref/0f53026a6f25.png)

*图 24：参考教程里 `ValidationPipe` 返回的 `message` 是数组，里面是各字段的错误。*

当前 `meeting-api` 用的是 `StandardSchemaValidationPipe`。
它的校验失败同样抛出 `BadRequestException`，`message` 里也是 Zod 返回的多条字段错误。
所以过滤器不能只写 `exception.message`，要优先取 `getResponse()` 里的 `message`，并保留字符串或字符串数组两种类型。

```ts
const message = body.message ?? exception.message;
```

上面这一行在 `message` 是数组时也会原样返回，客户端可以逐条展示哪个字段不符合 Schema。
如果把它强行转成字符串或丢掉数组，前面 Pipe 章节辛苦做出来的字段提示就白费了。

### 用 APP_FILTER 注册全局过滤器

和 Interceptor 一样，手动 `app.useGlobalFilters(new HttpExceptionFilter())` 创建出来的实例不在 IoC 容器里，没法注入其他 provider。
需要注入依赖时，在 `AppModule` 里注册一个 token 为 `APP_FILTER` 的 provider：

![](../assets/nest-ref/7e6239470fc1.png)

*图 25：参考教程把过滤器从 `useGlobalFilters` 改成 `APP_FILTER`。*

![](../assets/nest-ref/ff8f1e3ea088.png)

*图 26：参考教程在 `AppModule` 的 `providers` 里提供 `APP_FILTER`。*

```ts
{
  provide: APP_FILTER,
  useClass: HttpExceptionFilter,
}
```

这一段就是注册语句，位置在 `AppModule` 的 `providers` 数组里。
Nest 会把所有 token 为 `APP_FILTER` 的 provider 注册为全局 Exception Filter。
注册多个 Filter 也是这么写。

![](../assets/nest-ref/ea493babcb4d.png)

*图 27：`APP_GUARD`、`APP_INTERCEPTOR`、`APP_PIPE`、`APP_FILTER` 都是全局组件的注册 token。*

这样注册的好处就是可以注入其他 provider。
比如过滤器需要把异常写入某个日志服务或配置对象时，就可以在构造函数里注入它。

把 `LoggingInterceptor` 和 `HttpExceptionFilter` 一起放进 `AppModule`：

```ts
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { LoggingInterceptor } from './common/logging.interceptor.js';
import { RoomsModule } from './rooms/rooms.module.js';

@Module({
  imports: [RoomsModule],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },
  ],
})
export class AppModule {}
```

这段 `AppModule` 同时声明了全局 Interceptor 和 Filter。
`main.ts` 就只负责创建应用、注册全局 Pipe 和监听端口：

```ts
import 'reflect-metadata';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
app.useGlobalPipes(new StandardSchemaValidationPipe());
await app.listen(Number(process.env.PORT ?? 3000));
```

### 自定义异常

除了内置异常，也可以自己定义异常类，让 ExceptionFilter 按类型捕获。
比如会议室名称重复时，可以定义一个业务异常：

```ts
import { ConflictException } from '@nestjs/common';

export class RoomNameConflictException extends ConflictException {
  constructor(name: string) {
    super(`会议室名称 ${name} 已存在`);
  }
}
```

这个异常类继承 `ConflictException`，所以它本身就是一个 409 的 `HttpException`。
然后在 `RoomsService.create()` 里抛出它：

```ts
if (this.rooms.some((room) => room.name === input.name)) {
  throw new RoomNameConflictException(input.name);
}
```

这里把“是否重名”的判断交给 Service，异常里已经带好会议室名称。
`@Catch(HttpException)` 或 `@Catch()` 已经能捕获它，不需要为每一种业务异常单独写一个过滤器。
只有当某类异常需要特殊响应字段或特殊日志时，才值得单独写 `@Catch(RoomNameConflictException)`。

## 接回会议室 API 验证

打开 `src/rooms/rooms.service.ts`，导入 `ConflictException` 并在创建前检查名称：

```ts
if (this.rooms.some((room) => room.name === input.name)) {
  throw new ConflictException('会议室名称已存在');
}
```

这段检查直接放在 `create()` 里，也可以抽成私有方法。
这一句放在生成编号和 `this.rooms.push(room)` 之前。
名称重复时抛出的异常会中断后面的写入，失败请求不会留下半条记录。
重启开发进程后，先正常创建一间会议室：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -H 'x-user-id: u1' \
  -d '{"name":"星河厅","capacity":10}'
```

这条命令的响应结果会同时出现在客户端终端和开发终端里。
请求返回 201，终端会打印 `RoomsController.create` 的耗时。
再次提交相同名称，返回 409：

```text
HTTP/1.1 409 Conflict
Content-Type: application/json; charset=utf-8

{"statusCode":409,"message":"会议室名称已存在","error":"Conflict"}
```

名称为空时，`StandardSchemaValidationPipe` 返回 400，`message` 是 Zod 给出的字段错误数组。
查询不存在的会议室时返回 404，消息是“会议室不存在”。
不带身份创建时返回 401，仍由同一个过滤器输出 `{ statusCode, message, error }`。
临时在 `RoomsService` 里写一句 `throw new Error('模拟数据库连接失败')` 再请求一次，客户端只会收到 500 和“服务器内部错误”，完整堆栈留在开发终端的 `HttpExceptionFilter` 日志里。
验证完记得删掉这句临时代码。

### 出错以后先看哪一层

请求返回 400，先看请求体和查询参数是否符合 Zod Schema，消息里通常带着字段名。
返回 401，检查身份请求头或访问令牌。
返回 403，检查角色和资源归属。
返回 404，先核对会议室编号是否存在。
返回 409，检查会议室名称是否已使用。
返回 500，先看服务端终端里 `HttpExceptionFilter` 记录的异常堆栈，不要把堆栈直接返回给客户端。

Interceptor 执行以后请求一直没有响应，检查 `intercept()` 有没有返回 `next.handle()`。
漏掉返回值时，Nest 无法订阅后续执行结果。
如果设置了响应头以后请求一直等待，检查手动响应是否调用了 `end()`。
如果方法返回对象却没有响应体，检查是否写了 `@Res()` 却漏掉 `passthrough`。

## 总结

这一章先用 RxJS 的 `tap` 给 `meeting-api` 加了耗时日志，又看了 `map`、`catchError` 和 `timeout` 的用法与边界。
RxJS 的 operator 很多，但适合在 Nest Interceptor 里常用的就是这几个：

- `tap`：不修改响应数据，执行额外逻辑，比如记录日志、更新缓存。
- `map`：修改响应数据，比如统一包装响应结构。
- `catchError`：在 ExceptionFilter 之前处理异常，可以记录日志或转换成别的异常。
- `timeout`：处理响应超时，配合 `catchError` 返回 408。

Interceptor 可以注入依赖。
全局 Interceptor 通过 `APP_INTERCEPTOR` 注册，比手动 `app.useGlobalInterceptors(new ...)` 更容易接入容器。
ExceptionFilter 用 `@Catch` 指定要捕获的异常，在 `catch()` 里拿异常信息并返回响应。
捕获 `HttpException` 时，要兼容校验错误里 `message` 为数组的情况。
过滤器要注入其他 provider 时，通过 `APP_FILTER` 注册。
自定义异常只需要继承 `HttpException` 的子类，就能被同一个过滤器处理。

现在一条会议室请求会依次经过 Guard、Interceptor、Pipe、Controller、Service，异常交给 ExceptionFilter。
下一章把这些文件和请求整理成完整的内存版会议室 CRUD，让你能从创建、查询、修改一路测到删除。
