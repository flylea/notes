# 10.02 为什么要使用DockerCompose

会议室预订项目要连两个外部服务：PostgreSQL 和 Redis。第 6 章（06.01）起你一直用本机装的 PG，第 8 章（08.01）起又手动启动了一个 Redis。换成一台干净的开发机，或者把项目地址发给一个还没装过这两个服务的人，照 README 的做法就是逐条敲：

```bash
docker run -d --name pg -e POSTGRES_USER=meeting -e POSTGRES_PASSWORD=meeting \
  -e POSTGRES_DB=meeting_booking -p 5432:5432 -v pg-data:/var/lib/postgresql/data postgres:17

docker run -d --name redis -p 6379:6379 -v redis-data:/data redis:8 \
  redis-server --appendonly yes
```

两条命令，十几个参数，他敲错一个字母就得到 `Error: container name already in use`、`port is already allocated`，或者更糟——漏了 `-v`，跑了两周数据在一次重启后蒸发。你让他删掉重来，他删了容器但没删卷，新容器挂上旧卷，密码对不上，又是一轮排查。

问题不在 Docker，在**你以为你记住了怎么跑**。这些参数没有版本控制、没有 code review、不在 README 之外的任何地方；它们只存在于你的 shell history 里。

Compose 把「怎么跑」从命令变成文件。

## 一次声明，两处复用

上面两条 `docker run` 的等价物是一个 `docker-compose.yml`：

```yaml
services:
  postgres:
    image: postgres:17
    environment:
      POSTGRES_DB: meeting_booking
      POSTGRES_USER: meeting
      POSTGRES_PASSWORD: meeting
    ports: ['5432:5432']
    volumes: ['postgres-data:/var/lib/postgresql/data']
  redis:
    image: redis:8
    command: ['redis-server', '--appendonly', 'yes']
    ports: ['6379:6379']
    volumes: ['redis-data:/data']
volumes:
  postgres-data:
  redis-data:
```

之后不管是你、CI，还是接手这个项目的人，都只需要一条：

```bash
docker compose up -d
```

这条命令做的事和手敲那两条一样——拉镜像、建容器、建卷、建网络——但它顺便解决了三件事：

1. **可 review**：端口冲突、密码、卷路径都进了 git，改动有 diff。
2. **可重复**：`up -d` 幂等，第二次执行只重建有变化的服务，不会报 `name already in use`。
3. **成组管理**：`docker compose down` 一次停掉整组，`docker compose ps` 一眼看全，`logs -f` 串起所有服务的输出。

> **图 10.02-1** Compose 把零散容器收进一个 project：默认网络里服务名互相当 DNS，卷独立于容器生命周期。

```mermaid
flowchart TB
  subgraph P["compose project: meeting-booking"]
    direction TB
    N["默认网络 meeting-booking_default<br/>服务名即主机名"]
    PG["postgres:17<br/>:5432"]
    RD["redis:8<br/>:6379"]
    PG --- N
    RD --- N
  end
  H["宿主 127.0.0.1:5432 / 6379"] -->|端口映射| PG
  H -->|端口映射| RD
  V1[("卷 postgres-data")] --- PG
  V2[("卷 redis-data")] --- RD
```

## 解剖 example 里的 compose 文件

仓库里的 `apps/nest_example/docker-compose.yml` 比上面那段完整，逐段看：

```yaml
# 只负责基础设施；后端用 pnpm start:dev 在本机运行。
services:
  postgres:
    image: postgres:17
    container_name: meeting-booking-postgres
    restart: unless-stopped
    environment:
      POSTGRES_DB: meeting_booking
      POSTGRES_USER: meeting
      POSTGRES_PASSWORD: meeting
      TZ: Asia/Shanghai
    ports:
      - '5432:5432'
    volumes:
      - postgres-data:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U meeting -d meeting_booking']
      interval: 5s
      timeout: 5s
      retries: 20
      start_period: 10s
```

每个键都在回答一个具体问题：

| 键 | 回答的问题 |
| --- | --- |
| `image` | 用哪个镜像；`postgres:17` 是 tag，不是 `latest`——生产别用 `latest` |
| `container_name` | 容器叫什么；不写就是 `<project>-<service>-<序号>` |
| `restart: unless-stopped` | 宿主重启后自动起来；`unless-stopped` 尊重你手动 `stop` 的意图 |
| `environment` | 首次初始化数据目录时用的库名/用户/密码 |
| `ports: '5432:5432'` | 宿主端口:容器端口；只给本机用可写 `127.0.0.1:5432:5432` |
| `volumes` | 数据存哪；这里挂 **named volume**，不是容器内路径 |
| `healthcheck` | 怎么判断「真的能连」，而不是「进程还在」 |

`POSTGRES_PASSWORD` 只在**数据目录第一次初始化**时生效。卷里已经有数据后再改这个变量，容器照样用旧密码启动——这是新手最常踩的坑之一，后面坑表再提。

Redis 那段多一行 `command`：`--appendonly yes` 打开 AOF，否则 Redis 重启会丢最后一次快照之后的数据。命令覆盖镜像默认 `CMD`，其余参数由镜像的 `ENTRYPOINT` 决定。

### healthcheck 不是装饰

`pg_isready` 返回 0 只说明「Postgres 能接受连接」，而容器状态 `Up` 只说明「进程没退出」。两者的差距足够让你的应用在启动时收到 `ECONNREFUSED`。

有了 healthcheck，`docker compose ps` 会显示 `healthy`，`depends_on` 也能等到它：

```yaml
services:
  api:
    build: .
    depends_on:
      postgres:
        condition: service_healthy   # 等到 pg_isready 通过才启动 api
      redis:
        condition: service_started   # redis 快，进程起来就行
```

没有 healthcheck 时 `depends_on` 的短语法（`depends_on: [postgres]`）只保证**启动顺序**，不保证**就绪顺序**——容器起来了、PG 还在初始化数据目录，应用照样连不上。这是「用 compose 也躲不掉」的一类问题，得靠 healthcheck + condition 解决。

## 四个容易搞混的机制

### project name

默认取 compose 文件所在目录名。于是容器是 `example-postgres-1`，网络是 `example_default`，卷是 `example_postgres-data`。换个目录名，这一整套名字就变了——`docker volume ls` 里出现两份数据、你以为是丢了。

想固定就显式写：

```yaml
name: meeting-booking
```

或者用 `-p meeting-booking` 覆盖。**同一个项目永远用同一个 project name**，这是「本地数据为什么还在」和「CI 为什么每次干净」的分界线。

### 默认网络与 DNS

Compose 会建一个 bridge 网络，把同一 project 的服务都接进去。**服务名就是主机名**：

```
# 应用跑在容器里时
DATABASE_URL=postgresql://meeting:meeting@postgres:5432/meeting_booking
REDIS_URL=redis://redis:6379
```

注意这里的 `postgres`、`redis` 是服务名，不是 `localhost`。容器里的 `localhost` 指容器自己，连不到宿主上的任何东西——这个错误每天有人犯，报错是 `ECONNREFUSED 127.0.0.1:5432`。

反过来，example 的 compose **只起基础设施，应用跑在宿主上**，所以 `.env` 里写的是 `127.0.0.1`。两种模式对应两个不同的地址，别把两套配置混着抄：

| 应用跑在哪 | `DATABASE_URL` 里的主机 |
| --- | --- |
| 宿主（`pnpm start:dev`） | `127.0.0.1:5432`（走端口映射） |
| 容器里（同一 compose） | `postgres:5432`（走服务名） |
| 容器里（另一个 compose 网络） | 需要 `external` 网络或用宿主 IP |

### 卷的两种写法

**named volume**（`postgres-data:/var/lib/postgresql/data`）：数据存在 Docker 管理的目录里，跨容器重建存活，名字由 Docker 维护。

**bind mount**（`./pgdata:/var/lib/postgresql/data`）：直接映射宿主目录。好处是你能 `ls` 到文件、方便备份；坏处是 macOS 上文件 I/O 慢、Linux 上容易出现属主/权限问题（PG 要求数据目录属于 uid 999）。

数据库这类「容器只该独占」的数据，用 named volume；配置文件、初始化 SQL（`./init.sql:/docker-entrypoint-initdb.d/init.sql`）用 bind mount。

### down 与 down -v

```bash
docker compose down        # 停并删容器、网络，卷保留
docker compose down -v     # 连卷一起删——数据没了
```

`down` 之后 `up` 回来，数据还在，因为卷是独立生命周期的对象。`down -v` 是「重置到出厂状态」，用于测试和初始化；**永远别在生产机器上顺手加 `-v`**，也别在脚本里写成 `down -v && up -d` 当「重启」用。

## compose 自己的 .env 与应用的 .env 是两件事

Compose 在解析 yaml 时会读取**同目录下的 `.env`**，把 `${VAR}` 替换掉：

```yaml
environment:
  POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-meeting}
```

这里的 `.env` 是给 compose 用的；而第 10 章（10.01）那个 `.env` 是给 Node 进程用的。两个文件同名、格式一样，但消费者不同。混在一起会出现「我明明改了 .env，容器密码却没变」——因为 compose 只在你执行 `docker compose up` 时插值，且默认不会重建已存在的容器环境。

更干净的用法是分名：`compose.env` 给编排层，`.env` 给应用。或者在 `env_file` 里显式指定：

```yaml
services:
  postgres:
    env_file:
      - ./compose.env
```

注意 Compose 的 `${}` 插值发生在**解析 yaml 时**，而 `env_file`/`environment` 是**注入容器时**。前者影响 yaml 本身（比如镜像 tag、端口号），后者只影响容器内的环境变量。层级搞错，就会出现「改了插值变量但镜像没换」。

## up -d 到底做了什么

很多人把 `docker compose up -d` 当成「一把梭」，但它做的事是可以逐条数出来的：

1. 读 yaml，做变量插值（`${VAR}`），算出「最终配置」。
2. 给最终配置算一个哈希，和已存在的容器比对——**没变化的服务不动**。
3. 建 project 网络（不存在时）。
4. 建 named volume（不存在时）。
5. 按 `depends_on` 顺序创建容器：先建不依赖别人的。
6. 注入 `environment`/`env_file`，挂载卷，映射端口。
7. 启动容器，等 healthcheck 报告状态。

第 2 步是关键：**`up -d` 是幂等的**。重复执行不会重建没变的容器，也不会报 `name already in use`。只有这几种情况会重建：镜像变了（`--build` 或 `image` tag 换了）、yaml 里该服务的配置变了、容器被删了。

想确认「改了 yaml 到底会不会重建」，不用猜：

```bash
docker compose config          # 打印插值后的最终配置
docker compose up -d --dry-run # 只显示将要做什么（BuildKit 支持）
```

`--dry-run` 会明确打印 `Recreate` 还是 `Running`。这是排查「我改了环境变量为什么没生效」最直接的工具——如果显示 `Running`，说明 compose 认为配置没变（常见原因：变量在 `.env` 里而 compose 没读到，或 yaml 里写死了）。

### profiles：一次性任务不该常驻

`docker compose up -d` 会启动**所有**服务。但有些服务只该在需要时跑一次：数据库迁移、seed、初始化数据。把它们写进 compose 却每次 `up` 都启动，结果是迁移容器一启动就退出、`ps` 里一堆 `Exited (0)`，看着像故障。

`profiles` 给服务打标签，默认不启动：

```yaml
services:
  postgres:
    image: postgres:17

  migrate:
    image: meeting-booking-api:latest
    profiles: ['tools']          # 只有显式指定时才启动
    command: ['pnpm', 'db:init']
    depends_on:
      postgres:
        condition: service_healthy
    restart: 'no'
```

用法：

```bash
docker compose up -d                     # 只起 postgres（migrate 被跳过）
docker compose run --rm migrate          # 单独跑一次迁移，跑完自动删容器
docker compose --profile tools up -d     # 也可以整组拉起
```

`run --rm` 比 `up` 更适合一次性任务：它不占端口、退出后容器被删除、退出码直接返回给 shell（CI 里能据此判断成败）。

## 本地开发 vs 生产：两种用法，别混

同一个 compose 文件可以承载两种角色，但**默认不要混**：

| | 只跑基础设施（example 现在） | 全量编排（第 12 章（12.08）） |
| --- | --- | --- |
| 应用跑在哪 | 宿主 `pnpm start:dev` | 容器 |
| 好处 | 热更新快、断点调试直接 | 一条命令起全栈、环境一致 |
| 代价 | 「我这能跑」不等于生产能跑 | 改代码要重建镜像 |
| 依赖地址 | `127.0.0.1` | 服务名 |
| 适用 | 日常开发 | 预发/生产/VPS |

项目一（085 起）的开发阶段用左列，练习「应用 + 依赖全容器化」放在本 Part 后面的生产 Compose（064 章会写 `compose.prod.yml`），部署到 VPS 时用右列。两条路径都走一遍，你才会真正理解「容器里 localhost 是谁」这个问题。

## Compose 的边界：它不是编排平台

说了这么多好处，也要知道它不做什么，否则会在错误的场景硬撑：

| 能力 | Compose（单机） | 需要什么 |
| --- | --- | --- |
| 跨主机调度 | ✗ 只能在本机 | Swarm / K8s / Nomad |
| 节点故障自愈 | 部分（容器级重启，机器挂了就没） | 多节点 + 编排平台 |
| 内建滚动更新 | ✗（要自己写多副本 + 代理） | K8s Deployment / Swarm update |
| 服务发现与负载均衡 | 只有 DNS 轮询 | 编排平台的 Service / Ingress |
| 密钥管理 | `.env` / docker secret（Swarm） | Vault / 云 KMS / K8s Secret |
| 多租户与配额 | ✗ | 编排平台 |

这张表决定了本 Part 的路线：**先在一台 VPS 上用 Compose 把生产环境搭起来并把每个机制跑通**（后续 064–070），等这套东西你亲手做过一遍，再去学 K8s 才不会觉得「编排」是抽象的魔法——它就是把这几个能力从单机搬到了集群。

反过来，如果你只打算维护一两台机器、团队三五个人，Compose 就是终态，不用为了「先进」上 K8s：多出来的控制面和运维成本，换来的是你暂时用不到的能力。

## 一些版本事实

- **`version:` 顶层字段已废弃**。Compose v2 会忽略并打印 warning，新文件不要写。
- 命令是 **`docker compose`**（插件），不是 `docker-compose`（v1，早已停止维护）。
- `docker compose config` 可以把插值后的最终 yaml 打出来，排查变量替换问题非常有用。
- `docker compose up --build` 在代码改动后重建镜像；只改 `command`/`environment` 时 `up -d` 会自行重建必要部分。
- 容器内 `ps` 看不到别的服务进程——它们在不同的命名空间里，用 `docker compose ps` 看。

## checkpoint：从零到能连

```bash
cd apps/nest_example
docker compose up -d
# 预期：Network example_default created、Container example-postgres-1 Started、example-redis-1 Started（名字以 project name 为准）

docker compose ps
# 预期：两个服务 STATUS 列出现 (healthy)

docker compose logs postgres | tail -3
# 预期：database system is ready to accept connections
```

**验证「真的能连」，而不是「进程在」**：

```bash
docker compose exec postgres pg_isready -U meeting -d meeting_booking
# 预期：/var/run/postgresql:5432 - accepting connections

docker compose exec postgres psql -U meeting -d meeting_booking -c 'select version();'
# 预期：PostgreSQL 17.x ...

docker compose exec redis redis-cli ping
# 预期：PONG
```

**验证卷的持久性**（这是 compose 最容易被误解的部分）：

```bash
# 写一条数据
docker compose exec postgres psql -U meeting -d meeting_booking \
  -c "create table if not exists _probe(id int); insert into _probe values (1);"

docker compose down          # 容器和网络删掉，卷保留
docker compose up -d

docker compose exec postgres psql -U meeting -d meeting_booking -c 'select count(*) from _probe;'
# 预期：1 —— 数据还在

docker compose down -v       # 连卷一起删
docker compose up -d
docker compose exec postgres psql -U meeting -d meeting_booking -c 'select count(*) from _probe;'
# 预期：报错 relation "_probe" does not exist —— 数据真的没了
```

最后让应用连上：

```bash
cp .env.example .env
pnpm start:dev
curl -s http://127.0.0.1:3000/api/health | jq

# 如果连不上，按这个顺序查：
# 1) 容器健康吗：docker compose ps
# 2) 端口映射对吗：docker compose port postgres 5432
# 3) 网络通吗：docker compose exec postgres pg_isready
# 4) 账号密码对得上 .env 吗（首次初始化后改 password 无效）
```

## 卷的备份与恢复

named volume 的数据在 Docker 管理的目录里（Linux 上是 `/var/lib/docker/volumes/<name>/_data`），不能直接 `cp` 出来——路径不对、权限不对、还得停服务。标准做法是用一个临时容器挂两个卷：

```bash
# 备份：把 postgres-data 卷打成 tar，写到当前目录
docker run --rm \
  -v example_postgres-data:/data:ro \
  -v "$PWD":/backup \
  alpine:3 tar czf /backup/pgdata-$(date +%F).tgz -C /data .

# 恢复：先停服务，清空卷，再解包
docker compose stop postgres
docker run --rm \
  -v example_postgres-data:/data \
  -v "$PWD":/backup \
  alpine:3 sh -c 'rm -rf /data/* && tar xzf /backup/pgdata-2026-11-21.tgz -C /data'
docker compose start postgres
```

两个注意点：

- **文件级备份不等于一致的数据库备份**。tar 卷时 PG 可能正在写，恢复出来的数据可能损坏。要一致性就用 `pg_dump`（第 12 章（12.08）会写），或用 `pg_basebackup`。
- 卷名带 project 前缀。`example_postgres-data` 是因为 compose 目录叫 `apps/nest_example`；换个目录名卷名就变，脚本里硬编码会失效。显式写 `name:` 固定 project name，再在脚本里用固定卷名。

## 坑表

| 现象 | 原因 | 修法 |
| --- | --- | --- |
| `container name already in use` | 手敲的 `docker run` 占了名字 | `docker rm -f pg`，之后统一用 compose |
| `port is already allocated` | 5432 被本机 PG 或旧容器占用 | `lsof -i :5432` 找进程；或改映射 `5433:5432` |
| 数据每次重启都丢 | 没挂卷，或用了 `down -v` | 挂 named volume；重启只用 `restart`/`up -d` |
| 改了 `POSTGRES_PASSWORD` 但不生效 | 数据目录已初始化，初始化脚本不再跑 | 删卷重建（会丢数据），或 `ALTER USER` 改密码 |
| 应用报 `ECONNREFUSED 127.0.0.1:5432` | 应用在容器里，`localhost` 指容器自己 | 改用服务名 `postgres:5432` |
| `depends_on` 加了还是连不上 | 短语法只管启动顺序，不管就绪 | 加 healthcheck + `condition: service_healthy` |
| `docker compose ps` 显示 `Up` 但连不上 | `Up` 只是进程在 | 看 `STATUS` 是否 `healthy`，或 exec 进去 `pg_isready` |
| 卷名对不上，以为数据丢了 | 换了目录名，project name 变了 | 显式 `name:` 固定项目名 |
| `docker compose config` 里变量是空的 | 插值用的 `.env` 不是应用那个 | 用 `env_file` 或显式 `--env-file` |
| macOS 上 PG 启动报权限错误 | bind mount 到数据目录，属主不对 | 数据库用 named volume，别 bind mount |
| 生产 compose 里 `down -v` 数据没了 | 脚本把 `down -v` 当重启 | 重启用 `restart` 或 `up -d`；生产禁用 `-v` |
| `version: '3.8'` 报警告 | v2 已废弃该字段 | 删掉 `version` |

<!-- chapter-nav:start -->
---

← [10.01 如何动态读取不同环境的配置](01-如何动态读取不同环境的配置.md) · [本章目录](README.md) · [10.03 Docker容器通信的最简单方式：桥接网络](03-Docker容器通信的最简单方式：桥接网络.md) →
<!-- chapter-nav:end -->
