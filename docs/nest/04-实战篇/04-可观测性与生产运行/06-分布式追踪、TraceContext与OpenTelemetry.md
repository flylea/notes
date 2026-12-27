# 分布式追踪、TraceContext与OpenTelemetry

接口在开发机能返回 200，不代表部署后一直可用。
进程可能还活着但数据库连接已经断开，也可能正在退出时又被负载均衡送进新请求。
生产运行需要把存活、就绪、日志、指标、退出和恢复分别设计清楚。

## 存活探针和就绪探针回答不同问题

存活探针回答“进程是不是卡死了”。
它只检查应用进程能否响应，返回 200 即可；失败时平台重启容器。
就绪探针回答“现在能不能处理业务请求”。
它检查必要依赖是否可用，数据库断开时返回 503，让负载均衡暂时摘掉流量。

![生产运行中的请求观测、存活就绪探针与优雅退出](../../assets/32-production-loop.png)

*图 1：请求用 requestId 串联日志，指标反映整体趋势；liveness 决定是否重启，readiness 决定是否接收流量，SIGTERM 决定怎样收尾。*

示例工程暴露三个公开健康接口：

```text
GET /api/health         # 简单的服务和运行时间信息
GET /api/health/live    # 进程存活，只要应用能响应就返回 200
GET /api/health/ready   # 必要依赖检查，数据库不可用时返回 503
```

就绪检查不要只写 `return { status: 'ok' }`。
OOM、网络策略变化或数据库维护时，进程仍然活着，但业务已经无法完成。
示例用一条最小 SQL 验证 PostgreSQL 连接：

```ts
async ready() {
  try {
    const plan = this.db.raw.sql`SELECT 1 AS ok`
      .returnsRow({ ok: { codecId: 'pg/int4@1', nullable: false } })
      .build();
    await this.db.query(plan);
  } catch {
    throw new ServiceUnavailableException('数据库暂不可用');
  }

  return {
    status: 'ok',
    checks: {
      database: 'up',
      redis: this.redis.isAvailable ? 'up' : 'disabled',
    },
  };
}
```

全局异常过滤器会隐藏 5xx 的内部 `message`，客户端看到统一的 `Service Unavailable`，具体数据库错误只保留在服务端日志里。

Redis 在当前项目里是可降级依赖，未配置或断开时统计接口直接查数据库，所以就绪检查把它记为 `disabled`，不因为缓存不可用就摘掉全部流量。
如果某个功能把 Redis 作为必需存储，应该把对应检查改成必需，而不是让所有接口继续返回成功。

就绪检查应该短小、只查本地必要依赖，不要在下发请求时调用外部支付或短信服务。
探针超时时间要大于数据库正常查询时间，又短于负载均衡的健康检查周期。
探针接口本身也要限流或限制访问来源，避免被外部高频请求拖慢。

## 收到 SIGTERM 后完成收尾

容器停止时，Docker 或编排平台向主进程发送 `SIGTERM`。
如果入口写成 `sh -c "node dist/main.js"`，信号可能停在 shell，应用收不到停止通知；使用 `CMD ["node", "dist/main.js"]` 可以让 Node.js 接收信号。

NestJS 需要显式开启关闭钩子，示例在 `main.ts` 中调用：

```ts
app.enableShutdownHooks();
```

开启后，收到信号会触发模块和 Provider 的关闭生命周期。
数据库模块在 `onApplicationShutdown` 中关闭 Prisma 连接池，Redis 服务在 `onModuleDestroy` 中执行 `quit()`；HTTP 服务器停止接收新请求，等待已经进入的请求完成。

```ts
@Injectable()
class DatabaseLifecycle implements OnApplicationShutdown {
  async onApplicationShutdown(): Promise<void> {
    await closeDb();
  }
}
```

关闭顺序要避免“连接先断了，在途查询还在跑”。
`closeDb()` 在没有访问过数据库时直接返回，已经创建连接池时等待正在执行的查询和事务结束，再关闭池。

配置 `stop_grace_period: 30s` 可以给容器 30 秒收尾时间，超过时间平台会发送更强制的终止信号，因此应用的长任务要有自己的超时和中断检查。

## 用 requestId、日志和指标看清运行状态

每个请求需要一个可以串联日志的标识。
示例中间件优先复用长度不超过 128 的 `x-request-id`，没有就生成 UUID，并把值写回响应头；异常过滤器会把同一个 ID 写进错误响应和服务端日志。
业务代码要记录请求级日志时，把请求对象上的这个 ID 继续传下去。

结构化日志至少包含时间、级别、`requestId`、HTTP 方法、路径、状态码和耗时。
错误日志记录异常类型和堆栈，业务日志记录订单或预订 ID，不记录密码、访问令牌、刷新令牌、完整 Cookie 或整个请求体。

日志写入标准输出，由容器平台收集和检索，不把日志文件长期写在容器层里。
多个服务需要串联调用时，可以在请求头中传递 W3C trace context，或接入 OpenTelemetry。

一条结构化请求日志可以长这样：

```json
{
  "level": "info",
  "time": "2026-12-25T08:00:00.000Z",
  "requestId": "7f6a6d6e-...",
  "method": "POST",
  "path": "/api/bookings",
  "status": 201,
  "durationMs": 42
}
```

指标看整体趋势，日志看具体一次请求。
基础指标至少包括请求量、5xx 比例、p95 延迟、就绪检查失败次数、数据库连接池等待和任务队列积压。
Node.js 服务还可以观察事件循环延迟和内存使用，但不要一开始就收集上百个指标。

告警要围绕用户能感受到的症状设置。
例如连续 5 分钟 5xx 比例超过 1%、连续 10 分钟 p95 延迟超过 500 ms、readiness 持续失败、队列积压超过阈值。

告警要附上排查入口：最近发布版本、错误率面板、日志查询条件和数据库连接状态。
不要对每一次单请求超时都触发电话告警，否则团队会很快忽略通知。

## SLO、备份、密钥和发布回滚

SLO 是对外承诺的服务目标，例如“过去 30 天 99.9% 的请求成功”或“95% 的预订查询在 300 ms 内返回”。

99.9% 的 30 天错误预算约为 43 分钟，发布导致长时间不可用会消耗预算，团队应据此决定发布窗口和回滚速度。
SLO 用真实指标计算，不用主观的“系统很稳定”。

PostgreSQL 是业务事实的存放地，备份必须覆盖数据库、上传文件和必要的配置。
备份命令先在服务器上创建目录，再执行：

```bash
mkdir -p backups
docker compose --env-file .env.production -f deploy/compose.yaml \
  exec -T postgres pg_dump -U meeting -Fc meeting_booking \
  > backups/meeting_booking-$(date +%Y%m%d%H%M).dump
```

备份文件要加密并复制到另一个故障域，按保留策略清理旧文件。
恢复演练先恢复到新数据库，确认表和行数，再决定是否切回生产库。
恢复命令会覆盖目标数据库，执行前必须确认目标名称、备份时间和停机窗口，不要在生产库上直接试。

密钥只通过环境变量或密钥管理系统注入。
`.env.production` 权限设为 600，不提交到版本库，不进入镜像层，不打印到日志。

轮换 `JWT_SECRET` 会让现有访问令牌全部失效，需要提前安排重新登录；数据库密码变更要先更新数据库用户，再更新应用环境变量并滚动重启 API。

发布使用不可变镜像标签，更新后先检查 `/api/health/ready`，再让 Nginx 接收流量。
回滚镜像前确认数据库结构仍然兼容旧版本；如果新版本已经写入旧代码无法理解的字段，单独回滚镜像解决不了问题。

发布、备份、密钥轮换和回滚都要有负责人和记录，不能只依赖某个人记得做过什么。

## 本章小结

liveness 检查进程是否活着，readiness 检查业务依赖是否可用，Redis 这类可选依赖不应误伤全部流量。
应用收到 `SIGTERM` 后要停止接收新请求、等待在途请求、关闭 Prisma 和 Redis 连接再退出。

requestId、结构化日志和少量关键指标组成可观测性基础，SLO、告警、备份恢复演练和密钥管理决定生产系统能否长期稳定运行。

## 参考链接

- [Kubernetes: Liveness, Readiness and Startup Probes](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/)
- [NestJS Lifecycle Events](https://docs.nestjs.com/fundamentals/lifecycle-events)
- [OpenTelemetry Documentation](https://opentelemetry.io/docs/)
- [Google SRE: Service Level Objectives](https://sre.google/sre-book/service-level-objectives/)
- [PostgreSQL Backup and Restore](https://www.postgresql.org/docs/17/backup.html)

---

← [第 120 章 存活/就绪探针、SIGTERM 与优雅退出](./03-优雅退出、在途请求与资源关闭.md) · [返回教程目录](../../README.md) · [第 122 章 备份恢复、密钥轮换、SLO 与告警](./13-备份恢复、密钥轮换与故障演练.md) →
