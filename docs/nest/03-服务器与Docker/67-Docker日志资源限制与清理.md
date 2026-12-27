# 第 67 章 Docker 日志、资源限制与清理

容器跑起来不等于可以放心运行。

日志可能把磁盘写满，内存没限制的容器可能把整台服务器拖慢，退出码 137 可能是被 OOM 杀死，`docker system prune` 还可能删掉你准备回滚的镜像。

这一章把容器运行后的观察、限制和清理放在一起讲，为第 113、114 章 Compose 编排和第 117 章上线做准备。

本章先看最常用的观察命令：看日志、看统计、重启 Redis 容器；再讲日志驱动、资源限制、重启策略和清理范围。

示例容器统一用 `demo-resource`、`demo-log` 这类名字，避免误删真实业务。

![Docker 日志、资源限制与退出观察](../assets/23-docker-logs-limits.png)

*图 1：日志驱动收集标准输出，cgroup 限制 CPU 和内存，退出码与 OOM 状态用于判断容器为什么结束。*

## 容器日志从哪里来

`docker logs` 能看到的日志，是容器主进程写入 stdout 和 stderr 的内容，由 Docker 日志驱动保存或转发。

应用若把日志写到容器内部文件，`docker logs` 看不到；应用把密钥打印到标准输出，日志文件也会保存密钥。

```bash
docker info --format '{{.LoggingDriver}}'
docker info --format '{{json .Plugins.Log}}'
```

第一条显示当前 daemon 的默认日志驱动，常见为 `json-file` 或 `local`；第二条列出可用日志插件，如 `json-file`、`local`、`journald`、`syslog`。

默认 `json-file` 把日志写到 `/var/lib/docker/containers/<容器ID>/<容器ID>-json.log`，如果没有设置轮转，文件会不断增长。

```bash
sudo ls -lh /var/lib/docker/containers/*/*-json.log | head
docker inspect --format '{{.LogPath}}' demo-log 2>/dev/null || true
```

第一条只读查看日志文件大小，需要 sudo；第二条显示某个容器的日志路径，容器不存在时命令失败。

不要直接 `rm` 正在写入的日志文件，进程还持有文件句柄，磁盘空间不会立刻释放；也不建议直接截断。

正确做法是给容器或 daemon 配置日志轮转。

## 给容器配置日志轮转

### `--log-driver` 和 `--log-opt`

在 `docker run` 时可以为单个容器指定日志驱动和轮转参数：

```bash
docker run -d --name demo-log \
  --log-driver json-file \
  --log-opt max-size=10m \
  --log-opt max-file=3 \
  nginx:stable
docker inspect --format '{{json .HostConfig.LogConfig}}' demo-log
docker logs --tail 10 demo-log
```

| 参数 | 作用 | 示例 |
| --- | --- | --- |
| `--log-driver` | 选择日志驱动 | `json-file`、`local`、`journald` |
| `--log-opt max-size` | 单个日志文件最大大小 | `10m`、`100k` |
| `--log-opt max-file` | 最多保留几个轮转文件 | `3` |
| `--log-opt compress` | 压缩轮转文件 | `json-file` 驱动支持 |
| `--log-opt labels` / `env` | 日志附加标签或变量 | 需谨慎，可能泄露变量 |

`json-file` 的 `max-size=10m` 和 `max-file=3` 表示每个文件到 10 MB 就轮转，最多保留 3 个文件，总占用约 30 MB。

`local` 驱动默认就带轮转，更适合新部署。

执行 `docker inspect` 可以看到实际生效的 `Type` 和 `Config`。

失败边界：`--log-opt` 只对支持该选项的驱动有效，换驱动后 `docker logs` 可能不可用，需要改看 journald 或集中日志系统。

### daemon 级默认日志配置

修改 `/etc/docker/daemon.json` 可以给之后新建的容器设置默认日志轮转：

```json
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  }
}
```

修改后重启 daemon：

```bash
python3 -m json.tool /etc/docker/daemon.json
sudo systemctl restart docker
docker info --format '{{.LoggingDriver}}'
docker run -d --name demo-log-default nginx:stable
docker inspect --format '{{json .HostConfig.LogConfig}}' demo-log-default
```

已经存在的容器不会自动应用新的 daemon 默认配置，需要重建容器。

重启 Docker 会停止运行中的容器，生产操作要安排维护窗口。

失败边界：JSON 写错会让 daemon 起不来，修改前保留备份并用 `python3 -m json.tool` 验证。

### 清理日志时的安全顺序

```bash
docker ps -a --filter status=exited
docker logs --tail 20 demo-log
docker inspect --format '{{.LogPath}}' demo-log
```

先确认哪个容器日志大、是否还需要保留，再决定是缩短轮转、重建容器还是把日志外送。

不要用 `rm -rf /var/lib/docker/containers` 清日志，那会破坏容器状态。

对正在运行的关键容器，先看 `docker logs` 是否正常，再修改启动参数重建；对归档需求，使用集中日志或挂载日志卷。

## `docker stats`：实时看容器资源

### 基本命令和输出列

```text
docker stats [选项] [容器...]
```

```bash
docker stats
docker stats --no-stream
docker stats --no-stream demo-log
docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}\t{{.NetIO}}\t{{.BlockIO}}\t{{.PIDs}}'
```

![菜鸟教程公开的 docker stats --help 截图](../assets/23-docker-stats-help-runoob.png)

*图 2：查看 `docker stats` 的帮助选项。*
*菜鸟教程公开截图，旧版环境，仅用于看参数入口，不代表 Docker 29 当前输出。*

| 选项或字段 | 作用 | 看什么 |
| --- | --- | --- |
| 无选项 | 持续刷新 | 按 Ctrl+C 退出 |
| `--no-stream` | 只取一次快照 | 脚本和快速排查 |
| `--all` / `-a` | 包含已停止容器 | 默认只看运行中 |
| `--format` | 自定义列 | `.Name`、`.CPUPerc`、`.MemUsage`、`.MemPerc`、`.PIDs` |
| `--no-trunc` | 不截断输出 | 完整看数值 |

执行 `--no-stream` 后每行对应一个容器。

`CPU %` 是相对单核的百分比，`MEM USAGE / LIMIT` 是当前内存和限制。

`NET I/O` 是收发流量，`BLOCK I/O` 是块设备读写，`PIDS` 是进程数。

没有限制时 `LIMIT` 显示宿主机的全部内存，不代表容器能安全占用全部内存。

边界：`stats` 是一瞬间的数据，突发峰值要持续观察或接监控系统。

### `docker inspect`：读取容器状态和配置

```bash
docker inspect demo-log
docker inspect --format '{{.State.Status}} {{.State.ExitCode}} {{.State.OOMKilled}}' demo-log
docker inspect --format '{{json .HostConfig.Resources}}' demo-log
docker inspect --format '{{.State.Pid}}' demo-log
```

| 关注字段 | 表示什么 | 排查用途 |
| --- | --- | --- |
| `.State.Status` | `running`、`exited` 等 | 是否真的在运行 |
| `.State.ExitCode` | 主进程退出码 | 区分正常结束和应用报错 |
| `.State.OOMKilled` | 是否因内存超限被杀 | 判断退出码 137 的原因 |
| `.HostConfig.Resources` | CPU、内存、PIDs 等限制 | 确认限制是否生效 |
| `.State.Pid` | 容器主进程在宿主机上的 PID | 与 `docker top`、宿主机排查衔接 |

`docker inspect` 是只读 JSON 查询；取单个字段用 Go 模板，完整输出可能包含环境变量等敏感值。

失败边界：容器已删除时查不到，要事前保存容器 ID、退出码或配置；字段名拼错可能输出空，不要用空值下结论。

### `docker top`：查看容器内的宿主机进程

`docker top` 显示容器内正在运行的进程，在宿主机视角下列出 UID、PID、PPID、启动时间、终端和命令。

```text
docker top 容器 [ps 选项]
```

```bash
docker top demo-log
docker top demo-log -o pid,ppid,comm
docker top demo-log aux
```

第二个例子把 `-o pid,ppid,comm` 传给容器内使用的 `ps`，只显示 PID、父 PID 和命令；`aux` 显示更完整的进程列表。

`docker top` 不要求进入容器，适合确认 Node、Nginx 或 PostgreSQL 容器里到底跑了几个进程、主进程的宿主机 PID 是多少。

失败边界：容器已停止时提示没有进程；精简镜像若没有 `ps`，命令可能失败，Node 或 PostgreSQL 的线程/子进程多也不等于容器异常。

会议室项目里，发现 CPU 或内存异常时先 `docker stats --no-stream` 定位容器，再用 `docker top` 看进程，最后用宿主机 `top -p PID` 或日志定位应用，不要在容器里随手安装调试工具。

## 资源限制：内存、CPU 和进程数

### 内存限制

```bash
docker run -d --name demo-mem --memory 256m --memory-swap 512m nginx:stable
docker inspect --format '{{.HostConfig.Memory}} {{.HostConfig.MemorySwap}}' demo-mem
docker stats --no-stream demo-mem
```

| 参数 | 含义 | 说明 |
| --- | --- | --- |
| `--memory 256m` | 容器内存上限 | 超出可能被 OOM 杀死 |
| `--memory-swap 512m` | 内存加交换空间总上限 | 必须大于等于 `--memory`，不设时行为随配置不同 |
| `--memory-reservation` | 软限制 | 内存紧张时回收 |
| `--oom-kill-disable` | 禁止 OOM 杀进程 | 危险，可能拖垮宿主机，不推荐 |

`docker inspect` 的 `HostConfig.Memory` 单位是字节，`256m` 会显示为 268435456。

`docker stats` 的 `LIMIT` 应显示约 256 MiB。

失败边界：容器内程序申请超过限制时会被内核杀死。

`docker inspect --format '{{.State.OOMKilled}}' 容器` 为 `true` 时，退出码常见 137。

不要用 `--oom-kill-disable` 掩盖内存泄漏，先查应用内存和并发。

### CPU 限制

```bash
docker run -d --name demo-cpu --cpus 1.5 nginx:stable
docker inspect --format '{{.HostConfig.NanoCpus}}' demo-cpu
docker stats --no-stream demo-cpu
```

| 参数 | 含义 | 示例 |
| --- | --- | --- |
| `--cpus 1.5` | 最多用 1.5 个 CPU 核的算力 | Web 服务限流 |
| `--cpu-shares 512` | 相对权重，不是硬上限 | 竞争时按权重分 |
| `--cpuset-cpus 0-1` | 绑定到指定核 | 特殊性能隔离 |
| `--cpu-period` / `--cpu-quota` | 更细的 CFS 参数 | 一般用 `--cpus` 即可 |

`NanoCpus` 中 1 个核等于 1,000,000,000，1.5 是 1,500,000,000。

`--cpus` 是硬上限，即使宿主机 CPU 空闲，该容器最多也只能使用 1.5 个核的算力。

`--cpu-shares` 只控制资源竞争时的相对权重，不是硬上限；空闲时容器仍可以使用更多 CPU。

失败边界：CPU 限制太低会导致请求超时，先看 `docker stats` 的 CPU 百分比和日志延迟，再调整。

### 进程数限制

```bash
docker run -d --name demo-pids --pids-limit 100 nginx:stable
docker inspect --format '{{.HostConfig.PidsLimit}}' demo-pids
docker stats --no-stream demo-pids
```

`--pids-limit` 限制容器能创建的进程和线程数，防止 fork 炸弹把宿主机进程表耗尽。

Nginx、Node、PostgreSQL 需要的线程数不同，设置前先观察正常运行的 `PIDS`。

太小会导致容器无法启动或无法处理并发，太大则保护效果有限。

### `docker update`：修改运行中容器的限制

`docker update` 在不停止容器的情况下调整部分资源限制和重启策略。

```text
docker update [选项] 容器 [容器...]
```

```bash
docker update --cpus 2 --memory 512m demo-mem
docker inspect --format '{{.HostConfig.NanoCpus}} {{.HostConfig.Memory}}' demo-mem
docker update --restart on-failure:3 demo-mem
docker inspect --format '{{.HostConfig.RestartPolicy}}' demo-mem
```

| 选项 | 作用 | 注意事项 |
| --- | --- | --- |
| `--cpus 2` | 修改 CPU 硬上限 | 可在线调整，但仍受宿主机资源限制 |
| `--memory 512m` | 修改内存上限 | 低于当前使用量可能失败或触发 OOM |
| `--memory-swap 值` | 修改内存加 swap 总上限 | 要和 `--memory` 一起核对 |
| `--cpu-shares 1024` | 修改相对 CPU 权重 | 不是硬上限 |
| `--cpu-period`、`--cpu-quota` | 细粒度 CFS 配额 | 一般优先用 `--cpus` |
| `--pids-limit 200` | 修改进程/线程数上限 | 太低会阻止新进程创建 |
| `--restart 策略` | 修改重启策略 | `no`、`on-failure`、`always`、`unless-stopped` |

执行后必须用 `docker inspect` 看 `HostConfig` 中对应的值，确认限制真的改变。

失败边界：`docker update` 不能修改镜像、环境变量、端口映射或卷；不同内核和 cgroup 版本对在线缩容支持不同，内存缩到当前使用量以下可能失败或导致 OOM。

会议室项目中，先用 `docker stats` 观察正常水位，再决定线上调整量；临时把内存调大只能缓解表面问题，内存泄漏仍要从应用和日志排查。

## 重启策略和退出码

### 重启策略

| 策略 | 行为 | 适用 |
| --- | --- | --- |
| `no` | 不自动重启（默认） | 一次性任务 |
| `on-failure` | 非 0 退出时重启 | 任务型或会崩溃的服务 |
| `on-failure:5` | 最多重启 5 次 | 限制重启风暴 |
| `always` | 无论退出码都重启 | 常驻服务 |
| `unless-stopped` | 除手工停止外都重启 | 生产服务常用 |

```bash
docker run -d --name demo-restart --restart unless-stopped nginx:stable
docker inspect --format '{{.HostConfig.RestartPolicy.Name}}' demo-restart
docker update --restart on-failure:3 demo-restart
docker inspect --format '{{.HostConfig.RestartPolicy}}' demo-restart
```

`unless-stopped` 表示容器非手工停止时，退出或 daemon 重启后会自动拉起；你执行 `docker stop` 后，即使 daemon 重启，它仍保持停止。

`always` 在 daemon 重启后也会拉起手工停止的容器。

`on-failure` 只在非 0 退出时重启，正常退出码 0 不重启。

失败边界：重启策略不能修复配置错误，容器会反复崩溃重启，应先看日志和退出码。

### 退出码和信号

```bash
docker ps -a --filter name=demo-
docker inspect --format '{{.State.Status}} {{.State.ExitCode}} {{.State.OOMKilled}} {{.State.Error}}' demo-restart
```

| 退出码 | 常见含义 | 排查方向 |
| --- | --- | --- |
| `0` | 正常退出 | 一次性任务完成 |
| `1` | 应用错误 | 看 `docker logs` |
| `125` | Docker daemon 执行错误 | 参数、daemon、镜像问题 |
| `126` | 命令找到了但无法执行 | 权限、格式、入口脚本 |
| `127` | 命令不存在 | PATH、镜像是否装该程序 |
| `137` | 128+9，SIGKILL 或被 OOM | 看 `OOMKilled`、内存限制 |
| `139` | 段错误 | 原生模块、架构不匹配 |
| `143` | 128+15，SIGTERM | 正常停止流程 |

Linux 退出码大于 128 时，通常等于 128 加信号编号。

被 `docker stop` 正常发送 `SIGTERM` 后退出可能是 143 或应用自己返回 0，取决于主进程如何处理。

`OOMKilled` 为 true 时优先排查内存上限和应用泄漏，不要只调大限制。

### 查看 Docker 事件

```bash
docker events --since 10m --until "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --filter container=demo-restart
```

`docker events` 显示容器创建、启动、停止、杀死、OOM 等事件，默认一直阻塞，加 `--since` 和 `--until` 可以取时间窗口。

事件是排查“谁在什么时候重启了容器”的证据，但不能替代应用日志。

## 磁盘占用和清理

### `docker system df`

```bash
docker system df
docker system df -v
```

`docker system df` 汇总镜像、容器、本地卷和构建缓存的 `SIZE`、`RECLAIMABLE`。

`-v` 展开每个镜像和卷的明细。

`RECLAIMABLE` 只是理论可回收量，不代表都可以删；共享层、正在使用的卷和回滚镜像都不能动。

执行后先记下大项，再逐项确认。

### 四种 `prune` 分别删什么

![容器、镜像、网络、卷和构建缓存的清理范围](../assets/23-docker-cleanup-scope.png)

*图 3：不同 prune 子命令作用对象不同，卷和镜像的清理风险最高。*

| 命令 | 默认删除 | 不会删除 | 风险 |
| --- | --- | --- | --- |
| `docker container prune` | 所有已停止容器 | 运行中容器 | 未导出的退出日志和可写层 |
| `docker image prune` | 悬空镜像 | 有标签且被使用的镜像 | 较小 |
| `docker image prune -a` | 所有未被容器使用的镜像 | 正在使用的镜像 | 回滚镜像、离线基础镜像 |
| `docker network prune` | 未被使用的网络 | 有端点的网络 | 暂时停用的项目网络 |
| `docker volume prune` | 未被使用的卷 | 被容器引用的卷 | 数据库和上传数据永久丢失 |
| `docker builder prune` | 构建缓存 | 镜像本身 | 后续构建变慢 |

先检查再清理：

```bash
docker ps -a
docker images
docker volume ls
docker network ls
docker system df
```

这些命令只读。

`docker system prune` 是组合操作，默认会清理停止的容器、未使用的网络、悬空镜像和构建缓存；加 `-a` 会把未使用镜像也纳入；加 `--volumes` 会把未使用卷纳入，生产机必须避免误用。

### 安全清理示例

```bash
docker container prune --filter until=24h
docker image prune --filter until=168h
docker builder prune --filter until=24h
docker system df
```

`--filter until=24h` 表示只清理 24 小时前创建的候选对象，仍然会询问确认。

清理前确认没有依赖旧镜像回滚的任务。

卷清理不要用通配或批量，使用 `docker volume rm 明确卷名`，并在删除前按第 122 章做备份和校验。

## 把日志和资源限制用到 Redis 容器

先回顾运行 Redis 容器的过程：拉镜像、查看本地镜像、运行容器、验证成功。

这里在其基础上加上生产需要的日志和资源限制：

```bash
docker run -d --name demo-redis8 \
  --restart unless-stopped \
  --log-driver json-file \
  --log-opt max-size=10m \
  --log-opt max-file=3 \
  --memory 256m \
  --cpus 1 \
  -v demo-redis-data:/data \
  redis:8
docker ps --filter name=demo-redis8
docker stats --no-stream demo-redis8
docker logs --tail 20 demo-redis8
docker exec -it demo-redis8 redis-cli ping
```

这条命令把卷、日志轮转、内存 CPU 限制和重启策略放在一起。

`redis-cli ping` 返回 `PONG` 只说明 Redis 进程正常，生产还要配置认证、持久化方式和网络隔离。

停止前用 `docker stop demo-redis8` 让它正常收尾；如果要保留数据，不要随手 `docker rm -v` 或 `docker volume prune`。

## 完整示例：观察一个受限容器

```bash
docker run -d --name demo-resource \
  --restart no \
  --memory 128m \
  --cpus 0.5 \
  --pids-limit 80 \
  --log-driver json-file \
  --log-opt max-size=5m \
  --log-opt max-file=2 \
  nginx:stable
docker inspect --format '{{.HostConfig.Memory}} {{.HostConfig.NanoCpus}} {{.HostConfig.PidsLimit}}' demo-resource
docker inspect --format '{{json .HostConfig.LogConfig}}' demo-resource
docker stats --no-stream demo-resource
docker top demo-resource
docker stop demo-resource
docker inspect --format '{{.State.Status}} {{.State.ExitCode}}' demo-resource
docker rm demo-resource
docker system df
```

每一步观察一个侧面：`inspect` 看限制是否写入，`stats` 看当前内存和 CPU，`top` 看进程，`stop` 后看退出码，`rm` 后看磁盘回收。

清理只针对 `demo-resource` 这个演示容器，不调用全局 `prune`。

如果 `stop` 后退出码是 143，是收到 SIGTERM 的常见结果；如果 `stats` 的 `LIMIT` 不是 128MiB，检查参数有没有写错。

## 常见失败先查哪里

### 磁盘被 Docker 日志写满

```bash
df -h /
sudo du -sh /var/lib/docker/*
sudo find /var/lib/docker/containers -name '*-json.log' -size +100M -ls
```

先确认是日志、镜像层还是数据库卷占满。
日志大就给相关容器加轮转并重建；不要直接删除正在写的文件。

镜像多就用 `docker images` 和 `docker system df -v` 对照，保留回滚版本再清理。

### 容器频繁重启

```bash
docker ps -a --filter name=容器名
docker logs --tail 100 容器名
docker inspect --format '{{.RestartCount}} {{.State.ExitCode}} {{.State.OOMKilled}}' 容器名
```

看退出码和日志，先把根因修掉，再决定重启策略。
如果是配置错误，`unless-stopped` 只会让它无限重启。

### 退出码 137

先区分是 `docker kill` 还是 OOM：`inspect` 看 `OOMKilled`，看内存限制和 `docker stats`。

如果 `OOMKilled` 为 true，调整内存或修应用泄漏；如果是在 `docker stop` 后超时被 SIGKILL，检查应用是否及时响应 `SIGTERM`。

### 清理后镜像/卷不见了

`docker system prune -a --volumes` 会删掉未使用的镜像和卷，恢复只能从 Registry 重新拉镜像、从备份恢复卷数据。

生产机不要把 `prune -a --volumes` 写进定时任务，除非有明确审计和备份。

## 和会议室预订项目的关系

会议室项目上线后，每个容器都要回答三个运行问题：日志去哪里、资源用多少、停止后数据还在不在。

NestJS API 和 Nginx 输出到 stdout，配置日志轮转；PostgreSQL 17 和 Redis 8 使用命名卷保存数据，内存限制要留足数据库缓存。

所有长期服务用 `unless-stopped`，但应用进程必须正确处理停止信号并完成收尾。

第 114 章 Compose 会为每个服务配置日志和资源，第 117 章上线前检查磁盘和清理策略，第 122 章做备份恢复和告警。

## 再补日志驱动、监控字段与清理检查表

运行、查看、检查和停止容器是日常最常用的几类操作。

生产运行还要把这些动作固定成可重复的检查表，避免清理时误删数据。

### 常见日志驱动怎么选

| 驱动 | 日志去哪 | `docker logs` 是否可用 | 适用 |
| --- | --- | --- | --- |
| `json-file` | 宿主机 JSON 文件 | 可用 | 单机默认，需配置轮转 |
| `local` | Docker 本机二进制格式 | 可用 | 默认带轮转，适合新容器 |
| `journald` | systemd journal | 部分版本可用 | 统一进 journalctl |
| `syslog` | syslog 服务 | 不可直接看 | 已部署集中日志系统 |

```bash
docker run -d --name demo-local-log --log-driver local nginx:stable
docker logs --tail 5 demo-local-log
docker inspect --format '{{json .HostConfig.LogConfig}}' demo-local-log
docker stop demo-local-log
docker rm demo-local-log
```

`local` 驱动不需要手工写 `max-size` 也有轮转，适合不想维护多个日志文件的项目；缺点是日志格式不是纯文本 JSON 文件，第三方工具直接读文件时要注意。

执行 inspect 能看到驱动名 `local`。
切换日志驱动需要重建容器，已有容器不会自动换。

### `docker stats` 数值怎么理解

```bash
docker stats --no-stream --format '{{.Name}} cpu={{.CPUPerc}} mem={{.MemUsage}} pids={{.PIDs}}'
docker update --cpus 2 --memory 512m --pids-limit 200 demo-resource 2>/dev/null || true
docker inspect --format '{{.HostConfig.NanoCpus}} {{.HostConfig.Memory}} {{.HostConfig.PidsLimit}}' demo-resource 2>/dev/null || true
```

第一行打印容器名、CPU 百分比、内存使用和进程数。

CPU 百分比可以超过 100%，100% 约等于占满一个核，`--cpus 1.5` 的容器理论上可以显示到 150%。

内存 `MemUsage` 是“当前使用 / 限制”，限制为空或显示宿主机总量时说明没有容器级限制。

`PIDs` 包含线程，Node、PostgreSQL 的线程数会随并发变化，设置 `--pids-limit` 要留余量。

`docker update` 针对存在的容器，示例用 `|| true` 避免演示容器不存在时脚本中断；生产修改后必须用 inspect 验证。

### `docker events` 和 `docker logs` 的分工

```bash
docker events --since 30m --until "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --filter type=container --filter event=die
docker logs --since 30m --tail 100 容器名
docker inspect --format '{{.RestartCount}} {{.State.OOMKilled}} {{.State.FinishedAt}}' 容器名
```

`docker events` 回答 Docker 层面发生了什么，比如容器 `die`、`restart`、`oom`；`docker logs` 回答应用主进程输出了什么。

`docker inspect` 回答退出码、OOM 标记、重启次数和结束时间。

三者一起看才能区分“应用主动退出”和“被内核杀掉”。

执行 `docker events` 不加 `--until` 会持续阻塞，加时间窗更适合排错。

### 清理前的人工检查表

| 检查项 | 命令 | 通过条件 |
| --- | --- | --- |
| 运行中容器 | `docker ps` | 没有会被误停的服务 |
| 已停止容器 | `docker ps -a` | 重要日志已保存 |
| 镜像 | `docker images` | 回滚镜像仍保留 |
| 卷 | `docker volume ls`、`docker volume inspect` | 数据库和上传卷有备份 |
| 网络 | `docker network ls` | 没有暂时停用的项目网络 |
| 磁盘 | `docker system df` | 知道要释放的是哪一类 |
| 资源 | `docker stats --no-stream` | 限制与业务峰值匹配 |

```bash
docker ps -a
docker images --format 'table {{.Repository}}\t{{.Tag}}\t{{.ID}}\t{{.Size}}'
docker volume ls
docker system df
```

这四条只读命令适合在每次清理前执行。

把输出和变更窗口记录下来，确认没有同名或正在使用的对象，再执行 `container prune`、`image prune` 或针对单个对象的 `rm`。

卷清理不能凭“没看到容器”判断，因为停止的数据库容器仍可能引用卷，需要 `docker ps -a` 一起看。

## 本章小结

- 容器日志来自主进程的 stdout/stderr，用 `docker logs` 查看。
- `--log-opt max-size`、`--log-opt max-file` 设置日志轮转。
- 修改 daemon 默认配置后，只影响之后新建的容器。
- `docker stats` 查看 CPU、内存、网络、块 I/O 和进程数。
- `--memory`、`--cpus`、`--pids-limit` 限制资源。
- 重启策略有 `no`、`on-failure`、`always`、`unless-stopped`。
- 退出码 137 常与 SIGKILL 或 OOM 相关，143 常对应 SIGTERM。
- 清理前用 `docker system df` 和对象清单确认范围。
- 卷和 `prune -a --volumes` 风险最高。

## 参考链接

- [菜鸟教程：Docker 容器使用](https://www.runoob.com/docker/docker-container-usage.html)
- [菜鸟教程：Docker 安装 Redis](https://www.runoob.com/docker/docker-install-redis.html)
- [菜鸟教程：Docker 命令大全](https://www.runoob.com/docker/docker-command-manual.html)
- [菜鸟教程：docker info 命令](https://www.runoob.com/docker/docker-info-command.html)
- [菜鸟教程：docker stats 命令](https://www.runoob.com/docker/docker-stats-command.html)
- [菜鸟教程：docker top 命令](https://www.runoob.com/docker/docker-top-command.html)
- [菜鸟教程：docker update 命令](https://www.runoob.com/docker/docker-update-command.html)
- [菜鸟教程：docker events 命令](https://www.runoob.com/docker/docker-events-command.html)
- [Docker Docs：Logging](https://docs.docker.com/engine/logging/)
- [Docker Docs：Configure logging drivers](https://docs.docker.com/engine/logging/configure/)
- [Docker Docs：docker stats](https://docs.docker.com/reference/cli/docker/container/stats/)
- [Docker Docs：Resource constraints](https://docs.docker.com/engine/containers/resource_constraints/)
- [Docker Docs：Start containers automatically](https://docs.docker.com/engine/containers/start-containers-automatically/)
- [Docker Docs：docker system prune](https://docs.docker.com/reference/cli/docker/system/prune/)
- [Docker Docs：docker system df](https://docs.docker.com/reference/cli/docker/system/df/)

---

← [第 66 章 Docker 网络与容器互联](66-Docker网络与容器互联.md) · [返回教程目录](../README.md) · [第 68 章 数据库、DBMS、表、行、列和关系模型](../04-数据库与SQL/68-数据库与关系模型.md) →
