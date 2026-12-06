# 21.05 错误监控与 APM 接入

先制造一次 500：

```bash
curl -s -o /dev/null -w '%{http_code}\n' \
  http://localhost:3000/api/bookings/not-a-uuid
```

【预期输出】`500`。日志里随即出现一条堆栈，`requestId` 是 `01JQ8Z3K6S`。十分钟后再看，同样的堆栈出现了 5,000 次，但它们是 5,000 条独立的文本：没人知道这是同一个 bug，也没人知道它从哪个版本开始、影响多少用户、该找谁。

日志负责「记录」，错误监控负责「归类」。它把相同堆栈合并成一个 issue，记上首次出现、最后出现、影响次数、发布版本、负责人，并在数量突增时告警。APM 则把错误放回请求链路里：这个错误发生在哪个接口、哪次数据库查询之后、耗时多少。

三个东西的分工：

| 能力 | 回答的问题 | 典型实现 |
| --- | --- | --- |
| 日志 | 这一次报了什么 | pino + Loki |
| 错误监控 | 这是不是同一个 bug、影响多大 | Sentry、GlitchTip、Bugsnag |
| APM | 错误发生在链路哪一段、性能如何 | Datadog、New Relic、SkyWalking |

错误监控自己也要有指标，否则你不知道它有没有用。最常用的四个：**crash-free users**（没有遇到错误的用户比例）、**issue 首次出现到被认领的时间**、**从修复到 release 生效的时间**、**重复打开率**（修完又复发的 issue 比例）。前两个看响应速度，后两个看修复质量。只统计「有多少条错误」没有意义，错误多不等于体验差，错误少也不等于没问题。

这四个指标按周看，不要按天看。按天看会被发布日和周末的流量波动带偏，按周看才能看出趋势。连续两周变差，再回头查具体 issue。

很多产品把三者做在一起，但概念上别混：错误监控的核心是「分组和归因」，APM 的核心是「链路和性能」。用医院打比方，日志是病历原文，错误监控是分诊台，APM 是这次就诊从挂号、检查到取药的完整路径。分诊台不治病，但它决定「这 5,000 个病人是不是同一种病、要不要叫专科医生」。类比的边界也在这里：医院的分诊靠人判断，错误监控靠指纹算法，算法会把「看起来像」的合并，也会把「其实不同」的拆开。

## 先定一个不绑厂商的接口

最容易被厂商 SDK 绑死的，是把 `Sentry.captureException()` 直接写进业务代码。换一家，几十个文件都要改。先定义一个端口，业务只依赖接口：

```ts
// src/common/errors/error-reporter.ts
export interface ErrorReportContext {
  requestId?: string;
  route?: string;
  userId?: string;
  release?: string;
}

export interface ErrorReporter {
  capture(error: unknown, context: ErrorReportContext): void;
}
```

这个接口只有两个概念：错误对象和上下文。上下文里不要塞整个 `req`，只放能定位问题的字段；否则换实现时，每个厂商都要重新理解一遍你的请求对象。

### 全局过滤器负责「什么时候报」

不是所有异常都值得上报。用户输入错了、没登录、没权限，这些是 4xx，是正常的业务结果；只有 5xx 和未捕获异常才需要进错误监控。把 4xx 也报上去，issue 列表很快就被噪声淹没。

```ts
// src/common/filters/all-exceptions.filter.ts
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Inject,
} from '@nestjs/common';
import type { NodeResponse } from '@nestjs/platform-node';
import { ErrorReporter } from '../errors/error-reporter.js';
import type { RequestWithId } from '../types/request-with-id.js';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(
    @Inject(ErrorReporter) private readonly reporter: ErrorReporter,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<RequestWithId & { user?: { id: string } }>();
    const res = ctx.getResponse<NodeResponse>();
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    if (status >= 500) {
      this.reporter.capture(exception, {
        requestId: req.id,
        route: (req.url ?? '/').split('?')[0],
        userId: req.user?.id,
      });
    }

    res.status(status).json({
      statusCode: status,
      message: status >= 500 ? 'Internal server error' : 'Request failed',
      requestId: req.id,
    });
  }
}
```

这里有一个安全细节：5xx 不要把原始错误消息返回给客户端。堆栈、SQL、内部主机名都可能泄露，客户端只需要一个 `requestId`，拿着它去日志里查。

过滤器的顺序也要注意。`@Catch()` 是全局兜底，应该排在所有业务过滤器之后；如果业务过滤器已经把异常转成了 200，兜底过滤器就看不到它。错误监控最怕「异常被吞了」，而不是「异常太多」。

### 默认实现：把错误挂到 trace 上

即使不接任何商业 APM，也应该让错误出现在追踪里。这样你至少能从 trace 直接看到异常堆栈。

```ts
// src/common/errors/otel-error-reporter.ts
import { Injectable } from '@nestjs/common';
import { context, trace, SpanStatusCode } from '@opentelemetry/api';
import { ErrorReporter, ErrorReportContext } from './error-reporter.js';

@Injectable()
export class OtelErrorReporter implements ErrorReporter {
  private readonly tracer = trace.getTracer('meeting-booking-api');

  capture(error: unknown, ctx: ErrorReportContext): void {
    const current = trace.getSpan(context.active());
    const span =
      current ??
      this.tracer.startSpan('error.capture', {
        attributes: {
          'request.id': ctx.requestId,
          'http.route': ctx.route,
          'enduser.id': ctx.userId,
          'service.version': ctx.release,
        },
      });

    span.recordException(error as Error);
    span.setStatus({
      code: SpanStatusCode.ERROR,
      message: error instanceof Error ? error.message : 'unknown error',
    });

    if (current === undefined) span.end();
  }
}
```

`recordException` 会写入异常类型、消息和堆栈；`setStatus(ERROR)` 让这次 trace 在列表里标红。两者都要，只写一个，后端展示会缺一半。`current === undefined` 时手动结束，是为了避免没有活跃 span 时泄漏一个永远不会导出的对象。

### 接商业 APM：优先走 OTLP

如果 APM 支持 OTLP，最省事：应用一行代码不改，只换环境变量。

```bash
export OTEL_EXPORTER_OTLP_ENDPOINT="https://otlp.your-apm.example.com:4318"
export OTEL_EXPORTER_OTLP_HEADERS="api-key=${APM_API_KEY}"
export OTEL_SERVICE_NAME="meeting-booking-api"
export OTEL_RESOURCE_ATTRIBUTES="deployment.environment.name=production,service.version=1.4.2"
```

不同厂商的 header 名字不一样，有的叫 `api-key`，有的叫 `dd-api-key`，以对方接入文档为准。`service.version` 很关键：没有它，你无法判断错误是不是这次发布引入的。

如果厂商只提供自己的 SDK（比如 Sentry），就写一个 adapter 实现 `ErrorReporter`，在里面调用它的 `captureException`。注意不要同时初始化两套追踪：Sentry 的 Nest SDK 自己也做 HTTP/数据库埋点，和 OTel 一起开会出现重复 span。二选一，或者确认官方文档明确说明了两者如何共存。

![图 21.05-1 错误从请求走进 issue](../../assets/2105-1-error-flow.svg)

> **图 21.05-1** 全局过滤器只上报 5xx，Reporter 把异常挂到 trace，错误平台按指纹分组。4xx 和参数校验不进错误平台。

## 指纹：同一个 bug 怎么合并

错误监控把「同一个 bug」合并，靠的是指纹。默认指纹通常由异常类型 + 堆栈顶层帧 + 路由组成。你要额外补两个维度：

1. **release**：`service.version` 或 git sha。没有它，修完发布后仍然会看到旧错误，无法确认是否真的修好；
2. **environment**：production / staging 分开。测试环境的噪声不该影响生产告警；
3. **route**：同一个异常在 `/api/bookings` 和 `/api/rooms` 里，往往不是同一个问题。

不要把用户 id 放进指纹，否则一个用户一个 issue，分组失效。用户 id 放标签，用来查影响面。也不要把时间、随机数、请求体拼进指纹，否则每次都是新 issue。

举个例子：`TypeError: Cannot read properties of undefined (reading 'roomId')` 在 `/api/bookings` 和 `/api/bookings/:id/cancel` 都出现。默认指纹会把它们合并成一个 issue，但一个是创建时没传房间号，一个是取消时订单缺字段，根因完全不同。做法是在异常消息或指纹里带上业务动作，让两个 issue 分开；合并容易，拆开难。

指纹的边界要说清楚：它只能保证「看起来一样」，不能保证「根因一样」。同一个 `TypeError` 可能来自两个不同的空值，合并后反而掩盖问题。遇到这种情况，用 `fingerprint` 字段手动拆开，或者在异常消息里带上业务动作，比如 `booking.create` 和 `booking.cancel`。

## 降噪：4xx、重复、限流

错误监控最大的成本不是存储，是注意力。上线第一周，你会发现 80% 的 issue 是这三类：

- **4xx 被当成错误**：参数校验、未登录、限流，都是正常结果；
- **同一个错误重复上报**：过滤器报一次，拦截器又报一次；
- **同一个错误短时间刷屏**：下游挂了，一分钟 10 万条。

第一类靠 `status >= 500` 过滤；第二类靠「只在一个地方 capture」；第三类靠客户端限流或服务端采样。错误事件的采样要按「每个 issue 每分钟最多 N 条」做，而不是按请求比例，否则低频但致命的错误会被采没。

一个简单的内存限流就够用：

```ts
// src/common/errors/rate-limited-reporter.ts
@Injectable()
export class RateLimitedReporter implements ErrorReporter {
  private readonly buckets = new Map<string, number>();

  constructor(private readonly inner: ErrorReporter) {}

  capture(error: unknown, ctx: ErrorReportContext): void {
    const key = `${ctx.route ?? 'unknown'}:${(error as Error)?.name ?? 'Error'}`;
    const now = Date.now();
    const last = this.buckets.get(key) ?? 0;
    if (now - last < 60_000) return;
    this.buckets.set(key, now);
    this.inner.capture(error, ctx);
  }
}
```

限流键用「路由 + 异常类型」，不要用错误消息，消息里可能带 id。多副本时每个实例各限各的，总量仍然是副本数倍；要精确到全局，得用 Redis 计数。

### source map 与发布版本

生产代码是编译后的 `dist/*.js`，堆栈指向压缩后的行号。构建时生成 source map，并上传到错误平台；上传时带上 `release`，平台才能把堆栈还原成源码。

```bash
pnpm build
pnpm sentry-cli sourcemaps upload \
  --release "$GIT_SHA" \
  --url-prefix '~/dist' \
  ./dist
```

命令里的 `sentry-cli` 只是例子，换成你用的平台对应的 CLI。关键是三件事：构建产物和 source map 同源、release 和运行时一致、上传失败要让 CI 失败。source map 上传成功但 release 写错，等于没传。

还有一条容易被忽略：source map 不要对公网暴露。它包含完整源码和注释，放在 `dist` 里一起发布，等于把后端代码送人。正确做法是构建时生成、上传后删除，或者只让错误平台通过鉴权访问。CI 里加一步 `rm -rf dist/**/*.map`，比事后补救便宜。

### 隐私与合规

错误上下文里最容易出事的三类内容：身份凭证、个人隐私、支付信息。Authorization、Cookie、密码、身份证、手机号、银行卡、支付签名，默认都不能上报。确需排查时，用脱敏后的片段，比如手机号只留后四位。

用户输入不要拼进错误消息。用户把换行、引号写进昵称，可能伪造出一条假 issue，诱导值班人点恶意链接。错误平台展示的是富文本，XSS 风险比日志更高。

## 接入顺序：先有 trace，再有 issue

不要第一天就接三个平台。合理的顺序是：先把 OTel 的 trace 跑通，确认一次 500 能看到完整的 span 树；再接错误监控，把 issue 关联到 trace；最后才接商业 APM 的性能分析。顺序反了，你会在三个界面之间来回跳，却不知道哪个数据是真的。

每接一个平台，都要回答三个问题：数据从哪来、延迟多少、丢了怎么发现。trace 的延迟通常是秒级，错误事件的延迟可能是分钟级；如果值班时看到「trace 有、issue 没有」，先查 SDK 的 flush 和采样，不要急着怀疑业务。

告警路由也要提前定。哪个 issue 归哪个团队、什么级别打电话、什么级别进群，写在 runbook 里。错误平台只能告诉你「出事了」，不能告诉你「该找谁」；后者是组织问题，不是工具问题。

## 验证：制造一次 5xx

临时加一个测试路由：

```ts
@Get('boom')
boom(): never {
  throw new Error('boom for observability drill');
}
```

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/boom
```

【预期输出】`500`。然后检查三处：

- 追踪后端里，这次请求的 span 状态是 `ERROR`，带 `exception` 事件；
- 错误监控里出现一个 issue，`release` 是当前版本，次数为 1；
- 响应体里没有堆栈，只有 `requestId`。

再补一条：把同一个请求连发 10 次，确认 issue 的次数增加 10，而不是出现 10 个 issue。如果出现 10 个，说明指纹里混进了 requestId 或时间戳。

## 五个坑

**把 4xx 上报成错误**。参数校验失败、未登录、限流，都是正常结果。只报 5xx 和未捕获异常，错误列表才有用。

**重复上报**。全局过滤器报一次，拦截器又报一次，同一个错误在 APM 里变成两条。想清楚只在一个地方 capture。

**没有 source map**。生产代码是编译后的 `dist/*.js`，堆栈指向压缩后的行号。构建时生成并上传 source map，否则你看到的堆栈没法定位到源码。

**把敏感信息带进错误上下文**。请求体、Cookie、SQL 参数、身份证号，都不该进 issue。上报前脱敏，和日志用同一套规则。

**把错误监控当日志用**。issue 里塞完整请求体、几十条 breadcrumb、每个 SQL 参数，平台会变慢，排查时也找不到重点。只保留定位根因需要的上下文，细节回日志和 trace 看。

> **Checkpoint**：把 `release` 从当前 sha 改成 `test-release`，再触发一次 500，确认错误平台出现一个新 issue；改回 sha，确认旧 issue 不再增长。两条都过，说明 release 真的参与了分组，而不是只写在配置里。

下一节把这些信号收束成 SLO：不是「CPU 高了就告警」，而是「用户能感知的成功率掉到多少，才算违约」。错误监控回答「哪里坏了」，SLO 回答「坏到什么程度需要停下来」。

<!-- chapter-nav:start -->
---

← [21.04 结构化日志与日志聚合](04-结构化日志与日志聚合.md) · [返回教程目录](../../README.md) · [21.06 生产规则：SLO 与 Dashboard](06-生产规则SLO与Dashboard.md) →
<!-- chapter-nav:end -->
