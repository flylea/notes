# 10.04 Docker 支持重启策略，是否还需要 PM2

第 5 章用 PM2 把会议室服务跑在 VPS 上：`pm2 start dist/main.js -i max`，开机自启，`pm2 monit` 看进程，`pm2 reload` 平滑重启。它解决的是“进程崩了谁来拉起、一台机器怎么榨干多核、日志去哪”这三个问题。

容器化之后，很自然会想把 PM2 也搬进镜像：

```dockerfile
CMD ["pnpm", "exec", "pm2-runtime", "start", "dist/main.js", "-i", "max"]
```

镜像能构建，容器能起来，`docker ps` 显示 `Up`。然后问题开始出现：`docker logs` 里是 PM2 的表格，不是应用日志；容器里 `pm2 list` 显示 4 个进程，`docker stats` 的 CPU 却是容器整体的 100%；`docker stop` 要等满 10 秒，日志里没有一句优雅退出；某个 worker 崩了 PM2 拉起来，Docker 完全不知道，健康检查还在返回 200，因为主进程活着。

这是两层机制在做同一件事，而且互相看不见。这一节把职责拆开：容器负责拉起和隔离，应用负责优雅退出，代理负责多副本和流量。

## 把 PM2 搬进容器后，谁在管什么

先看职责表：

| 职责 | 裸机 | 容器（Compose） | 容器（K8s） |
| --- | --- | --- | --- |
| 进程崩了拉起 | PM2 / systemd | `restart:` 策略 | kubelet + livenessProbe |
| 开机自启 | `pm2 startup` | `restart: unless-stopped` + Docker 自启 | 集群自身 |
| 多核利用 | `-i max` cluster | 多副本 + Nginx 上游 | 多 Pod + Service |
| 优雅退出 | PM2 发信号并等待 | `docker stop` 发 SIGTERM，`stop_grace_period` | `terminationGracePeriodSeconds` |
| 日志 | PM2 写文件 + logrotate | stdout/stderr + 驱动轮转 | stdout + 采集 DaemonSet |
| 零停机发布 | `pm2 reload` | 多副本滚动/蓝绿 | Deployment 滚动更新 |
| 健康判断 | `pm2 monit` 人眼 | `healthcheck` | readiness/liveness |

容器编排覆盖了 PM2 的每一项，而且做得更细：健康检查是探测，不是“进程在不在”；多副本能跨机器。在容器里同时用 PM2，等于给同一件事装了两套开关，而它们的状态互不同步。

最隐蔽的问题是故障被内层吞掉。PM2 cluster 里一个 worker 崩了，容器主进程没事，Docker 的 `restart` 不会触发，因为从 Docker 的视角看 PID 1 活得好好的。健康检查如果只探主进程，也会继续返回 200。

## restart 策略和 healthcheck

`restart` 有四个可选值：

| 值 | 容器退出后 | 手动 `docker stop` 后 | 说明 |
| --- | --- | --- | --- |
| `no`（默认） | 不重启 | 不重启 | 调试用 |
| `on-failure` | 非 0 退出码才重启，可加 `:5` 限次数 | 不重启 | 崩了才拉 |
| `always` | 总是重启 | 重启 | 最激进 |
| `unless-stopped` | 总是重启 | 不重启，直到手动 `start` | 生产默认 |

![容器生命周期与 restart](../../assets/1004-1-container-lifecycle.png)

> **图 10.04-1** 容器退出后是否进入 restarting，由 restart 策略决定。Docker 只看 PID 1；PM2 里面的 worker 崩了，Docker 看不见。来源：[iximiuz Labs](https://labs.iximiuz.com/challenges/docker-101-container-lifecycle)

三个细节必须知道。

第一，`on-failure` 看退出码。Node 收到 SIGTERM 默认退出码 143，`process.exit(0)` 是 0，未捕获异常是 1。手动 `docker stop` 会忽略 restart policy，容器不会自己回来；如果是容器内的进程自己收到 SIGTERM 并以 143 退出，`on-failure` 才会把它当成失败重启。

第二，restart policy 只在容器成功启动后生效。Docker 的定义是容器至少运行 10 秒，才会开始监控并执行重启策略，完全起不来的容器不会立刻进入重启循环。容器启动后再崩，仍会反复重启，日志也会持续累积；应用要在启动时校验配置、快速失败，并打出一条能看懂的日志。

第三，`restart` 只管容器进程，不管进程内部。PM2 的 worker 崩了，Docker 看不见，原因就是上面说的职责重叠。

`healthcheck` 也不会触发重启。它只做一件事：定期执行命令，把容器状态标成 `healthy` 或 `unhealthy`。它不杀进程、不重启容器、也不改变 `restart` 的行为。`unhealthy` 的用途只有三个：

- 让 `docker compose ps` 显示出来，给人看；
- 让 `depends_on: condition: service_healthy` 等到就绪；
- 让外部监控或负载均衡据此做决策。

Compose 里“不健康就重启”要自己实现，通常是一个看护容器或宿主脚本：

```bash
docker compose ps --format json \
  | jq -r '.[] | select(.Health=="unhealthy") | .Name' \
  | xargs -r -n1 docker restart
```

上面这段轮询所有容器，把不健康的挑出来重启。它适合临时兜底，不适合当生产编排：重启风暴、误判、并发重启都要自己处理。真正的 liveness 语义在 Swarm 和 K8s 里。

所以 `restart: unless-stopped` 只覆盖“进程退出”这一类故障。进程活着但死锁、卡死的情况，要么靠应用自检退出，要么靠外部看护。

## PID 1、优雅退出和多副本

容器把 PID 1 给了你的进程。PID 1 在 Linux 里有特殊语义：它负责回收孤儿子进程，内核也不会对它应用默认信号处理。进程没注册 SIGTERM 处理器，信号会被忽略。

Node 作为 PID 1 通常没问题，但如果你跑 `sh -c "node dist/main.js"` 或 PM2，PID 1 可能是 sh 或 pm2，SIGTERM 就不一定传到 Node。`docker stop` 只能等到超时后 SIGKILL。

两个办法。让 Docker 注入一个极小的 init：

```yaml
services:
  api:
    init: true
```

上面这行让 tini 成为 PID 1，负责转发信号和回收僵尸进程。生产镜像无脑开它不亏。

另一个办法是把 `CMD` 写成 exec 形式，直接跑 node：

```dockerfile
# 正确：node 是 PID 1，信号直达
CMD ["node", "dist/main.js"]

# 错误：sh 是 PID 1，很多 sh 不转发信号
CMD node dist/main.js
```

上面两种写法的差别不在引号，在 PID 1 是谁。exec 形式让 node 直接接管 PID 1，shell 形式多了一层 sh。

Docker 停容器的流程是：SIGTERM → 等 `stop_grace_period`（默认 10 秒）→ SIGKILL。应用要在这 10 秒内停止接受新请求、等在途请求完成、关闭数据库和 Redis 连接。

Nest 帮你做了一半：

```ts
// main.ts
app.enableShutdownHooks();
await app.listen(3000);
```

上面这行让 Nest 在 SIGTERM 时调用 `onModuleDestroy` 和 `onApplicationShutdown`。剩下的一半是等在途请求和关闭连接：

```ts
import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';

@Injectable()
export class ShutdownService implements OnApplicationShutdown {
  private readonly logger = new Logger(ShutdownService.name);
  private closing = false;

  async onApplicationShutdown(signal?: string): Promise<void> {
    if (this.closing) return;
    this.closing = true;
    this.logger.log(`收到 ${signal ?? 'shutdown'}：开始优雅退出`);

    await this.redis.quit().catch(() => undefined);
    await this.db.close().catch(() => undefined);

    this.logger.log('连接已关闭，退出');
    process.exitCode = 0;
  }
}
```

上面这段先关 Redis，再关数据库，最后把退出码设成 0。不要在这里立刻 `process.exit(0)`，那会跳过 Nest 的 HTTP server close 和其他清理。`stop_grace_period` 要大于清理耗时：

```yaml
services:
  api:
    stop_grace_period: 15s
```

上面这行给足在途请求和连接关闭的时间。小于清理耗时就会被 SIGKILL，日志断在半截，退出码变成 137。

多核不要再用 PM2 的 `-i max`。容器时代是一个容器一个 Node 进程，用副本数换并发：

```bash
docker compose up -d --scale api=3
docker compose ps
# 【预期输出】nest_example-api-1 / -2 / -3 三个容器
```

上面这条命令起三个副本。前提是不要写 `container_name`，也不要写固定的 `ports: 3000:3000`，三个副本抢一个宿主端口必然失败。副本前面放 Nginx，用服务名做上游。

## 迁移、资源和 checkpoint

PM2 的配置项迁到 Compose 时，职责被拆到不同层，没法按同名配置一一对应：

| PM2 | 容器等价物 | 备注 |
| --- | --- | --- |
| `pm2 start app.js` | `CMD ["node","dist/main.js"]` | exec 形式 |
| `-i max` | `--scale api=N` + 负载均衡 | 或用 K8s replicas |
| `pm2 restart` | `docker compose restart api` | 容器不重建 |
| `pm2 reload` | 滚动更新 / 多副本逐批重建 | 单容器做不到真正零停机 |
| `pm2 startup` | Docker 自启 + `restart: unless-stopped` | `systemctl enable docker` |
| `pm2 logs` | `docker compose logs -f api` | 前提是写 stdout |
| `pm2-logrotate` | `logging.options.max-size/max-file` | 或交给采集器 |
| `ecosystem.config.cjs` | `docker-compose.yml` | 声明式，进 git |

日志要交给 stdout。PM2 把应用日志重定向到自己的文件，`docker logs` 里只剩包装输出；日志轮转变成 PM2 的事，容器重启后目录可能又空了。容器里的应用只写 stdout/stderr，轮转交给驱动：

```yaml
services:
  api:
    logging:
      driver: json-file
      options:
        max-size: '20m'
        max-file: '5'
```

上面这段把单个日志文件限制在 20 MB，最多保留 5 个。不设上限，日志会把磁盘撑满。

内存限制和 Node 堆要一起调：

```yaml
services:
  api:
    mem_limit: 640m
    cpus: 1.5
```

```bash
NODE_OPTIONS=--max-old-space-size=512
```

上面两个数字要留出余量。`--max-old-space-size` 是 V8 堆上限，容器内存还包括 Buffer、native、栈和元空间。堆上限贴着容器限制，容器会被 OOM kill，而 Node 日志里没有任何报错。

连接池是乘出来的。`pool max = 10` 乘以 8 个副本就是 80 个连接，PG 默认 `max_connections=100`，很快就 `too many clients already`。副本数、每副本 pool max、PG 上限要一起算。

最后跑 checkpoint：

```bash
docker compose up -d api
docker compose exec api sh -c 'kill -9 1'
sleep 3 && docker compose ps api
# 【预期输出】STATUS 重新变成 Up，RESTARTS 计数 +1
```

上面这段验证 `restart: unless-stopped`。杀掉主进程后，Docker 应该把容器拉起来。

```bash
docker compose stop api
docker compose logs --tail=20 api
# 【预期输出】能看到“收到 SIGTERM：开始优雅退出”“连接已关闭，退出”

docker inspect --format '{{.State.ExitCode}}' $(docker compose ps -aq api)
# 【预期输出】0；如果是 137，说明被 SIGKILL
```

上面这段验证优雅退出。退出码 0 表示清理完成；137 表示 `stop_grace_period` 不够，或者根本没处理信号。

常见故障和恢复办法：

| 现象 | 原因 | 修法 |
| --- | --- | --- |
| `docker stop` 总要 10 秒 | 没处理 SIGTERM，或 PID 1 是 sh | 加 handler、`init: true`、exec 形式 CMD |
| 退出码 137 | 被 SIGKILL | 延长 `stop_grace_period` 或修清理逻辑 |
| 进程自己退出后又被拉起 | 143 被 `on-failure` 当成失败 | 正常退出用 `process.exitCode = 0`；手动 `docker stop` 不受 restart policy 影响 |
| 容器 Up 但应用 500 | PM2 worker 崩了，主进程活着 | 去掉 PM2，用健康检查 + 多副本 |
| `--scale` 报端口冲突 | 写了 `ports: 3000:3000` | 改 `expose`，由前置代理转发 |
| 多副本 `container_name` 冲突 | 固定名字只能有一个 | 删掉 `container_name` |
| `docker logs` 没有应用日志 | 日志写文件或被 PM2 接管 | 应用只写 stdout，去掉 PM2 |
| 磁盘被日志撑满 | 没设轮转 | `logging.options.max-size/max-file` |
| 重启日志刷屏 | 应用启动即崩，反复重启 | 启动时校验配置并快速失败，配告警 |

PM2 仍然有用，只是要用在合适的层。裸机 VPS 上它仍然好用；容器里把拉起、日志、多核交给 Docker 和编排层，应用只负责优雅退出。

<!-- chapter-nav:start -->
---

← [10.03 Docker 容器通信：桥接网络](03-Docker容器通信-桥接网络.md) · [返回教程目录](../../README.md) · [10.05 搭建私有 Docker 镜像仓库](05-搭建私有Docker镜像仓库.md) →
<!-- chapter-nav:end -->
