# 10.02 为什么要使用 Docker Compose

会议室预订项目要连 PostgreSQL 和 Redis。第 6 章起你一直用本机的 PG，第 8 章起又手动启动了一个 Redis。换成一台干净的开发机，照 README 逐条敲：

```bash
docker run -d --name pg -e POSTGRES_USER=meeting -e POSTGRES_PASSWORD=meeting \
  -e POSTGRES_DB=meeting_booking -p 5432:5432 -v pg-data:/var/lib/postgresql/data postgres:17

docker run -d --name redis -p 6379:6379 -v redis-data:/data redis:8 \
  redis-server --appendonly yes
```

上面两条命令有十几个参数。敲错一个字母就得到 `container name already in use`、`port is already allocated`，或者更糟：漏了 `-v`，跑两周的数据在一次重启后蒸发。

问题不在 Docker，在这些参数没有版本控制。它们只存在于 shell history 里，换个人、换台机器就重来一遍。Compose 把“怎么跑”从命令变成文件。

![Compose 应用模型](../../assets/1002-1-compose-application.png)

> **图 10.02-1** Compose 把前端、后端、数据库和网络写进同一份文件；启动后它们在同一张自定义网络里，用服务名互相访问。来源：[Docker Docs](https://docs.docker.com/compose/intro/compose-application-model/)

## 从两条 docker run 到一份 compose 文件

上面两条命令的等价物是一个 `compose.yaml`：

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

之后不管是本人、CI，还是接手项目的人，都只需要一条命令：

```bash
docker compose up -d
```

这条命令做的事和手敲两条 `docker run` 一样：拉镜像、建容器、建卷、建网络。它顺便解决了三件事。

1. 可 review：端口、密码、卷路径都进了 git，改动有 diff。
2. 可重复：`up -d` 幂等，第二次执行只重建有变化的服务。
3. 成组管理：`down` 一次停掉整组，`ps` 一眼看全，`logs -f` 串起所有服务。

`docker compose up -d` 不是“一把梭”。它先读 yaml 做变量插值，再给最终配置算哈希，和已有容器比对。没变化的服务不动，变了的重建。所以重复执行不会报 `name already in use`。

想确认“改了 yaml 到底会不会重建”，不用猜：

```bash
docker compose config          # 打印插值后的最终配置
docker compose up -d --dry-run # 只显示将要做什么
```

上面两条命令都不会改容器。`--dry-run` 会打印 `Recreate` 还是 `Running`。如果显示 `Running`，说明 Compose 认为配置没变。常见原因是变量在 `.env` 里但 Compose 没读到，或者 yaml 里写死了值。

## example 里的 compose 文件

仓库里的 `apps/nest_example/docker-compose.yml` 只负责基础设施，后端仍用 `pnpm start:dev` 在本机跑：

```yaml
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

几个键在回答具体问题。`image: postgres:17` 用 tag，不用 `latest`；`restart: unless-stopped` 让宿主重启后自动起来，同时尊重你手动 `stop` 的意图；`ports` 是“宿主端口：容器端口”；`volumes` 挂 named volume，数据不跟容器一起消失。

`healthcheck` 不是装饰。容器状态 `Up` 只说明进程没退出，`pg_isready` 返回 0 才说明 PostgreSQL 能接受连接。应用启动时收到 `ECONNREFUSED`，很多时候就是这两者的差距。

`POSTGRES_PASSWORD` 只在数据目录第一次初始化时生效。卷里已经有数据后再改这个变量，容器照样用旧密码启动。要改密码，进库执行 `ALTER USER`，或者删卷重建。

Redis 多一行 `command`：`--appendonly yes` 打开 AOF。不开的话，Redis 重启会丢最后一次快照之后的数据。命令覆盖镜像默认 `CMD`，其余参数由镜像的 `ENTRYPOINT` 决定。

`depends_on` 要和 healthcheck 一起用：

```yaml
services:
  api:
    build: .
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_started
```

短语法 `depends_on: [postgres]` 只保证启动顺序，不保证就绪顺序。容器起来了、PG 还在初始化数据目录，应用照样连不上。`condition: service_healthy` 会等到 healthcheck 通过再启动 api。

## 四个容易混的机制

project name。默认取 compose 文件所在目录名。目录叫 `nest_example`，网络就是 `nest_example_default`，卷是 `nest_example_postgres-data`，容器默认带 `nest_example-` 前缀。换个目录名，这一整套名字就变了，`docker volume ls` 里出现两份数据。想固定就显式写 `name: meeting-booking`，或用 `-p meeting-booking` 覆盖。

默认网络与 DNS。Compose 会建一个 bridge 网络，把同一 project 的服务都接进去。服务名就是主机名：

```text
DATABASE_URL=postgresql://meeting:meeting@postgres:5432/meeting_booking
REDIS_URL=redis://redis:6379
```

这里的 `postgres`、`redis` 是服务名，不是 `localhost`。容器里的 `localhost` 指容器自己，连不到宿主上的任何东西。example 的应用跑在宿主上，所以 `.env` 里写 `127.0.0.1`；应用进了容器，才写服务名。两套配置别混着抄。

卷的两种写法。named volume 写成 `postgres-data:/var/lib/postgresql/data`，数据存在 Docker 管理的目录里，跨容器重建存活。bind mount 写成 `./pgdata:/var/lib/postgresql/data`，直接映射宿主目录，方便备份，但 macOS 上 I/O 慢，Linux 上容易出现属主和权限问题。数据库用 named volume，配置文件和初始化 SQL 用 bind mount。

`down` 与 `down -v`。 `docker compose down` 停并删容器、网络，卷保留；`docker compose down -v` 删除 Compose 文件 `volumes` 段声明的命名卷和容器匿名卷。标了 `external: true` 的外部卷不归 Compose 管理，`down -v` 也不会删。前者是重启，后者是重置到出厂状态。生产机器上永远别顺手加 `-v`，也别把 `down -v && up -d` 写成重启脚本。

还有一对同名的 `.env` 要分清。Compose 解析 yaml 时读同目录的 `.env`，替换 `${VAR}`；应用的 `.env` 是给 Node 进程读的。两个文件同名、格式一样，消费者不同。更干净的做法是分名：`compose.env` 给编排层，`.env` 给应用；需要时用 `env_file` 显式指定。

## 本地开发、生产和 checkpoint

同一个 compose 文件可以承载两种角色，但默认不要混。

| | 只跑基础设施 | 全量编排 |
| --- | --- | --- |
| 应用跑在哪 | 宿主 `pnpm start:dev` | 容器 |
| 好处 | 热更新快、断点调试直接 | 一条命令起全栈、环境一致 |
| 代价 | 本地能跑不等于生产能跑 | 改代码要重建镜像 |
| 依赖地址 | `127.0.0.1` | 服务名 |

日常开发用左列，部署到 VPS 时用右列。两条路径都走一遍，才会真正理解“容器里的 localhost 是谁”。

一次性任务不要常驻。迁移、seed、初始化数据用 `profiles` 打标签，默认不启动：

```yaml
services:
  migrate:
    image: meeting-booking-api:latest
    profiles: ['tools']
    command: ['pnpm', 'db:init']
    depends_on:
      postgres:
        condition: service_healthy
    restart: 'no'
```

`docker compose up -d` 只起 postgres；需要迁移时执行 `docker compose run --rm migrate`，跑完自动删容器，退出码直接返回给 shell。CI 里能据此判断成败。

Compose 的边界也要清楚。它只能管单机：跨主机调度、节点故障自愈、内建滚动更新、服务发现和密钥管理都不行。个人项目、三五人团队、一两台 VPS，Compose 就是终态；需要跨机器编排时再上 K8s，不必为了“先进”提前付出控制面的成本。

最后跑一遍完整验证：

```bash
cd apps/nest_example
docker compose up -d
docker compose ps
# 【预期输出】postgres、redis 两个服务的 STATUS 列出现 (healthy)
```

```bash
docker compose exec postgres pg_isready -U meeting -d meeting_booking
# 【预期输出】/var/run/postgresql:5432 - accepting connections

docker compose exec redis redis-cli ping
# 【预期输出】PONG
```

上面两条命令分别验证 PostgreSQL 和 Redis 是否真的能响应。接下来验证卷的持久性：

```bash
docker compose exec postgres psql -U meeting -d meeting_booking \
  -c "create table if not exists _probe(id int); insert into _probe values (1);"

docker compose down
docker compose up -d
docker compose exec postgres psql -U meeting -d meeting_booking -c 'select count(*) from _probe;'
# 【预期输出】1，数据还在
```

如果你确实要验证 `down -v` 会删数据，先确认这是本地测试库。执行后再查 `_probe`，应该得到 `relation "_probe" does not exist`。生产环境不要做这一步。

常见故障和恢复办法：

| 现象 | 原因 | 修法 |
| --- | --- | --- |
| `container name already in use` | 手敲的 `docker run` 占了名字 | `docker rm -f pg`，之后统一用 Compose |
| `port is already allocated` | 5432 被本机 PG 或旧容器占用 | `lsof -i :5432` 找进程，或改映射 `5433:5432` |
| 数据每次重启都丢 | 没挂卷，或用了 `down -v` | 挂 named volume，重启只用 `up -d` |
| 改了 `POSTGRES_PASSWORD` 不生效 | 数据目录已初始化 | 进库 `ALTER USER`，或删卷重建 |
| 应用报 `ECONNREFUSED 127.0.0.1:5432` | 应用在容器里，`localhost` 指容器自己 | 改用服务名 `postgres:5432` |
| `depends_on` 加了还是连不上 | 短语法只管启动顺序 | 加 healthcheck 和 `condition: service_healthy` |
| 卷名对不上，以为数据丢了 | 换了目录名，project name 变了 | 显式 `name:` 固定项目名 |
| `docker compose config` 里变量是空的 | 插值用的 `.env` 不是应用那个 | 用 `env_file` 或 `--env-file` |
| macOS 上 PG 启动报权限错误 | bind mount 到数据目录，属主不对 | 数据库用 named volume |

Compose 把“怎么跑”固定成文件，network 和 volume 的细节才刚开始。下一节专门看容器之间怎么互相找到对方。

<!-- chapter-nav:start -->
---

← [10.01 如何动态读取不同环境的配置](01-如何动态读取不同环境的配置.md) · [返回教程目录](../../README.md) · [10.03 Docker 容器通信：桥接网络](03-Docker容器通信-桥接网络.md) →
<!-- chapter-nav:end -->
