# 10.03 Docker 容器通信：桥接网络

上一节的 checkpoint 里，应用跑在宿主上，`.env` 写 `127.0.0.1:5432`，Compose 把容器的 5432 映射到宿主。这条路能通，但它只是“宿主到容器”。

现在把应用也塞进容器，配置文件一行没改，启动日志立刻变成：

```text
Error: connect ECONNREFUSED 127.0.0.1:5432
```

容器里的 `127.0.0.1` 指容器自己。它既不是宿主，也不是隔壁的 postgres 容器。每个容器有自己的 network namespace，有一套独立的 loopback 地址。

问题不在密码，也不在 PG 没起，在地址指错了人。这一节把容器之间的三条通信路径讲清楚：端口映射、自定义桥接网络、以及 Compose 默认帮你建的那张网。

## 三个地址，各指各的

假设宿主上有 postgres 容器，端口映射 `-p 5432:5432`。下面几种写法连到的地方完全不同：

| 你在哪 | 写什么 | 实际连到 |
| --- | --- | --- |
| 宿主上的 `pnpm start:dev` | `127.0.0.1:5432` | 端口映射 → postgres 容器 |
| postgres 容器内部 | `127.0.0.1:5432` | 它自己的 PG 进程 |
| 另一个容器内部 | `127.0.0.1:5432` | 它自己，没有 PG，`ECONNREFUSED` |
| 另一个容器内部（正确） | `postgres:5432` | 同网络里的 postgres 容器 |

![Docker 桥接网络结构](../../assets/1003-1-bridge-network.png)

> **图 10.03-1** Docker 在宿主机上建一个 docker0 网桥，每个容器通过 veth pair 接上来；同一网桥内的容器可以用容器 IP 互访。来源：[Cisco Blogs](https://blogs.cisco.com/learning/exploring-default-docker-networking-part-1)

最后一行能成立，靠的是 Docker 的自定义桥接网络：同一网络内的容器可以用容器名或服务名当主机名，Docker 内置 DNS 把它解析成对方的容器 IP。

端口映射负责“宿主到容器”，桥接网络负责“容器到容器”。两条路互不替代。

## 自定义网络：默认 bridge 不够用

`docker network ls` 里能看到三个预置网络：

```bash
docker network ls
# NETWORK ID     NAME      DRIVER    SCOPE
# ...            bridge    bridge    local
# ...            host      host      local
# ...            none      null      local
```

上面三种网络里，默认的 `bridge` 不支持按名字解析。你在它上面跑 `docker run --name db`，另一个容器里 `ping db` 会失败。只有用户自定义的桥接网络才带嵌入式 DNS。

网络驱动常见的有五种：

| 驱动 | 适用 | 关键点 |
| --- | --- | --- |
| `bridge` | 单机容器互连 | 自定义 bridge 带 DNS，默认 bridge 不带 |
| `host` | 容器直接用宿主网络栈 | 仅 Linux，端口不再隔离，服务名失效 |
| `none` | 完全隔离 | 只有 loopback |
| `overlay` | 多机 Swarm | 单机 Compose 用不到 |
| `macvlan` | 容器拿宿主网段的真实 IP | 设备模拟类场景 |

99% 的场景是 `bridge`。`host` 最容易被误用：它能让容器像宿主进程一样访问 `127.0.0.1`，代价是所有端口直接暴露、无法多副本、服务名失效。Docker Desktop 上的 `host` 还是虚拟机内部的 host，行为和 Linux 不一致。

先不借助 Compose，手动走一遍：

```bash
docker network create appnet

docker run -d --name db --network appnet \
  -e POSTGRES_USER=meeting -e POSTGRES_PASSWORD=meeting \
  -e POSTGRES_DB=meeting_booking \
  -v pgdata:/var/lib/postgresql/data postgres:17

docker run --rm -it --network appnet alpine:3 sh
```

上面第二步没有 `-p 5432:5432`。容器之间通信不需要端口映射，它们在同一张二层网络里，直连容器 IP。`-p` 只决定宿主要不要开一个口子。

进入临时容器后，验证解析和连通：

```bash
getent hosts db
# 【预期输出】172.x.x.x  db

nc -zv db 5432
# 【预期输出】db (172.x.x.x:5432) open
```

`getent hosts` 走的是 Docker 注入的 DNS，不是 `/etc/hosts`。自定义网络里，每个容器的 `/etc/resolv.conf` 会多一行 `nameserver 127.0.0.11`，服务名由它解析。所以容器重建、IP 变化都不影响服务名；反过来，在配置里写死 `172.20.0.3`，下次重建就失效。

服务名区分大小写，只能用 Compose 里的 service 名或显式 `aliases`。DNS 也只在同一网络内有效，跨网络的两个容器不能用服务名互访。

想接已有网络，先建好，再用 `external` 复用：

```bash
docker network create shared-backend
```

```yaml
networks:
  backend:
    external: true
    name: shared-backend
```

上面这段让两个独立的 Compose 项目接进同一张网。先手动建网络，是因为 `external: true` 只声明“我要用已经存在的网络”，不会替你创建。

## Compose 网络：默认、隔离与端口

上一节的 `docker-compose.yml` 没写任何 network，但 `docker compose up` 之后会出现一张 `<project>_default` 网络。Compose 把文件里所有服务接进去，服务名即主机名。

应用也进 Compose 后，配置从 `127.0.0.1` 换成服务名：

```yaml
services:
  api:
    build: .
    environment:
      DATABASE_URL: postgresql://meeting:meeting@postgres:5432/meeting_booking
      REDIS_URL: redis://redis:6379
    depends_on:
      postgres:
        condition: service_healthy
    ports:
      - '127.0.0.1:3000:3000'

  postgres:
    image: postgres:17
    environment:
      POSTGRES_DB: meeting_booking
      POSTGRES_USER: meeting
      POSTGRES_PASSWORD: meeting

  redis:
    image: redis:8
```

上面这段里，api 连的是 `postgres:5432` 和 `redis:6379`，不是 `127.0.0.1`。postgres 和 redis 没有 `ports`，因为它们只需要被同一网络里的 api 访问，不需要暴露给宿主。

同一份 Compose 里，服务名解析是自动的。需要显式写 `networks` 的只有三种情况。

第一种是自定义网络名或加别名：

```yaml
services:
  postgres:
    image: postgres:17
    networks: [backend]

  api:
    networks: [backend, frontend]

networks:
  backend:
  frontend:
```

显式写 `networks` 之后，project 的默认网络不再生效，服务只进你列的网络。api 同时接两边，成为唯一能跨前后端的桥。

第二种是跨 Compose 项目复用已有网络，就是上一段的 `external: true`。

第三种是隔离与出网控制：

```yaml
networks:
  backend:
    internal: true
  frontend:
```

`internal: true` 的网络没有到外网的网关。数据库和 Redis 放进去，容器之间能互访，但出不了公网，也不该暴露 `ports`。这是最小暴露面的基础。

端口映射和网络是两个方向。`ports` 决定外面能不能进来，网络决定容器之间能不能互相看见。容器之间通信不需要 `ports`；宿主上的工具要连容器，必须有 `ports`。生产里把 `5432:5432` 写成这样，等于对着公网开了一个无 TLS 的数据库端口，是被扫库和勒索的常见入口。

一个可用的前后端隔离片段：

```yaml
name: meeting-booking

services:
  nginx:
    image: nginx:1.27
    ports: ['80:80']
    networks: [frontend]

  api:
    build: .
    expose: ['3000']
    networks: [frontend, backend]
    environment:
      DATABASE_URL: postgresql://meeting:meeting@postgres:5432/meeting_booking
      REDIS_URL: redis://redis:6379

  postgres:
    image: postgres:17
    networks: [backend]

  redis:
    image: redis:8
    networks: [backend]

networks:
  frontend:
  backend:
    internal: true
```

上面这段里，nginx 只在 frontend，看不到 postgres；api 同时接两边；postgres 和 redis 在 internal 的 backend，没有 `ports`；只有 nginx 暴露 80。被攻破 nginx 也摸不到数据库，这是拆分网络的实际收益。

本地开发时，你仍然需要宿主连 PG 跑 Prisma CLI 或用 TablePlus 看数据。两种做法：开发用“只跑基础设施”的 Compose；或者用 override 文件只给 postgres 加 `ports: ['127.0.0.1:5432:5432']`，只监听回环。

## 排错与 checkpoint

连不上时按四步查，多数问题在前两步就能定位：

```bash
docker compose ps
docker network inspect nest_example_default \
  --format '{{range .Containers}}{{.Name}} {{.IPv4Address}}{{"\n"}}{{end}}'

docker compose exec api getent hosts postgres
docker compose exec api nc -zv postgres 5432
docker compose exec postgres pg_isready -U meeting -d meeting_booking
```

上面四条命令分别回答：谁在哪个网络、DNS 能不能解析、端口通不通、服务自己健康不健康。`getent` 没输出或 `nc` 报 `bad address`，基本是两个容器不在同一网络；`nc` 通但应用报认证失败，才是密码或库名问题。

多副本时，服务名会解析出多个 IP：

```bash
docker compose up -d --scale api=3
docker compose exec nginx getent hosts api
# 【预期输出】172.21.0.4 api
#              172.21.0.5 api
#              172.21.0.6 api
```

上面这段说明 Docker DNS 对同一服务名返回所有副本的 IP。客户端要会重试，别假设一次就能连上。Nginx 还要延迟解析，否则启动时缓存了旧 IP，扩缩容后新增副本收不到流量：

```nginx
resolver 127.0.0.11 valid=10s ipv6=off;

server {
  location / {
    set $api http://api:3000;
    proxy_pass $api;
  }
}
```

上面这段用变量形式让 Nginx 按 `valid` 周期重新解析服务名。没有 `resolver` 时，`--scale` 之后新增的副本不会自动进入上游。

最后跑一遍隔离和解析的 checkpoint：

```bash
docker compose up -d

docker run --rm --network nest_example_default alpine:3 \
  sh -c 'getent hosts postgres && nc -zv postgres 5432'
# 【预期输出】172.x.x.x postgres / postgres (172.x.x.x:5432) open

docker run --rm alpine:3 sh -c 'getent hosts postgres || echo NO_DNS'
# 【预期输出】NO_DNS

docker run --rm --network nest_example_default alpine:3 \
  sh -c 'nc -zv 127.0.0.1 5432 || echo REFUSED'
# 【预期输出】REFUSED
```

上面三条分别在验证：同网络能解析、默认网络没有 DNS、容器里的 localhost 不是宿主。看懂后两个反例，就不会再在容器里写 `localhost` 连数据库。

常见故障和恢复办法：

| 现象 | 原因 | 修法 |
| --- | --- | --- |
| 容器内 `ECONNREFUSED 127.0.0.1:5432` | localhost 指容器自己 | 改成服务名 `postgres:5432` |
| `bad address 'db'` | 在默认 bridge，或不在同一网络 | 用自定义网络或 Compose 默认网络 |
| 容器间能连，宿主连不上 | 没写 `ports` | 加端口映射，只映射需要的 |
| 两个 Compose 项目互访失败 | 各自 `_default` 网络隔离 | 建共享网络，用 `external: true` |
| 生产把 5432 暴露到公网 | 顺手写了 `ports: '5432:5432'` | 删掉，只让容器间走网络 |
| `network_mode: host` 后服务名失效 | host 模式没有独立网络命名空间 | 改回 bridge + 服务名 |
| 改了网络名后连不上 | project name 变化导致网络名变化 | 显式 `name:` 固定项目名 |
| `--link` 不生效 | 已废弃 | 用自定义网络 |

网络通了，下一节处理另一个问题：容器挂了谁来拉起，PM2 在容器里还有没有位置。

<!-- chapter-nav:start -->
---

← [10.02 为什么要使用 Docker Compose](02-为什么要使用DockerCompose.md) · [返回教程目录](../../README.md) · [10.04 Docker 支持重启策略，是否还需要 PM2](04-Docker支持重启策略，是否还需要PM2.md) →
<!-- chapter-nav:end -->
