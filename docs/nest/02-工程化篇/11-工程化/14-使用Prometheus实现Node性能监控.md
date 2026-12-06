# 11.14 使用 Prometheus 实现 Node 性能监控

“接口变慢了”在没有数据之前只是感觉。Prometheus 把这种感觉变成数字：应用暴露一个 `/metrics` 端点，Prometheus 定期抓取，Grafana 画图，Alertmanager 告警。

这一节只讲 Node 和 Nest 侧要做什么：装哪个包、记哪些指标、标签怎么设计、`/metrics` 怎么暴露才安全。

## Metrics 解决什么问题

监控数据分三类，回答的问题不一样。

| 类型 | 回答的问题 | 成本 | 常见工具 |
| --- | --- | --- | --- |
| Metrics | 整体怎么样：QPS、P95、错误率、内存 | 低，聚合后存储 | Prometheus + Grafana |
| Logs | 这一次发生了什么：某条请求的细节 | 高 | Loki、ELK |
| Traces | 这一次为什么慢：链路每一段耗时 | 中 | Jaeger、Tempo |

Prometheus 用拉模型。它按 `scrape_interval` 主动访问应用的 `/metrics`，应用不需要推送。

拉模型的好处是目标是否存活由 Prometheus 管理。应用挂了，target 会变成 down，告警可以直接用这个状态。推送模型要自己维护目标列表，应用挂了也没人知道。

![Prometheus 官方架构图](../../assets/1114-1-prometheus-architecture.svg)

> **图 11.14-1** Prometheus server 从 jobs 和 exporters 拉取指标，写入 TSDB，再供 PromQL、Grafana 和 Alertmanager 使用。来源：[Prometheus 官方文档](https://prometheus.io/docs/introduction/overview/)

短生命周期任务抓不到，比如迁移脚本和批处理。这种任务用 Pushgateway 推一次，推完记得删除，否则旧值会一直留在那里。

## 装包与默认指标

`prom-client` 已经改名为 `@prometheus-io/client`。旧包 [`prom-client@15.1.3`](https://www.npmjs.com/package/prom-client) 在 npm 上被标记为 deprecated，提示就是“已被替换”。

```bash
pnpm add @prometheus-io/client
```

新包 [`@prometheus-io/client@0.16.1`](https://www.npmjs.com/package/@prometheus-io/client) 由 Prometheus 官方组织维护，`engines` 要求 Node `^22 || ^24 || >=26`。项目还在 Node 20 时，先升级 Node。

社区封装 [`@willsoto/nestjs-prometheus@7.0.0`](https://www.npmjs.com/package/@willsoto/nestjs-prometheus) 的 peerDependencies 也已经切到 `@prometheus-io/client`，需要现成的 Nest 模块可以用它。本文手写一个最小实现，依赖更少，也更容易看清每一步。

`collectDefaultMetrics()` 会注册一批运行时指标，覆盖 CPU、内存、事件循环、GC 和文件描述符。

示例工程还没有安装 `@prometheus-io/client`，这一节的 TypeScript 代码按该包的公开 API 写成，统一按示例看；真正接入时先跑一次 `/metrics`，再照结果调整。

```ts
import {
  collectDefaultMetrics,
  Counter,
  Histogram,
  Registry,
} from '@prometheus-io/client';

export const register = new Registry();

collectDefaultMetrics({
  register,
  prefix: 'meeting_booking_',
});

export const httpRequests = new Counter({
  name: 'http_requests_total',
  help: 'HTTP requests',
  labelNames: ['method', 'route', 'status'] as const,
  registers: [register],
});

export const httpDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration',
  labelNames: ['method', 'route', 'status'] as const,
  buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [register],
});
```

`prefix` 让同一套 Grafana 面板能区分多个服务。默认指标会变成 `meeting_booking_process_cpu_seconds_total`、`meeting_booking_nodejs_heap_size_used_bytes` 这样的名字。

自定义指标没有加前缀。`http_requests_total` 是 Prometheus 社区的习惯命名，保留原名更方便复用面板。

最该盯的默认指标是事件循环延迟：

```text
meeting_booking_nodejs_eventloop_lag_seconds
meeting_booking_nodejs_eventloop_lag_p99_seconds
```

它涨到几十毫秒，说明有同步阻塞。这种问题 CPU 使用率不一定高，但用户会觉得卡。

常见成因有同步 JSON 序列化大对象、正则回溯、同步哈希、大数组排序、一次性同步读大文件。排查时先抓 CPU profile，再对照最近的代码改动。

容器里还要让 `--max-old-space-size` 小于容器内存上限，通常取容器内存的 75% 到 80%。V8 以为自己还能涨，容器会先被 OOM Killer 杀掉。

## 自定义 HTTP 指标

HTTP 指标用 RED 三个指标：Rate、Errors、Duration。一个 interceptor 就能覆盖。

```ts
import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';
import { Observable, tap } from 'rxjs';
import { httpDuration, httpRequests } from './metrics.js';

@Injectable()
export class HttpMetricsInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<NodeRequest>();
    const res = ctx.switchToHttp().getResponse<NodeResponse>();
    const route = req.route?.path ?? 'unknown';
    const labels = { method: req.method, route };
    const end = httpDuration.startTimer(labels);

    const finish = (status: number) => {
      end();
      httpRequests.inc({ ...labels, status: String(status) });
    };

    return next.handle().pipe(
      tap({
        next: () => finish(res.statusCode),
        error: (err) =>
          finish(err instanceof HttpException ? err.getStatus() : 500),
      }),
    );
  }
}
```

`req.route?.path` 是 NodeAdapter 提供的路由模板，形如 `/bookings/:id`。它已经是低基数标签，不需要再从 URL 里用正则抠 id。

路由没匹配上或请求停在中间件时，`route` 是 `undefined`，这里统一记成 `unknown`。不要退回真实 URL，那会把每个 id 都变成一条时间序列。

`status` 用精确状态码，种类有限，不会爆炸。想再省一点可以压成 `2xx`、`4xx`、`5xx`，但精确值排查起来更方便。

异常分支优先读 `HttpException.getStatus()`，拿不到才记 500。这样参数校验失败会记 400，不会全算成服务端错误。

`tap` 的 `next` 和 `error` 只会触发一个，计数器不会重复加。

指标要暴露成 HTTP 端点：

```ts
import { Controller, Get, Header } from '@nestjs/common';
import { register } from './metrics.js';

@Controller('metrics')
export class MetricsController {
  @Get()
  @Header('Content-Type', register.contentType)
  async metrics(): Promise<string> {
    return register.metrics();
  }
}
```

`register.contentType` 是 `text/plain; version=0.0.4; charset=utf-8`，不要自己拼字符串。

如果应用调用了 `setGlobalPrefix('api')`，`/metrics` 会变成 `/api/metrics`。要么在 `setGlobalPrefix` 里排除它，要么让 Prometheus 改抓 `/api/metrics`。

`/metrics` 不要挂公网。Prometheus 走内网抓取，或者在 Nginx 上限制来源网段。必须跨网时加 Basic Auth，Prometheus 的 `scrape_config` 原生支持，别用需要定时刷新的 JWT。

## 查询、告警与基数

Prometheus 侧的抓取配置大致如下：

```yaml
global:
  scrape_interval: 15s

scrape_configs:
  - job_name: meeting-booking-api
    metrics_path: /metrics
    static_configs:
      - targets:
          - 10.0.0.11:3000
          - 10.0.0.12:3000
    basic_auth:
      username: prometheus
      password_file: /etc/prometheus/metrics-password
```

15 秒抓一次，5 分钟窗口里有 20 个采样点，`rate()` 的曲线比较平滑。抓得太频繁，序列数乘频率会变成存储压力。15 到 30 秒是常见折中。

三个最常用的查询：

```promql
# 每秒请求数
sum(rate(http_requests_total[5m]))

# 按路由统计 P95
histogram_quantile(
  0.95,
  sum by (le, route) (
    rate(http_request_duration_seconds_bucket[5m])
  )
)

# 5xx 比例
sum(rate(http_requests_total{status=~"5.."}[5m]))
  / sum(rate(http_requests_total[5m]))
```

`histogram_quantile` 要先按 `le` 聚合，再算分位。反过来先算每条序列的分位再求平均，结果是错的。

告警规则可以写成这样：

```yaml
groups:
  - name: api
    rules:
      - alert: HighErrorRate
        expr: |
          sum(rate(http_requests_total{status=~"5.."}[5m]))
            / sum(rate(http_requests_total[5m])) > 0.02
        for: 10m
        labels:
          severity: critical
        annotations:
          summary: "5xx 比例超过 2%"

      - alert: SlowP95
        expr: |
          histogram_quantile(
            0.95,
            sum by (le) (
              rate(http_request_duration_seconds_bucket[5m])
            )
          ) > 1
        for: 10m

      - alert: EventLoopLag
        expr: meeting_booking_nodejs_eventloop_lag_p99_seconds > 0.1
        for: 5m
```

`for` 很重要。没有它，一次抖动就会触发告警，值班的人很快会把通知关掉。

直方图的分位数是插值算出来的，不是精确值。桶的宽度决定误差上限。SLO 是 P95 小于 800ms，就在 500ms、750ms、1000ms 附近放桶边。

桶如果只有 `[0.1, 1, 10]`，P95 只能告诉你“大概在 1 到 10 秒之间”，这种精度没法定位问题。

标签设计是 Prometheus 最容易翻车的地方。一条时间序列等于指标名加所有标签值的组合，标签值的种类数乘起来就是序列数。

| 标签 | 种类数 | 风险 |
| --- | --- | --- |
| `method` | 5 | 安全 |
| `route` 模板 | 50 | 安全 |
| `status` | 10 | 安全 |
| `userId` | 100 万 | 灾难 |
| `orderId` | 1000 万 | 灾难 |

任何用户输入和业务主键都不许当标签。需要关联到具体请求时，用 exemplar 把 `traceId` 带进直方图。

exemplar 需要把 registry 切到 OpenMetrics 类型，调用形式也变成 `{ labels, value, exemplarLabels }`。它不适合在指标数量还没稳住的时候上手，先把基础指标跑顺更重要。

多副本部署时，每个副本暴露自己的 `/metrics`，Prometheus 配多个 target 分别抓。查询时用 `sum by (...)` 聚合，不需要应用自己做汇总。

`ClusterRegistry` 是给单机多进程 cluster 用的，和 Docker 起三个副本不是一回事。别把两种聚合方式混在一起。

业务指标比技术指标更接近真实影响。下单成功、冲突、参数错误各记一条，队列积压记一个 Gauge，这些数字能直接和业务指标对应。

## 验收与坑

下面这组命令用于本地手测，没有在本机实际执行。


```bash
# 1. 抓一次 /metrics，确认默认指标和自定义指标都在
curl -s localhost:3000/metrics \
  | grep -E '^(http_requests_total|meeting_booking_nodejs_eventloop_lag_p99_seconds)'

# 2. 检查 Content-Type
curl -s -D - -o /dev/null localhost:3000/metrics | grep -i content-type

# 3. 打几次接口，看计数器是否增长
for i in $(seq 1 5); do
  curl -s -o /dev/null localhost:3000/api/rooms
done
curl -s localhost:3000/metrics | grep 'http_requests_total{method="GET"'

# 4. 校验告警规则语法
promtool check rules rules.yml
```

第 1 步能看到 `http_requests_total` 和带前缀的事件循环指标。第 2 步的 Content-Type 应该是 `text/plain; version=0.0.4`。第 3 步的计数器应该增加 5 次。

判断监控是否真的在工作，看三件事：计数器在涨、直方图有分桶、标签种类数没有异常增长。

| 写法 | 后果 |
| --- | --- |
| 用真实 URL 当 `route` 标签 | 序列数爆炸，Prometheus 内存打满 |
| 用户 id 或订单 id 当标签 | 同上，几小时就能把监控搞挂 |
| 用 Gauge 记请求总数 | 重启归零，`rate()` 算不出来 |
| 用 Summary 算全局 P95 | 多副本无法聚合，结果失真 |
| `/metrics` 挂公网 | 内部拓扑、路由、流量全暴露 |
| 忘了全局前缀 | 抓取 404，target 变成 down |
| 上线后改指标名 | 面板、告警、历史数据全断 |
| 不加 `for` 就告警 | 抖一下响一次，值班直接静音 |
| 只记技术指标 | 故障时看不出用户到底受了什么影响 |
| 新项目继续装 `prom-client` | 包已弃用，新特性不再跟进 |

Prometheus 的价值在于把接口的健康状态变成可查询、可告警、可比较的数字，装一个监控只是手段。先把 RED 指标和事件循环延迟盯住，再补业务指标，收益最高。

<!-- chapter-nav:start -->
---

← [11.13 Nest 的 REPL 模式](13-Nest的REPL模式.md) · [返回教程目录](../../README.md) · [12.01 需求分析与原型](../../03-实战篇/12-项目一会议室/01-需求分析与原型.md) →
<!-- chapter-nav:end -->
