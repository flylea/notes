# OpenTelemetry 与可观测性 SDK

凌晨一点，会议预订系统的 p95 从 120ms 涨到了 900ms。

你打开日志，看到三行都很正常：请求进来了，查询完成了，响应发出去了。

CPU 只有 30%，内存没有报警，数据库连接数也正常。

可用户就是在群里说「点一下要转半天」。

问题不在于日志不够多，而在于日志之间没有一根线。

三行日志分别属于三个模块，你看不出它们是不是同一次请求，也不知道 900ms 里数据库占了多少、Redis 占了多少、序列化又占了多少。

**能看日志，不等于能定位问题**。

可观测性要解决的，就是把一次请求在系统里走过的每一步，用同一种方式记下来、串起来、查得到。

## 先把三个词分开

可观测性（Observability）经常和监控（Monitoring）混着用。

监控回答「系统现在是否正常」，靠的是提前设好的指标和告警；可观测性回答「为什么不正常」，靠的是能自由下钻的原始数据。

监控是已知问题的报警器，可观测性是未知问题的调查工具。

调查用的数据只有三类，分别回答不同粒度的问题：

| 数据 | 回答的问题 | 生活类比 | 常见后端 |

| --- | --- | --- | --- |

| 日志 Logs | 这一刻发生了什么 | 监控录像的逐帧记录 | Loki、Elasticsearch |

| 指标 Metrics | 整体是多少、趋势如何 | 汽车仪表盘 | Prometheus、VictoriaMetrics |

| 追踪 Traces | 这一次请求慢在哪一段 | 快递单上的每个中转站 | Jaeger、Tempo、SkyWalking |

指标是聚合过的数字，存储便宜、适合告警，但你看不到某一个用户；追踪记录单次请求的完整路径，能精确到某一段耗时，但采样后只保留一部分；日志细节最全、数据量最大，单独看却不知道影响面。

三者不是互相替代，而是从粗到细的三层：指标发现「错误率涨了」，追踪定位「慢在数据库」，日志再给出「这条 SQL 的具体参数」。

![图 18.01-1 日志、指标、追踪各自回答的问题不同](../../assets/1801-1-otel-pipeline.svg)

> **图 18.01-1** 应用只对 OTel SDK 负责，OTLP 负责传输，Collector 决定数据落到哪个后端。换后端时业务代码不动。

## OpenTelemetry 的来历与边界

在统一标准出现之前，每家 APM 厂商都有自己的 SDK。

今天接 Jaeger，明天老板要换 Datadog，埋点代码就得重写一遍；后天自建 Tempo，再重写一遍。

埋点和业务逻辑缠在一起，换监控比换框架还痛苦。

2019 年，OpenTracing 和 OpenCensus 两个项目合并，形成了 OpenTelemetry（下文简称 OTel），现在由 CNCF 托管。

它由四部分组成：

- **API**：业务代码调用的接口，比如「开一个 span」「记一个计数」。

- **SDK**：API 的具体实现，负责采样、批处理、导出。

- **OTLP**：统一传输协议，规定数据长什么样、怎么发。

- **Collector**：独立进程，负责接收、处理、转发数据。

这里要划清一条边界：OTel 只负责**产生并送出**数据，不负责存储和展示。

Prometheus、Jaeger、Tempo、Loki 才是后端。

可以把它想成集装箱标准：货装进同一种箱子，船公司、港口、卡车都能接，换运输商不用重新打包。

应用把数据发给 Collector，Collector 再分发给一个或多个后端；以后换后端，只改 Collector 配置。

还要注意，OTel 不是「装上一个包就自动全好」。

自动埋点能覆盖 HTTP、数据库驱动、缓存客户端这些标准库，但业务语义只有你自己知道。

比如「锁座失败」和「库存不足」在 HTTP 层都是 200，只有手动加属性，追踪里才分得清。

## 装 SDK：先只开追踪

在 `meeting-booking` 项目根目录执行：

```bash
pnpm add @opentelemetry/sdk-node \
  @opentelemetry/auto-instrumentations-node \
  @opentelemetry/exporter-trace-otlp-http \
  @opentelemetry/resources
```

三个包分工很明确：`sdk-node` 是 Node 端的启动器，`auto-instrumentations-node` 自动给 HTTP、Express、pg、ioredis 这些库埋点，`exporter-trace-otlp-http` 把 span 用 OTLP 发出去。

`resources` 用来描述「这个服务是谁」。

新建 `src/telemetry.ts`，把它放在 `src` 根目录，不要放进任何业务模块：

```ts
// src/telemetry.ts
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
    'deployment.environment.name': process.env.NODE_ENV ?? 'development',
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
      // 健康检查每几秒一次，全量采集只会把后端刷满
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

`resourceFromAttributes` 是 `@opentelemetry/resources` 2.x 的写法。

如果你装到的是 1.x，要换成 `new Resource({ ... })`，并从同一个包导入 `Resource`。

版本不同，API 名字会变，先执行 `node -p "require('@opentelemetry/resources/package.json').version"` 看版本，不要照抄一半。

`service.version` 建议直接用 git commit sha。

线上出现问题时，第一个要回答的问题往往是「这是哪个版本」，而版本号对不上，后面所有排查都会绕远路。

## 为什么必须在 Nest 之前启动

自动埋点的原理是：在 `express`、`pg`、`ioredis` 这些模块被加载时，把导出的函数包一层。

如果 Nest 已经先 `import` 了这些模块，SDK 再去包就晚了——模块内部已经拿到了旧引用，span 不会出现。

所以 `telemetry.ts` 必须是进程里第一个被执行的模块。

生产环境用 `node --import`：

```jsonc
// package.json
{
  "scripts": {
    "start:prod": "node --import ./dist/telemetry.js dist/main.js"
  }
}
```

`--import` 会在入口模块之前执行指定文件，顺序稳定。

不要写成 `import './telemetry.js'` 放在 `main.ts` 第一行——ESM 的 import 会被提升，实际执行顺序取决于依赖图，不可靠。

开发时想验证，也可以先构建再跑：

```bash
pnpm build
OTEL_EXPORTER=console node --import ./dist/telemetry.js dist/main.js
```

启动日志里应该出现类似 `OTel SDK started` 的一行。

如果没有，先别怀疑 Collector，先确认这行代码真的执行了。

## 跑一次，看 span 长什么样

另开一个终端请求接口：

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/rooms
```

请求成功时，响应状态码为 `200`。

控制台会打印一段 JSON，结构大致如下：

```json
{
  "traceId": "4bf92f3577b34da6a3ce929d0e0e4736",
  "parentId": "00f067aa0ba902b7",
  "name": "GET /api/rooms",
  "kind": 1,
  "duration": { "seconds": 0, "nanos": 18400000 },
  "attributes": {
    "http.request.method": "GET",
    "url.path": "/api/rooms",
    "http.response.status_code": 200
  }
}
```

字段名以安装的 OTel 版本为准，关键是四个信息：`traceId` 标识一次完整请求，`spanId` 标识一段操作，`parentId` 指向上一段，`name` 是这段操作叫什么。

一次请求往往不止一个 span：HTTP 入口一个，Prisma 或 pg 查询一个，Redis 命令一个，它们共享同一个 `traceId`，通过 `parentId` 串成树。

`kind` 表示这段操作在调用链里的角色。

`SERVER` 是「我收到了一个请求」，`CLIENT` 是「我发出去一个请求」，`PRODUCER` 和 `CONSUMER` 对应消息队列的两端。

看 `kind` 能快速判断耗时算在哪一侧：客户端 span 包含了网络往返，服务端 span 只算自己处理的时间，两者相减就是网络开销。

跨进程时，上游把 `traceparent` 头传给下游，下游从里面取出 `traceId` 和 `parentId`，新 span 就挂到了同一棵树上。

如果你只看到 HTTP span，没有数据库 span，先确认两件事：Prisma 8 的追踪需要它自己的 instrumentation，自动埋点未必覆盖；Redis 客户端如果是 ioredis，确认 `@opentelemetry/instrumentation-ioredis` 的版本和 ioredis 主版本对得上。

版本不匹配时，插件会静默跳过，不会报错。

## 采样与传输：只改环境变量

本地可以用 `OTEL_EXPORTER=console` 看结构，生产要送到 Collector 或云厂商。

OTLP 的地址、认证、采样都走标准环境变量：

```bash
export OTEL_EXPORTER_OTLP_ENDPOINT="http://10.0.0.20:4318"
export OTEL_EXPORTER_OTLP_HEADERS="authorization=Bearer ${OTEL_TOKEN}"
export OTEL_SERVICE_NAME="meeting-booking-api"
export OTEL_TRACES_SAMPLER="parentbased_traceidratio"
export OTEL_TRACES_SAMPLER_ARG="0.1"
```

最后两行是采样。

生产环境不要 100% 采集，除非你算过存储和带宽。

`parentbased_traceidratio` 表示「上游决定了采不采，就跟着上游；上游没决定，就按 10% 采」。

这样一次请求经过多个服务时，不会出现「A 服务有 trace、B 服务没有」的断链。

采样分两种。

**头部采样**在请求开始时决定，成本低，但可能漏掉罕见的慢请求；**尾部采样**等请求结束、看到完整耗时再决定，能保留所有错误和慢请求，但需要 Collector 缓存整条 trace。

大多数团队从头部采样开始，等出现「偶发问题采不到」的痛苦，再上尾部采样。

采样率定多少，不要拍脑袋。

先算每天请求量，再乘以平均 span 数，得到每天要写的 span 总量；按后端每个 span 的存储成本估一个月，超出预算就往下调。

经验上，内部系统 10% 到 20% 够用，对外核心链路 1% 到 5% 也常常够，因为定位问题靠的是「错误请求全留」，不是「每条都留」。

真要保证错误必留，用尾部采样，或者在 SDK 里对 `status=ERROR` 的 trace 做强制保留。

Collector 的最小配置长这样，可以先跑通再接后端：

```yaml
# otel-collector.yaml
receivers:
  otlp:
    protocols:
      http:
        endpoint: 0.0.0.0:4318

processors:
  batch: {}

exporters:
  debug:
    verbosity: detailed

service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [batch]
      exporters: [debug]
```

先看 `debug` 输出，确认字段齐全，再把 exporter 换成 Jaeger 或 Tempo。

不要一上来就接三个后端，问题会混在一起。

## span 里到底该放什么

一个 span 由五样东西组成：名字、起止时间、状态、属性和事件。

名字回答「在做什么」，时间回答「花了多久」，状态回答「成功还是失败」，属性回答「当时的上下文是什么」，事件回答「过程中发生了什么」。

属性（attributes）是最容易滥用的地方。

它适合放低基数、可筛选的字段：HTTP 方法、路由模板、状态码、数据库表名、缓存是否命中。

它不适合放高基数、大体积的内容：用户 id、订单号、请求体、SQL 原文。

原因不神秘——追踪后端通常按属性建索引，每个不同的值都要占一份索引空间，几百万个订单号会把索引撑爆。

那具体 id 想看怎么办？

两个办法。

需要按 id 搜索时，用日志，日志系统本来就是为全文检索设计的；需要把追踪和业务关联时，把 id 放进 span 事件里，事件不建索引，只随 trace 存储。

事件还能记时间点，比如「锁座成功」「库存扣减失败」，比一整段字符串更好读。

还有一个常被忽略的字段：状态。

手动 span 里如果捕获了异常，要调用 `span.recordException(error)` 并把状态设为 `ERROR`，否则追踪面板上这条请求仍然是绿色的。

自动埋点只认它认识的异常，业务自己吞掉的错误，它看不见。

span 也不是越多越好。

每个请求开几十个 span，存储和查询都会变慢，真正慢的那一段反而被淹没。

只给「可能出问题、且耗时值得解释」的操作加手动 span：外部支付、发消息、跨库事务、复杂的权限计算。

普通的对象映射、参数拼装，不值得单独一段。

## 四个容易踩的坑

**SDK 启动晚于框架**。

表现是完全没有 span，或者只有手动埋的那一个。

用 `--import`，并在启动日志里打一行确认，别靠猜。

**采样率 100% 还带全量属性**。

span 的每个属性都会占存储，`request.body`、`response.body`、SQL 参数这类大字段不要往 span 里塞。

OTel 有属性长度限制，超了会被截断，排查时反而误导。

**把用户 id、订单号当 span 名**。

span 名会进索引，每个 id 一个名字，等于把追踪系统当数据库写。

span 名用路由模板或固定操作名，具体 id 放属性里，并且想清楚是否真的需要。

**忘了优雅关闭**。

进程被 kill 时，缓冲区里的 span 还没发出去就丢了。

`SIGTERM` 里先 `await sdk.shutdown()`，再 `process.exit`，顺序不能反。

## 验收：确认三件事

- 用 `OTEL_EXPORTER=console node --import ./dist/telemetry.js dist/main.js 2>&1 | head -5` 确认 SDK 先启动。

- 用 `curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/rooms` 确认请求能产生 span。

- 用 `kill -TERM <pid>` 关闭进程，确认没有「导出超时」或「连接被重置」的报错。

三条都过，才算「接上了」。

这里验证的是链路通，不是「监控已经好用」；指标、日志、告警分别是后面几节的事。

> **Checkpoint**：把 `OTEL_TRACES_SAMPLER_ARG` 从 `0.1` 改成 `1`，再请求 10 次，确认控制台打印 10 条根 span；改回 `0.1` 后，确认大约只剩 1 条。两次结果都符合预期，说明采样配置真的生效，而不是写了个没人读的环境变量。

下一节把 `traceId` 拆开：一个请求经过 Nest、PostgreSQL、Redis 时，span 是怎么一层层挂上去的，跨服务又靠什么把同一个 `traceId` 传过去。

如果这一节只记一句话：可观测性不是多装一个监控，而是让一次请求的每一步都能被同一条线串起来。

## 参考链接

- [NestJS 官方文档](https://docs.nestjs.com/)
