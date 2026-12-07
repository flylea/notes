# 11.14 使用 Prometheus 实现 Node 性能监控

很多系统都有一个服务器信息页面，展示 CPU、内存、磁盘：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/559b3f430278402cb932f3ef737c85b7~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2210&h=1198&s=190259&e=png&b=ffffff)

这是怎么实现的？

用 Node 的 `os` 模块就能拿到这些数据。

写个 Nest 接口，把 `os.cpus()`、`os.totalmem()` 返回出去：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8176b06d7dc446b5ac6fad92a26eb6f6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=990&h=1302&s=135722&e=png&b=ffffff)

再算一下使用率，页面上就能显示 CPU 和内存：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7b2c333918e14c5181cf52bf2fd1b664~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1174&h=538&s=45380&e=png&b=fefefe)

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/099a22854ab24f95b9616e374df31cd6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=578&h=492&s=34059&e=png&b=ffffff)

磁盘也能拿到：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4f37a661d02e4a1aab8bdf8d762c4474~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2100&h=280&s=55708&e=png&b=ffffff)

但这类页面只能看当前值。

“接口是不是变慢了”“错误率有没有升高”“P95 是多少”，它回答不了。

要回答这些问题，需要把指标按时间存起来，再查询、画图、告警。

这就是 Prometheus 做的事：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c0f236a9efd64d6cb82e75eaa5335dea~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2656&h=1220&s=255530&e=png&b=fefefe)

这一节做三件事：

- Nest 暴露 `/metrics`。
- Prometheus 定时抓取。
- 前端查 Prometheus，显示 QPS、P95、错误率、事件循环延迟。

创建项目：

```bash
pnpm dlx @nestjs/cli@12 new server-monitor \
  --package-manager pnpm --skip-tests
cd server-monitor
```

这里创建 Nest 12 项目，后面用 `NodeAdapter` 启动。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4c56a1617eca4eb0a819064d89aa79c6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=936&h=686&s=159449&e=png&b=010101)

安装指标库：

```bash
pnpm add @nestjs/platform-node@^12.6.3 @prometheus-io/client@0.16.1
```

这里装 `NodeAdapter` 和 `@prometheus-io/client`。旧包 `prom-client` 已经标记为 deprecated，新项目不要再用。

`@prometheus-io/client` 要求 Node `^22 || ^24 || >=26`。项目还在 Node 20 时，先升级 Node。

新建指标文件：

`server-monitor/src/metrics.ts`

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
  prefix: 'nest_',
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

这里创建了一个独立的 `Registry`，避免和全局默认注册表混在一起。

`collectDefaultMetrics` 注册运行时指标，覆盖 CPU、内存、GC、事件循环和文件描述符。

`prefix` 让指标名带上 `nest_`，同一套面板可以区分多个服务。

`Counter` 只增不减，适合请求数。`Histogram` 按桶统计耗时，适合算 P95。

暴露 `/metrics` 接口：

`server-monitor/src/metrics.controller.ts`

```ts
import { Controller, Get, Header } from '@nestjs/common';
import { register } from './metrics.js';

@Controller('metrics')
export class MetricsController {
  @Get()
  @Header('Content-Type', register.contentType)
  metrics() {
    return register.metrics();
  }
}
```

这里直接把注册表序列化成文本。`register.contentType` 是 Prometheus 认识的格式，不要自己拼。

注册 controller：

`server-monitor/src/app.module.ts`

```ts
import { Module } from '@nestjs/common';
import { MetricsController } from './metrics.controller.js';

@Module({
  controllers: [MetricsController],
})
export class AppModule {}
```

这里只挂一个 controller，先把指标跑通。

入口补上 `NodeAdapter`：

`server-monitor/src/main.ts`

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
await app.listen(3000);
```

这里用 Nest 12 的 `NodeAdapter` 启动服务。

跑起来：

```bash
pnpm start:dev
```

终端出现 `Nest application successfully started`，服务就起来了。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0ed12e3e86c6446ba41d5c7166f042a5~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1546&h=370&s=135833&e=png&b=181818)

抓一次指标：

```bash
curl -s localhost:3000/metrics | head -20
```

这里会看到 `# HELP`、`# TYPE` 和指标值。默认指标已经在了。

【预期输出】

```text
# HELP nest_process_cpu_user_seconds_total Total user CPU time spent in seconds.
# TYPE nest_process_cpu_user_seconds_total counter
nest_process_cpu_user_seconds_total 0.42
# HELP nest_nodejs_eventloop_lag_p99_seconds ...
# TYPE nest_nodejs_eventloop_lag_p99_seconds gauge
nest_nodejs_eventloop_lag_p99_seconds 0.004
```

最该盯的是事件循环延迟：

```text
nest_nodejs_eventloop_lag_seconds
nest_nodejs_eventloop_lag_p99_seconds
```

这里数值涨到几十毫秒，说明有同步阻塞。CPU 使用率不一定高，但用户会觉得卡。

常见原因有同步 JSON 序列化大对象、正则回溯、同步哈希、大数组排序、一次性读大文件。

接着加 HTTP 指标。

用 interceptor 记录请求数、状态码和耗时：

`server-monitor/src/http-metrics.interceptor.ts`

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
    const route = `${ctx.getClass().name}.${ctx.getHandler().name}`;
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

这里用 controller 类名加方法名当 `route` 标签，比如 `ArticleController.findAll`。

这样标签基数低，也不依赖真实 URL。真实 URL 里带 id，每个 id 都会变成一条时间序列。

状态码用精确值，种类有限。参数错误记 400，服务端错误记 500。

`tap` 的 `next` 和 `error` 只会触发一个，计数器不会重复加。

注册全局拦截器：

`server-monitor/src/main.ts`

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';
import { HttpMetricsInterceptor } from './http-metrics.interceptor.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
app.useGlobalInterceptors(new HttpMetricsInterceptor());
app.enableCors({ origin: 'http://localhost:5173' });
await app.listen(3000);
```

这里让所有请求都经过指标拦截器，并允许 5173 的前端跨域请求。

打几次接口，再看计数器：

```bash
for i in $(seq 1 5); do
  curl -s -o /dev/null http://localhost:3000/
done
curl -s localhost:3000/metrics | grep 'http_requests_total{method="GET"'
```

这里的计数应该增加 5 次。没有增加就检查拦截器有没有注册。

【预期输出】

```text
http_requests_total{method="GET",route="/",status="404"} 5
```

然后让 Prometheus 来抓。

新建配置：

`server-monitor/prometheus.yml`

```yaml
global:
  scrape_interval: 15s

scrape_configs:
  - job_name: nest-api
    metrics_path: /metrics
    static_configs:
      - targets: ['host.docker.internal:3000']
```

这里每 15 秒抓一次。`host.docker.internal` 让容器里的 Prometheus 访问宿主机。

Linux 上要加 `--add-host=host.docker.internal:host-gateway`。不加就抓不到。

启动 Prometheus：

```bash
docker run -d --name prometheus -p 9090:9090 \
  --add-host=host.docker.internal:host-gateway \
  -v "$PWD/prometheus.yml:/etc/prometheus/prometheus.yml" \
  prom/prometheus:latest
```

这里会返回一个容器 ID。生产环境把 `latest` 换成固定版本，避免升级后行为变化。

浏览器打开 `http://localhost:9090/targets`，看到 `nest-api` 是 `UP`：

【预期输出】

```text
nest-api (1/1 up)
```

不是 `UP` 时，先看 Prometheus 的 `Status -> Targets`，再看容器能不能访问宿主机 3000 端口。

常用的查询有三个：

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

这里第一个查询算 QPS，第二个算 P95，第三个算错误率。

`histogram_quantile` 要先按 `le` 聚合，再算分位。顺序反了，结果不对。

最后做一个监控页面。

Prometheus 有 CORS 限制，前端直接请求会被浏览器拦。用 Nest 做一层代理：

`server-monitor/src/monitor.controller.ts`

```ts
import { Controller, Get } from '@nestjs/common';

@Controller('monitor')
export class MonitorController {
  private readonly base =
    process.env.PROMETHEUS_URL ?? 'http://localhost:9090';

  @Get('summary')
  async summary() {
    const [qps, p95, errorRate, lag] = await Promise.all([
      this.query('sum(rate(http_requests_total[5m]))'),
      this.query(
        'histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket[5m])))',
      ),
      this.query(
        'sum(rate(http_requests_total{status=~"5.."}[5m])) / sum(rate(http_requests_total[5m]))',
      ),
      this.query('nest_nodejs_eventloop_lag_p99_seconds'),
    ]);

    return { qps, p95, errorRate, lag };
  }

  private async query(expr: string): Promise<string> {
    const url = `${this.base}/api/v1/query?query=${encodeURIComponent(expr)}`;
    const response = await fetch(url);
    const json = (await response.json()) as {
      data?: { result?: Array<{ value?: [number, string] }> };
    };
    return json.data?.result?.[0]?.value?.[1] ?? '0';
  }
}
```

这里把 PromQL 放到后端，前端只拿格式化后的数字。

Prometheus 没启动或查询失败时，`result` 是空的，这里返回 `0`，页面不会白屏。

注册 controller：

`server-monitor/src/app.module.ts`

```ts
import { Module } from '@nestjs/common';
import { MetricsController } from './metrics.controller.js';
import { MonitorController } from './monitor.controller.js';

@Module({
  controllers: [MetricsController, MonitorController],
})
export class AppModule {}
```

这里把指标接口和监控接口都挂上。

前端用 Vite 创建：

```bash
pnpm create vite-plus server-monitor-web --template react-ts
cd server-monitor-web
pnpm install
```

这里创建 React 项目，开发服务默认跑在 `5173` 端口。

前端页面定时请求：

`server-monitor-web/src/Dashboard.tsx`

```tsx
import { useEffect, useState } from 'react';

interface Summary {
  qps: string;
  p95: string;
  errorRate: string;
  lag: string;
}

export default function Dashboard() {
  const [data, setData] = useState<Summary | null>(null);

  useEffect(() => {
    const load = () => {
      fetch('http://localhost:3000/monitor/summary')
        .then((res) => res.json())
        .then(setData);
    };

    load();
    const timer = window.setInterval(load, 5000);
    return () => window.clearInterval(timer);
  }, []);

  if (!data) return <p>加载中...</p>;

  return (
    <div>
      <p>QPS: {Number(data.qps).toFixed(2)}</p>
      <p>P95: {Number(data.p95).toFixed(3)}s</p>
      <p>5xx: {(Number(data.errorRate) * 100).toFixed(2)}%</p>
      <p>事件循环延迟：{Number(data.lag).toFixed(3)}s</p>
    </div>
  );
}
```

这里每 5 秒拉一次汇总，页面上的数字会跟着变。

数字都是字符串。转成 `Number` 再格式化，避免出现 `"0.0000001"` 这种原始值。

页面最后长这样：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c0f236a9efd64d6cb82e75eaa5335dea~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2656&h=1220&s=255530&e=png&b=fefefe)

有几个坑要提前避开。

| 写法 | 后果 |
| --- | --- |
| 用真实 URL 当 `route` 标签 | 序列数爆炸，Prometheus 内存打满 |
| 用户 id、订单 id 当标签 | 同上，几小时就能把监控搞挂 |
| 用 Gauge 记请求总数 | 重启归零，`rate()` 算不出来 |
| 忘了全局前缀 | 抓取 404，target 变成 down |
| Prometheus 容器访问 `localhost:3000` | 容器里的 localhost 是容器自己 |
| 上线后改指标名 | 面板、告警、历史数据全断 |
| 不加 `for` 就告警 | 抖一下响一次，值班直接静音 |
| 只记技术指标 | 故障时看不出用户受了什么影响 |
| 旧包 `prom-client` 和新包混用 | 注册表不是同一个，指标抓不到 |

`/metrics` 不要挂公网。Prometheus 走内网抓取，或者在 Nginx 上限制来源网段。

必须跨网时加 Basic Auth。Prometheus 的 `scrape_config` 原生支持，别用需要定时刷新的 JWT。

## 参考链接

- [Prometheus 官方文档](https://prometheus.io/docs/introduction/overview/)
- [Prometheus：配置](https://prometheus.io/docs/prometheus/latest/configuration/configuration/)
- [Prometheus：查询基础](https://prometheus.io/docs/prometheus/latest/querying/basics/)
- [@prometheus-io/client](https://www.npmjs.com/package/@prometheus-io/client)
- [Node 官方文档：os](https://nodejs.org/api/os.html)

- [Nest 官方文档：可观测性](https://docs.nestjs.com/observability/overview)
<!-- chapter-nav:start -->
---

← [11.13 Nest 的 REPL 模式](./124-Nest的REPL模式.md) · [返回教程目录](./README.md) · [12.01 需求分析与原型](./126-需求分析与原型.md) →
<!-- chapter-nav:end -->
