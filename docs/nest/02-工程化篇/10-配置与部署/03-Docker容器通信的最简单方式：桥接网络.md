# 10.03 Docker容器通信的最简单方式：桥接网络

上一章的 checkpoint 里，应用跑在宿主上，`.env` 写 `127.0.0.1:5432`，compose 负责把容器的 5432 映射到宿主——能连通，但那只是「宿主到容器」这一条路。

现在把应用也塞进容器，配置文件一行没改，启动日志立刻变成：

```
Error: connect ECONNREFUSED 127.0.0.1:5432
```

容器里的 `127.0.0.1` 指的是**容器自己**。它既不是宿主，也不是隔壁的 postgres 容器。每个容器有自己的 network namespace，有一套独立的 loopback 地址。这就是「本机能跑，容器里连不上」的全部原因——不是密码错，不是 PG 没起，是**地址指错了人**。

## 三个地址，各指各的

先把三种常见的写法摆在一起。假设宿主上有 postgres 容器、端口映射 `-p 5432:5432`：

| 你在哪 | 写什么 | 实际连到 |
| --- | --- | --- |
| 宿主上的 `pnpm start:dev` | `127.0.0.1:5432` | 端口映射 → postgres 容器 |
| postgres 容器内部 | `127.0.0.1:5432` | **它自己**的 PG 进程（pg_isready 能通，应用不能） |
| 另一个容器内部 | `127.0.0.1:5432` | **它自己**，没有 PG，`ECONNREFUSED` |
| 另一个容器内部（正确） | `postgres:5432` | 同网络里的 postgres 容器 |

第四行能成立，靠的是 Docker 的**自定义桥接网络**：同一网络内的容器可以用**容器名/服务名**当作主机名，Docker 内置 DNS 把它解析成对方的容器 IP。

> **图 10.03-1** 端口映射负责「宿主→容器」，桥接网络负责「容器↔容器」。两条路互不替代。

```mermaid
flowchart LR
  subgraph HOST["宿主"]
    APP["pnpm start:dev<br/>127.0.0.1:5432"]
  end
  subgraph NET["自定义网络 appnet（内置 DNS 127.0.0.11）"]
    API["api 容器<br/>连 postgres:5432"]
    PG["postgres 容器<br/>:5432"]
    RD["redis 容器<br/>:6379"]
    API -->|服务名解析| PG
    API -->|服务名解析| RD
  end
  APP -->|端口映射 5432| PG
  APP -->|端口映射 6379| RD
```

## 默认的 bridge 不够用

`docker network ls` 里能看到三个预置网络：

```bash
docker network ls
# NETWORK ID     NAME      DRIVER    SCOPE
# ...            bridge    bridge    local    ← 默认，docker run 不指定网络时就进这里
# ...            host      host      local    ← 直接用宿主网络栈（仅 Linux）
# ...            none      null      local    ← 只有 loopback
```

新手最容易掉进的坑：**默认的 `bridge` 网络不支持按名字解析**。你在上面跑 `docker run --name db`，另一个容器里 `ping db` 会失败。只有**用户自定义的桥接网络**才带那套嵌入式 DNS。

所以正确做法永远是：自己建一个网络，或者让 compose 建。

## 网络驱动不止一种

`docker network ls` 的 `DRIVER` 列决定了这个网络的通信模型：

| 驱动 | 适用 | 关键点 |
| --- | --- | --- |
| `bridge` | 单机容器互连（最常用） | 自定义 bridge 带 DNS；默认 bridge 不带 |
| `host` | 需要容器直接用宿主网络栈 | 仅 Linux；端口不再隔离，服务名失效 |
| `none` | 完全隔离、不需要网络 | 只有 loopback |
| `overlay` | 多机（Swarm）跨主机通信 | 需要 Swarm；Compose 单机用不到 |
| `macvlan` | 容器要拿宿主网段的真实 IP | 常用于需要被局域网直接访问的设备类模拟 |

99% 的场景是 `bridge`。剩下 1% 里，`host` 最容易被误用：它确实能让容器「像宿主上的进程一样」访问 `127.0.0.1`，代价是所有端口直接暴露、无法多副本、也无法用服务名。Docker Desktop（macOS/Windows）上的 `host` 还是虚拟机内部的 host，行为和 Linux 不一致——所以别把它当跨平台方案。

## 手动版：从 docker run 到能互通

先不借助 compose，看清底层发生了什么：

```bash
# 1. 建一个用户自定义桥接网络
docker network create appnet

# 2. 起 postgres，接进 appnet
docker run -d --name db --network appnet \
  -e POSTGRES_USER=meeting -e POSTGRES_PASSWORD=meeting \
  -e POSTGRES_DB=meeting_booking \
  -v pgdata:/var/lib/postgresql/data postgres:17

# 3. 起一个临时容器，接进同一网络，验证解析与连通
docker run --rm -it --network appnet alpine:3 sh

# 容器内：
#   getent hosts db          → 172.x.x.x  db        （DNS 生效）
#   nc -zv db 5432           → db (172.x.x.x:5432) open
#   apk add --no-cache postgresql-client
#   psql -h db -U meeting -d meeting_booking -c 'select 1'
```

注意第 2 步**没有 `-p 5432:5432`**。容器之间通信根本不需要端口映射——它们在同一个二层网络里，直连容器 IP。`-p` 只决定宿主要不要开一个口子。

想确认谁在哪个网络：

```bash
docker network inspect appnet \
  --format '{{range .Containers}}{{.Name}} {{.IPv4Address}}{{"\n"}}{{end}}'
# db 172.20.0.2/16
```

## 嵌入式 DNS 的几个事实

自定义网络里的服务名能解析，靠的是 Docker 在**每个容器**里注入的 DNS 服务器 `127.0.0.11`。看清楚它的边界，能省掉很多排查时间：

```bash
# 在容器里看 DNS 配置
docker compose exec api cat /etc/resolv.conf
# 预期：nameserver 127.0.0.11
#       options ndots:0

# 服务名解析
docker compose exec api getent hosts postgres
# 预期：172.20.0.3      postgres

# 但 /etc/hosts 里没有它——compose 不是写 hosts，是 DNS
docker compose exec api cat /etc/hosts
# 预期：只有 localhost 和容器自己的 hostname，没有 postgres
```

四个推论：

1. **容器 IP 会变**。重建容器、`up -d` 应用新配置，IP 都可能换。所以永远写服务名，永远别在配置里写 `172.20.0.3`。
2. **服务名区分大小写**，且只能用 yaml 里的 service 名或显式 `aliases`；容器名不一定能解析（compose 默认解析的是服务名）。
3. **DNS 只在同一网络内有效**。跨网络的两个容器，即使宿主上都映射了端口，也不能用服务名互访。
4. **改 hosts 不是正路**。网上有教程让你往 `/etc/hosts` 里写 `172.x postgres`，那是在手工模拟服务发现——IP 一变就全坏。要固定地址就用 `aliases` 或固定 IP（`ipv4_address`，只在自定义网络可设）。

想自定义上游 DNS（比如公司内网域名）：

```yaml
services:
  api:
    dns:
      - 10.0.0.53
    dns_search:
      - corp.internal
```

注意这会**替换**默认的 `127.0.0.11`，服务名解析随之失效。要两者都要，得在 `dns` 里把 `127.0.0.11` 放第一位。

## compose 版：默认就给你建好了

上一章的 `docker-compose.yml` 里没写任何 network，但 `docker compose up` 之后：

```bash
docker network ls | grep example
# ... example_default   bridge   local
```

Compose 会为一个 project 建一个 `<project>_default` 网络，把文件里所有服务接进去，**服务名即主机名**。所以 example 里 postgres 服务的内网地址就是 `postgres:5432`、redis 就是 `redis:6379`。

把应用也放进 compose 后，配置从这样：

```env
DATABASE_URL=postgresql://meeting:meeting@127.0.0.1:5432/meeting_booking
REDIS_URL=redis://127.0.0.1:6379
```

变成这样：

```env
DATABASE_URL=postgresql://meeting:meeting@postgres:5432/meeting_booking
REDIS_URL=redis://redis:6379
```

对应的 compose 片段：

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
      - '127.0.0.1:3000:3000'   # 只有宿主要访问时才需要

  postgres:
    image: postgres:17
    environment:
      POSTGRES_DB: meeting_booking
      POSTGRES_USER: meeting
      POSTGRES_PASSWORD: meeting
    # 没有 ports：容器之间不走宿主，也不该把 5432 暴露出去

  redis:
    image: redis:8
```

**同一份 compose 里，服务名解析是自动的**，不需要声明 `networks`。什么时候需要显式写？三种情况。

### 情况一：自定义网络名或加别名

```yaml
services:
  postgres:
    image: postgres:17
    networks:
      - backend
    # 一个服务可以有多个别名，便于「换个名字不破坏配置」
    # 也可以在 networks.backend.aliases 里写

  api:
    networks:
      - backend
      - frontend

networks:
  backend:
  frontend:
```

显式 `networks:` 之后，project 的默认网络就不再生效，服务只进你列的网络。

### 情况二：接已有网络（跨 compose 项目）

两个独立项目要互访（比如 `meeting-booking` 应用连另一套 compose 起的 PG），需要 `external`：

```yaml
networks:
  backend:
    external: true
    name: shared-backend
```

先手动建好：

```bash
docker network create shared-backend
```

然后两边 compose 都声明 `external: true` 并接进 `backend`。这是「本地多仓库联调」最常见的做法，也是生产中将应用与数据库网络分离的基础。

### 情况三：网络的隔离与出网控制

```yaml
networks:
  backend:
    internal: true     # 该网络没有到外网的网关，容器只能和同网络容器通信
  frontend:
```

`internal: true` 适合数据库网络：容器能互访，但出不去公网，也进不来（除了宿主上的容器）。一个常见的安全基线：

- `frontend`：nginx/api 可出网、对外暴露
- `backend`：api/postgres/redis，`internal: true`，不暴露任何 `ports`
- 只有 nginx 需要 `ports: 80/443`

## 端口映射和网络，是两个方向

这是初学者最常混的地方，用一句话记住：

> **`-p` / `ports:` 决定「外面能不能进来」；网络决定「容器之间能不能互相看见」。**

推论：

1. 容器之间通信**不需要** `ports`。生产里 postgres/redis 不要写 `ports`，写了等于把它暴露到宿主（以及宿主的防火墙之外）。
2. 宿主上的应用要连容器，**必须**有 `ports`（或者 `network_mode: host`，但那会牺牲隔离）。
3. 两个容器在**不同网络**里，即使都映射了端口，也不能用服务名互访——只能走宿主 IP + 映射端口，或者把它们接进同一网络。
4. `docker compose exec` 进去 `curl localhost:3000` 能通，只说明容器内进程在听 0.0.0.0:3000，不说明宿主能访问；宿主访问要看 `ports`。

## 实战：把 example 拆成两个网络

只跑基础设施时，一个默认网络就够了。等应用也进容器、并且要上生产，就该按「谁能访问谁」拆网络。下面是把 example 改造成前后端分离网络的完整片段：

```yaml
name: meeting-booking

services:
  nginx:
    image: nginx:1.27
    ports: ['80:80']
    volumes: ['./nginx.conf:/etc/nginx/conf.d/default.conf:ro']
    networks: [frontend]
    depends_on:
      api:
        condition: service_healthy

  api:
    build: .
    expose: ['3000']
    environment:
      DATABASE_URL: postgresql://meeting:meeting@postgres:5432/meeting_booking
      REDIS_URL: redis://redis:6379
    networks: [frontend, backend]
    init: true
    healthcheck:
      test: ['CMD', 'node', '-e', "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
      interval: 10s
      timeout: 3s
      retries: 5
      start_period: 20s

  postgres:
    image: postgres:17
    environment:
      POSTGRES_DB: meeting_booking
      POSTGRES_USER: meeting
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?必须设置}
    volumes: ['postgres-data:/var/lib/postgresql/data']
    networks: [backend]

  redis:
    image: redis:8
    command: ['redis-server', '--appendonly', 'yes']
    volumes: ['redis-data:/data']
    networks: [backend]

networks:
  frontend:
  backend:
    internal: true      # 无外网网关，只有同网络容器能互访

volumes:
  postgres-data:
  redis-data:
```

这张图里能读出的约束：

- `nginx` 只在 `frontend`，它看不到 `postgres`——即使被攻破，也摸不到数据库。
- `api` 同时接两边：对外被 nginx 访问，对内访问 PG/Redis。**它是唯一的桥**。
- `backend` 是 `internal`，PG/Redis 出不了公网；它们也没有 `ports`，宿主和外部都连不上。
- 只有 `nginx` 有 `ports`。这就是「最小暴露面」在 compose 里的样子。

验证隔离是否真的生效：

```bash
docker compose up -d

# api 能到 postgres
docker compose exec api nc -zv postgres 5432        # open

# nginx 到不了 postgres（不在同一网络）
docker compose exec nginx nc -zv postgres 5432      # bad address / 失败

# postgres 出不了网（internal）
docker compose exec postgres sh -c 'wget -qO- https://example.com || echo NO_EGRESS'
# 预期：NO_EGRESS

# 宿主上也连不到 postgres（没映射端口）
nc -zv 127.0.0.1 5432 || echo HOST_BLOCKED
# 预期：HOST_BLOCKED
```

第四行常被误解：本地开发时你恰恰需要宿主连 PG（跑 Prisma CLI、用 TablePlus 看数据）。两种解法：

1. 本地开发用「只跑基础设施」的 compose（上一章那个），生产用这份拆分版。
2. 或者用 `docker compose -f docker-compose.yml -f docker-compose.dev.yml up`，在 override 文件里给 postgres 加 `ports: ['127.0.0.1:5432:5432']`，只监听回环。

方案 2 的 `-f` 叠加是 compose 的标准用法：后面的文件覆盖前面的，适合「基础配置 + 环境差异」。

## 运行中改网络：connect / disconnect

调试时经常遇到「容器已经跑起来了，想临时接进另一个网络看看」，不必重建：

```bash
# 把正在跑的 api 容器接进另一个项目的网络
docker network connect shared-backend example-api-1

# 验证：现在两个网络都能解析
docker exec example-api-1 getent hosts shared-postgres

# 用完断开
docker network disconnect shared-backend example-api-1
```

`docker network connect` 还支持 `--alias`，给容器在目标网络里起个别名：

```bash
docker network connect --alias db shared-backend example-api-1
```

限制：**只对运行中的容器有效，容器重建后失效**。所以它适合排查问题，不适合当长期方案；长期互访靠 compose 的 `external: true`。另外，Compose 管理的容器被 `up` 重建后，手工 `connect` 的网络会消失——这也是「配置必须写进文件」的又一个理由。

## 服务名解析出多个 IP 意味着什么

多副本时，`getent hosts api` 会返回多条记录，因为 Docker 的 DNS 对同一服务名返回所有健康副本的 IP：

```bash
docker compose up -d --scale api=3
docker compose exec nginx getent hosts api
# 172.21.0.4 api
# 172.21.0.5 api
# 172.21.0.6 api
```

这带来两个后果：

1. **客户端要会重试**。DNS 轮询到某个刚重启的副本，连接会被拒绝；Node 的 `fetch`/`undici` 不会自动换 IP，Nginx 的 `proxy_next_upstream` 会。所以服务间调用要有超时与重试，别假设「一次就能连上」。
2. **Nginx 要延迟解析**。Nginx 在启动时解析一次 `upstream` 里的域名并缓存；副本扩缩后它不会自动更新，除非用变量 + `resolver`：

```nginx
resolver 127.0.0.11 valid=10s ipv6=off;

server {
  location / {
    set $api http://api:3000;
    proxy_pass $api;      # 变量形式，按 valid 周期重新解析
  }
}
```

没有 `resolver` 时，`--scale` 之后新增的副本收不到流量，删掉的副本会让 Nginx 报 502 直到重启——这是「多副本上了但负载不均」的常见原因。

## 从宿主访问容器内服务

容器间走网络，那宿主上的工具（psql、redis-cli、浏览器）怎么连？只能走端口映射，而且建议只映射到回环：

```yaml
services:
  postgres:
    ports:
      - '127.0.0.1:5432:5432'    # 只监听回环，外网连不上
```

对比 `'5432:5432'`（等价于 `0.0.0.0:5432`）：后者会把 PG 暴露到所有网卡，云主机上就是对着公网开了一个无 TLS 的数据库端口——这是被扫库、被勒索的最常见入口。同理 Redis 的 `6379:6379` 直接暴露，几分钟内就会被写入挖矿 key。

三个实用命令：

```bash
# 端口到底映射到哪
docker compose port postgres 5432
# 预期：127.0.0.1:5432

# 不映射端口也能临时访问（数据库工具走隧道时很有用）
docker compose exec postgres psql -U meeting -d meeting_booking

# 容器里的服务是否只监听了 127.0.0.1（那映射也救不了）
docker compose exec api ss -lntp | grep 3000
# 预期：0.0.0.0:3000 或 *:3000；若是 127.0.0.1:3000 则宿主永远连不上
```

最后一条是「端口映射了却连不上」的隐藏原因：Node 的 `app.listen(3000)` 默认监听所有网卡，但有人写成 `app.listen(3000, '127.0.0.1')`，那就只有在容器内部能访问。Docker 的端口映射是把宿主流量转发到**容器的 eth0 地址**，不是容器的 loopback。

## 排错：四步定位

连不上时，按这个顺序查，多数问题在前两步就能定位：

```bash
# 1. 谁在哪个网络？（看 Networks 与 Containers）
docker compose ps
docker network inspect example_default --format '{{range .Containers}}{{.Name}} {{.IPv4Address}}{{"\n"}}{{end}}'

# 2. 目标服务的 DNS 解析对不对？（进发起方容器）
docker compose exec api getent hosts postgres
# 有输出 = 网络和 DNS 正常；无输出 = 不在同一网络

# 3. 端口通不通？（进发起方容器，不要用宿主）
docker compose exec api nc -zv postgres 5432
# open = 通；refused = PG 没起或没听 0.0.0.0；timeout = 网络/防火墙

# 4. 服务自己健康吗？
docker compose exec postgres pg_isready -U meeting -d meeting_booking
docker compose logs postgres | tail -20
```

`getent hosts` 没输出、`nc` 报 `bad address`，基本就是「两个容器不在同一网络」或「用了默认 bridge 网络（无 DNS）」。`nc` 通但应用报认证失败，才是密码/库名问题。

## 坑表

| 现象 | 原因 | 修法 |
| --- | --- | --- |
| `ECONNREFUSED 127.0.0.1:5432`（容器内） | 容器里的 localhost 是它自己 | 改成服务名 `postgres:5432` |
| `bad address 'db'` / 解析失败 | 在默认 bridge 网络，无 DNS；或不在同一网络 | 用自定义网络 / compose 默认网络 |
| 容器间能连，宿主连不上 | 没写 `ports` | 加端口映射；注意只映射需要的 |
| 宿主能连，容器间连不上 | 两个容器不在同一网络 | 接进同一网络，或 `external` 复用 |
| 两个 compose 项目互访失败 | 各自 `_default` 网络隔离 | 建共享网络 + `external: true` |
| 生产把 5432 暴露到公网 | 顺手写了 `ports: '5432:5432'` | 删掉，只让容器间走网络 |
| `network_mode: host` 后服务名失效 | host 模式没有独立网络命名空间 | 改回 bridge + 服务名 |
| macOS 上 `--network host` 行为不同 | Docker Desktop 的 host 网络是虚拟机内的 | 用端口映射 |
| 改了网络名后连不上 | compose 项目名变化导致网络名变化 | 显式 `name:` 固定项目名 |
| `--link` 不生效 | 已废弃 | 用自定义网络 |

## checkpoint

在 `apps/nest_example/` 下：

```bash
docker compose up -d
docker compose ps                     # 两个服务 healthy

# 从「另一个容器」的视角验证服务名可达（不需要改项目文件）
docker run --rm --network example_default alpine:3 \
  sh -c 'getent hosts postgres && nc -zv postgres 5432'
# 预期：172.x.x.x postgres / postgres (172.x.x.x:5432) open

docker run --rm --network example_default alpine:3 \
  sh -c 'nc -zv redis 6379'
# 预期：open

# 反例：不在同一网络（默认 bridge），解析失败
docker run --rm alpine:3 sh -c 'getent hosts postgres || echo NO_DNS'
# 预期：NO_DNS —— 这就是为什么「自建网络」是必须的

# 反例：容器内用 localhost 连 PG
docker run --rm --network example_default alpine:3 \
  sh -c 'nc -zv 127.0.0.1 5432 || echo REFUSED'
# 预期：REFUSED —— localhost 指它自己
```

看懂这两个反例，你就不会再在容器里写 `localhost` 连数据库了。

<!-- chapter-nav:start -->
---

← [10.02 为什么要使用DockerCompose](02-为什么要使用DockerCompose.md) · [本章目录](README.md) · [10.04 Docker支持重启策略，是否还需要PM2](04-Docker支持重启策略，是否还需要PM2.md) →
<!-- chapter-nav:end -->
