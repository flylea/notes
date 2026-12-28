# Interceptor、ExceptionFilter 与错误恢复

会议室接口现在有权限检查和输入校验。

还剩下两类通用问题。

一类是每个请求都想知道执行耗时。

另一类是参数错误、身份错误、资源不存在和名称冲突，需要统一输出格式。

这一章用 Interceptor 包住 handler 执行过程，再用 ExceptionFilter 接管所有异常。

## Interceptor 怎样包住 handler

Interceptor 可以在 Controller 方法执行前后插入逻辑。

它适合记录耗时、转换返回值或包装响应结构。

`intercept()` 接收 `next.handle()`。

调用 `next.handle()` 会继续执行后面的 handler。

它返回 RxJS 的 `Observable`。

RxJS 是处理异步事件流的库，`Observable` 可以看成一个稍后产生结果或抛错的任务。

Nest 会订阅这个任务，再把产生的值转换成 HTTP 响应。

当前只需要会在 `pipe()` 中放观察操作符；后续的 [RxJS 与 Interceptor](../02-进阶篇/02-AOP与请求处理管线/07-RxJS与Interceptor.md) 会展开它的用法。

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

上面的 `context.getClass()` 返回当前 Controller 类。

`context.getHandler()` 返回当前 handler 方法。

代码从两者读取名称，用来标明哪条路由被执行。

`next.handle()` 继续调用后面的 Pipe 和 Controller。

`tap()` 只观察成功和失败，不修改响应内容。

handler 正常返回时，日志输出本次耗时。

handler 或前面的 Pipe 抛错时，日志输出失败耗时。

![Interceptor 从 handler 进入前和返回后包住 Controller 方法](../assets/0309-1-interceptor-onion.svg)

*图 1：Interceptor 像洋葱一样包住 Controller handler，可以观察或转换返回结果。*

## 把耗时记录注册到应用

打开 `src/main.ts`，导入 `LoggingInterceptor`：

```ts
import { LoggingInterceptor } from './common/logging.interceptor.js';
```

上面的导入完成后，在创建应用后注册全局 Interceptor：

```ts
app.useGlobalInterceptors(new LoggingInterceptor());
```

`useGlobalInterceptors()` 让应用中所有已匹配的路由都经过这个 Interceptor。

也可以把 `@UseInterceptors(LoggingInterceptor)` 写在 Controller 或方法上。

只想观察会议室接口时使用控制器级装饰器。

希望所有模块统一记录耗时时，使用全局注册更省重复。

请求列表以后，开发终端会多出一行类似：

```text
[LoggingInterceptor] RoomsController.list 耗时 2 ms
```

具体毫秒数会随请求和机器变化。

关键是日志里能对应 Controller 类名和 handler 名。

## ExceptionFilter 接管异常

参数错误、身份错误和业务冲突最终都会以异常形式离开当前方法。

ExceptionFilter 负责把异常转换成 HTTP 响应。

Nest 内置异常本身已经能生成默认 JSON。

项目需要统一字段和隐藏 500 错误细节时，可以注册自己的过滤器。

新建 `src/common/http-exception.filter.ts`：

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
    const response = host
      .switchToHttp()
      .getResponse<NodeResponse>();

    if (response.headersSent) {
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const exceptionResponse = exception.getResponse();
      const payload =
        typeof exceptionResponse === 'string'
          ? { message: exceptionResponse }
          : (exceptionResponse as {
              message?: unknown;
              error?: unknown;
            });
      const message =
        typeof payload.message === 'string' ||
        Array.isArray(payload.message)
          ? payload.message
          : exception.message;
      const error =
        typeof payload.error === 'string'
          ? payload.error
          : exception.name;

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

上面的 `@Catch()` 不限定异常类型，所有异常都会进入 `catch()`。

先检查 `headersSent`，避免在响应已经发出以后再次写入。

`HttpException` 自带状态码和响应内容。

过滤器取出状态码、消息和错误名称，再按统一结构写回。

普通 `Error` 没有 HTTP 状态码。

代码记录完整堆栈到服务端日志，只向客户端返回 500 和通用消息。

客户端不应看到数据库密码或完整调用栈。

![异常从管线任意一层进入 ExceptionFilter，再写回 HTTP 响应](../assets/0315-1-exception-filter.svg)

*图 2：Pipe、Guard、Interceptor 和 Controller 抛出的异常都会交给 ExceptionFilter。*

## 注册全局过滤器

在 `src/main.ts` 中导入：

```ts
import { HttpExceptionFilter } from './common/http-exception.filter.js';
```

上面的过滤器导入完成后，注册全局过滤器：

```ts
app.useGlobalFilters(new HttpExceptionFilter());
```

上面的注册语句加好以后，完整的启动代码包含全局 Pipe、Interceptor 和 Filter：

```ts
import 'reflect-metadata';
import {
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { LoggingInterceptor } from './common/logging.interceptor.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
app.useGlobalPipes(new StandardSchemaValidationPipe());
app.useGlobalInterceptors(new LoggingInterceptor());
app.useGlobalFilters(new HttpExceptionFilter());
await app.listen(Number(process.env.PORT ?? 3000));
```

启动以后，`BadRequestException`、`UnauthorizedException`、`ForbiddenException`、`NotFoundException` 仍然保留各自状态码。

过滤器只统一输出结构。

## 补上名称冲突的业务错误

格式合法以后，还会出现名称重复的业务冲突。

打开 `src/rooms/rooms.service.ts`，导入 `ConflictException`：

```ts
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
```

上面的导入完成后，在 `create()` 中检查名称：

```ts
  create(input: CreateRoomInput): Room {
    if (input.capacity > this.options.maxCapacity) {
      throw new BadRequestException(
        `capacity 不能超过 ${this.options.maxCapacity}`,
      );
    }

    if (this.rooms.some((room) => room.name === input.name)) {
      throw new ConflictException('会议室名称已存在');
    }

    const room: Room = {
      id: `r${this.nextId++}`,
      name: input.name,
      capacity: input.capacity,
      status: 'available',
    };
    this.rooms.push(room);
    return room;
  }
```

上面的 `Array.some()` 找到同名会议室就返回 `true`。

代码在生成编号和写入数组前抛出 `ConflictException`。

异常会中断后面的写入，失败请求不会留下半条记录。

抛出 409 以后，客户端知道请求内容与现有资源冲突。

把同样的错误都写成 400 时，客户端会误以为需要修改字段格式。

状态码决定客户端怎样恢复。

![内置异常经过异常处理层生成 HTTP 响应](../assets/0111-1-exception-flow.svg)

*图 3：内置异常带着明确状态码进入异常处理层，普通 `Error` 没有 HTTP 状态，会被当作 500 未预期失败。*

## 验证一组成功和失败请求

先正常创建一间会议室：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -H 'x-user-id: u1' \
  -d '{"name":"星河厅","capacity":10}'
```

请求得到 201，开发终端打印 `RoomsController.create` 的耗时。

再次提交相同名称：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -H 'x-user-id: u1' \
  -d '{"name":"星河厅","capacity":10}'
```

上面的重复名称请求返回 409，响应为：

```text
HTTP/1.1 409 Conflict
Content-Type: application/json; charset=utf-8

{"statusCode":409,"message":"会议室名称已存在","error":"Conflict"}
```

请求不存在的会议室：

```bash
curl -i http://localhost:3000/rooms/r9
```

上面的不存在请求响应保留 404，字段顺序由过滤器决定：

```text
HTTP/1.1 404 Not Found
Content-Type: application/json; charset=utf-8

{"statusCode":404,"message":"会议室不存在","error":"Not Found"}
```

不带身份创建：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -d '{"name":"星河厅","capacity":10}'
```

响应为 401，仍由同一个过滤器输出。

容量超过配置上限：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -H 'x-user-id: u1' \
  -d '{"name":"巨幕厅","capacity":51}'
```

响应为 400，消息来自 Service 的 `BadRequestException`。

查询参数不合法时也返回 400。

各个失败分支保留自己的状态码，响应结构由同一个过滤器统一。

## 出错以后先看哪一层

请求返回 400，先看请求体和查询参数是否满足 Schema。

消息会告诉哪个字段不合法。

请求返回 401，检查身份请求头和真实令牌。

请求返回 403，检查用户的角色和资源归属。

请求返回 404，先核对会议室编号，再确认记录是否存在。

请求返回 409，检查会议室名称是否已经使用。

请求返回 500，先看开发终端的异常堆栈。

当前过滤器把未处理异常记到服务端日志，客户端只收到通用消息。

如果设置了响应头以后请求一直等待，检查手动响应是否调用了 `end()`。

如果方法返回对象却没有响应体，检查是否写了 `@Res()` 却漏掉 `passthrough`。

## 请求管线现在怎样配合

一条受保护的创建请求依次经过：

```text
请求
  → Guard 检查身份
  → Interceptor 记录开始时间
  → Pipe 校验请求体
  → Controller
  → Service
  → Interceptor 记录结束时间
  → 响应
```

任意一层抛出异常，流程进入 ExceptionFilter。

Guard 返回 401 或 403。

Pipe 返回 400。

Service 返回 404、404 对应的业务错误或 409。

未处理异常返回 500。

每一层只负责自己的判断。

Controller 保持为 HTTP 入口，Service 保持业务规则，通用处理留在管线的对应位置。

## 常见错误与恢复

Interceptor 执行以后请求一直没有响应，检查 `intercept()` 有没有返回 `next.handle()`。

漏掉返回值时，Nest 无法订阅后续执行结果。

ExceptionFilter 挂上以后响应为空，检查 `catch()` 是否写入了响应，或者 `headersSent` 是否已经是 `true`。

所有错误都变成 500，检查抛出的是不是 `HttpException` 子类。

`ConflictException` 和 `NotFoundException` 都属于 `HttpException`。

日志里没有耗时，检查全局 Interceptor 是否注册在 `listen()` 之前。

修改代码后等待开发进程重新编译，再发送请求。

## 本章小结

现在每个请求都经过 `LoggingInterceptor`，成功或失败都有耗时日志。

参数错误、权限错误、资源不存在、名称冲突和未预期异常都经过 `HttpExceptionFilter`。

内置 HTTP 异常保留原状态码，过滤器统一响应字段。

普通错误只向客户端返回 500，完整堆栈留在服务端日志中。

下一章把前面各章的代码整理成完整的内存版会议室 CRUD，包括替换、部分修改、删除以及失败恢复。

## 参考链接

- [NestJS Interceptors](https://docs.nestjs.com/interceptors)
- [NestJS Exception filters](https://docs.nestjs.com/exception-filters)
- [NestJS Built-in HTTP exceptions](https://docs.nestjs.com/exception-filters#built-in-http-exceptions)
