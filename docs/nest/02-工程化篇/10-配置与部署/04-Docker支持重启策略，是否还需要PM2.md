# 10.04 Docker支持重启策略，是否还需要PM2

第 5 章（05.06）我们用 PM2 把会议室预订服务跑在了 VPS 上：`pm2 start dist/main.js -i max`，开机自启，`pm2 monit` 看进程，`pm2 reload` 平滑重启。那套东西解决的是「Node 进程崩了谁来拉起、一台机器怎么榨干多核、日志去哪」这三个问题。

于是很自然的下一步：既然要容器化，就把 PM2 也搬进镜像。

```dockerfile
# 反例：容器里再套一层 PM2
CMD ["pnpm", "exec", "pm2-runtime", "start", "dist/main.js", "-i", "max"]
```

镜像能构建，容器能起来，`docker ps` 显示 `Up`。然后你会遇到一连串小问题：`docker logs` 里看到的不是应用的日志，而是 PM2 的表格；容器里 `pm2 list` 显示 4 个进程，`docker stats` 的 CPU 却是容器整体的 100%；`docker stop` 之后容器要等满 10 秒才退出，日志里没有一句「graceful shutdown」；某个 worker 崩了 PM2 拉起来，但 Docker 完全不知道，健康检查还在返回 200——因为主进程活着。

这些都不是 bug，是**两层机制在做同一件事，而且互相看不见对方**。

> **图 10.04-1** 裸机时代 PM2 一人分饰五角；容器时代这五个角色被拆给了不同层。

```mermaid
flowchart TB
  subgraph A["裸机 + PM2"]
    P1["拉起进程"]
    P2["多核利用（cluster）"]
    P3["日志收集与轮转"]
    P4["优雅重启/零停机"]
    P5["开机自启"]
    PM["PM2"] --> P1 & P2 & P3 & P4 & P5
  end
  subgraph B["容器编排"]
    D1["拉起进程 → restart policy / kubelet"]
    D2["多核利用 → 多副本 + 负载均衡"]
    D3["日志 → stdout + 驱动轮转"]
    D4["零停机 → 滚动更新"]
    D5["开机自启 → restart unless-stopped"]
  end
```

## 先分清职责

把「谁负责什么」列清楚，答案就出来了：

| 职责 | 裸机 | 容器（Compose） | 容器（K8s） |
| --- | --- | --- | --- |
| 进程崩了拉起 | PM2 / systemd | `restart:` 策略 | kubelet + livenessProbe |
| 开机自启 | `pm2 startup` | `restart: unless-stopped` + Docker 服务自启 | 集群自身 |
| 多核利用 | `-i max` cluster | 多副本 + Nginx 上游 | 多 Pod + Service |
| 优雅退出 | PM2 发信号并等待 | `docker stop` 发 SIGTERM，`stop_grace_period` | `terminationGracePeriodSeconds` |
| 日志 | PM2 写文件 + logrotate | stdout/stderr + 驱动轮转 | stdout + 采集 DaemonSet |
| 零停机发布 | `pm2 reload` | 滚动/蓝绿（多副本） | Deployment 滚动更新 |
| 健康判断 | `pm2 monit` 人眼 | `healthcheck` | readiness/liveness |

容器编排把 PM2 的每一项都覆盖了，而且做得更细（健康检查是探测而不是「进程在不在」，多副本能跨机器）。**在容器里同时用 PM2，等于给同一件事装了两套开关**：一套是 Docker 的，一套是 PM2 的，而它们的状态互不同步。

## restart policy 的语义，比想象中细

```yaml
services:
  api:
    restart: unless-stopped
```

四个可选值：

| 值 | 容器退出后 | 手动 `docker stop` 后 | 说明 |
| --- | --- | --- | --- |
| `no`（默认） | 不重启 | 不重启 | 调试用 |
| `on-failure` | 非 0 退出码才重启，可加 `:5` 限次数 | 不重启 | 「崩了才拉」，退出码 0 视为正常结束 |
| `always` | 总是重启 | 重启（守护进程重启后也会起来） | 最激进 |
| `unless-stopped` | 总是重启 | **不重启**，直到你手动 `start` | 生产默认 |

三个必须知道的细节：

1. **`on-failure` 看退出码**。Node 收到 SIGTERM 默认退出码 143，`process.exit(0)` 是 0，未捕获异常是 1。用 `on-failure` 时，143 会被当成"失败"重启一次——如果你本来就想在停机维护时让它停住，就会看到刚 `docker stop` 它又起来了。
2. **Docker 没有指数退避**。进程起来就崩、崩了又起，会以秒级频率循环，`docker logs` 刷满、CPU 空转。K8s 有 `CrashLoopBackOff` 自动退避，Docker 没有；只能靠应用启动时就 `process.exit(1)` 并让日志可读，靠人/告警发现。
3. **`restart` 只管容器进程，不管进程内部**。PM2 cluster 模式里一个 worker 崩了，容器主进程没事，`restart` 不会触发——因为从 Docker 的视角看，PID 1 活得好好的。这正是「套 PM2」最隐蔽的坑：**故障被内层吞掉，外层看不见**。

## healthcheck 不会触发重启

这是很多人对 Docker 的误解：以为容器「不健康」会被自动重启。**不会。**

`healthcheck` 只做一件事：定期执行命令，把容器状态标成 `healthy` 或 `unhealthy`。它不杀进程、不重启容器、也不改变 `restart` 策略的行为。`unhealthy` 的唯一用途是：

- 让 `docker compose ps` 显示出来，给人看；
- 让 `depends_on: condition: service_healthy` 等到就绪；
- 让外部看护者（监控、负载均衡、K8s 的 probe 系统）据此做决策。

在 Compose 里，**「不健康就重启」需要自己实现**，通常是一个看护容器或用宿主上的脚本轮询：

```bash
# 宿主上的 cron / systemd timer：发现 unhealthy 就重启
docker compose ps --format json | jq -r '.[] | select(.Health=="unhealthy") | .Name' |
  xargs -r -n1 docker restart
```

Swarm 和 K8s 才内建了「probe 失败 → 重启/摘流量」：

| 平台 | 不健康时 |
| --- | --- |
| Docker + Compose | 只标记状态，不重启（需外部看护） |
| Swarm | `healthcheck` 失败会重建 task |
| K8s | `livenessProbe` 失败重启容器；`readinessProbe` 失败摘掉流量但不重启 |

所以在 Compose 环境里，`restart: unless-stopped` 只能覆盖「进程退出」这一类故障；**进程活着但卡死/死锁**的情况必须靠 liveness 类看护或应用自检退出（例如启动时自己发现依赖不可用就 `process.exit(1)`，让 restart 策略接手）。

## 一个容器一个进程，为什么这么重要

容器把 PID 1 给了你的进程。PID 1 在 Linux 里有特殊语义：它负责回收孤儿子进程（reap），并且**内核不会对 PID 1 应用默认信号处理**——如果进程没注册 SIGTERM 处理器，信号会被忽略。

Node 应用作为 PID 1 通常没问题（Nest 有 shutdown hooks），但如果你在容器里跑 shell 脚本、`sh -c "node dist/main.js"`、或者 PM2，PID 1 可能是 sh 或 pm2，SIGTERM 就不一定传到 Node 了，`docker stop` 只能等到超时后 SIGKILL。

两个办法：

```yaml
services:
  api:
    # 让 Docker 注入一个极小的 init（tini）作为 PID 1，负责转发信号与回收僵尸
    init: true
```

或者把 `CMD` 写成 exec 形式、直接跑 node：

```dockerfile
# 正确：node 就是 PID 1，信号直达
CMD ["node", "dist/main.js"]

# 错误：sh 是 PID 1，信号需要 sh 转发（很多 sh 不转发）
CMD node dist/main.js
```

`init: true` 还有一个作用：回收僵尸进程。Node 作为 PID 1 不会自动 reap 所有孤儿（它只 wait 自己 spawn 的），跑久了 `ps` 里会出现 `<defunct>`，极端情况下耗尽 PID 表。生产镜像无脑开 `init: true` 不亏。

## 多核：cluster 换成多副本

PM2 的 `-i max` 是在**一个容器里** fork 多个 Node 进程。这带来三个问题：

1. **资源上限不可控**。容器设了 `cpus: 2`，里面 8 个 worker 抢 2 核，每个都慢。
2. **故障不可观测**。前面说的「worker 崩了外层不知道」。
3. **滚动发布不可行**。一个容器就是一个整体，`pm2 reload` 是进程级重启，容器不会重建，镜像里的旧代码可能残留（PM2 从磁盘读，热重载语义和容器不可变镜像冲突）。

容器时代的做法：**一个容器一个 Node 进程，用副本数换并发**。

```yaml
services:
  api:
    build: .
    # 不要写 container_name：多副本时名字会冲突
    expose:
      - '3000'
    # 不要写固定的 ports：三个副本抢一个宿主端口必然失败
    restart: unless-stopped
    deploy:
      replicas: 3        # 仅 swarm 生效；compose 用 --scale
```

Compose 里用命令行缩放：

```bash
docker compose up -d --scale api=3
docker compose ps
# example-api-1 / -2 / -3 三个容器，各自 3000，宿主不映射端口
```

三个副本怎么被访问？前面放 Nginx：

```nginx
upstream api_upstream {
  server api:3000;          # compose 的 DNS 会把服务名解析成所有副本 IP
  # 或者显式列：server example-api-1:3000; ...
}
server {
  listen 80;
  location / { proxy_pass http://api_upstream; }
}
```

`server api:3000` 在 compose 网络里会解析出**多个 A 记录**，Nginx 解析到哪个取决于启动顺序，所以要配合 `resolver 127.0.0.11 valid=10s;` 和变量写法，或者在容器扩缩后 `nginx -s reload`。这部分在生产 Compose 章节（064）会展开。

## 优雅退出：真正需要自己写的部分

Docker 停容器的流程是：`SIGTERM` → 等 `stop_grace_period`（默认 10 秒）→ `SIGKILL`。你的应用要在这 10 秒内做完三件事：

1. 停止接受新请求（`server.close()`）
2. 等在途请求完成（有上限）
3. 关闭数据库连接、Redis 连接、释放锁

Nest 帮你做了一半：

```ts
// main.ts
app.enableShutdownHooks();   // 让 Nest 在 SIGTERM 时调用 onModuleDestroy/onApplicationShutdown
await app.listen(3000);
```

剩下的一半是「等在途请求」，要在 `onApplicationShutdown` 里做，并且**不要** `process.exit(0)` 抢在清理完成之前：

```ts
// src/common/lifecycle/shutdown.service.ts
import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { Database } from '../database/database.service.js';
import { RedisService } from '../../redis/redis.service.js';

@Injectable()
export class ShutdownService implements OnApplicationShutdown {
  private readonly logger = new Logger(ShutdownService.name);
  private closing = false;

  constructor(
    private readonly db: Database,
    private readonly redis: RedisService,
  ) {}

  async onApplicationShutdown(signal?: string): Promise<void> {
    if (this.closing) return;
    this.closing = true;
    this.logger.log(`收到 ${signal ?? 'shutdown'}：开始优雅退出`);

    // 1) 这里不要立刻 process.exit，让 Nest 先把 HTTP server close 掉
    // 2) 关闭长连接：DB 池、Redis
    await this.redis.quit().catch(() => undefined);
    await this.db.close().catch(() => undefined);

    this.logger.log('连接已关闭，退出');
    // 3) 显式 0 退出：配合 restart: on-failure 时不会被误判为崩溃
    process.exitCode = 0;
  }
}
```

配套 compose：

```yaml
services:
  api:
    stop_grace_period: 15s     # 给足在途请求与连接关闭的时间
```

要点：

- `stop_grace_period` 小于清理耗时 → 被 SIGKILL，日志断在半截。
- 退出码 0 与 143：默认 Node 收到 SIGTERM 退出码是 143；如果你用 `restart: on-failure` 又希望在维护停机时不重启，就在 handler 里 `process.exitCode = 0`。
- 别在 `SIGTERM` handler 里 `process.exit(0)`：那会跳过 `app.close()` 的清理，连接没关、锁没释放。

## 日志：交给 stdout，别再自己轮转

PM2 时代日志写 `~/.pm2/logs/*.log`，用 `pm2-logrotate` 切割。容器时代：

- 应用（含 Nest 的 `Logger`）**只写 stdout/stderr**；
- Docker 的日志驱动收集，json-file 驱动加轮转上限：

```yaml
services:
  api:
    logging:
      driver: json-file
      options:
        max-size: '20m'
        max-file: '5'
```

- 或者换成 `local` 驱动（更省空间），再上 Loki/CloudWatch/ELK 做聚合。

容器里跑 PM2 会让这条链断掉：PM2 把应用日志重定向到自己的文件，`docker logs` 里只剩 PM2 的包装输出；日志轮转变成 PM2 的事，而 PM2 在容器里重启后日志目录可能又空了。**容器化的第一原则是「进程把日志吐到 stdout」**，这一点 PM2 天然违背。

## 那什么时候 PM2 还合理

不是「PM2 没用了」，而是**用错了层**：

| 场景 | 推荐 |
| --- | --- |
| 裸机 / 传统 VPS，不用容器 | PM2 仍然好用：`ecosystem.config.cjs` + `pm2 startup` + `pm2 reload` |
| 容器 + Compose | 去掉 PM2：`restart` + 多副本 + Nginx |
| 容器 + K8s | 去掉 PM2 和 Nginx 一部分：Deployment 副本 + Service + Probe |
| 老项目过渡期，同一镜像要兼容容器/裸机 | 用 `pm2-runtime`（前台模式）而不是 `pm2 start`；并接受日志与信号的部分损失 |
| 需要在容器里跑多个异构进程（不推荐） | 拆成两个容器，用 compose 编排 |

一个实用的判断：**看你的"重启"是谁在管**。如果镜像里既有 `restart: always` 又有 PM2 的 `autorestart`，那一定有一层是多余的；如果 PM2 的 worker 崩了 Docker 不知道，那 PM2 正在隐藏故障。

## 从 ecosystem.config.cjs 迁到 compose

第 5 章（05.06）的 PM2 配置大概长这样：

```js
// ecosystem.config.cjs（旧）
module.exports = {
  apps: [{
    name: 'meeting-booking',
    script: 'dist/main.js',
    instances: 'max',
    exec_mode: 'cluster',
    max_memory_restart: '512M',
    env: {
      NODE_ENV: 'production',
      PORT: 3000,
      DATABASE_URL: 'postgresql://meeting:meeting@127.0.0.1:5432/meeting_booking',
    },
    out_file: './logs/out.log',
    error_file: './logs/error.log',
    time: true,
  }],
};
```

逐项映射到 compose，得到的不是「同样的东西」，而是**职责被拆到不同层**：

```yaml
services:
  api:
    build: .
    environment:
      NODE_ENV: production
      PORT: '3000'
      DATABASE_URL: postgresql://meeting:meeting@postgres:5432/meeting_booking
    init: true
    restart: unless-stopped
    stop_grace_period: 15s
    mem_limit: 640m                 # 比 max_memory_restart 更硬：超了直接 OOM kill
    logging:
      driver: json-file
      options:
        max-size: '20m'
        max-file: '5'
    healthcheck:
      test: ['CMD', 'node', '-e', "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
      interval: 10s
      timeout: 3s
      retries: 5
      start_period: 20s

  # instances: 'max' → 多副本
  # docker compose up -d --scale api=4
```

几个语义差异值得单独说：

- `max_memory_restart: '512M'` 是「软重启」：PM2 发现超了，优雅重启进程。`mem_limit: 640m` 是硬限制：超了内核 OOM killer 直接杀容器，然后 `restart` 拉起。后者更接近生产真实情况（K8s 的 memory limit 同理），但**更暴力**——所以 Node 自己的堆上限要配得比容器限制低，见下一节。
- `out_file`/`error_file` 在容器里没有意义，统一走 stdout + 日志驱动。
- `time: true` 的时间戳由应用日志格式负责（例如 Nest 的 `Logger` 输出 ISO 时间），或交给日志驱动/采集器。
- `instances: 'max'` 换成副本数；`exec_mode: 'cluster'` 不再需要，因为每个容器都是独立进程。

## 资源限制与 Node 堆：两个数字要一起调

容器内存限制和 Node 的堆上限是两套独立的数字，配错了会得到「容器被 OOM kill，但 Node 日志里没有任何报错」。

```yaml
services:
  api:
    mem_limit: 640m
    cpus: 1.5
```

```bash
# 让 Node 的堆上限低于容器限制，留出堆外内存（Buffer、native、栈、元空间）
NODE_OPTIONS=--max-old-space-size=512
```

经验值：**`--max-old-space-size` 要明显低于容器内存限制，给堆外内存留出余量**。老版本 Node 会读 cgroup 自动推断，但在容器里推断不总是准（尤其是 `--memory` 与 `-m` 混用、或 Node 版本较老时），显式设置最稳。

CPU 同理：`cpus: 1.5` 是 CFS 配额，Node 看到的 `os.cpus()` 仍是宿主的核数。如果你的代码用 `os.cpus().length` 决定 worker 数/连接池大小，就会严重超配——**在容器里要用 `cpus` 限制而不是核数**。数据库连接池大小是最常见的踩坑点：`pool max = 10` 乘以 8 个副本就是 80 个连接，PG 默认 `max_connections=100`，很快就 `too many clients already`。

一个可用的配比（会议室项目规模）：

| 副本数 | 每副本 pool max | PG `max_connections` |
| --- | --- | --- |
| 2 | 10 | 100 |
| 3 | 10 | 100 |
| 4 | 5 | 100（留给运维/迁移连接） |

连接池是乘出来的，不是加出来的——这句话在压测时会被反复验证。

## 迁移对照表

| PM2 | 容器等价物 | 备注 |
| --- | --- | --- |
| `pm2 start app.js` | `CMD ["node","dist/main.js"]` | exec 形式，别用 sh -c |
| `-i max` | `--scale api=N` + 负载均衡 | 或用 K8s replicas |
| `pm2 restart` | `docker compose restart api` | 容器不重建，镜像不变 |
| `pm2 reload`（零停机） | 滚动更新 / 多副本逐批重建 | 单容器做不到真正零停机 |
| `pm2 startup` | Docker 服务开机自启 + `restart: unless-stopped` | `systemctl enable docker` |
| `pm2 logs` | `docker compose logs -f api` | 前提：应用写 stdout |
| `pm2-logrotate` | `logging.options.max-size/max-file` | 或日志驱动交给采集器 |
| `pm2 monit` | `docker stats` + `healthcheck` + 指标 | 生产要真实指标，不是 `top` |
| `ecosystem.config.cjs` | `docker-compose.yml` | 声明式，进 git |
| `pm2 save` | 无 | 容器可重建，无需保存进程列表 |

## checkpoint

```bash
# 1) 崩溃自动重启：杀掉主进程，看容器是否自己回来
docker compose up -d api
docker compose exec api sh -c 'kill -9 1'
sleep 3 && docker compose ps api
# 预期：STATUS 重新变成 Up（restart: unless-stopped 生效），RESTARTS 计数 +1

# 2) 优雅退出：手动停止，观察日志与退出码
docker compose stop api
docker compose logs --tail=20 api
# 预期：能看到「收到 SIGTERM：开始优雅退出」「连接已关闭，退出」

docker inspect --format '{{.State.ExitCode}}' $(docker compose ps -aq api)
# 预期：0（若为 137 = 被 SIGKILL，说明 stop_grace_period 不够或没处理信号）

# 3) 多副本 + 负载均衡
docker compose up -d --scale api=3
docker compose ps api
# 预期：三个容器；宿主没有 api 的端口映射（expose 而非 ports）
# 通过 Nginx 连打 10 次，看是否分发到不同副本（各副本在启动日志打印随机 id）

# 4) 反例：容器里的 PID 1 是 sh 时信号丢失
docker run --rm -d --name sigtest node:24-bookworm-slim sh -c 'node -e "process.on(\"SIGTERM\",()=>console.log(\"got\"));setInterval(()=>{},1000)"'
docker stop sigtest && docker logs sigtest
# 预期：没有 "got" —— 信号被 sh 吞了；改成 CMD ["node", ...] 或加 init: true 就正常
```

## 坑表

| 现象 | 原因 | 修法 |
| --- | --- | --- |
| `docker stop` 总要 10 秒，日志无退出记录 | 进程没处理 SIGTERM，或 PID 1 是 sh | 加 SIGTERM handler、`init: true`、exec 形式 CMD |
| 退出码 137 | 被 SIGKILL | 延长 `stop_grace_period` 或修清理逻辑 |
| 用 `on-failure` 后 stop 又自己起来 | SIGTERM 退出码 143 被当失败 | handler 里 `process.exitCode = 0`，或改 `unless-stopped` |
| 容器 Up，但应用 500 | PM2 worker 崩了，主进程活着 | 去掉 PM2，改用健康检查 + 多副本 |
| `--scale` 报端口冲突 | 写了 `ports: 3000:3000` | 改 `expose` 或去掉映射，由前置代理转发 |
| 多副本后 `container_name` 冲突 | 固定名字只能有一个 | 删掉 `container_name` |
| `docker logs` 里没有应用日志 | 日志写文件/被 PM2 接管 | 应用只写 stdout；去掉 PM2 |
| 磁盘被日志撑满 | 没设轮转 | `logging.options.max-size/max-file` |
| 重启风暴刷屏 | Docker 无退避，应用启动即崩 | 启动时做配置校验并快速失败，配告警 |
| 容器里 `pm2 monit` CPU 100% | 容器 CPU limit 分摊到多 worker | 一个容器一个进程 |

<!-- chapter-nav:start -->
---

← [10.03 Docker容器通信的最简单方式：桥接网络](03-Docker容器通信的最简单方式：桥接网络.md) · [本章目录](README.md) · [10.05 搭建私有Docker镜像仓库](05-搭建私有Docker镜像仓库.md) →
<!-- chapter-nav:end -->
