# 第 45 章 外部 HTTP 调用：HttpClientModule 与第三方接口封装

会议室系统不只读写自己的数据库。

通知学生、同步企业组织架构、查询楼宇开放时间、发送短信，都需要从 NestJS 服务端访问另一个 HTTP 服务。

这些调用有共同需求：固定上游地址、附加认证头、编码路径和查询参数、设置超时、重试幂等请求、取消慢请求、识别错误类型，并把结果映射成自己的领域对象。

把 `fetch` 散落在每个 Service 里，会让每个调用点重复处理这些细节。NestJS 12 提供 `@nestjs/http-client`，把这些能力做成可注入的客户端。

![外部 HTTP 调用边界](../../assets/45-http-client-flow.png)

*图 45-1：业务 Service 只调用集成层；上游地址、认证头、超时和错误转换集中在 HttpClientModule（本教程自绘）。*

## 从 fetch 到 HttpClient，多了什么

Node.js 自带的 `fetch` 能发请求，也返回标准 `Response`。

它不负责组合应用级 base URL，不会自动给每个请求加默认头，也没有内置的重试策略和统一错误模型。

`@nestjs/http-client` 提供这些能力，但不会替代你对业务返回值的校验。

`get<T>()` 的泛型 `T` 只是 TypeScript 类型提示，不会在运行时验证上游 JSON。

上游返回值仍然可能缺字段、类型变化或携带多余内容，所以集成层要转换并检查它。

它和 `@nestjs/axios` 的关系也需要区分：`@nestjs/http-client` 是 NestJS 12 文档中的新 HTTP 客户端；旧项目常见的 `HttpService` 来自 `@nestjs/axios`。这套教程的新代码使用前者。

## 安装与最小可运行例子

在会议室项目根目录安装：

```bash
pnpm add @nestjs/http-client
```

在需要调用外部服务的功能模块中注册：

```ts
// src/integrations/org-directory/org-directory.module.ts
import { Module } from '@nestjs/common';
import { HttpClientModule } from '@nestjs/http-client';
import { OrgDirectoryService } from './org-directory.service.js';

@Module({
  imports: [
    HttpClientModule.register({
      baseUrl: 'https://directory.example.com/v1',
      timeout: '5s',
      headers: { 'x-service-name': 'meeting-api' },
    }),
  ],
  providers: [OrgDirectoryService],
})
export class OrgDirectoryModule {}
```

`baseUrl` 是相对路径的固定前缀。请求 `/rooms/room-1` 时，实际地址是 `https://directory.example.com/v1/rooms/room-1`；客户端会保留 `/v1`，不要把路径手工拼成字符串。

`timeout` 控制一次尝试最多等待多久，可以写毫秒数，也可以写 `'500ms'`、`'5s'` 这样的时长字符串。`0` 表示不额外设置超时。

`headers` 是这个客户端每次请求默认携带的请求头。认证头可以在这里统一设置，但不要把密钥写进源码。

Service 注入默认客户端：

```ts
// src/integrations/org-directory/org-directory.service.ts
import { Injectable } from '@nestjs/common';
import { HttpClient } from '@nestjs/http-client';

export type OrgRoom = {
  id: string;
  name: string;
  floor: number;
  active: boolean;
};

@Injectable()
export class OrgDirectoryService {
  constructor(private readonly http: HttpClient) {}

  async findRoom(roomId: string): Promise<OrgRoom> {
    const { data } = await this.http.get<OrgRoom>('/rooms/:roomId', {
      params: { roomId },
    });

    if (!data || typeof data.id !== 'string' || typeof data.name !== 'string') {
      throw new Error('组织目录返回了无法识别的数据');
    }

    return data;
  }
}
```

这里的 `/rooms/:roomId` 是路径模板，`params` 会把 `roomId` URI 编码后填入路径段。它和查询字符串参数 `query` 是两个不同选项。

如果想确认请求是否成功，先看 `await` 是否抛错，再看返回的 `HttpResponse` 中 `status`、`headers` 和 `data`。不要把“请求没有抛错”误认为“业务数据已经可信”。

## 路径参数、查询参数和请求体

四个名字很容易混淆，直接看它们的职责：

| 选项 | 写到哪里 | 例子 |
| --- | --- | --- |
| `params` | 填进 URL 的 `:name` 路径段 | `/orgs/:org/rooms/:roomId` |
| `query` | 拼成查询字符串 | `?floor=3&status=active` |
| `json` | 用 JSON 序列化请求体 | 创建或更新资源 |
| `body` | 原样交给 `fetch` | 二进制、表单、流或自定义文本 |

调用带路径参数的 GET 接口：

```ts
const { data } = await this.http.get<OrgRoom[]>('/orgs/:org/rooms', {
  params: { org: 'xm-campus' },
  query: { floor: 3, status: 'active', tag: ['meeting', 'video'] },
});
```

上游收到的路径会保留编码后的值，查询里的数组会重复键名：`tag=meeting&tag=video`。`null` 和 `undefined` 查询值会被跳过。

发送 JSON 请求体用 `json`：

```ts
const { data } = await this.http.post<OrgRoom>('/orgs/:org/rooms', {
  params: { org: 'xm-campus' },
  json: { name: 'A302', floor: 3, capacity: 12 },
});
```

`json` 会自动设置 `content-type: application/json`。请求体如果是 `FormData`、`Buffer` 或 Node.js 流，改用 `body`；同一个请求不要同时传 `json` 和 `body`。

路径参数缺少必需值、包含额外键，或者值是空字符串、`.`、`..` 时，客户端会在发送前抛出 `TypeError`。这是为了防止用户输入改变实际请求的路径。不要把 `params` 当成查询参数，也不要把外部 URL 直接拼在业务字符串里。

## 配置来自环境变量

上游地址、认证令牌和超时通常来自配置模块。使用 `registerAsync()`：

```ts
// src/integrations/org-directory/org-directory.module.ts
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { HttpClientModule, type Duration } from '@nestjs/http-client';
import { OrgDirectoryService } from './org-directory.service.js';

@Module({
  imports: [
    ConfigModule,
    HttpClientModule.registerAsync({
      name: 'org-directory',
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        baseUrl: config.getOrThrow<string>('ORG_DIRECTORY_URL'),
        headers: {
          authorization: `Bearer ${config.getOrThrow<string>('ORG_DIRECTORY_TOKEN')}`,
        },
        timeout: config.get<Duration>('ORG_DIRECTORY_TIMEOUT', '5s'),
      }),
    }),
  ],
  providers: [OrgDirectoryService],
})
export class OrgDirectoryModule {}
```

配置缺失会让应用启动失败，这比上线后第一次请求才暴露更好。生产环境的令牌放在密钥管理或部署平台环境变量里，不能提交到仓库。

命名客户端通过 `@InjectHttpClient('org-directory')` 注入：

```ts
constructor(
  @InjectHttpClient('org-directory')
  private readonly http: HttpClient,
) {}
```

默认客户端直接注入 `HttpClient`。在同一个模块注册多个上游时，为每个客户端设置不同 `name`，避免一个认证头被发送给错误的站点。

全局默认值放在根模块的 `HttpClientModule.forRoot()`，例如统一 `user-agent`、基础超时和日志拦截器。`forRoot()` 不注册具体客户端，也不接受 `baseUrl`；各客户端自己的配置会覆盖全局默认值，只有 headers 会合并。

## 超时、重试和取消

`fetch` 本身没有应用级超时，网络异常时可能等很久。给客户端设置 `timeout`：

```ts
HttpClientModule.register({
  baseUrl: 'https://directory.example.com/v1',
  timeout: '2s',
});
```

这个超时针对每一次尝试。

有重试时，一个调用最长可能花掉“尝试次数 × 单次超时 + 退避等待”的时间。只设置单次超时，不等于整个请求有固定总时限。

![单次超时与总时限](../../assets/45-http-client-retry.png)

*图 45-2：单次 timeout 约束每次尝试；整个调用的截止时间由 AbortSignal 控制（本教程自绘）。*

如果业务要求三秒内必须答复，传入一个总截止信号：

```ts
const { data } = await this.http.get<OrgRoom>('/rooms/:roomId', {
  params: { roomId },
  signal: AbortSignal.timeout(3_000),
});
```

`AbortSignal` 可以与取消按钮连接；取消后请求不会再重试。总时限到期抛出的是 `DOMException` 的 `TimeoutError`，和单次尝试的 `HttpTimeoutError` 不是同一个类，异常处理要分别覆盖。

重试默认开启，而且只对幂等方法自动重试：`GET`、`HEAD`、`OPTIONS`、`PUT`、`DELETE`。它会重试连接错误、单次超时以及 `408`、`429`、`500`、`502`、`503`、`504` 等暂时性响应。

`POST` 默认不重试，因为重复创建通知、重复发送短信可能产生两次副作用。上游明确支持幂等键时，才对单次请求显式开启：

```ts
const { data } = await this.http.post<NotificationResult>('/notifications', {
  json: { bookingId, recipientId },
  headers: { 'idempotency-key': `booking-${bookingId}-notice` },
  retry: { attempts: 3, methods: ['POST'] },
});
```

幂等键必须对同一次业务重试保持不变。若每次重试生成新键，上游会把它当成多个新请求。

重试会沿调用链放大：如果每一层服务都重试三次，最坏情况会变成九次调用。只在真正依赖外部故障的那一层重试；调用自己内部服务的客户端通常直接 `retry: false`。

## 错误类型与统一转换

请求失败时，最常见的错误有四类：

- `HttpResponseError`：上游返回非 2xx，能看到 `status`、`statusText`、`headers` 和 `body`。
- `HttpTimeoutError`：单次尝试超时，带 `timeoutMs`。
- `HttpNetworkError`：DNS、连接中断、TLS 或 redirect 被拒绝。
- `HttpParseError`：响应声称是 JSON，但正文无法解析。

这些错误都继承 `HttpClientError`。它们从 Controller 直接冒出去，Nest 会当成未知错误返回 500；但对外表示“上游不可用”，通常应返回 `502 Bad Gateway` 或 `504 Gateway Timeout`。

使用官方 `toHttpException()` 做转换：

```ts
import { Injectable, NotFoundException } from '@nestjs/common';
import {
  HttpClient,
  HttpResponseError,
  toHttpException,
} from '@nestjs/http-client';

@Injectable()
export class OrgDirectoryService {
  constructor(private readonly http: HttpClient) {}

  async findRoom(roomId: string): Promise<OrgRoom> {
    try {
      const { data } = await this.http.get<OrgRoom>('/rooms/:roomId', {
        params: { roomId },
      });
      return data;
    } catch (error) {
      if (error instanceof HttpResponseError && error.status === 404) {
        throw new NotFoundException(`会议室 ${roomId} 不在组织目录中`);
      }
      throw toHttpException(error);
    }
  }
}
```

`toHttpException()` 会把超时映射为 504，把网络错误和解析错误映射为 502。它默认不会把上游响应体原样转发，因为里面可能包含内部地址或堆栈。确实需要把 422 等字段错误交给前端时，可以显式指定 `forward`。

也可以注册一个全局过滤器统一处理：

```ts
import { ArgumentsHost, Catch } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { HttpClientError, toHttpException } from '@nestjs/http-client';

@Catch(HttpClientError)
export class HttpClientErrorFilter extends BaseExceptionFilter {
  catch(error: HttpClientError, host: ArgumentsHost) {
    super.catch(toHttpException(error), host);
  }
}
```

异常处理的目标不是把上游错误伪装成本地 404，而是让调用方知道自己缺少了什么能力：上游超时，就明确告诉客户端这是网关问题；上游返回 404，则按业务决定是否转换为“会议室不存在”。

## 拦截器：认证、日志和请求上下文

拦截器包在一次请求的外面。它在每次尝试时都会执行，所以适合处理动态令牌、请求标识和脱敏日志。

最简单的函数拦截器：

```ts
import type { HttpClientInterceptorFn } from '@nestjs/http-client';

export function meetingRequestIdInterceptor(
  makeRequestId: () => string,
): HttpClientInterceptorFn {
  return (request, next) => {
    const requestId = makeRequestId();
    request.headers.set('x-request-id', requestId);
    return next(request);
  };
}
```

在客户端配置中传入：

```ts
HttpClientModule.register({
  baseUrl: 'https://directory.example.com/v1',
  interceptors: [meetingRequestIdInterceptor(() => crypto.randomUUID())],
});
```

`HttpRequest` 里有 `method`、`url`、`headers`、`body`、`signal`、`attempt` 和 `context`。拦截器可以看到失败响应，因此还能统一记录上游状态码。但日志不能打印完整 URL 的查询值、认证头或响应体，里面可能有个人信息。

`forRoot()` 的全局拦截器先执行，客户端自己的拦截器后执行；每次重试都会重新执行，所以不要把“只应执行一次”的副作用放进拦截器。

## 流式响应与下载

读取大文件时，`responseType: 'stream'` 返回 Node.js `Readable`：

```ts
const response = await this.http.get<Readable>('/records/export', {
  responseType: 'stream',
});

response.data.pipe(res);
```

`stream` 模式会在响应头到达后停止计算读取超时，但取消信号仍然可以终止整个下载。不要手动把上游的 `content-length` 复制到自己的响应里：上游可能使用 gzip 或 brotli，Node.js 读取的是解压后的流，长度会不一致。

需要读取 Web `Response` 时用 `responseType: 'response'`。这与后面文件下载章的 `StreamableFile` 是两个层次：HttpClient 负责读取上游，Nest 的流式下载负责向浏览器返回文件。

## 多个上游、重试与会议室项目中的边界

会议室项目里，把外部调用放在独立集成模块：

```text
src/
  integrations/
    org-directory/
      org-directory.module.ts
      org-directory.service.ts
    notification/
      notification.module.ts
      notification.service.ts
```

`BookingsService` 依赖的是 `OrgDirectoryService.findRoom()` 和 `NotificationService.sendBookingConfirmed()` 这样的领域方法，不是散落的 `http.get()`。

这样写有三点好处：

1. 上游 URL 和认证信息只在一个模块配置。
2. 第三方字段到业务对象的转换集中进行，后续接口变化只改集成层。
3. 超时、重试、熔断和降级策略可以按依赖分别设置。

外部服务不可用不能无条件拖垮本地预订流程。创建预订成功后，通知短信可以失败并进入重试队列；但“验证会议室是否存在”失败时，可能需要明确拒绝本次创建并返回 502。是否允许降级，是业务决定，不是 HTTP 客户端库能替你猜出来的。

最后不要跨层泄漏第三方错误体。把 `HttpResponseError` 转换成自己的错误码，把上游的内部标识和堆栈留在服务端日志里。

## 常用配置参数速查

客户端级参数：

| 参数 | 作用 | 常见取值 |
| --- | --- | --- |
| `baseUrl` | 为相对 URL 提供固定前缀 | `https://api.example.com/v1` |
| `headers` | 每次请求默认发送的头 | 认证令牌、请求标识 |
| `timeout` | 单次尝试的读取时限 | `'500ms'`、`'5s'`、`5000` |
| `retry` | 重试次数和条件 | `false`、`3` 或对象 |
| `interceptors` | 包裹每次尝试的拦截器 | 日志、追踪、令牌 |
| `name` | 给模块注册的客户端命名 | `'org-directory'` |
| `isGlobal` | 注册到全局作用域 | 谨慎使用，默认 `false` |

单次请求参数：

| 参数 | 改变什么 | 什么时候用 |
| --- | --- | --- |
| `params` | 替换 `/rooms/:roomId` 的路径段 | 一定要编码资源 ID |
| `query` | 添加查询字符串 | 分页、筛选、排序 |
| `json` | JSON 序列化请求体 | JSON API 的 POST/PUT/PATCH |
| `body` | 原样传递请求体 | 表单、流、二进制 |
| `headers` | 覆盖默认请求头 | 请求级幂等键 |
| `timeout` | 覆盖本次尝试超时 | 某个慢接口单独放宽 |
| `signal` | 取消请求或限制总时限 | 超时预算、用户取消 |
| `retry` | 覆盖本次请求重试 | 只有幂等写入才打开 POST 重试 |
| `responseType` | 决定 `data` 的形态 | `'auto'`、`'text'`、`'stream'` |

重试对象的常用字段：

| 字段 | 作用 |
| --- | --- |
| `attempts` | 总尝试次数，包括第一次 |
| `backoff` | 指数退避的延迟、倍率、上限和抖动方式 |
| `retryIf` | 对可重试错误进一步筛选 |
| `methods` | 允许重试的 HTTP 方法；替换默认列表 |
| `statusCodes` | 允许重试的状态码；替换默认列表 |

不要忽略这些字段之间的“替换”语义。例如把 `methods` 配成 `['POST']`，不会同时保留 `GET`；如果还需要 GET 重试，应写全列表或在更窄的请求层单独覆盖。

## 一次完整的会议室集成

下面的流程把查询会议室、发送通知和错误处理串起来：

```ts
// src/bookings/booking-notifier.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { OrgDirectoryService } from '../integrations/org-directory/org-directory.service.js';
import { NotificationService } from '../integrations/notification/notification.service.js';

@Injectable()
export class BookingNotifierService {
  constructor(
    private readonly orgDirectory: OrgDirectoryService,
    private readonly notifications: NotificationService,
  ) {}

  async notify(booking: {
    id: string;
    roomId: string;
    recipientId: string;
  }): Promise<void> {
    const room = await this.orgDirectory.findRoom(booking.roomId);

    if (!room.active) {
      throw new NotFoundException(`会议室 ${booking.roomId} 已停用`);
    }

    await this.notifications.sendBookingConfirmed({
      bookingId: booking.id,
      recipientId: booking.recipientId,
      roomName: room.name,
    });
  }
}
```

对应通知客户端的请求层：

```ts
// src/integrations/notification/notification.service.ts
import { Injectable } from '@nestjs/common';
import { HttpClient, toHttpException } from '@nestjs/http-client';

@Injectable()
export class NotificationService {
  constructor(private readonly http: HttpClient) {}

  async sendBookingConfirmed(input: {
    bookingId: string;
    recipientId: string;
    roomName: string;
  }): Promise<void> {
    try {
      await this.http.post('/messages/booking-confirmed', {
        json: input,
        headers: {
          'idempotency-key': `booking-confirmed-${input.bookingId}`,
        },
        retry: { attempts: 3, methods: ['POST'] },
        timeout: '2s',
      });
    } catch (error) {
      throw toHttpException(error);
    }
  }
}
```

失败时先看什么：

- 请求根本没发出去，先检查 `baseUrl`、`params` 是否漏字段，以及 URL 是否属于允许的同源范围。
- 连接失败或 TLS 失败，检查 DNS、网络出口、证书和上游端口。
- 上游返回 4xx，先判断是本地请求参数错，还是上游资源不存在；不要盲目重试。
- 上游返回 5xx 或 429，确认请求是否幂等，再决定重试和告警。
- 客户端约两秒后抛超时，检查单次 `timeout`、重试次数和总 `AbortSignal` 是否叠加。

如果 HTTP 请求已经超时，就不会得到确定结果：上游可能已经写入数据，只是响应没有回来。因此有副作用的 POST 必须配合幂等键，而不是把“超时”当成“肯定没执行”。

## 异步注册与命名客户端的边界

`registerAsync()` 的工厂函数可以注入 `ConfigService`，但不能在工厂返回值里改变 `name`、`isGlobal`、`imports` 和拦截器类；这些字段必须和 `useFactory` 放在同一层，因为 Nest 在调用工厂前就需要它们来构建模块。

如果需要多个客户端共享一个配置文件，可以把配置做成 provider，再用 `useExisting` 复用它。不要让每个模块各建一个 `HttpClientModule.register()` 再重复配置相同的认证令牌。

客户端实例和连接由底层 Node.js `fetch` 管理。NestJS 生命周期结束时不要求业务 Service 手动关闭 `HttpClient`；但如果你通过 `responseType: 'stream'` 读取了流，就必须在结束或取消时销毁该流，否则底层连接会被占用。

## 本章小结

`@nestjs/http-client` 通过 `HttpClientModule.register()` 或 `registerAsync()` 注册可注入客户端，用 `baseUrl`、`headers`、`timeout`、`retry` 和拦截器集中管理外部调用。

请求选项里，`params` 填路径参数，`query` 拼查询字符串，`json` 发送 JSON 请求体，`body` 发送原始请求体。

超时按每次尝试计算；整个调用的总时限要用 `AbortSignal`。重试只应开启在幂等操作上，并限制在合适的调用层。

错误要转换为 502、504 或明确的业务错误。上游返回值必须校验后再进入业务逻辑，外部调用应封装在集成模块中。

## 参考链接

- [NestJS 官方文档：HTTP client](https://docs.nestjs.com/application/http-client)
- [Node.js 官方文档：fetch](https://nodejs.org/api/globals.html#fetch)
- [MDN：AbortSignal](https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal)
- [@nestjs/http-client 的 npm 页面](https://www.npmjs.com/package/@nestjs/http-client)

---

← [第 44 章 综合走查：会议室 API 一条请求的完整路径](../../01-NestJS核心基础/07-综合走查/44-综合走查会议室API一条请求的完整路径.md) · [返回教程目录](../../README.md) · [第 46 章 SSE 服务端推送](46-SSE服务端推送.md) →
