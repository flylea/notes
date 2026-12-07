# 21.01 OpenTelemetry 与 observability SDK

接口的 p95 从 120ms 涨到了 900ms。

日志里只有三行：

```text
[Nest] 31245 - 12/07/2026, 10:31:22 AM LOG [BookingsService] findMany 780ms
[Nest] 31245 - 12/07/2026, 10:31:22 AM LOG [RedisService] get rooms 4ms
[Nest] 31245 - 12/07/2026, 10:31:22 AM LOG [RequestLogInterceptor] GET /api/bookings 200 912ms
```

这三行看起来都正常。

CPU 不高。

内存不高。

数据库连接数也不高。

问题是这三行日志之间没有一根线。

你看不出它们是不是同一次请求。

也不知道 900ms 里数据库占了多少，缓存占了多少。

能看日志，不等于能定位问题。

可观测性要做的，是把一次请求走过的每一步，用同一种方式记下来。

## 先把三个词分开

可观测性（Observability）和监控（Monitoring）经常一起出现。

监控回答“系统现在是否正常”。

可观测性回答“为什么不正常”。

调查用的数据有三类：

| 数据 | 回答的问题 | 常见后端 |
| --- | --- | --- |
| 日志（logs） | 这一刻发生了什么 | Loki、Elasticsearch |
| 指标（metrics） | 整体是多少，趋势如何 | Prometheus、VictoriaMetrics |
| 追踪（traces） | 这一次请求慢在哪一段 | Jaeger、Tempo、SkyWalking |

指标是聚合过的数字。

存储便宜，适合告警。

但指标看不到某一个用户。

追踪记录单次请求的完整路径。

它能精确到某一段耗时。

日志细节最全，数据量也最大。

三者不是替代关系。

指标先发现“错误率涨了”。

追踪再定位“慢在数据库”。

日志最后给出“这条 SQL 的参数是什么”。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c0f236a9efd64d6cb82e75eaa5335dea~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2656&h=1220&s=255530&e=png&b=fefefe)

![](./assets/2101-1-otel-pipeline.svg)

## OpenTelemetry 负责什么

在统一标准出现之前，每家 APM 厂商都有自己的 SDK。

今天接 Jaeger，明天换 Datadog，埋点代码就要重写。

2019 年，OpenTracing 和 OpenCensus 合并成 OpenTelemetry。

下文简称 OTel。

它由四部分组成：

- API：业务代码调用的接口，比如开一个 span。
- SDK：API 的实现，负责采样、批处理、导出。
- OTLP：统一传输协议。
- Collector：独立进程，负责接收、处理、转发。

OTel 只负责产生并送出数据。

它不负责存储和展示。

Prometheus、Jaeger、Tempo、Loki 才是后端。

应用把数据发给 Collector。

Collector 再分发给一个或多个后端。

以后换后端，只改 Collector 配置。

## 先只开追踪

在 `meeting-api` 根目录执行：

```bash
pnpm add @opentelemetry/sdk-node \
  @opentelemetry/auto-instrumentations-node \
  @opentelemetry/exporter-trace-otlp-http \
  @opentelemetry/resources
```

这里把启动器、自动埋点、导出器和资源描述拆成四个包。

这四个包分工很明确。

`sdk-node` 是 Node 端启动器。

`auto-instrumentations-node` 自动给 HTTP、pg、ioredis 埋点。

`exporter-trace-otlp-http` 把 span 用 OTLP 发出去。

`resources` 描述“这个服务是谁”。

新建 `src/telemetry.ts`：

```ts
// meeting-api/src/telemetry.ts
import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { ConsoleSpanExporter } from '@opentelemetry/sdk-trace-base';
import { resourceFromAttributes } from '@opentelemetry/resources';

const useConsole = process.env.OTEL_EXPORTER === 'console';

const sdk = new NodeSDK({
  resource: resourceFromAttributes({
    'service.name': 'meeting-booking-api',
    'service.version': process.env.GIT_SHA ?? 'dev',
    'deployment.environment.name':
      process.env.NODE_ENV ?? 'development',
  }),
  traceExporter: useConsole
    ? new ConsoleSpanExporter()
    : new OTLPTraceExporter({
        url:
          process.env.OTEL_EXPORTER_OTLP_ENDPOINT ??
          'http://127.0.0.1:4318/v1/traces',
      }),
  instrumentations: [
    getNodeAutoInstrumentations({
      '@opentelemetry/instrumentation-http': {
        ignoreIncomingRequestHook: (req) =>
          req.url === '/api/health' || req.url === '/metrics',
      },
    }),
  ],
});

sdk.start();

const shutdown = async (): Promise<void> => {
  await sdk.shutdown();
  process.exit(0);
};

process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());
```

这段代码在进程启动时初始化 SDK。

`resourceFromAttributes` 是 `@opentelemetry/resources` 2.x 的写法。

装到 1.x 时，要换成 `new Resource({ ... })`。

不要照抄一半，先看版本：

```bash
node -p "require('@opentelemetry/resources/package.json').version"
```

【预期输出】

```text
2.6.0
```

版本号以你安装到的为准。

## 为什么必须在 Nest 之前启动

自动埋点的原理，是在 `http`、`pg`、`ioredis` 被加载时包一层。

如果 Nest 已经先 `import` 了这些模块，SDK 再包就晚了。

模块内部已经拿到了旧引用。

span 不会出现。

所以 `telemetry.ts` 必须是进程里第一个被执行的模块。

生产环境用 `node --import`：

`meeting-api/package.json`

```json
{
  "scripts": {
    "start:prod": "node --import ./dist/telemetry.js dist/main.js"
  }
}
```

`--import` 会在入口模块之前执行指定文件。

顺序稳定。

不要写成 `import './telemetry.js'` 放在 `main.ts` 第一行。

ESM 的 import 会被提升。

实际执行顺序取决于依赖图。

不可靠。

开发时先构建，再启动：

```bash
pnpm build
OTEL_EXPORTER=console node --import ./dist/telemetry.js dist/main.js
```

【预期输出】

```text
OTel SDK started
[Nest] 31245 - 12/07/2026, 10:32:10 AM LOG [NestApplication] Nest application successfully started
```

看到 `OTel SDK started`，说明 SDK 先执行了。

## 发一次请求，看 span

另开一个终端：

```bash
curl -s -o /dev/null -w '%{http_code}\n' \
  http://localhost:3000/api/bookings
```

【预期输出】

```text
200
```

控制台会打印一段 JSON：

```json
{
  "traceId": "4bf92f3577b34da6a3ce929d0e0e4736",
  "parentId": "00f067aa0ba902b7",
  "name": "GET /api/bookings",
  "kind": 1,
  "duration": { "seconds": 0, "nanos": 18400000 },
  "attributes": {
    "http.request.method": "GET",
    "url.path": "/api/bookings",
    "http.response.status_code": 200
  }
}
```

这段 JSON 表示一次 HTTP 请求的根 span。

字段名以安装的 OTel 版本为准。

关键是四个信息：

- `traceId` 标识一次完整请求。
- `spanId` 标识一段操作。
- `parentId` 指向上一段。
- `name` 是这段操作叫什么。

一次请求往往不止一个 span。

HTTP 入口一个。

Prisma 或 pg 查询一个。

Redis 命令一个。

它们共享同一个 `traceId`。

通过 `parentId` 串成树。

前端也有 `requestId`。

`requestId` 只标识一次 HTTP 调用。

`traceId` 能跨服务、跨数据库、跨队列。

两者不是一回事。

## 自动埋点覆盖到哪里

`getNodeAutoInstrumentations()` 默认会给这些库埋点：

| 库 | 产生的 span | 自动带上的信息 |
| --- | --- | --- |
| `http` / `https` | 进来的请求建根 span，出去的请求建子 span | 方法、状态码、耗时 |
| `pg` | 每次查询一个 span | SQL、参数数量、行数 |
| `ioredis` | 每条命令一个 span | 命令名、key 数量 |
| `bullmq` / `amqplib` | 生产、消费各一个 span | 队列名、消息 id |

Prisma 8 比较特殊。

它有自己的查询引擎。

`pg` 的自动埋点不一定覆盖到 ORM 层。

要让 Prisma 查询出现在 trace 里，需要 Prisma 官方的 instrumentation 包。

并且版本要和 `prisma` 主版本对齐。

没接上时，至少先保证 HTTP 和 Redis 有 span。

不要把“没埋到”当成“没执行”。

## 前端把 traceId 带进来

后端能自动生成 `traceId`。

但用户点按钮的那一下，后端还不知道。

前端可以在请求头里带一个 `traceparent`：

```ts
// meeting-booking-web/src/lib/trace.ts
export function traceHeaders(): Record<string, string> {
  const traceId = crypto.randomUUID().replaceAll('-', '');
  const spanId = crypto.randomUUID().replaceAll('-', '').slice(0, 16);

  return {
    traceparent: `00-${traceId}-${spanId}-01`,
  };
}
```

这段代码生成一个符合 W3C 格式的 `traceparent`。

`00` 是版本。

中间 32 位是 `traceId`。

后面 16 位是前端这次操作的 `spanId`。

最后的 `01` 表示采样。

请求时带上：

```ts
// meeting-booking-web/src/api/bookings.ts
import { traceHeaders } from '../lib/trace.js';

export async function listBookings() {
  const res = await fetch('/api/bookings', {
    headers: traceHeaders(),
  });

  return res.json();
}
```

这段代码让后端收到前端生成的 `traceId`。

后端自动埋点会从这个头恢复上下文。

前端这次点击和后端这次查询，就进了同一条 trace。

浏览器不会自动把 `traceparent` 加进 CORS 白名单。

后端要允许这个头：

```ts
// meeting-api/src/main.ts
app.enableCors({
  origin: 'http://localhost:5173',
  allowedHeaders: ['content-type', 'authorization', 'traceparent'],
});
```

这段配置允许前端跨域发送 `traceparent`。

少了这一行，浏览器会拦下请求。

后端也就拿不到前端的 `traceId`。

## 采样与传输

本地用 `OTEL_EXPORTER=console` 看结构。

生产要送到 Collector 或云厂商。

OTLP 的地址、认证、采样都走标准环境变量：

```bash
export OTEL_EXPORTER_OTLP_ENDPOINT="http://10.0.0.20:4318"
export OTEL_EXPORTER_OTLP_HEADERS="authorization=Bearer ${OTEL_TOKEN}"
export OTEL_SERVICE_NAME="meeting-booking-api"
export OTEL_TRACES_SAMPLER="parentbased_traceidratio"
export OTEL_TRACES_SAMPLER_ARG="0.1"
```

这里用 10% 采样，避免生产环境写入过量。

最后两行是采样。

生产不要 100% 采集，除非你算过存储和带宽。

`parentbased_traceidratio` 表示“上游决定了采不采，就跟着上游”。

上游没决定，就按 10% 采。

这样一次请求经过多个服务时，不会出现 A 服务有 trace、B 服务没有。

头部采样在请求开始时决定。

成本低，但可能漏掉罕见的慢请求。

尾部采样等请求结束、看到完整耗时再决定。

能保留所有错误和慢请求，但需要 Collector 缓存整条 trace。

大多数团队从头部采样开始。

等出现“偶发问题采不到”的痛苦，再上尾部采样。

## 跑了没数据，先查这三处

**完全没有 span**。

先看启动日志里有没有 `OTel SDK started`。

没有，就是 `--import` 没生效。

恢复办法：用 `node --import ./dist/telemetry.js dist/main.js` 启动。

不要用 `import './telemetry.js'`。

**只有 HTTP span，没有数据库 span**。

先确认 Prisma 8 的 instrumentation 有没有装。

再确认 `pg` 或 Prisma 的版本和插件对得上。

版本不匹配时，插件会静默跳过，不会报错。

恢复办法：只开 HTTP 埋点先跑通，再逐个补数据库和 Redis。

**报 `ECONNREFUSED 127.0.0.1:4318`**。

Collector 没启动。

恢复办法：先用 `OTEL_EXPORTER=console` 看 span。

或者把 `OTEL_EXPORTER_OTLP_ENDPOINT` 指向已经启动的 Collector。

**前端和后端的 traceId 对不上**。

先看浏览器 Network 里有没有 `traceparent`。

没有，是 CORS 或请求库把它吃了。

恢复办法：把 `traceparent` 加进 `allowedHeaders`。

**启动时日志正常，进程一退出 trace 就丢了**。

缓冲区里的 span 还没发出去。

恢复办法：在 `SIGTERM` 里先 `await sdk.shutdown()`，再 `process.exit()`。

顺序不能反。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c91f2ef3b2e34afbb08037dc9487f590~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2086&h=518&s=218602&e=png&b=181818)

## 参考链接

- [OpenTelemetry：Node.js 入门](https://opentelemetry.io/docs/languages/js/getting-started/nodejs/)
- [OpenTelemetry：OTLP Specification](https://opentelemetry.io/docs/specs/otlp/)
- [OpenTelemetry：Sampling](https://opentelemetry.io/docs/concepts/sampling/)
- [W3C Trace Context](https://www.w3.org/TR/trace-context/)
- [NestJS：Logger](https://docs.nestjs.com/application/logger)
- [参考文章：如何记录请求日志](https://github.com/flylea/NuggetsBooklet/blob/master/Nest%20%E9%80%9A%E5%85%B3%E7%A7%98%E7%B1%8D/95.%20%E5%A6%82%E4%BD%95%E8%AE%B0%E5%BD%95%E8%AF%B7%E6%B1%82%E6%97%A5%E5%BF%97.md)

<!-- chapter-nav:start -->
---

← [20.01 幂等键](./135-幂等键.md) · [返回教程目录](./README.md) · [21.02 分布式追踪](./137-分布式追踪.md) →
<!-- chapter-nav:end -->
