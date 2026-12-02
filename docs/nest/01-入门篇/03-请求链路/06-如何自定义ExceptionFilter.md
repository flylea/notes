# 03.06 如何自定义ExceptionFilter

## 一句 500，什么都没留下

`POST /api/bookings` 返回 500，页面上只有一句 Internal server error。打开日志，同一秒有几十条请求，没有 requestId，只能按时间一条条猜是哪一单。

前端那边也在抱怨：404 的 message 是字符串，400 的 message 是数组，409 又变成对象。三个接口写了三套解析分支，最近还多了一个 422。

先给结论：Nest 有一个统一的异常层，任何一环抛出的错误最后都到这里。默认实现只做最低限度的事，想统一响应结构、补 requestId、按状态码分级记日志，就要自己写一个异常过滤器。

**异常过滤器（ExceptionFilter）**是一个实现 ExceptionFilter 接口的类，用 `@Catch()` 声明接哪类异常，在 `catch(exception, host)` 里决定状态码、响应体和日志。它接住的是整条链路上未被处理的异常。

可以想成楼里的排水口：哪一层漏水，水最后都从同一个口出去。类比的边界在于，排水口只负责排走，不负责修漏；过滤器也只负责把异常翻译成响应，重试、回滚、降级都不该塞进来。

它和另外四类组件的分工，一句话能分开：

- 中间件在楼门口（03.02），只管请求进来，拿不到 handler，也管不了错误怎么回去。
- 守卫是前台查预约（02.03），回答“你能不能进”，进不去时抛的异常也要落到过滤器。
- 管道是安检机（03.04），只检查参数，一次一个。
- 拦截器包在 handler 外面（03.03），catchError 能看到 handler 抛的错，但路由都没匹配上的 404、中间件里抛的错，它看不到。
- 过滤器是出口。异常从哪一层来都归它，前提是它注册在能覆盖到的范围。

官方文档：
- [Exception filters](https://docs.nestjs.com/exception-filters)：`@Catch()` 与 `catch(exception, host)` 的签名。
- [Execution context](https://docs.nestjs.com/fundamentals/execution-context)：ArgumentsHost 和 ExecutionContext 的区别。

## 默认出口只做两件事

请求链路上任何一环抛出的异常，最后都会进入异常层。默认行为只有两条。

异常是 HttpException 的实例时，取 getStatus() 和 getResponse()，原样返回。其他任何 Error，返回 500，body 固定为 Internal server error，堆栈只留在服务端。

所以 NotFoundException 返回 `{ statusCode: 404, message: '...', error: 'Not Found' }`，ValidationPipe 返回 `{ statusCode: 400, message: ['...'], error: 'Bad Request' }`，未捕获的 TypeError 只有一句话。字段名看起来一样，message 的类型却不一样，前端没法用一个分支处理。

还有三个缺口。

没有请求关联 ID。线上收到一张 500 截图，不知道对应哪条日志。

没有业务错误码。客户端只能靠 message 文案分支，文案一改就崩。

HttpException 默认不打日志。它继承自 IntrinsicException，这是框架内部用来标记“不需要默认日志”的基类，内置过滤器不会为它记录；未知错误虽然由框架打印，但缺请求上下文。

这里有个必须说清楚的细节：默认异常不会自动生成业务错误码。`new NotFoundException('预约不存在')` 的 errorCode 是 undefined，响应体里也没有这个字段。只有构造函数的 options 里显式传了，它才会被设置：

```ts
throw new ConflictException('时间冲突', { errorCode: 'BOOKING_CONFLICT' });
```

HttpException 的 errorCode 字段、createBody 里的 errorCode，都来自这个 options。不传就没有，别指望框架按状态码自动编一个。

## 过滤器拿到的是 ArgumentsHost

写过滤器第一个要改的习惯是参数类型。`catch(exception, host)` 里的 host 是 ArgumentsHost，它没有 getHandler()、getClass()。异常可能发生在还没有选中 handler 的时候，比如中间件里。ExecutionContext 是它的子接口，只在守卫、拦截器、管道这些已经绑定到路由的场景里才有。

打个比方：ExecutionContext 是“已经排到号的窗口”，能查你办的是哪项业务；ArgumentsHost 是“大厅”，先知道你是从哪个门进来的，业务窗口还没影。

`host.switchToHttp()` 返回 HTTP 上下文，getRequest()、getResponse() 取出平台对象。发送响应不要直接调 `response.status().json()`，换成 Fastify 后这套 API 就不存在了。注入 HttpAdapterHost，用 `httpAdapter.reply(response, body, status)`，让适配器决定怎么发：

```ts
const { httpAdapter } = this.httpAdapterHost;
const ctx = host.switchToHttp();
httpAdapter.reply(ctx.getResponse(), body, status);
```

HttpAdapterHost 由 `@nestjs/core` 提供，用 APP_FILTER 注册时能正常注入；用 `new AllExceptionsFilter()` 手动注册就拿不到它，运行期直接炸。

## 写一个能收住所有异常的过滤器

```ts
import {
  ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';

interface ErrorBody {
  statusCode: number;
  code: string;
  message: string | string[];
  requestId: string;
  timestamp: string;
  path: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);
  constructor(private readonly httpAdapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.httpAdapterHost;
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<{
      method: string;
      url: string;
      originalUrl?: string;
      headers: Record<string, string | string[] | undefined>;
    }>();
    const response = ctx.getResponse();

    const status = exception instanceof HttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;
    const payload = exception instanceof HttpException ? exception.getResponse() : undefined;
    const record = isRecord(payload) ? payload : undefined;
    const rawMessage = record?.message ?? (typeof payload === 'string' ? payload : '请求处理失败');
    const message = Array.isArray(rawMessage) ? rawMessage.map(String) : String(rawMessage);

    const errorCode = exception instanceof HttpException && typeof exception.errorCode === 'string'
      ? exception.errorCode
      : undefined;
    const code = errorCode ?? (typeof record?.errorCode === 'string' ? record.errorCode : `HTTP_${status}`);

    const headerValue = request.headers['x-request-id'];
    const requestId = Array.isArray(headerValue) ? (headerValue[0] ?? 'unknown') : (headerValue ?? 'unknown');
    const path = request.originalUrl ?? request.url;
    const body: ErrorBody = {
      statusCode: status,
      code,
      message: status >= 500 ? '服务器内部错误' : message,
      requestId,
      timestamp: new Date().toISOString(),
      path,
    };

    const line = JSON.stringify({ requestId, method: request.method, path, status, code });
    if (status >= 500) {
      this.logger.error(line, exception instanceof Error ? exception.stack : undefined);
    } else {
      this.logger.warn(line);
    }

    if (httpAdapter.isHeadersSent(response)) return;
    httpAdapter.reply(response, body, status);
  }
}
```

几个设计点。

message 统一成 string 或 string[]。ValidationPipe 给数组，NotFoundException 给字符串，直接透传会让响应类型漂移。这里只做归一，不把数组拍平，前端需要知道哪条对应哪个字段。

5xx 覆盖为固定文案。数据库连接串、SQL、内部路径只写日志，绝不返回给客户端。这是过滤器存在的第一理由。

code 优先读 exception.errorCode，再回退响应体里的 errorCode，最后才是 `HTTP_<status>`。业务异常有稳定标识，普通 HTTP 异常也有兜底，客户端永远有分支依据。

4xx 用 warn，5xx 用 error 并带堆栈。404 是正常流量，打成 error 会让告警系统麻木；500 必须带堆栈，否则排障时只能看天。

requestId 从 x-request-id 头取，没有就回退 unknown。过滤器不依赖中间件一定存在，但生产环境应该由 03.02 的中间件补齐。

请求类型只声明用得到的字段。不要 `import type { Request } from 'express'`，过滤器可能跑在 Fastify 下，originalUrl 不存在时用 url 兜底，headers 两边都有。发送仍然走 httpAdapter.reply。

发送前检查 isHeadersSent。handler 用 `@Res()` 自己发送响应、之后又冒出异常时，再 reply 会触发 ERR_HTTP_HEADERS_SENT；错误处理里再抛错，客户端只会看到连接被重置。httpAdapter.isHeadersSent() 比直接读 response.headersSent 更稳，Express 和 Fastify 都适用。

## 作用域与匹配顺序

| 绑定方式 | 作用范围 | 能否依赖注入 |
| --- | --- | --- |
| UseFilters(FilterClass) | 方法或控制器 | 能，由容器实例化 |
| UseFilters(new Filter()) | 方法或控制器 | 不能，实例已经创建 |
| app.useGlobalFilters(new Filter()) | 全局 | 不能 |
| APP_FILTER + useClass | 全局 | 能 |

多个过滤器同时存在时，Nest 只调用第一个匹配的。匹配前会把当前路由收集到的过滤器数组反序，所以方法级排在控制器级、全局之前，方法级总能覆盖全局。

同一组 UseFilters(A, B) 里的顺序也有讲究。数组反序后取第一个匹配，意味着 catch-all 过滤器要写在具体类型过滤器的前面。写成 UseFilters(CatchAll, HttpFilter)，反序后 HttpFilter 先匹配 HttpException，其余的才落到 CatchAll；反过来写，CatchAll 会截走所有异常，HttpFilter 永远不执行。这个顺序和直觉相反，配置时最好在代码里写一行注释。

还有一个容易忽略的边界：中间件里抛出的异常，方法级和控制器级的 UseFilters 都不会执行，只有全局过滤器能接住。因为那时还没选中路由，方法级绑定根本不存在。

![图 03.06-1 异常从抛出到响应的路径](../../assets/0306-1-exception-filter.svg)

> **图 03.06-1** 各层异常汇入过滤器，发送前先检查响应头是否已经发出。

## 业务错误码不会自己长出来

```ts
import { ConflictException } from '@nestjs/common';

export class BookingConflictException extends ConflictException {
  constructor(bookingId: string) {
    super(`预约 ${bookingId} 与已有订单时间冲突`, {
      errorCode: 'BOOKING_CONFLICT',
      cause: new Error(`booking ${bookingId} overlaps with an existing reservation`),
    });
  }
}
```

ConflictException 的第二个参数才是 HttpExceptionOptions，errorCode 要放在这里。`super(message, { errorCode, cause })` 会通过 HttpException 的 initErrorCode() 把字段设到实例上，过滤器里的 exception.errorCode 才读得到。

两个反例。把整个对象当第一参：`new ConflictException({ message: '时间冲突', errorCode: 'BOOKING_CONFLICT' })`。Nest 会把对象当成完整响应体，statusCode、error 这些默认字段反而消失，过滤器还得自己补。要么传字符串加 options，要么自己保证对象结构完整。

以为 errorCode 会自动生成：不传 options 就没有，前面已经说过。默认的 NotFoundException 不会因为状态码是 404 就送你一个 NOT_FOUND。

cause 只用于服务端日志和错误链，不会被序列化进响应。它和 errorCode 是两件事：一个给排障，一个给客户端契约。

路由顺序也顺手确认一下。`@Get('boom')` 必须写在 `@Get(':id')` 之前。反过来，`/bookings/boom` 会先命中 :id，被 ParseIntPipe 拦成 400，根本走不到抛 500 的分支。Nest 不会按具体程度替你排序。

注册到模块里：

```ts
import { APP_FILTER } from '@nestjs/core';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';

@Module({
  providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
})
export class AppModule {}
```

APP_FILTER 注册的过滤器是全局的，而且能注入 HttpAdapterHost。`app.useGlobalFilters(new AllExceptionsFilter())` 看起来更短，但构造函数参数只能手动塞，漏了就等到运行期才炸。另外，useGlobalFilters() 不覆盖 WebSocket 网关和混合应用；纯 HTTP 项目里两者等价，有网关时优先 APP_FILTER。

## 跑起来，四种错误各打一遍

先打 404：

```bash
pnpm start:dev
curl -s -H 'x-request-id: demo-404' http://localhost:3000/api/bookings/999 | jq .
# 【预期输出】statusCode 404，code HTTP_404，message "预约 999 不存在"
```

再打业务冲突 409：

```bash
curl -s -X POST -H 'x-request-id: demo-409' http://localhost:3000/api/bookings | jq .
# 【预期输出】statusCode 409，code BOOKING_CONFLICT
```

然后打一个未捕获的 500：

```bash
curl -s -H 'x-request-id: demo-500' http://localhost:3000/api/bookings/boom | jq .
# 【预期输出】statusCode 500，code HTTP_500，message "服务器内部错误"
```

最后打参数错误 400：

```bash
curl -s -H 'x-request-id: demo-400' http://localhost:3000/api/bookings/abc | jq .
# 【预期输出】statusCode 400，code HTTP_400，message 是 ParseIntPipe 的提示
```

四个响应的字段完全一致，都带 statusCode、code、message、requestId、timestamp、path。500 那次终端里是 ERROR，带完整堆栈；404 和 400 是 WARN，一行 JSON。响应体里搜不到 postgres 连接串，它只进了日志。

检查点：四个状态码依次是 404、409、500、400；四个响应都有那六个字段；boom 的 message 必须是“服务器内部错误”；requestId 要等于你传的 header，而不是写死的 unknown。如果 404 还是框架默认结构，先确认 APP_FILTER 是否注册在根模块；如果 boom 返回 400，检查路由顺序；如果 500 响应里出现原始错误消息，检查 5xx 分支是不是在组装 body 之后才覆盖 message。

## 生产里真正会踩的坑

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 过滤器完全没生效 | 用 new Filter() 注册，依赖是 undefined | 用 APP_FILTER 或 UseFilters(FilterClass) |
| TypeError 仍返回默认 500 | 写的是 `@Catch(HttpException)` | 改成 `@Catch()`，或再加 catch-all |
| 具体类型过滤器不执行 | catch-all 和它同组且写在后面 | catch-all 写在具体过滤器前面 |
| 中间件抛错没被接住 | 方法级、控制器级不覆盖中间件 | 用全局过滤器 |
| ERR_HTTP_HEADERS_SENT | handler 已发送响应，过滤器又 reply | reply 前检查 isHeadersSent |
| 4xx 也打 error，告警泛滥 | 没按状态码分级 | 4xx 用 warn，5xx 用 error |
| 加了 errorCode 却丢了 statusCode | 整个对象被当成第一参 | 用第二参传 options |
| Fastify 下过滤器报错 | 直接调了 res.status() | 发送走 httpAdapter.reply |

几条边界，越早定越好。

错误码是 API 契约，不是日志字段。用 DOMAIN_REASON 命名，比如 BOOKING_CONFLICT、PAYMENT_DECLINED，在 OpenAPI 里枚举出来。不要用 HTTP_409 这种把传输层状态当业务语义的写法，也不要把数据库错误码直接透出。

5xx 只返回关联 ID。客户端提示“请稍后重试，错误编号 xxx”，客服拿编号能在日志系统里定位；堆栈、SQL、上游响应只进服务端日志，并做敏感字段脱敏。

过滤器只负责翻译，不负责恢复。重试、降级、事务回滚应该在 service 或拦截器里完成；在过滤器里再调远程服务，一旦失败就是异常套异常。

优先继承 BaseExceptionFilter。只想加日志、保留默认行为时，继承它并调用 super.catch(exception, host)，比完全手写更不容易漏掉边界；要统一响应结构时再完全接管。

到这里，所有失败都长同一个样了：4xx 保留可读消息，5xx 只给固定文案和 requestId，业务失败带稳定的 errorCode。下一章换一个方向，从请求链路转到工程化，先处理文件上传和日志。


<!-- chapter-nav:start -->
---

← [03.05 如何用StandardSchema校验post请求参数](05-如何用StandardSchema校验post请求参数.md) · [本章目录](README.md) · [04.01 Express如何使用multer实现文件上传](../../02-工程化篇/04-文件与日志/01-Express如何使用multer实现文件上传.md) →
<!-- chapter-nav:end -->
