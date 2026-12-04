# 看得见才算跑起来

容器起来不等于服务可用。进程还在，接口可能已经返回 500；进程退了，`docker ps -a` 里只剩一行退出记录。

判断服务好不好，要看三个出口：日志说了什么、健康检查什么状态、指标往哪个方向走。这一章把三个出口接上，每个出口给一条能直接用的做法。

![日志、健康检查与指标的三个出口](assets/18-1-oom-and-logs.svg)

> **图 18-1** 日志写文件、健康检查看状态、指标看趋势。

## 日志写成一行一个 JSON

先改应用，让每条日志是一行 JSON，并且写标准输出。下面的服务用 `node:22-slim` 跑：

```javascript
const http = require('node:http');

const log = (level, msg, extra = {}) =>
  process.stdout.write(JSON.stringify({ ts: new Date().toISOString(), level, msg, ...extra }) + '\n');

http.createServer((req, res) => {
  log('info', 'request', { path: req.url, method: req.method });
  res.end('ok\n');
}).listen(3000, '0.0.0.0', () => log('info', 'listening', { port: 3000 }));
```

一行一条记录，时间和级别都在固定位置。`jq` 能筛，采集器能解析，检索时不用正则猜格式。

写标准输出这一条不能省。Docker 只收容器里 1 号和 2 号文件描述符，应用把日志写进 `/var/log/app.log`，`docker logs` 就是空的。

```bash
docker logs --since 30m --tail 200 app
docker logs -f --since 5m app
```

> **判读** 看到输出里只有零星几行，就说明这段时间应用几乎没往标准输出写东西，问题在应用侧。如果看到更早的行很多、`--since` 之后一条没有，则说明请求已经不再打进来，往上一层查代理。

`--since` 回放一段时间，`--tail` 只留末尾若干行，`-f` 持续跟输出。三个参数能组合，排障时先 `--tail 200` 看尾部，再决定要不要 `-f`。

日志落盘由日志驱动负责。默认驱动是 `json-file`，默认不轮转，写多少存多少。一个死循环打日志的服务，几天就能把磁盘写满，`dockerd` 跟着起不来。加上限：

```yaml
services:
  app:
    image: [REGISTRY]/app:[TAG]
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"
```

`max-size` 是单个文件的上限，`max-file` 是最多留几个。这组配置下，一个容器最多占 30 MB，写满就换文件，最旧的删掉。

同样的两项也能写进 `/etc/docker/daemon.json` 的 `log-opts`，当作全机默认。改完重启 `dockerd` 生效。

> **判读** 看到 `docker inspect -f '{{.HostConfig.LogConfig}}' app` 的输出里带 `max-size:10m`，就说明设置落到了容器上。如果只看到 `json-file` 而配置为空，则说明这条没生效，回去查 compose 的缩进。

## 健康检查说清还活着吗

`docker ps` 的 `STATUS` 列只证明进程在跑。进程在跑、接口全 500，这一列照样是 `Up`。要区分这两种情况，加健康检查。

在 Dockerfile 里写：

```dockerfile
FROM node:22-slim
WORKDIR /app
COPY server.js .
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
```

`--interval` 是检查间隔，`--timeout` 是单次超时，`--retries` 是连续失败几次才算不健康，`--start-period` 给启动留出宽限。检查命令退出 0 算健康，退出 1 算失败。

改检查频率要重建镜像。写成 compose 字段更灵活，改完 `docker compose up -d` 就生效：

```yaml
services:
  app:
    image: [REGISTRY]/app:[TAG]
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
      interval: 30s
      timeout: 3s
      retries: 3
      start_period: 10s
```

`docker ps` 的 `STATUS` 里多出一段括号。`(health: starting)` 在宽限期内，`(healthy)` 是最近一次通过，`(unhealthy)` 是连续失败到阈值。镜像没定义检查、compose 也没写，这一列不会出现括号。

> **判读** 看到 `Up 3 minutes (healthy)`，就说明检查通过。如果看到 `(unhealthy)`，则用 `docker inspect -f '{{json .State.Health}}' app` 看 `Log` 段，最后几次的退出码和输出都在里面，比 `docker ps` 清楚。

检查项要选能代表服务可用的那个。只 `ping` 端口，数据库断了也返回 0。查一次数据库连接再返回，才算真的健康。检查太重也不行，`--interval 5s` 加一次全表查询，等于给服务加负载。

## 指标看趋势，事件看时间线

健康检查回答此刻行不行，指标回答最近在变好还是变坏。单机先用内置的两条命令：

```bash
docker stats --no-stream
docker events --since 1h --filter container=app
```

`docker stats` 每秒刷新 CPU、内存、网络、磁盘。加 `--no-stream` 只取一次，输出能贴进工单。`docker events` 打时间线：几点启动、几点重启、几点 OOM。两边时间对不上时，先信 `events`。

要留历史、要看多台机器，就得把指标送出去。最小做法是 cAdvisor 采数据，Prometheus 存数据，两个服务一段文件：

```yaml
services:
  cadvisor:
    image: ghcr.io/google/cadvisor:[TAG]
    ports: ["8080:8080"]
    volumes:
      - /:/rootfs:ro
      - /var/run:/var/run:ro
      - /sys:/sys:ro
      - /var/lib/docker/:/var/lib/docker:ro
  prometheus:
    image: prom/prometheus:[TAG]
    ports: ["9090:9090"]
    volumes:
      - ./prometheus.yml:/etc/prometheus/prometheus.yml:ro
```

cAdvisor 要读宿主的 `/sys` 和 Docker 数据目录，所以挂的是宿主路径，只读。标签别写 `latest`，升级时对不上版本，回滚也说不清。

Prometheus 的配置只加一个抓取目标：

```yaml
scrape_configs:
  - job_name: cadvisor
    scrape_interval: 15s
    static_configs:
      - targets: ["cadvisor:8080"]
```

起来之后打开 `http://[VPS_IP]:9090`，在查询框里输入 `container_memory_working_set_bytes`，能看到每个容器的曲线。这一章不展开 Grafana 面板，先确认数据进得来。

告警只留一条，够用就行：

```yaml
groups:
  - name: container
    rules:
      - alert: ContainerMemoryNearLimit
        expr: container_memory_working_set_bytes{name!=""} / container_spec_memory_limit_bytes{name!=""} > 0.9
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "{{ $labels.name }} 内存接近上限"
```

含义是实际用量超过上限的九成，持续五分钟就报。没设内存上限的容器，分母是 0，这条指标不出现，规则也不会响。先把第 19 章的上限设上，这条规则才有意义。

三个出口的分工像医院的三种记录：日志是病历，写清每次发生了什么；健康检查是床头的监护仪，只报当下正常还是报警；指标是体温单，画一条线看趋势。类比的边界在于，病历由当事人自己写，写多写少取决于应用；监护仪和体温单由外部采集，装不装、采多细，由你决定。

## 验收题

**1.** 容器状态是 `Up 5 minutes (healthy)`，页面却返回 500，哪里出了问题？

<details>
<summary>答案</summary>

健康检查只看命令退出码，不看业务请求。检查写的是 `curl http://127.0.0.1:3000/` 且服务对任何路径都返回 200，检查就一直通过。

把检查换成真实依赖的路径，比如 `/health`，并且用 `curl -f` 让 500 变成非零退出码。检查命令里也可以查一次数据库连接，依赖断了就报不健康。

</details>

**2.** 服务器磁盘满了，怀疑是容器日志，怎么确认并止血？

<details>
<summary>答案</summary>

先确认：`docker inspect -f '{{.LogPath}}' app` 拿到文件路径，用 `du -sh` 看大小。多个容器一起查，用 `du -sh /var/lib/docker/containers/*/*.log | sort -h`，最大的那个就是源头。

止血分两步。已经写出来的文件用 `truncate -s 0` 清空，别直接删，句柄还开着。再给 compose 加 `max-size` 和 `max-file`，重建容器。顺带查应用为什么打这么多日志，通常是错误重试没有退避。

</details>
