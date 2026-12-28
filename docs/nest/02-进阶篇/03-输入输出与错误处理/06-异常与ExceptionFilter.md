# 异常与 ExceptionFilter

控制器抛出 `NotFoundException` 时，Nest 默认会生成 404 JSON。

数据库连接失败时，普通 `Error` 会变成 500。

每个接口都自己写 `try/catch`，错误格式很快会分叉。

有的返回 `{ message }`，有的返回 `{ error }`，前端无法稳定处理。

异常过滤器集中接住异常，再生成一个固定的错误形状。

Service 只需要表达“请求失败”。

HTTP 响应由全局异常过滤器负责。

## 先认识内置 HTTP 异常

Nest 为常见状态码提供了一组异常类。

```ts
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
```

上面的异常类分别对应 400、409、403、404 和 401。

Service 可以用这些异常表达业务失败。

```ts
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

interface BookingWindow {
  roomId: string;
  startAt: Date;
  endAt: Date;
}

export class BookingsService {
  private readonly bookings = new Map<
    string,
    BookingWindow & { id: string }
  >();
  private readonly windows: BookingWindow[] = [];

  create(window: BookingWindow) {
    const { startAt, endAt } = window;

    if (endAt <= startAt) {
      throw new BadRequestException(
        '结束时间必须晚于开始时间',
      );
    }

    if (this.hasConflict(startAt, endAt)) {
      throw new ConflictException(
        '该时间段已被预订',
      );
    }

    const booking = { id: 'b-1', ...window };
    this.bookings.set(booking.id, booking);
    this.windows.push(window);
    return booking;
  }

  findOne(id: string) {
    const booking = this.bookings.get(id);

    if (!booking) {
      throw new NotFoundException(
        '预订不存在',
      );
    }

    return booking;
  }

  private hasConflict(
    startAt: Date,
    endAt: Date,
  ): boolean {
    return this.windows.some(
      (item) =>
        startAt < item.endAt &&
        endAt > item.startAt,
    );
  }
}
```

上面列出的异常都继承自 `HttpException`。

异常对象带有状态码和响应内容。

它不会自行写入 HTTP 响应。

统一处理动作发生在异常过滤器里。

## 写一个能接住所有错误的过滤器

在 `meeting-api/src/common/all-exceptions.filter.ts` 中使用 `@Catch()`。

不传参数时，过滤器会处理所有异常。

```ts
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { NodeResponse } from '@nestjs/platform-node';
import { STATUS_CODES } from 'node:http';
import type { RequestWithId } from './types/request-with-id.js';

interface ErrorBody {
  statusCode: number;
  message: string | string[];
  error: string;
  code: string;
  requestId: string;
}

const isRecord = (
  value: unknown,
): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

@Catch()
export class AllExceptionsFilter
  implements ExceptionFilter
{
  private readonly logger = new Logger(
    AllExceptionsFilter.name,
  );

  catch(
    exception: unknown,
    host: ArgumentsHost,
  ): void {
    const context = host.switchToHttp();
    const response =
      context.getResponse<NodeResponse>();
    const request =
      context.getRequest<RequestWithId>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const statusText =
      STATUS_CODES[status] ?? 'Error';
    let message: string | string[] = statusText;
    let error = statusText;
    let code =
      status >= HttpStatus.INTERNAL_SERVER_ERROR
        ? 'INTERNAL_ERROR'
        : `HTTP_${status}`;

    if (exception instanceof HttpException) {
      const payload = exception.getResponse();

      if (typeof payload === 'string') {
        message = payload;
      } else if (isRecord(payload)) {
        if (
          typeof payload.message === 'string' ||
          Array.isArray(payload.message)
        ) {
          message = payload.message as
            | string
            | string[];
        }

        if (typeof payload.error === 'string') {
          error = payload.error;
        }

        if (typeof payload.code === 'string') {
          code = payload.code;
        }
      }
    }

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      const detail =
        exception instanceof Error
          ? exception.stack
          : String(exception);

      this.logger.error(
        `${request.method} ${request.url} -> ${status}`,
        detail,
      );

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

这段过滤器先判断异常是不是 `HttpException`。

HTTP 异常保留状态码和可读消息。

普通 `Error` 一律转成 500。

500 的错误详情只写入服务端日志。

客户端只收到通用的 `Internal Server Error`。

这样做可以避免数据库连接串、SQL 或堆栈泄漏。

`request.id` 来自请求编号中间件。

客户端和服务端日志因此可以按同一个编号关联。

`headersSent` 用于避免已经开始的响应再次写入。

![异常统一交给过滤器处理](../../assets/0315-1-exception-filter.svg)

*图 14-1：控制器、管道和守卫抛出的错误都沿同一出口进入过滤器。*

![异常过滤器把异常转换成统一 HTTP 响应](../../assets/0318-1-error-code.svg)

*图 14-2：状态码和业务码一起构成稳定的错误响应。*

## 注册全局异常过滤器

在 `main.ts` 中注册过滤器。

```ts
import { AllExceptionsFilter } from './common/all-exceptions.filter.js';

app.useGlobalFilters(
  new AllExceptionsFilter(),
);
```

上面的注册代码生效以后，守卫、管道、拦截器、控制器和 Service 抛出的异常都会进入它。

控制器只负责抛出合适的异常。

不需要在每个方法里写 `try/catch`。

如果某个接口需要特殊错误形状，可以在局部再挂一个过滤器。

局部作用域会在下一节解释。

## 验证 404 和 500 两种路径

请求一个不存在的会议室。

```bash
curl -i http://localhost:3000/api/rooms/4a63e12f-6bb2-4be7-b5a1-9b7d8eeb0a2e
```

如果数据库中不存在这个编号，接口返回 404。

响应体包含状态码、消息、错误类型、业务码和请求编号。

再制造一个普通运行时错误。

例如在 Service 里临时读取 `undefined` 的属性。

客户端的响应仍然是统一 JSON 和 500。

服务端日志里才会出现具体堆栈。

如果客户端看到的错误里带有内部堆栈，检查过滤器是否直接返回了 `exception.stack`。

恢复方式是保留统一错误体，只把详细内容写进日志。

## 校验错误怎样进入过滤器

Zod Schema 校验失败时，管道抛出 `BadRequestException`。

异常响应可能包含字段问题列表。

过滤器需要识别 `message` 的字符串和数组形式。

否则客户端只能看到默认的 `Bad Request`。

如果 Schema 错误没有进入过滤器，检查是否使用了 `parse()` 而又没有捕获。

`parse()` 抛出的 ZodError 属于普通异常。

没有转换成 `BadRequestException` 时，过滤器会返回 500。

边界代码应使用 `safeParse()` 或转换错误类型。

## 错误响应的字段约定

统一错误体包含五个字段。

`statusCode` 表示 HTTP 状态码。

`message` 是给调用方看的说明，可以是字符串或字段问题数组。

`error` 是状态码对应的英文名称。

`code` 是稳定的业务错误码。

`requestId` 用于日志关联。

客户端只根据 `statusCode` 和 `code` 做分支。

不要依赖中文 `message` 判断业务类型。

消息可以调整，业务码应保持稳定。

## 异常过滤器不能负责事务回滚

一个常见误解是把回滚写进过滤器。

过滤器只知道异常已经抛出。

它不知道业务处于哪个事务阶段，也不知道哪些数据已经写入。

事务回滚必须放在创建事务的位置。

数据库事务失败时，在事务回调内部回滚。

外部服务调用失败时，在业务 Service 里决定是否重试或补偿。

过滤器只负责把最终错误写回客户端。

## 日志里保留什么

500 错误需要记录请求方法、路径和状态码。

还要记录异常堆栈。

日志不应记录密码、访问令牌和完整请求体。

如果需要在日志里标识请求，使用 `requestId`。

`HttpException` 属于预期业务失败时，可以记录到较低级别。

例如 404 不需要打印完整堆栈。

这能让需要重点排查的 500 更容易找到。

## 常见失败与恢复

请求不存在资源时返回 500，检查 Service 是否直接抛了普通 `Error`。

需要返回 404 时，使用 `NotFoundException`。

如果过滤器运行后响应为空，检查是否调用了 `response.json()`。

如果响应已经被写入，过滤器会因为 `headersSent` 直接返回。

如果所有错误都没有统一格式，检查 `app.useGlobalFilters()` 是否在监听端口前注册。

如果错误里没有请求编号，检查中间件有没有在当前路由上执行。

## 参考拆解：自定义 Exception Filter 的基本流程

下面保留参考教程的完整步骤、代码和截图，用来把概念和实际操作对应起来。

代码里出现的 TypeORM、MySQL、class-validator、Passport、@nestjs/jwt、Swagger 或 Express 写法属于参考项目背景；当前项目按 NestJS 12、NodeAdapter、Zod 4 与官方认证包编写，读到旧写法时只对照思路，不直接照抄进新项目。

Exception Filter 是在 Nest 应用抛异常的时候，捕获它并返回一个对应的响应。

比如路由找不到时返回 404：

![图 15](../../assets/nest-ref/57ba1e7d551b.png)

*图 15：参考教程中与“比如路由找不到时返回 404：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3b9d75dc99fc4121a6679f7530555925~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=598&h=300&s=33718&e=png&b=fdfdfd)。*

服务端报错时返回 500：

![图 16](../../assets/nest-ref/53741c72ba25.png)

*图 16：参考教程中与“服务端报错时返回 500：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/27012d32c72f472186b05bbfa3f6bfe4~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=540&h=296&s=29295&e=png&b=fdfdfd)。*

参数的错误返回 400：

![图 17](../../assets/nest-ref/b18a6a1bdfba.png)

*图 17：参考教程中与“参数的错误返回 400：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/96886fcf1ee7463889c6ec18ae45a099~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=494&h=304&s=32943&e=png&b=fdfdfd)。*

这些都是 Exception Filter 做的事情。

那么，如果我们想自定义异常时返回的响应格式呢？

这种就要自定义 Exception Filter 了。

创建个 nest 项目：

```bash
nest new exception-filter-test
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 18](../../assets/nest-ref/8e5f9ca3e396.png)

*图 18：参考教程中与“创建个 nest 项目：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f859b57160eb4facbedd424e1beeb017~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=970&h=684&s=168165&e=png&b=010101)。*

把它跑起来：

```bash
npm run start:dev
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 19](../../assets/nest-ref/c1bd1431ab40.png)

*图 19：参考教程中与“把它跑起来：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8c48febb788f4c94b8fedb1ff01e0630~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1526&h=334&s=115093&e=png&b=181818)。*

浏览器访问 http://localhost:3000 可以看到 hello world，代表服务跑起来了：

![图 20](../../assets/nest-ref/e48232afacc6.png)

*图 20：参考教程中与“浏览器访问 http://localhost:3000 可以看到 hello…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2d5bd0d07fcb4477814ca97b8fe287ff~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=550&h=170&s=15840&e=png&b=ffffff)。*

然后在 controller 里抛个异常：

![图 21](../../assets/nest-ref/a72aabb86b9d.png)

*图 21：参考教程中与“然后在 controller 里抛个异常：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6513d46aec8c406ba44a1e6593c9288e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=994&h=486&s=112600&e=png&b=202020)。*

```js
throw new HttpException('xxxx', HttpStatus.BAD_REQUEST)
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

这个 HttpStatus 就是一些状态码的常量：

![图 22](../../assets/nest-ref/b7777ece032b.gif)

*图 22：参考教程中与“这个 HttpStatus 就是一些状态码的常量：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4f1c9abeb20640b988eed80ab6f7fb9b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1110&h=524&s=171231&e=gif&f=34&b=222222)。*

这时候刷新页面，返回的就是 400 对应的响应：

![图 23](../../assets/nest-ref/7125b79abb82.png)

*图 23：参考教程中与“这时候刷新页面，返回的就是 400 对应的响应：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f04c970babc949df9c342131f610a21e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=600&h=280&s=25680&e=png&b=fdfdfd)。*

这个响应的格式是内置的 Exception Filter 生成的。

当然，你也可以直接抛具体的异常：

![图 24](../../assets/nest-ref/19166597702f.png)

*图 24：参考教程中与“当然，你也可以直接抛具体的异常：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/813ffdfd373d4d4fbb00ee8408f35c35~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=918&h=248&s=48310&e=png&b=1f1f1f)。*

![图 25](../../assets/nest-ref/3f787b21e998.png)

*图 25：参考教程中与“当然，你也可以直接抛具体的异常：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/00fd127d5c70464290bfcd27a40a9628~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=582&h=314&s=31111&e=png&b=fdfdfd)。*

然后我们自己定义个 exception filter：

```bash
nest g filter hello --flat --no-spec
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

--flat 是不生成 hello 目录，--no-spec 是不生成测试文件。

![图 26](../../assets/nest-ref/84d0869ce980.png)

*图 26：参考教程中与“flat 是不生成 hello 目录，--no-spec 是不生成测试文件。”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9b1e3e7ac8284574b058710e89d9e751~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=670&h=70&s=17647&e=png&b=191919)。*

![图 27](../../assets/nest-ref/00c6ae7fb417.png)

*图 27：参考教程中与“flat 是不生成 hello 目录，--no-spec 是不生成测试文件。”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/13da92ec51ae4f6596fed68444879d00~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1172&h=284&s=62603&e=png&b=1f1f1f)。*

@Catch 指定要捕获的异常，这里指定 BadRequestException。

```ts
import { ArgumentsHost, BadRequestException, Catch, ExceptionFilter } from '@nestjs/common';

@Catch(BadRequestException)
export class HelloFilter implements ExceptionFilter {
  catch(exception: BadRequestException, host: ArgumentsHost) {
    debugger;
  }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

先打个断点。

在 AppModule 里引入：

![图 28](../../assets/nest-ref/1da2885ae37e.png)

*图 28：参考教程中与“在 AppModule 里引入：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d675e362c14d4b5898ba56ac4fc23f6d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=846&h=484&s=93395&e=png&b=1f1f1f)。*

```js
app.useGlobalFilters(new HelloFilter());
```

如果你想局部启用，可以加在 handler 或者 controller 上：

![图 29](../../assets/nest-ref/953f7a9abf7a.png)

*图 29：参考教程中与“如果你想局部启用，可以加在 handler 或者 controller 上：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/991278f81105477baf1fc9426ca38db7~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=504&h=182&s=30353&e=png&b=1f1f1f)。*

![图 30](../../assets/nest-ref/3586acf8a8a5.png)

*图 30：参考教程中与“如果你想局部启用，可以加在 handler 或者 controller 上：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a18e5b669d3845f2b092982b644bea2c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=490&h=150&s=25435&e=png&b=1f1f1f)。*

然后新建个调试配置文件：

![图 31](../../assets/nest-ref/0372bdbeb10e.png)

*图 31：参考教程中与“然后新建个调试配置文件：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d286f2ac98dd4e5e99f57a2ac803eb0e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=640&h=390&s=45127&e=png&b=181818)。*

输入调试配置：

![图 32](../../assets/nest-ref/ac1cebbaea85.png)

*图 32：参考教程中与“输入调试配置：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/de2342ca2649488f86a3085daf20e45a~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=872&h=840&s=116234&e=png&b=1f1f1f)。*

```json
{
    "type": "node",
    "request": "launch",
    "name": "debug nest",
    "runtimeExecutable": "npm",
    "args": [
        "run",
        "start:dev",
    ],
    "skipFiles": [
        "<node_internals>/**"
    ],
    "console": "integratedTerminal",
}
```

这段配置或请求示例说明了当前步骤使用的数据形状和字段含义。

把之前的服务关掉，点击调试启动：

![图 33](../../assets/nest-ref/68f576cf15c3.png)

*图 33：参考教程中与“把之前的服务关掉，点击调试启动：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b3c4753f4795472881a96add2a298858~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1324&h=852&s=176647&e=png&b=1c1c1c)。*

刷新页面，代码会在断点处断住：

![图 34](../../assets/nest-ref/8eb45ce0e182.png)

*图 34：参考教程中与“刷新页面，代码会在断点处断住：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9ba99ed6372c413bbfd4050248dccac2~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1598&h=858&s=238183&e=png&b=1d1d1d)。*

我们只要根据异常信息返回对应的响应就可以了：

![图 35](../../assets/nest-ref/9f9db8b61f52.png)

*图 35：参考教程中与“我们只要根据异常信息返回对应的响应就可以了：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d01b846ffbe8485fad5d1d838eca3525~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1076&h=540&s=129790&e=png&b=202020)。*

```ts
import { ArgumentsHost, BadRequestException, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import { Response } from 'express';

@Catch(BadRequestException)
export class HelloFilter implements ExceptionFilter {
  catch(exception: BadRequestException, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();

    const statusCode = exception.getStatus();

    response.status(statusCode).json({
       code: statusCode,
       message: exception.message,
       error: 'Bad Request',
       xxx: 111
    })
  }
}

```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

这样，抛异常时返回的响应就是自定义的了：

![图 36](../../assets/nest-ref/b76a9f534231.png)

*图 36：参考教程中与“这样，抛异常时返回的响应就是自定义的了：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cf1ce8c1a18945a98ee2e4babae2994a~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=550&h=356&s=32092&e=png&b=fdfdfd)。*

但我们只是 @Catch 了 BadRequestException

如果抛的是其他异常，依然是原来的格式：

![图 37](../../assets/nest-ref/d566ab4241b1.png)

*图 37：参考教程中与“如果抛的是其他异常，依然是原来的格式：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0ae44ad88cb34a4c809a3aa9e35265f3~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=904&h=226&s=47330&e=png&b=1f1f1f)。*

比如我抛一个 BadGatewayException。

![图 38](../../assets/nest-ref/717cb838c3e3.png)

*图 38：参考教程中与“比如我抛一个 BadGatewayException。”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/aa4500ea58224c8a990fde02ecfcaf2f~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=570&h=304&s=30168&e=png&b=fdfdfd)。*

依然是默认格式。

那我们只要 @Catch 指定 HttpException 不就行了？

因为 BadRequestExeption、BadGateWayException 等都是它的子类。

![图 39](../../assets/nest-ref/bcfe920c9503.png)

*图 39：参考教程中与“因为 BadRequestExeption、BadGateWayExcept…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a3e384391b13481ea29e678c14602f21~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=920&h=740&s=150347&e=png&b=1f1f1f)。*

试一下：

![图 40](../../assets/nest-ref/81962f2ca0e5.png)

*图 40：参考教程中与“试一下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/947030e2ced443cd9ed1f4d8555e2f87~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=574&h=344&s=31776&e=png&b=fdfdfd)。*

![图 41](../../assets/nest-ref/36e678a71e55.png)

*图 41：参考教程中与“试一下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2df461a79adc4d61b0bcc172dad6bbcd~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=538&h=344&s=31635&e=png&b=fdfdfd)。*

确实，现在所有的 HttpException 都会被处理了。

但其实这也有个问题。

就是当我们用了 ValidationPipe 的时候。

比如我们加一个路由：

```ts
@Post('aaa')
aaa(@Body() aaaDto: AaaDto ){
    return 'success';
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

然后创建 src/aaa.dto.ts

```ts
export class AaaDto {
    aaa: string;

    bbb: number;
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

安装用到的包：

```bash
npm install --save class-validator class-transformer
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

然后给 AaaDto 添加几个校验规则：

```ts
import { IsEmail, IsNotEmpty, IsNumber } from "class-validator";

export class AaaDto {
    @IsNotEmpty({message: 'aaa 不能为空'})
    @IsEmail({}, {message: 'aaa 不是邮箱格式'})
    aaa: string;

    @IsNumber({}, {message: 'bbb 不是数字'})
    @IsNotEmpty({message: 'bbb 不能为空'})
    bbb: number;
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

在 main.ts 启用 ValidationPipe：

![图 42](../../assets/nest-ref/0646be959887.png)

*图 42：参考教程中与“在 main.ts 启用 ValidationPipe：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/649786f904ea41b1b2cdd4d43492bae6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=866&h=608&s=122015&e=png&b=1f1f1f)。*

```js
app.useGlobalPipes(new ValidationPipe());
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

在 postman 里测试下：

![图 43](../../assets/nest-ref/97e1c6db8352.png)

*图 43：参考教程中与“在 postman 里测试下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/298928b550af4817bb070d12c37f8b70~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=914&h=818&s=82850&e=png&b=fcfcfc)。*

可以看到，提示的错误也不对了。

因为我们自定义的 exception filter 会拦截所有 HttpException，但是没有对这种情况做支持。

![图 44](../../assets/nest-ref/01c4eac93216.png)

*图 44：参考教程中与“因为我们自定义的 exception filter 会拦截所有 HttpEx…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5df5b55aa61b4499a6cf23718bd13d4b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=872&h=620&s=123385&e=png&b=1f1f1f)。*

先不加这个 filter。

这时候响应是这样的：

![图 45](../../assets/nest-ref/0f53026a6f25.png)

*图 45：参考教程中与“这时候响应是这样的：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3eec351b99ec4674846958c92693fe47~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=880&h=894&s=90951&e=png&b=fcfcfc)。*

我们对这种情况做下支持：

![图 46](../../assets/nest-ref/698454548c85.png)

*图 46：参考教程中与“我们对这种情况做下支持：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c26c24ed49b64c908fdbb398519592b9~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=886&h=590&s=121580&e=png&b=1f1f1f)。*

启用自定义的 filter，然后打个断点：

![图 47](../../assets/nest-ref/db1d1f3fa578.png)

*图 47：参考教程中与“启用自定义的 filter，然后打个断点：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/052703cecab44c65835f5d0ffb6d3f4a~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1036&h=594&s=122550&e=png&b=1f1f1f)。*

再次访问会在断点处断住：

![图 48](../../assets/nest-ref/6a02dbae09bf.png)

*图 48：参考教程中与“再次访问会在断点处断住：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/95c13555449345f2b59b1dd88bbea4e6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1036&h=598&s=151151&e=png&b=202020)。*

可以看到 ValidationPipe 的 response 格式是这样的。

所以我们可以这样改：

![图 49](../../assets/nest-ref/3094b6645d0b.png)

*图 49：参考教程中与“所以我们可以这样改：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/48446a774ec84fa58563fea546afe6a1~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1310&h=738&s=172236&e=png&b=1f1f1f)。*

```ts
import { ArgumentsHost, BadRequestException, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import { Response } from 'express';

@Catch(HttpException)
export class HelloFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();

    const statusCode = exception.getStatus();

    const res = exception.getResponse() as { message: string[] };

    response.status(statusCode).json({
       code: statusCode,
       message: res?.message?.join ? res?.message?.join(',') : exception.message,
       error: 'Bad Request',
       xxx: 111
    })
  }
}
```

如果 response.message 是个数组，就返回 join 的结果，否则还是返回 exception.message

再试下：

![图 50](../../assets/nest-ref/77c1c11bb8b6.png)

*图 50：参考教程中与“再试下：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0d4b65e69c6f4ec38777e76d70c36ccc~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=950&h=806&s=87413&e=png&b=fcfcfc)。*

![图 51](../../assets/nest-ref/c4c0fc4d7347.png)

*图 51：参考教程中与“再试下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fcbb65dfb38d4a3bae2a06d2abca9fc2~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=554&h=326&s=31640&e=png&b=fdfdfd)。*

现在，ValidationPipe 的错误和其他的错误就都返回了正确的格式。

那如果我想在 Filter 里注入 AppService 呢？

这就需要改一下注册方式：

![图 52](../../assets/nest-ref/7e6239470fc1.png)

*图 52：参考教程中与“这就需要改一下注册方式：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/579bb3c079f94392a19e817f937b88b4~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=896&h=600&s=123262&e=png&b=1f1f1f)。*

## 本章小结

你现在能让 Service 只抛出异常，由全局过滤器生成统一错误响应。

400、401、403、404 和 409 分别表示不同的业务失败。

未知异常统一隐藏为 500，详细内容进入服务端日志。

下一节处理多个过滤器同时存在时的优先级，以及业务错误码。

## 参考链接

- [NestJS Exception filters](https://docs.nestjs.com/exception-filters)
- [NestJS Built-in HTTP exceptions](https://docs.nestjs.com/exception-filters#built-in-http-exceptions)
