# 第 66 章 Docker 网络与容器互联

会议室 API 要访问 PostgreSQL 和 Redis，Nginx 要访问 API，但它们的容器 IP 不是固定值。

容器重建后 IP 可能变化，把它们硬编码进配置文件迟早会断。

Docker 网络解决两件事：让指定容器在同一个隔离网络里通信，并用容器名或网络别名做 DNS 解析。

先看默认网络，再创建自定义网络，让两个容器连上去互相 ping，最后查看 DNS 配置和容器名解析。

所有命令基于 Docker Engine 29，示例使用 `ubuntu:24.04`、`busybox` 和 `nginx:stable`，不依赖固定网段。

![自定义 bridge 网络中的 Docker DNS 解析](../assets/22-network-dns.png)

*图 1：同一自定义网络里的容器通过 Docker 内置 DNS 把容器名解析成容器 IP，端口使用容器内部端口。*

## Docker 的网络模型

### 容器为什么需要网络

每个容器默认有自己的 network namespace：独立网卡、IP、路由表和端口空间。

容器里的 80 端口和另一个容器的 80 端口互不冲突，因为它们在不同网络命名空间。

没有网络配置时，容器只能通过默认网络访问外部，其他容器无法稳定地用名字找到它。

Docker 在 Linux 上常用 `bridge` 驱动实现单机容器网络，把容器接口接到宿主机上的一个网桥。

Docker Engine 默认会创建一个叫 `bridge` 的网桥，容器默认连接它。

你也可以创建自定义 bridge 网络，让一组容器处于同一个隔离网段。

| 驱动 | 作用 | 典型场景 |
| --- | --- | --- |
| `bridge` | 单机容器桥接网络 | API、数据库、Redis 同机通信 |
| `host` | 共享宿主机网络命名空间 | 高性能或特殊网络工具，隔离减弱 |
| `none` | 只有回环接口 | 不需要网络的批处理容器 |
| `overlay` | 跨多台 Docker 主机通信 | Swarm、跨主机网络 |
| `macvlan` | 容器像物理机一样接入二层网络 | 特殊网络需求 |

本章重点放在单机 `bridge`、`host`、`none` 和自定义 bridge。

会议室项目就是同一台 Ubuntu 24.04 主机上的多个容器，使用自定义 bridge 足够。

## 查看已有网络

### `docker network ls`

```text
docker network ls [选项]
```

```bash
docker network ls
docker network ls --format 'table {{.ID}}\t{{.Name}}\t{{.Driver}}\t{{.Scope}}'
docker network inspect bridge
```

执行后通常会看到 `bridge`、`host`、`none` 三个默认网络。

`DRIVER` 是驱动，`SCOPE` 是 `local`。

`docker network inspect bridge` 输出 JSON，包含 `Subnet`、`Gateway`、`Containers` 等字段，可以看到哪些容器当前接在这个网络上。

| 选项 | 作用 | 使用场景 |
| --- | --- | --- |
| `-q` | 只输出网络 ID | 脚本处理 |
| `--filter driver=bridge` | 按驱动过滤 | 只看桥接 |
| `--format` | 自定义列 | 清单 |
| `docker network inspect` | 看网段和连接容器 | 排查地址 |

如果 `docker network ls` 报无法连接 daemon，先回到第 62 章检查 Docker 服务。

`docker network inspect 不存在的网络` 会报 `No such network`，先确认名字，不要手改 `/var/lib/docker/network`。

### `docker network inspect`：查看网络和成员

`docker network inspect` 以 JSON 显示网络的驱动、网段、网关、选项、标签和已连接容器。

```text
docker network inspect [选项] 网络 [网络...]
```

```bash
docker network inspect bridge
docker network inspect --format '{{json .IPAM.Config}}' meeting-net
docker network inspect --format '{{range .Containers}}{{.Name}} {{.IPv4Address}}{{"\n"}}{{end}}' meeting-net
```

| 查看目标 | 字段 | 用来判断什么 |
| --- | --- | --- |
| 网段和网关 | `.IPAM.Config` | 地址是否和公司网或 VPN 冲突 |
| 网络驱动 | `.Driver` | 是否真是 `bridge`、`host` 或 `none` |
| 成员容器 | `.Containers` | 容器是否接入同一网络及其 IP |
| 生命周期 | `.Scope` | `local` 表示当前主机内可见 |
| 创建选项 | `.Options` | 是否启用内部网络、特定桥接参数 |
| 标签 | `.Labels` | 项目归属和审计 |

它是只读命令，不修改网络；执行后重点看 `.Containers` 里有没有源容器和目标容器。

失败边界：容器显示在网络上但应用仍不通，还要查 DNS、端口监听和防火墙；`inspect` 只证明成员关系，不证明应用端口可达。

### 默认 `bridge` 和自定义 bridge 的区别

| 特性 | 默认 `bridge` | 自定义 bridge |
| --- | --- | --- |
| 自动 DNS 按容器名解析 | 不提供稳定的自动名称解析 | 是，同一网络里的容器名可解析 |
| 隔离性 | 所有默认容器混在一起 | 按网络分组隔离 |
| 创建方式 | Docker 自动建 | `docker network create` |
| 推荐用途 | 临时单容器测试 | 项目容器互联 |

默认 bridge 上的容器可以通过 IP 通信，但 IP 重启会变，不应用作项目依赖。

`--link` 是旧方案，新项目不要用 `--link`，改为自定义网络加容器名。

## 创建自定义网络

### `docker network create`

```text
docker network create [选项] 网络名
```

```bash
docker network create meeting-net
docker network ls --filter name=meeting-net
docker network inspect meeting-net
```

![菜鸟教程公开的 docker network create 输出](../assets/22-docker-network-create-runoob.png)

*图 2：创建自定义网络。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

执行成功后会输出一串网络 ID，`docker network ls` 能看到 `meeting-net` 和 `bridge` 驱动。

`docker network inspect meeting-net` 显示 `Subnet`、`Gateway` 和 `IPAM` 配置。

失败常见于名字重复、Docker daemon 未启动、网段与已有网络冲突。

| 选项 | 作用 | 说明 |
| --- | --- | --- |
| `-d bridge` | 指定驱动 | 默认就是 bridge |
| `--subnet 172.30.0.0/24` | 指定网段 | 只在明确需要时写 |
| `--gateway 172.30.0.1` | 指定网关 | 要和网段匹配 |
| `--ip-range` | 限定分配范围 | 防止和公司网冲突 |
| `--label` | 加标签 | 记录项目或负责人 |
| `--internal` | 禁止外部访问 | 只让容器互通 |

```bash
docker network inspect --format '{{json .IPAM.Config}}' meeting-net
```

这条命令只读网络配置。

一般不需要手工指定网段，Docker 会自动选一个不冲突的私有网段；只有在公司 VPN 或集群网络冲突时才显式设置，设置前用 `ip route` 核对宿主机路由。

## 把容器接入网络

### `docker run --network`

```bash
docker run -d --name web-net --network meeting-net -p 8084:80 nginx:stable
docker run -d --name worker-net --network meeting-net busybox sleep 3600
docker network inspect --format '{{range .Containers}}{{.Name}} {{.IPv4Address}}{{"\n"}}{{end}}' meeting-net
```

`--network meeting-net` 让容器启动时直接接入该网络。

`docker network inspect` 的 `Containers` 会列出两个容器名和各自分配的 IP。

`busybox sleep 3600` 只是让容器保持运行，方便我们执行网络命令。

执行前用 `docker ps -a --filter name=web-net` 确认没有同名旧容器。

失败边界：如果同名容器已存在，先删除旧演示容器；如果没有指定 `--network`，容器会接入默认 `bridge`，和 `meeting-net` 里的容器不在同一网络，名字解析自然失败。

### 对已在运行的容器：`docker network connect`

`docker network connect` 把已经运行的容器接入另一个网络，不需要重建容器。

```text
docker network connect [选项] 网络 容器
```

| 选项 | 作用 | 说明 |
| --- | --- | --- |
| `--alias 名字` | 在这个网络内增加 DNS 别名 | 可以有多个别名 |
| `--ip 地址` | 分配静态 IPv4 | 必须位于该网络子网且未被占用 |
| `--ip6 地址` | 分配静态 IPv6 | 仅 IPv6 网络使用 |
| `--driver-opt KEY=VALUE` | 网络驱动选项 | 只有特殊驱动才需要 |

一个容器可以同时属于多个网络，每个网络可以有独立的 IP 和别名。

```bash
docker run -d --name extra-net nginx:stable
docker network connect --alias web-alias meeting-net extra-net
docker network inspect --format '{{range .Containers}}{{.Name}} {{end}}' meeting-net
docker exec extra-net getent hosts web-alias
```

执行 `connect` 后，`inspect` 的容器清单多出 `extra-net`，`getent hosts web-alias` 应能解析到它的地址；别名不能被同网络其他容器占用。

失败边界：给运行中容器追加网络后，应用配置里的数据库地址不会自动改；需要重启应用或通过别名让它发现新网络。

### `docker network disconnect`：断开一个网络

`docker network disconnect` 把容器从指定网络移除，其他网络上的连接不受影响。

```text
docker network disconnect [选项] 网络 容器
```

| 选项 | 作用 | 风险 |
| --- | --- | --- |
| 无选项 | 断开指定网络 | 该网络内的别名和 IP 立即不可用 |
| `-f` / `--force` | 强制断开 | 可能在容器仍依赖网络时造成中断 |

```bash
docker network disconnect meeting-net extra-net
docker network inspect --format '{{range .Containers}}{{.Name}} {{end}}' meeting-net
docker network connect meeting-net extra-net
```

执行后 `inspect` 的成员列表里不再有 `extra-net`，失败请求可能立刻出现名称解析或连接失败。

失败边界：不要断开容器唯一的工作网络，否则容器会失去业务通信；断开前确认没有流量仍需要这条路径，Compose 管理的网络不要让手工操作覆盖状态。

在会议室项目中，临时把排错容器接入 `meeting-net` 再断开是隔离调试的好办法，但长期拓扑仍写进 Compose，不要手工维护。

## 容器名字和 DNS 解析

### 用容器名互相访问

```bash
docker exec -it worker-net ping -c 2 web-net
```

如果镜像里有 `ping`，执行后会看到 `web-net` 被解析成 `meeting-net` 网段里的 IP 并收到回包。

`ubuntu:24.04`、`busybox` 等极简镜像可能没有 `ping`，可以改用 `getent hosts`：

```bash
docker run --rm --network meeting-net busybox nslookup web-net
docker run --rm --network meeting-net busybox wget -qO- http://web-net/
docker exec worker-net getent hosts web-net
```

`nslookup web-net` 应返回 `meeting-net` 中的 IP；`wget` 访问容器名加容器端口 80，不写宿主机发布的 8084。

`getent hosts` 用的是系统解析顺序，能确认容器内的 libc 查询也能解析。

执行后若提示无法解析，先检查两个容器是否都在同一个自定义网络，而不是一个在默认 bridge。

![菜鸟教程公开的两个自定义网络容器演示](../assets/22-docker-ps-names-runoob.png)

*图 3：查看两个带名字的容器。*
*菜鸟教程公开截图，旧版环境，仅用于看容器名与网络关系。*

![菜鸟教程公开的 test2 ping test1 演示](../assets/22-docker-ping-test2-runoob.png)

*图 4：在同一个自定义网络里 ping 另一个容器名。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

![菜鸟教程公开的 test1 ping test2 演示](../assets/22-docker-ping-test1-runoob.png)

*图 5：反向 ping 验证双向解析。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

### Docker 内置 DNS 和 `--network-alias`

自定义 bridge 网络内置 DNS，服务名通常来自容器名。

`--network-alias` 可以给容器在同一网络里增加别名，适合多个副本或服务发现。

```bash
docker run -d --name api-a --network meeting-net --network-alias api busybox sleep 3600
docker run --rm --network meeting-net busybox nslookup api
docker run -d --name api-b --network meeting-net --network-alias api busybox sleep 3600
docker run --rm --network meeting-net busybox nslookup api
```

第一次 `nslookup api` 返回 `api-a` 的 IP；再加 `api-b` 后，别名解析可能返回两个地址，Docker 内置 DNS 会按负载分发。

执行后可看到多条 A 记录。

失败边界：DNS 名称只在加入同一自定义网络时有效，容器停止后 DNS 记录移除；不要依赖容器名作为公网域名，外部访问仍走 Nginx、域名和发布端口。

### 查看容器 DNS 配置

```bash
docker exec worker-net cat /etc/resolv.conf
```

![菜鸟教程公开的容器 resolv.conf 截图](../assets/22-docker-resolv-conf-runoob.png)

*图 6：查看容器内 `/etc/resolv.conf`。*
*菜鸟教程公开截图，旧版环境，仅用于看 DNS 配置位置。*

在自定义网络中，你会看到 nameserver 是 `127.0.0.11`，这是 Docker 嵌入式 DNS 的地址，容器里的解析请求先交给它，再由它转发到上游 DNS 或解析同网络容器名。

看到 `127.0.0.11` 是正常的，不是配置错误。

### 给 Docker 配置上游 DNS

```bash
docker run --rm --dns 1.1.1.1 busybox nslookup example.com
```

`--dns 1.1.1.1` 只给这个容器指定上游 DNS。

若要在 daemon 级配置，编辑 `/etc/docker/daemon.json` 的 `dns` 数组并重启 Docker，但会影响之后新建的所有容器。

容器里的 `/etc/resolv.conf` 记录 DNS 配置；更稳妥的做法是启动时用 `--dns` 或在 daemon 配置里设置，不要直接进容器手改文件。

![菜鸟教程公开的自定义 DNS 演示](../assets/22-docker-custom-dns-runoob.png)

*图 7：给容器配置 DNS 后的解析演示。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

失败边界：企业内网 DNS 没配好会导致容器访问内部仓库失败；`--dns` 只解决 DNS 查询，不解决路由和防火墙。

修改 daemon DNS 后需 `sudo systemctl restart docker` 并用 `docker info` 查 `DNS Servers`。

## host 和 none 网络

### `--network host`

```bash
docker run --rm --network host nginx:stable sh -c 'echo host-network'
```

`host` 让容器共享宿主机网络命名空间，容器监听 80 就等于宿主机监听 80，不需要 `-p`。

它减少一层 NAT，性能较好，但端口冲突和隔离减弱：容器里的程序可以直接绑定宿主机端口。

Docker Desktop 在 macOS/Windows 上的 `host` 行为与 Linux 不同，本书的服务器基线是 Linux，因此可用。

会议室项目中一般不给 API、PostgreSQL、Redis 用 host 网络，统一用自定义 bridge 和内部端口。

只有特殊监控代理或需要直接看宿主机网络的工具才考虑 host，并评估权限。

### `--network none`

```bash
docker run --rm --network none busybox ip addr
```

`none` 只有回环接口 `lo`，没有外部网络。
适合不联网的批处理、验证镜像本身、运行完全本地计算的任务。

执行后看到只有 `lo` 和 `127.0.0.1`，说明外部连接被隔离。

用途边界：离线任务仍可通过挂载读取文件，但访问不了外部服务。

## 容器间通信不用宿主机端口

假设 Nginx 容器和 API 容器在同一个 `meeting-net`：

```text
Nginx → http://api:3000        （同一网络，使用容器名和容器内部端口）
API   → postgres:5432          （使用服务名，不写 127.0.0.1）
API   → redis:6379
宿主机 → 127.0.0.1:5432        （只有发布到宿主机时才这样访问）
外部浏览器 → https://meeting.example.com → Nginx
```

这是会议室项目最重要的一张概念图：容器之间用“服务名 + 容器端口”，不是用“localhost + 宿主机端口”。

`localhost` 在 API 容器里指 API 自己，指向不到 PostgreSQL。

端口发布是给宿主机或外部访问用的，和容器间 DNS 是两套机制。

## 完整示例：自定义网络中的两个服务

以下示例用 `nginx:stable` 和一个临时 `busybox` 验证名称解析和 HTTP 访问，最后清理。

```bash
docker network create demo-net
docker run -d --name demo-nginx --network demo-net nginx:stable
docker run --rm --network demo-net busybox nslookup demo-nginx
docker run --rm --network demo-net busybox wget -qO- http://demo-nginx/
docker network inspect --format '{{range .Containers}}{{.Name}} {{end}}' demo-net
docker stop demo-nginx
docker rm demo-nginx
docker network rm demo-net
```

执行后 `nslookup` 应返回 `demo-net` 网段里的 IP，`wget` 输出 Nginx 欢迎页 HTML，`network inspect` 列出 `demo-nginx`。

删除网络前必须先删除或断开连接容器，直接 `docker network rm demo-net` 会提示 `network has active endpoints`。

如果 `wget` 报无法解析，先用 `docker network inspect demo-net` 确认容器都在同一网络；如果容器不在运行，`docker ps -a` 查状态。

## `docker network` 子命令速查

| 命令 | 作用 | 常见边界 |
| --- | --- | --- |
| `docker network ls` | 列出网络 | 只看列表 |
| `docker network inspect 名` | 看网段和容器 | 只读 |
| `docker network create 名` | 创建网络 | `-d bridge` 默认 |
| `docker network connect 网络 容器` | 连接已有容器 | 容器可在多个网络 |
| `docker network disconnect 网络 容器` | 断开连接 | 不影响其他网络 |
| `docker network rm 名` | 删除网络 | 有活动端点时拒绝 |
| `docker network prune` | 删除未使用网络 | 确认清单，避免删掉预留网络 |

```bash
docker network ls -q
docker network inspect meeting-net
docker network rm meeting-net
```

不要用 `docker network prune` 清理所有未用网络，因为暂时停掉服务的网络也会被算作未使用。

先 `docker network ls` 和 `docker ps -a` 对照，再逐个 `rm`。

### `docker network rm`：删除不再使用的网络

`docker network rm` 删除一个或多个自定义网络；默认的 `bridge`、`host`、`none` 不应手工删除。

```text
docker network rm 网络名 [网络名...]
```

```bash
docker network inspect meeting-net
docker network rm meeting-net
docker network ls
```

成功后网络从 `docker network ls` 消失；它不会删除任何容器，但删除前必须先确认网络没有活动容器。

失败边界：`network has active endpoints` 表示还有容器连接，先停删容器或 `disconnect`；正在被 Compose 项目使用的网络会在下次 `up` 时重建，手工删除只会破坏当前运行状态。

### `docker network prune`：批量清理未使用网络

`docker network prune` 删除所有未被容器使用的非默认网络，适合清理实验网络，不适合在生产上自动执行。

```text
docker network prune [选项]
```

| 选项 | 作用 | 使用边界 |
| --- | --- | --- |
| `--filter until=24h` | 只清创建超过 24 小时的候选网络 | 先看清单 |
| `-f` / `--force` | 不询问直接删除 | 风险高，不适合默认脚本 |

```bash
docker network ls
docker network prune
docker network ls
```

执行时会询问确认，输入 `y` 后才删除；不确定时直接按 `n` 退出。

失败边界：暂时停服的 Compose 项目网络也可能被当作未使用；固定子网、手工别名和连接关系删除后不会恢复，先逐个项目确认。

## 常见失败先查哪里

### 容器名解析失败

```bash
docker ps --filter name=容器名
docker network inspect 网络名
docker exec 容器名 cat /etc/resolv.conf
docker run --rm --network 网络名 busybox nslookup 目标容器名
```

先确认源容器和目标容器在同一自定义网络，且目标容器正在运行。

默认 `bridge` 不提供按容器名的稳定 DNS，旧 `--link` 不要用。

使用 `--network-alias` 时确认别名没有写错。

### 能 ping 但不能访问应用端口

`ping` 通只证明 ICMP 和网络层可达，应用可能没有监听、监听在错误端口或只监听回环。

用 `docker exec 容器 ss -ltnp` 看容器内监听，再用 `wget`/`curl` 访问容器端口。

不要用宿主机发布的端口在容器间通信。

### 镜像里没有 ping

精简镜像只装运行程序，不装 `iputils-ping`。

不要为了测试在容器里乱装包；用 `nslookup`、`getent hosts`、`wget` 或临时 `busybox` 容器测试同一网络即可。

### `network has active endpoints`

有容器仍连接该网络。

先 `docker network inspect 网络名` 看 `Containers`，停删不需要的容器或 `docker network disconnect`，再 `docker network rm`。

不要改 Docker 内部网络数据库。

### 容器重建后 IP 变了

这是正常现象。

服务发现应依赖网络别名和容器名，需要固定 IP 时才在自定义网络中分配静态 IP，但不应把 IP 写死在业务配置里。

Compose 会用服务名自动生成网络别名，第 114 章继续讲。

## 和会议室预订项目的关系

会议室项目创建一个自定义 bridge 网络 `meeting-net`，把 NestJS API、PostgreSQL 17、Redis 8 和 Nginx 接进去。

API 用 `postgres:5432` 连数据库、用 `redis:6379` 连缓存，Nginx 用 `api:3000` 反向代理，外部只能访问 Nginx 的 80 和 443。

数据库和 Redis 不在宿主机发布端口，从网络层就减少暴露面。

容器名和 Compose 服务名会在同一网络自动成为 DNS 名称。

第 113、114 章会用 `docker compose` 重建这张网络，第 117 章上线时再用 `docker network inspect` 和 `getent`/`ss` 核对实际拓扑。

## 再补子网、静态地址和网络别名

用 `docker network create` 建一个自定义网络，再让两个容器互相 ping，是最直观的互联练习。

实际项目有时需要固定网段、固定 IP 或同一服务的多个别名，这些要建立在自定义 bridge 网络上，不能直接改默认 bridge。

### 自定义子网和网关

```bash
docker network create --driver bridge --subnet 172.30.0.0/24 --gateway 172.30.0.1 demo-fixed-net
docker network inspect --format '{{json .IPAM.Config}}' demo-fixed-net
docker network rm demo-fixed-net
```

`--subnet` 指定容器可用网段，`--gateway` 指定网桥网关，`--ip-range` 可以限制自动分配范围。

执行 `inspect` 能看到 `Subnet` 和 `Gateway` 与参数一致。

创建前先用 `ip route` 看宿主机已有网段，避免与公司内网、VPN 或 Docker 默认网段重叠。

失败边界：网段一旦有容器使用就不宜直接修改，先删容器再重建网络；不要使用公网 IP 段给容器。

### 固定容器 IP

```bash
docker network create --subnet 172.31.0.0/24 demo-static-net
docker run -d --name static-a --network demo-static-net --ip 172.31.0.10 busybox sleep 3600
docker inspect --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' static-a
docker stop static-a
docker rm static-a
docker network rm demo-static-net
```

`--ip` 必须在你指定的子网范围内，并使用未被分配的地址。
容器启动后 `inspect` 可以看到实际 IP。

静态 IP 适合极少数需要固定地址的组件，不推荐把 IP 硬编码到会议室 API 的数据库配置里；Compose 和服务名更适合日常服务发现，因为容器重建时不用手工维护地址表。

### 同一网络多个别名

```bash
docker network create demo-alias-net
docker run -d --name alias-a --network demo-alias-net --network-alias db busybox sleep 3600
docker run --rm --network demo-alias-net busybox nslookup db
docker run --rm --network demo-alias-net busybox nslookup alias-a
docker stop alias-a
docker rm alias-a
docker network rm demo-alias-net
```

`db` 是网络别名，`alias-a` 是容器名，两者在同一个自定义网络内都能解析到同一个地址。

如果另一个容器也叫 `alias-b` 并设置了相同别名，DNS 会返回多个地址。

执行 `nslookup` 后检查 `Address` 列表和 `Name`。

失败边界：别名只在该网络内有效，容器换网络后不会自动带走；别名不要和真实公共域名同名，避免在容器里误连到内部地址。

### 网络排查的顺序

```bash
docker ps -a
docker network ls
docker network inspect meeting-net
docker exec 容器名 cat /etc/resolv.conf
docker run --rm --network meeting-net busybox nslookup 目标容器
docker run --rm --network meeting-net busybox wget -qO- http://目标容器:端口/
```

这六步分别确认容器状态、网络存在、网络成员、DNS 配置、名称解析和 TCP/HTTP 响应。

先不要同时改防火墙、重启 Docker、重装容器；一次只验证一层，失败点就清楚了。

如果 `nslookup` 正常但 `wget` 报连接拒绝，说明 DNS 已通但目标端口没有应用监听；如果 `nslookup` 失败，先查是否同一网络和容器名拼写。

### `host.docker.internal` 的边界

Docker Desktop 上常可以通过 `host.docker.internal` 访问宿主机服务；Linux 上 Docker Engine 默认不自动提供这个主机名。

需要容器访问宿主机服务时，优先把服务也放进同一网络，或使用宿主机在容器网络中的网关地址，并明确配置防火墙。

不要把桌面环境的主机名写进服务器 Compose。
执行以下命令只能确认当前环境是否存在解析：

```bash
docker run --rm busybox getent hosts host.docker.internal || echo "not-available"
```

如果输出 `not-available`，表示当前 Linux daemon 没有提供该名称，这不是网络损坏。

会议室项目在服务器上用容器间服务名通信，不依赖桌面环境的特殊主机名。

## 再补内部网络和删除网络的边界

如果一组容器不需要访问外部网络，只想彼此通信，可以创建 `--internal` 网络。

它没有默认的外部网关，容器仍可通过同一网络里的其他容器做 DNS 解析，但出不了公网，适合隔离的内部服务或测试。

```bash
docker network create --internal demo-internal
docker network inspect --format '{{json .IPAM.Config}}' demo-internal
docker run --rm --network demo-internal busybox ip route
docker network rm demo-internal
```

执行后 `ip route` 只看到该网段的路由，没有默认路由 `default via ...`，说明不能直接访问公网。

失败边界：需要从内部网络拉包、访问外部 API 的服务不要放进纯 internal 网络；如果应用依赖外网，它会以连接超时或网络不可达的形式失败。

### 删除网络前确认没有活动端点

```bash
docker network ls
docker network inspect --format '{{range .Containers}}{{.Name}} {{end}}' meeting-net
docker network rm meeting-net
```

`docker network inspect` 的 `Containers` 字段列出当前连接的容器。

只要还有容器连接，`docker network rm` 会报 `network ... has active endpoints`。

处理方式是停止并删除不再需要的容器，或先 `docker network disconnect`，再删除网络。

不要为了省事对所有网络执行 `docker network prune -f`，因为暂时停止服务的项目网络也会被判断为未使用，之后 Compose 启动可能重新创建，但原有固定子网和手工连接关系会丢失。

### 容器 DNS 名称不等于公网域名

在自定义网络里 `api`、`postgres` 这类名字只在当前网络内由 Docker DNS 解析；它们不是公网可访问的域名，也不会写进 DNS 服务商。

浏览器访问会议室系统仍要走真实的 `meeting.example.com` 到 Nginx 的 80/443，由 Nginx 再用内部网络访问 `api:3000`。

把这两个层次分开，第 115、116 章的 Nginx 和 HTTPS 才不会和容器 DNS 混淆。

### 检查容器是否真的加入了网络

```bash
docker inspect --format '{{json .NetworkSettings.Networks}}' web-net
docker exec worker-net cat /etc/resolv.conf
docker exec worker-net getent hosts web-net
```

`NetworkSettings.Networks` 会列出容器加入的所有网络及其 IP、网关和别名；`resolv.conf` 看到 Docker 内置 DNS 地址；`getent hosts` 验证系统解析。

执行后如果只看到 `bridge`，说明容器没有用 `--network meeting-net` 启动，回到前面重新创建或 `docker network connect`。

这三条只读命令适合在修改 Compose 网络配置前后做对照。

## 本章小结

- Docker 网络让容器在隔离的网络命名空间里通信。
- 默认 `bridge` 适合临时单容器。
- 自定义 bridge 提供按容器名和网络别名的 DNS，是项目首选。
- `host` 共享宿主机网络，隔离弱；`none` 只有回环。
- `docker network ls/inspect/create/rm` 管理网络。
- `--network` 在启动时接入，`connect`/`disconnect` 调整运行中容器。
- 容器之间用服务名和内部端口通信，宿主机的 `-p` 端口是另一套入口。
- 排查顺序是容器状态、同一网络、DNS、端口监听、应用响应。

## 参考链接

- [菜鸟教程：Docker 容器连接](https://www.runoob.com/docker/docker-container-connection.html)
- [菜鸟教程：Docker 命令大全](https://www.runoob.com/docker/docker-command-manual.html)
- [菜鸟教程：docker network 命令](https://www.runoob.com/docker/docker-network-command.html)
- [Docker Docs：Networking overview](https://docs.docker.com/engine/network/)
- [Docker Docs：Bridge network drivers](https://docs.docker.com/engine/network/drivers/bridge/)
- [Docker Docs：Host network drivers](https://docs.docker.com/engine/network/drivers/host/)
- [Docker Docs：None network drivers](https://docs.docker.com/engine/network/drivers/none/)
- [Docker Docs：docker network](https://docs.docker.com/reference/cli/docker/network/)
- [Docker Docs：DNS services](https://docs.docker.com/engine/network/)

---

← [第 65 章 Docker 端口、卷和持久化](65-Docker端口卷与持久化.md) · [返回教程目录](../README.md) · [第 67 章 Docker 日志、资源限制与清理](67-Docker日志资源限制与清理.md) →
