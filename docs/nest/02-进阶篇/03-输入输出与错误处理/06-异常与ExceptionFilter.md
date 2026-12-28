# 异常与 ExceptionFilter

请求 `GET /api/rooms/:id` 时，传一个格式正确但不存在的 UUID。
`RoomsService.findById()` 查不到记录，会抛出 `NotFoundException('会议室不存在')`。

这一步很自然：Service 发现资源不存在，直接抛错，控制器不用写 `if (!room) return ...`。
问题在错误到达客户端之前：谁来把它变成 HTTP 响应，响应的 JSON 又长什么样？

如果什么都不配，Nest 内置的异常层会兜底。
它会返回一个 JSON，404 时有 `message`、`error`、`statusCode` 三个字段。

参数校验失败时是 400，也大致是这三个字段；遇到普通 `Error` 是 500，只有 `statusCode` 和 `message`。
这个结构够用，但项目还需要业务码 `code` 和请求编号 `requestId`。

更麻烦的是 500 时默认过滤器只给通用消息，排查时缺少能和请求关联的编号。

![参考教程里访问不存在路由时的默认 404](../../assets/nest-ref/57ba1e7d551b.png)

*图 1：访问不存在的路由时，Nest 默认返回 404，包含 message、error 和 statusCode。*

![参考教程里普通 Error 的默认 500](../../assets/nest-ref/53741c72ba25.png)

*图 2：未处理的普通 Error 默认返回 500，响应体只有 statusCode 和 message。*

![参考教程里参数校验失败的默认 400](../../assets/nest-ref/b18a6a1bdfba.png)

*图 3：参数校验失败默认返回 400，message 已经是可读的错误说明。*

项目里的 `AllExceptionsFilter` 把这几条路径统一了：固定五个字段，500 隐藏内部细节，并带上 `requestId`。
这一章先认识内置异常，再看过滤器如何接住它们，最后用 404、400、500 三条路径走一遍。

## 内置异常对应哪些失败

Nest 在 `@nestjs/common` 里提供了一组 HTTP 异常类。
它们的名字对应状态码，实例携带状态码和一段可读消息。
项目里常用的有下面这些。

| 异常类 | 状态码 | 项目里的抛出位置 |
| --- | --- | --- |
| `BadRequestException` | 400 | `BookingsService` 校验时间范围和时长 |
| `UnauthorizedException` | 401 | `AuthService` 登录失败和认证守卫 |
| `ForbiddenException` | 403 | 授权守卫判断权限不足 |
| `NotFoundException` | 404 | `RoomsService`、`BookingsService`、`UsersService` 查不到记录 |
| `ConflictException` | 409 | 时间冲突、状态不允许、删除有预订的会议室 |
| `ServiceUnavailableException` | 503 | `AppController.ready()` 数据库不可用 |

这张表里大部分是项目已经在抛的，比如 `findById()` 的 404 和删除会议室时的 409。
异常类不会自己写 HTTP 响应，它只是被抛出来，沿调用栈向上走，直到被异常过滤器接住。

```ts
import { NotFoundException } from '@nestjs/common';

const room = await this.db.orm.public.Room.where({ id }).select(...ROOM_FIELDS).first();
if (!room) {
  throw new NotFoundException('会议室不存在');
}
```

这段来自 `RoomsService.findById()`。
方法签名返回 `Promise<RoomRow>`，一旦进入 `if` 分支就抛异常，后面的代码不会执行。

调用方要么正常拿到记录，要么在 `await` 处收到异常，不存在 `null` 和记录混在一起的情况。
对 HTTP 来说，`NotFoundException` 最终会被翻译成 404，但 Service 自己不关心 HTTP，它只表达“找不到”。

也可以直接抛 `HttpException`：`throw new HttpException('xxxx', HttpStatus.BAD_REQUEST)`。
`HttpException` 是通用父类，`getStatus()` 返回状态码，`getResponse()` 返回响应内容。

`new NotFoundException('会议室不存在').getResponse()` 得到 `{ message: '会议室不存在', error: 'Not Found', statusCode: 404 }`。

具体异常类只是帮你把英文错误名和状态码准备好了。
业务代码优先用具体异常，可读性更好；需要非标准状态码或自定义响应结构时再用 `HttpException`。

## 为什么不在每个接口里 try/catch

最直接的做法是在控制器里 `try/catch`，抓到错误后拼 JSON。
一个两个接口还能接受，接口多了之后会出现三个问题。

- 错误格式会在每个方法里复制一遍，某个接口少写一个 `code`，前端就要单独兼容。
- Service 里抛出的异常容易被吞掉或重复包装，排查时看不到原始错误。
- 守卫、Pipe、拦截器里抛出的异常不在控制器的 `try` 块里，`try/catch` 根本接不到。

异常过滤器是 Nest 统一处理异常的地方。
控制器、Service、守卫、Pipe、拦截器抛出的异常都会沿着调用链进入它。

过滤器只做一件事：把异常翻译成合适的 HTTP 响应。
业务代码只管抛，格式由全局过滤器统一决定。

## 写一个兜底的过滤器

项目里的过滤器在 `apps/nest_example/src/common/filters/all-exceptions.filter.ts`。
先用 `@Catch()` 装饰类，声明它接住所有类型的异常；`catch(exception, host)` 是唯一需要实现的方法。

```ts
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { NodeResponse } from '@nestjs/platform-node';
import { STATUS_CODES } from 'node:http';
import type { RequestWithId } from '../types/request-with-id.js';

interface ErrorBody {
  statusCode: number;
  message: string | string[];
  error: string;
  code: string;
  requestId: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<NodeResponse>();
    const request = context.getRequest<RequestWithId>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const statusText = STATUS_CODES[status] ?? 'Error';
    let message: string | string[] = statusText;
    let error = statusText;
    let code = status >= HttpStatus.INTERNAL_SERVER_ERROR ? 'INTERNAL_ERROR' : `HTTP_${status}`;

    if (exception instanceof HttpException) {
      const exceptionResponse = exception.getResponse();
      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (isRecord(exceptionResponse)) {
        const bodyMessage = exceptionResponse.message;
        if (typeof bodyMessage === 'string' || Array.isArray(bodyMessage)) {
          message = bodyMessage as string | string[];
        }
        if (typeof exceptionResponse.error === 'string') {
          error = exceptionResponse.error;
        }
        if (typeof exceptionResponse.code === 'string') {
          code = exceptionResponse.code;
        }
      }
    }

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      const stack = exception instanceof Error ? exception.stack : String(exception);
      this.logger.error(`${request.method} ${request.url} -> ${status}`, stack);
      message = statusText;
      error = statusText;
    }

    if (response.headersSent) {
      return;
    }

    const body: ErrorBody = {
      statusCode: status,
      message,
      error,
      code,
      requestId: request.id ?? 'unknown',
    };

    response.status(status).json(body);
  }
}
```

这段过滤器先从 `host.switchToHttp()` 拿到请求和响应对象。
`exception instanceof HttpException` 决定状态码：是 HTTP 异常就取 `getStatus()`，不是就一律当作 500。

`STATUS_CODES` 来自 `node:http`，把状态码转成 `Not Found`、`Conflict` 这样的英文短语，用作兜底的 `message` 和 `error`。
`code` 的默认值分两种：4xx 用 `HTTP_404`、`HTTP_409` 这种按状态码生成的编码，5xx 统一用 `INTERNAL_ERROR`。

接着处理 `HttpException.getResponse()` 的返回值。
它可能是字符串，也可能是对象；对象里的 `message` 可能是字符串，也可能是数组。

这段代码只在 `typeof` 或 `Array.isArray` 判断通过时才覆盖字段，否则保留兜底值。
这样即使有人传了一个形状奇怪的响应对象，过滤器也不会写出 `undefined` 字段。

5xx 分支把 `message` 和 `error` 改成 `Internal Server Error`、`Service Unavailable` 这类状态短语，并用 `Logger.error` 记录方法、路径和堆栈。
客户端只看到通用消息，具体堆栈留在服务端日志里。

最后检查 `response.headersSent`：响应头已经发出去时不能再改状态码或重写 JSON，直接返回。
没发过响应时，用 `statusCode`、`message`、`error`、`code`、`requestId` 五个字段组装 body，再调用 `response.status(status).json(body)`。

![异常过滤器统一错误出口](../../assets/0315-1-exception-filter.svg)

*图 4：HttpException 保留状态码，普通 Error 变成 500；两者在过滤器里统一成同一个错误体。*

`request` 的类型是 `RequestWithId`，`request.id` 由 `requestIdMiddleware` 写入。
中间件没跑到时它是 `undefined`，过滤器用 `'unknown'` 兜底，日志里仍然有这一项。
过滤器里没有再包一层 `try/catch` 去接 `response.json()` 的异常：连接如果已经异常，能做的只是让 Nest 记录这次失败。

## 用 APP_FILTER 注册

过滤器写好后还要注册，项目在 `AppModule` 的 `providers` 里用 `APP_FILTER` 注册。

```ts
import { APP_FILTER } from '@nestjs/core';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';

@Module({
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
```

`APP_FILTER` 是 Nest 约定的增强器令牌，所有绑定到这个令牌的 Provider 都会成为全局过滤器。
用 `useClass` 注册时，实例由依赖注入容器创建；过滤器构造函数里要注入 `Logger`、配置或数据库服务，直接写参数就能解析。

也可以在 `main.ts` 里写 `app.useGlobalFilters(new AllExceptionsFilter())`。
这种方式实例是你自己创建的，不需要 DI 也能跑，但过滤器内部想用项目里的其他 Provider 就得自己从 `app.get()` 取。

两种方式不要同时注册，否则两个全局过滤器都挂在应用上；虽然一次异常只会有第一个匹配的过滤器处理，但排查时很难分清是谁写的响应。

当前项目把注册集中放在 `AppModule`，`main.ts` 没有调用 `useGlobalFilters`。
这样全局过滤器的注册顺序都在一个文件里，新增时不容易漏看。

## 走一遍 404、400 和 500

### 404：记录不存在

用 curl 请求一个格式合法但不存在的会议室编号，并带上自定义请求编号。

```bash
curl -i -H 'x-request-id: req-demo-404' \
  http://localhost:3000/api/rooms/4a63e12f-6bb2-4be7-b5a1-9b7d8eeb0a2e
```

`RoomsController.findOne()` 把它交给 `RoomsService.findById()`，查不到就抛 `NotFoundException('会议室不存在')`。
过滤器读到 `getStatus()` 为 404，`getResponse()` 是 `{ message: '会议室不存在', error: 'Not Found', statusCode: 404 }`。
因为响应对象没带 `code`，过滤器用兜底值 `HTTP_404`；`requestId` 从请求对象取到 `req-demo-404`。
最终响应状态 404，响应体是：

```json
{
  "statusCode": 404,
  "message": "会议室不存在",
  "error": "Not Found",
  "code": "HTTP_404",
  "requestId": "req-demo-404"
}
```

这个结果说明 `HTTP_404` 是没配置业务码时的默认值，`requestId` 来自中间件读到的请求头。
响应头里也会带回 `x-request-id: req-demo-404`，这是中间件写进去的。
客户端根据 404 知道资源不存在，日志里用 `req-demo-404` 就能搜到这一次请求。

### 400：参数校验错误

请求 `GET /api/rooms?page=0`。
`queryRoomsSchema` 里 `page` 用 `z.coerce.number().int().min(1).default(1)`，0 不满足最小值。
`StandardSchemaValidationPipe` 默认抛出 `BadRequestException`，响应对象里的 `message` 是字符串数组。

```bash
curl -i -H 'x-request-id: req-demo-400' \
  'http://localhost:3000/api/rooms?page=0'
```

接口返回 400，响应体是：

```json
{
  "statusCode": 400,
  "message": ["page: Too small: expected number to be >=1"],
  "error": "Bad Request",
  "code": "HTTP_400",
  "requestId": "req-demo-400"
}
```

结果里 `message` 是数组，因为过滤器保留了校验管道返回的原始消息列表，客户端可以逐条展示。
如果给 `StandardSchemaValidationPipe` 配了 `exceptionFactory` 并传入 `code: 'VALIDATION_FAILED'`，这里的 `code` 会变成 `VALIDATION_FAILED`。
当前 `main.ts` 用的是默认配置，所以 `code` 是 `HTTP_400`。

这里有一个顺序细节：`GET /api/rooms` 是 `@Public()` 的，未登录也能触发校验；受保护接口如果没带令牌，会先被认证守卫拦下返回 401，根本走不到 Pipe。

所以排查“为什么没看到 400”时，先确认请求有没有通过前面的守卫。

### 500：未预期的普通错误

如果 Service 里抛出的不是 `HttpException`，比如读取了 `undefined` 的属性、数据库连接断开、第三方响应解析失败，过滤器会把它归为 500。

```json
{
  "statusCode": 500,
  "message": "Internal Server Error",
  "error": "Internal Server Error",
  "code": "INTERNAL_ERROR",
  "requestId": "req-demo-500"
}
```

这个响应表示客户端只能知道服务端出了错，具体的 `TypeError` 消息和堆栈只出现在 `Logger.error` 的日志里。
这也是为什么不能把 `exception.stack` 放进响应：堆栈里有文件路径、函数名，有时还有 SQL 片段或连接信息。

想观察这条路径，可以在测试分支临时让某个接口 `throw new Error('boom')`，请求一次后马上删掉这行；看到 500 统一响应就说明过滤器生效了。

5xx 的处理不区分“意外错误”和“主动抛出的服务不可用”。
`AppController.ready()` 抛的 `ServiceUnavailableException('数据库暂不可用')` 状态码是 503，也会被替换成 `Service Unavailable`。

当前实现优先保证内部细节不外泄，代价是这类可公开的提示也丢了。
如果前端要区分“数据库不可用”和“其他 503”，我更建议单独定义可公开的异常类型或业务码，在过滤器里显式放行，不要透传所有 `HttpException` 的 5xx 消息。

## 过滤器不负责哪些事

事务回滚不归异常过滤器管。
过滤器只收到一个已经抛出来的异常，不知道业务处在哪一步、哪些写入已经成功。

事务的回滚必须放在开启事务的位置，比如 `prisma.$transaction()` 的回调里，让数据库客户端在回调抛错时回滚。
过滤器也不做重试和补偿，调用第三方失败后要不要重试、怎么补偿，是业务 Service 的决策。

过滤器只回答一个问题：这次失败以什么 HTTP 响应结束。

日志也有边界。
当前过滤器只记录方法、路径、状态码和堆栈，没有记请求体和请求头。

不要把 `Authorization`、Cookie、登录密码、刷新令牌或完整请求体打印到日志里，这些值会被日志系统长期保存。
如果 URL 查询参数里可能带令牌，日志里最好只保留 `request.path`，别记完整 `request.url`。

4xx 大多是客户端问题，当前实现只对 5xx 记录错误日志，避免正常的校验失败刷满日志。

## 常见失败与恢复

- 所有错误都返回默认的 `{ statusCode, message, error }`：先确认 `AllExceptionsFilter` 真的注册进了 `AppModule`，再确认应用从 `main.ts` 的 `bootstrap()` 启动；在测试里单独 `new` 控制器不会自动装上全局过滤器。
- 返回了统一错误体，但 `code` 都是 `HTTP_xxx`：说明异常对象里没有 `code`。内置异常的默认响应不含业务码；要自定义业务码，可以给 `BadRequestException` 之类的构造函数传对象，或者下一章用异常子类。
- 接口返回 500 但日志里看不到原因：确认 500 来自普通 `Error` 还是 `HttpException`，当前过滤器两者都会记录堆栈；如果连日志都没有，错误可能发生在过滤器注册之前，或者响应已经发出。
- 客户端收到两次响应或服务端报 `ERR_HTTP_HEADERS_SENT`：通常是代码在过滤器之外又调用了一次 `res.json()`；过滤器开头的 `headersSent` 判断只能防止自己二次写。
- 客户端看到了堆栈或 SQL：检查有没有改动过滤器里的 5xx 分支，把 `exception.message` 或 `stack` 写进响应；恢复成只返回状态短语。
- `requestId` 是 `unknown`：确认 `requestIdMiddleware` 在 `main.ts` 里通过 `app.use(...)` 注册，并且异常发生在这条中间件之后。中间件自己抛出的错误不经过路由层的异常过滤器，要在中间件内部记录日志。

现在 4xx 和 500 都走同一个错误体，客户端拿到的每个错误都有 `statusCode`、`code`、`requestId`。
但 `code` 目前还是 `HTTP_404`、`HTTP_409` 这种按状态码生成的默认值，同一个 409 下的不同原因分不开。

下一章用自定义异常和过滤器作用域把具体业务码补上。
