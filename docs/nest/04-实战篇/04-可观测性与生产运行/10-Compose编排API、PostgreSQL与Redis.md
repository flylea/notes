## 补充：Docker Compose 是什么与基础用法

一个后端至少需要 API、PostgreSQL、Redis 和 Nginx。
逐个执行 `docker run` 要记住端口、卷、网络和环境变量，还要自己处理启动顺序。
Docker Compose 用一份 YAML 描述一组服务、网络和卷，再用一条命令创建和管理。

![Compose 项目把 API、数据库、Redis 和 Nginx 放在同一个网络里](../../assets/29-compose-topology.png)

*图 1：Compose 项目内的服务共享网络和 DNS，数据卷独立于容器生命周期。*

#### 基本结构

```yaml
services:
  api:
    build:
      context: .
      dockerfile: Dockerfile
    image: meeting-booking-api:local
    restart: unless-stopped
    env_file: .env.production
    ports:
      - '127.0.0.1:3000:3000'
    depends_on:
      postgres:
        condition: service_healthy
    networks:
      - internal

  postgres:
    image: postgres:17-alpine
    environment:
      POSTGRES_DB: meeting_booking
      POSTGRES_USER: meeting
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    volumes:
      - postgres-data:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U meeting -d meeting_booking']
      interval: 5s
      timeout: 3s
      retries: 20
    networks:
      - internal

volumes:
  postgres-data:

networks:
  internal:
    driver: bridge
```

顶层 `services` 描述服务，`volumes` 声明命名卷，`networks` 声明网络。
Compose 会自动为项目创建一条默认网络，并把服务名注册为 DNS 名称。
API 连接数据库写 `postgres:5432`，不要写 `localhost:5432`。

#### 变量和环境

Compose 支持 `${VAR}` 变量替换，值可以从 shell 环境、`.env` 文件或 `--env-file` 读取。
`env_file` 把文件中的变量注入容器环境，`environment` 可以覆盖同名变量。
不要把真实密码写进 YAML，也不要提交 `.env.production`。

```bash
docker compose config
docker compose --env-file .env.production -f compose.yaml config
```

`compose config` 检查 YAML 合并、变量替换和最终配置，不会启动容器。
修改 Compose 后先看最终配置，确认没有把数据库端口发布到公网。

#### 常用命令

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f api
docker compose exec api sh
docker compose restart api
docker compose down
docker compose down -v
```

`up -d` 后台启动并构建，`ps` 看状态，`logs` 看日志，`exec` 进入容器，`restart` 重启单个服务。
`down` 删除容器和项目网络但保留命名卷，`down -v` 会连同数据库卷一起删除，执行前必须确认备份。

#### 依赖、健康检查和 profile

`depends_on` 只控制启动顺序，不保证依赖永远可用。
配合 `condition: service_healthy` 可以让 API 等待 PostgreSQL 健康检查通过，但应用仍要处理数据库暂时断开和重连。
`profiles: ['init']` 可以让某个服务只在显式指定时运行，例如只执行一次数据库结构同步。

#### 先理解 Compose 的几个名词

Compose 项目是同一份 YAML 和同一个 `name` 下的资源集合。
服务（service）是运行容器的模板，一个服务可以启动一个或多个副本；容器（container）是服务的运行实例；网络（network）让服务之间通过服务名通信；卷（volume）保存持久数据；配置（config）和密钥（secret）用来挂载只读文件。
`docker compose up` 会根据 YAML 创建或更新这些资源，`docker compose down` 删除容器和网络，但默认保留命名卷。

Compose 和 Docker Engine 的关系是“编排器与执行器”。
Compose 读取 YAML、解析变量、比较期望状态，再调用 Docker API 创建网络、卷和容器；它不负责容器内的进程管理。
因此 YAML 里写的是如何运行容器，不是服务器上的服务管理脚本。
`docker compose ps` 只显示这个项目的容器，`docker ps` 显示宿主机上所有容器，两者观察范围不同。

#### 服务、镜像与构建

服务可以使用现成镜像（`image: postgres:17-alpine`、`image: redis:8-alpine`），也可以本地构建（`build: .`）。
同时写 `build` 和 `image` 时，构建成功后镜像会使用指定的名字和标签，便于发布和回滚。
没有 `build` 的服务会尝试拉取镜像；没有标签默认是 `latest`，生产应固定版本或 digest，避免某天重建时依赖自动升级。

`ports` 是宿主机到容器的端口映射，格式 `宿主机地址:宿主机端口:容器端口`。
`127.0.0.1:3000:3000` 只绑定回环地址，外网不能直接访问；`3000:3000` 通常绑定所有网卡，相当于对公网开放，必须有防火墙配合。
数据库和 Redis 不需要宿主端口，只要同一网络内的服务能访问即可；为了本地调试才临时绑定 `127.0.0.1`。
`expose` 只是元数据，不会开放端口。

`volumes` 有两种常见写法：命名卷 `postgres-data:/var/lib/postgresql/data` 把数据放在 Docker 管理的卷里；绑定挂载 `./nginx.conf:/etc/nginx/nginx.conf:ro` 把宿主机文件或目录映射进去。
命名卷适合数据库和上传目录，绑定挂载适合配置和证书文件的只读挂载。
不要用绑定挂载把宿主机源码目录直接挂进生产 Node 容器覆盖已构建的 `dist/`，那会绕过镜像不可变原则。

#### 网络、服务名与隔离

Compose 默认创建一个桥接网络，服务名就是 DNS 名称，API 访问数据库写 `postgres:5432`，访问 Redis 写 `redis:6379`。
`localhost` 在容器里指向容器自身，不是宿主机也不是数据库容器，这是初学者最常见的连接错误。
多个 Compose 项目在同一宿主机上默认使用各自网络，服务名不会互相串；需要共享或隔离时显式声明 `networks`。

网络隔离可以缩小攻击面：把数据库放在 `internal` 网络，API 同时连接 `internal` 和 `edge` 网络，Nginx 只连接 `edge` 并发布 80/443。
这样数据库没有宿主端口，也不能被边缘网络直接访问。
单机 Compose 的网络隔离不是零信任边界，拥有 Docker daemon 权限的人仍能进入网络；它主要减少误发布和横向访问面。

#### 变量替换与环境优先顺序

YAML 里的 `${VAR}` 在 Compose 解析配置时替换，替换来源包括 shell 环境、项目目录的 `.env` 或 `--env-file` 指定的文件。
`environment` 设置容器内的环境变量，`env_file` 把文件内容作为容器环境注入，两者同名时 `environment` 优先。
不要把容器环境变量和 Compose 变量混为一谈：`${POSTGRES_DB}` 在宿主机解析，`$POSTGRES_DB` 在容器内由 shell 或程序读取。

`.env` 通常放非敏感默认值和本地端口，`.env.production` 放服务器上的敏感配置并设置权限 600，不提交 Git。
Compose 变量没有设置时 `${VAR}` 会变成空字符串并可能只给出警告；关键变量使用 `${VAR:?必须设置}` 让配置直接失败，或在应用启动时校验并报错。
`docker compose config` 会输出解析后的 YAML，可能包含密码，所以不要把它的输出直接贴到公共日志或工单里。

#### 启动、停止与一次性任务

`docker compose up -d` 根据 YAML 创建或更新容器；如果服务配置变化会重建容器，命名卷仍被保留。
`docker compose up -d api` 只针对某个服务和它声明的依赖。
`docker compose stop` 停止但保留容器，`docker compose start` 再启动；`down` 删除容器和网络。
`restart` 策略（如 `unless-stopped`）让容器退出后自动重启，但它不能修复错误配置导致的崩溃循环，需要在日志和健康状态里发现根因。

一次性任务用 `run --rm` 或 `profiles` 隔离。
例如数据库初始化服务只在 `--profile init` 时运行，`docker compose run --rm db-init` 会启动一个临时容器，任务结束即删除。
`depends_on` 对 `run` 也生效，可以等待数据库健康。
迁移或结构同步不应该在每个 API 副本启动时自动执行，多副本会并发竞争；正式数据库变更需要受控发布和备份，这点在后面部署章节继续说明。

#### 查看状态的顺序

查看问题前先运行 `docker compose config` 确认最终 YAML 和变量解析，再运行 `docker compose ps -a` 看容器是否退出以及健康状态，然后看 `docker compose logs --tail=200 api`。
健康检查需要时间，`start_period` 内失败不计入重试次数；`docker inspect <container>` 可以看退出码、挂载和网络详情。
`exec` 只能进入正在运行的容器；容器已经退出时用 `docker logs` 或 `docker run --rm --entrypoint sh <image>` 检查镜像内容。

不要把 `docker compose down -v` 当作“重置环境”的快捷键。
它会删除数据库和上传卷，除非明确只是本地一次性练习数据，否则先备份。
不要把 `docker system prune -a --volumes` 当作清理磁盘的日常命令，它可能删除其他项目的镜像、容器和卷。
只清理当前项目明确无用的资源和旧镜像，并保留最近一次可回滚版本。

# Compose编排API、PostgreSQL与Redis

应用、数据库和 Redis 分别启动时，容器之间没有共同的网络，数据库地址、启动顺序和环境变量都要手工维护。
Docker Compose 用一份 YAML 描述多个服务、网络、卷和依赖关系，再用一条命令创建同一项目里的容器。

## Compose 把哪些对象放在一起

一个 Compose 项目包含服务、网络和卷。
服务描述用什么镜像、如何构建、挂载哪些卷、连接哪个网络、检查什么健康状态；网络让服务名变成 DNS 记录；卷保存数据库和上传文件。
`depends_on` 只控制启动顺序，不代替应用重试，也不会自动创建数据库表。

![Compose 项目里的 Nginx、NestJS、PostgreSQL、Redis 和命名卷](../../assets/29-compose-topology.png)

*图 1：最终部署拓扑里，用户只访问 Nginx 的 80/443；NestJS、PostgreSQL 和 Redis 位于内部网络，PostgreSQL 与 Redis 各自使用命名卷。*
*第 115 章会把 Nginx 服务加入这份编排。*

示例工程把生产编排放在 `deploy/compose.yaml`，根目录的 `docker-compose.yml` 继续用于本机开发时的 PostgreSQL 与 Redis。
生产编排不把数据库端口发布到宿主机，应用只绑定宿主机回环地址，等 Nginx 接入后再由代理转发。

## 编写 api、PostgreSQL 和 Redis 服务

先准备生产环境变量文件：

```bash
cd apps/nest_example
cp .env.production.example .env.production
chmod 600 .env.production
```

`.env.production` 要包含 `.env.production.example` 里的完整变量，例如 `POSTGRES_PASSWORD`、各项 `JWT_*`、`CORS_ORIGINS`、`APP_VERSION` 和上传上限；复制后至少要把占位符替换成真实随机值。
数据库地址在 Compose 里改写成服务名 `postgres`，不要沿用开发环境的 `127.0.0.1`：

```yaml
name: meeting-booking

services:
  api:
    build:
      context: ..
      dockerfile: Dockerfile
    image: meeting-booking-api:${APP_VERSION:-local}
    restart: unless-stopped
    env_file:
      - ../.env.production
    environment:
      NODE_ENV: production
      PORT: 3000
      DATABASE_URL: postgresql://meeting:${POSTGRES_PASSWORD}@postgres:5432/meeting_booking
      REDIS_URL: redis://redis:6379
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
    ports:
      - '127.0.0.1:3000:3000'
    volumes:
      - uploads:/app/uploads
    networks:
      - internal
    stop_grace_period: 30s
    healthcheck:
      test: ['CMD', 'node', '-e', "fetch('http://127.0.0.1:3000/api/health/ready').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
      interval: 10s
      timeout: 3s
      retries: 12
      start_period: 10s

  postgres:
    image: postgres:17-alpine
    restart: unless-stopped
    environment:
      POSTGRES_DB: meeting_booking
      POSTGRES_USER: meeting
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    volumes:
      - postgres-data:/var/lib/postgresql/data
    networks:
      - internal
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U meeting -d meeting_booking']
      interval: 5s
      timeout: 5s
      retries: 20
      start_period: 10s

  redis:
    image: redis:8-alpine
    restart: unless-stopped
    command: ['redis-server', '--appendonly', 'yes']
    volumes:
      - redis-data:/data
    networks:
      - internal
    healthcheck:
      test: ['CMD', 'redis-cli', 'ping']
      interval: 5s
      timeout: 3s
      retries: 10

volumes:
  postgres-data:
  redis-data:
  uploads:

networks:
  internal:
    driver: bridge
```

`environment` 里的 `DATABASE_URL` 覆盖 `env_file` 中同名的开发配置；`postgres` 是服务名，Compose 的 DNS 会把它解析到 PostgreSQL 容器的网络地址。

`depends_on` 使用 `condition: service_healthy`，因此 `api` 会等到 PostgreSQL 和 Redis 的健康检查通过后再启动。
数据库没有初始化表时，应用仍可能就绪但业务表不存在，所以下面还要单独执行一次练习库同步。

仓库里为这个步骤保留了 `db-init` 服务，只在 `init` profile 下运行：

```yaml
  db-init:
    build:
      context: ..
      dockerfile: Dockerfile
      target: db-init
    profiles: ['init']
    env_file:
      - ../.env.production
    environment:
      DATABASE_URL: postgresql://meeting:${POSTGRES_PASSWORD}@postgres:5432/meeting_booking
      DIRECT_URL: postgresql://meeting:${POSTGRES_PASSWORD}@postgres:5432/meeting_booking
    depends_on:
      postgres:
        condition: service_healthy
    command: ['pnpm', 'db:update']
    networks:
      - internal
```

`db-init` 使用保留开发依赖的构建阶段，把契约同步到练习库。
正式项目的生产表结构变更需要团队评审、备份和受控发布流程，不要在每次应用启动时自动执行同步。

## 服务角色与依赖关系

这套编排包含四种角色：`api` 运行 NestJS HTTP 服务，`postgres` 保存业务事实，`redis` 保存缓存和 Stream，`nginx` 负责公网入口。
每个角色一个服务，不把一个容器同时当作数据库和 API，也不在容器内用进程管理器同时启动 Worker、API 和定时任务。
独立服务可以分别限制内存、重启、升级和扩容，出了问题也只影响一个角色。

依赖方向必须单向：Nginx 依赖 API，API 依赖 PostgreSQL 和 Redis，数据库和 Redis 不依赖 API。
依赖用 `depends_on` 表达启动顺序，同时给数据库和 Redis 增加健康检查。
`depends_on` 只保证 Compose 在启动时等待，数据库后来重启、网络抖动、磁盘写满都不会自动让 API 恢复，因此应用自身要有连接超时、有限重连和就绪状态。

不要把等待数据库变成启动脚本里的死循环。
NestJS 可以先启动 HTTP 服务，再在执行第一次查询时连接数据库；`/health/live` 只表示进程存活，`/health/ready` 检查数据库和必要依赖。
若 API 进程因为数据库短暂不可用直接退出，容器重启策略会反复拉起它，数据库故障期间产生大量日志和连接尝试。
启动阶段可以重试有限次数，运行阶段依靠连接池和就绪探针恢复。

## 环境变量、密钥与配置

Compose 的 `env_file` 把变量注入容器，`environment` 可以覆盖单个值。
生产数据库地址必须使用服务名 `postgres`，不能写 `127.0.0.1`；Redis 地址同理使用 `redis`。
`DATABASE_URL`、`REDIS_URL`、JWT 签名密钥、CORS 来源都属于运行时配置，不属于镜像构建参数。
镜像只携带代码和版本信息，同一镜像在测试和生产只换环境变量和外部服务地址。

`.env.production` 权限设为 600，只放在服务器或密钥管理系统里，不提交 Git，不烘焙进镜像，不打印到日志。
占位符在部署前必须替换成独立随机值，数据库密码、访问令牌签名密钥和刷新令牌签名密钥不能复用。
需要审计时记录变量名和版本，不记录值。
容器环境变量对拥有 Docker 权限的用户可读，因此更高隔离要求的密钥可以挂载为只读 secret 文件，由应用启动时读取；但这增加了配置加载逻辑，先确保文件权限和备份策略正确。

修改 `POSTGRES_PASSWORD` 不会自动修改已有数据卷里的数据库用户密码。
数据库初始化镜像只在空数据目录时创建用户和数据库，之后修改环境变量，应用会拿新密码连接旧密码的数据库。
正确做法是先用管理员连接执行 `ALTER USER ... PASSWORD ...`，再更新应用环境变量并滚动重启；或者在可丢弃的练习环境删除卷重新初始化。
生产环境不能把删卷作为修改密码的常规操作。

## 健康检查、启动顺序与 profile

健康检查命令在容器内部执行，所以 `127.0.0.1` 在这里指容器自身。
PostgreSQL 用 `pg_isready` 检查服务能否接受连接，Redis 用 `redis-cli ping`，API 用 Node.js 的 `fetch` 请求本机 `/api/health/ready`。
`interval`、`timeout`、`retries` 和 `start_period` 要配合应用启动时间：`start_period` 内失败不计入失败次数，适合首次启动和数据库尚未就绪；启动快但依赖慢的应用仍要设置合理的 `start_period`。

`profiles` 把不参与默认启动的一次性任务隔离出来。
`db-init` 只在 `--profile init` 或 `run` 时启动，任务完成后 `--rm` 删除容器。
练习环境可以用它执行结构同步，正式环境应当使用经过评审的数据库变更流程，不能把 `db-init` 挂到每次 `up` 上当自动迁移。
初始化服务要复用同一份镜像和 `DATABASE_URL`，避免 CLI 版本或连接串与 API 不一致。

健康检查会带来请求和日志噪声。
探针接口不要写业务查询或完整统计，就绪检查只验证关键依赖能用最短路径响应；探针结果也别伪装成业务成功。
Nginx 不参与数据库检查，它只转发到 API，由 API 的 `/api/health/ready` 和平台摘流量机制决定是否接收请求。
单机 Compose 没有自动负载均衡，Nginx 始终指向唯一的 `api:3000`，所以发布时会短暂中断，需要零停机就设计多实例和上游健康检查，而不是把 `/health/ready` 返回 200 当作保证。

## 卷、备份与恢复

PostgreSQL 数据使用命名卷 `postgres-data`，Redis 使用 `redis-data`，上传文件使用 `uploads`。
卷独立于容器，`down` 不删除卷，`down -v` 会删除；重建 API 镜像不会影响数据库。
备份要在数据库正常运行、写入可控的时间窗口进行，使用 `pg_dump` 生成逻辑备份，而不是在容器运行时复制数据目录。
逻辑备份的命令在 Compose 网络中执行：

```bash
docker compose --env-file .env.production -f deploy/compose.yaml \
  exec -T postgres pg_dump -U meeting -Fc meeting_booking \
  > backups/meeting_booking-$(date +%Y%m%d%H%M).dump
```

备份文件要验证非空、可读，并复制到另一台机器或对象存储，不能只留在同一块磁盘。
定期在临时数据库执行 `pg_restore` 验证恢复，确认表、索引、约束和数据行数。
上传卷也要备份，否则数据库里附件记录还在，文件本体已经丢了。
Redis 的缓存可重建，Stream 中的待处理任务需要评估是否备份，不能把 Redis 卷当作唯一的业务记录。

恢复演练需要隔离环境：先停掉写入，再创建新数据库或临时卷，恢复 dump 和上传文件，验证应用版本、配置和数据库结构匹配，最后再切换流量。
不要在生产库上直接 `dropdb` 后恢复，也不要把旧备份恢复到已经升级的新版本上期望自动兼容。
备份保留策略要区分每日、每周和每月，记录恢复目标 RPO 与恢复时间目标 RTO。

## 日志、资源和退出

Compose 默认收集容器 stdout/stderr，`docker compose logs` 可以暂时查看，长期保留应接入日志采集或在生产环境配置日志驱动轮转，避免 JSON 日志写满磁盘。
API 容器要限制日志大小，不能把请求体、Authorization、密码和令牌写入日志。
日志包含 request ID、服务名和版本；`--no-color` 或 JSON 格式便于机器检索。

为容器设置 `mem_limit`、`cpus` 或 compose 的 `deploy.resources.limits` 前，先测量正常和峰值使用量。
Redis 设置 `maxmemory` 与合适的淘汰策略，PostgreSQL 设置连接上限，API 连接池大小不能超过数据库允许的连接数乘以副本数。
资源限制过小会让 Node.js 在垃圾回收时 OOM，限制过大则可能一个服务占满整机。
单机练习先监控 `docker stats`，生产再根据指标调整。

停止顺序与启动顺序相反：先让 Nginx 停止接收新请求，再等待 API 处理中的请求完成，最后关闭 API 到数据库和 Redis 的连接。
`stop_grace_period` 要大于应用优雅退出需要的最大时间，应用收到 `SIGTERM` 后停止接新连接、等待进行中的请求、关闭连接池和 Redis 客户端后退出。
强行 `docker kill` 会让事务中断、任务留在 pending、连接未释放；只有进程卡死且已保留现场时才使用。

## 启动、检查与停止整套服务

第一次启动先让数据库和 Redis 健康，再同步练习库结构，最后启动 API：

```bash
docker compose --env-file .env.production -f deploy/compose.yaml up -d postgres redis
docker compose --env-file .env.production -f deploy/compose.yaml --profile init run --rm db-init
docker compose --env-file .env.production -f deploy/compose.yaml up -d --build api
docker compose --env-file .env.production -f deploy/compose.yaml ps
```

编排服务启动后，`ps` 会列出各个容器和健康状态：

```text
NAME                               STATUS                   PORTS
meeting-booking-postgres-1         Up (healthy)             5432/tcp
meeting-booking-redis-1            Up (healthy)             6379/tcp
meeting-booking-api-1              Up (healthy)             127.0.0.1:3000->3000/tcp
```

`docker compose ps` 只看容器状态，不能证明业务表已经存在。
检查 API 的启动日志和健康接口：

```bash
docker compose --env-file .env.production -f deploy/compose.yaml logs api
curl -i http://127.0.0.1:3000/api/health/ready
```

日志出现启动信息，就绪接口返回 200：

```text
Nest application successfully started
HTTP/1.1 200 OK
{"data":{"status":"ok","checks":{"database":"up","redis":"up"}}}
```

日常操作使用同一份编排文件：`up -d` 更新并启动服务，`logs -f api` 跟踪应用日志，`exec api sh` 进入应用容器，`restart api` 只重启 API。
`down` 删除容器和项目网络，保留命名卷；`down -v` 会连同数据库卷和 Redis 卷一起删除，执行前必须确认已经备份，不能把 `down -v` 当成普通的重启命令。

## 启动顺序、数据卷和常见失败

`depends_on` 保证启动顺序，不保证依赖永远可用。
PostgreSQL 中途重启时，API 可能短暂拿到连接错误；连接池会尝试重连，接口仍应返回统一的 503 或 500，并由健康检查曝光状态。
健康检查不要写只返回 200 的空接口，否则数据库已经断开，负载均衡仍会把流量送进来。

PostgreSQL 的 `POSTGRES_PASSWORD` 只在空数据卷初始化时生效。
修改 `.env.production` 后直接重启旧卷，数据库里的旧用户密码没有变化，API 会认证失败。
需要保留数据时，先用旧密码连接并执行 `ALTER USER`，或者先导出数据再重建卷；只有确认数据可丢弃时才删除卷重来。

API 容器和数据库之间的连接地址必须使用服务名。
出现 `ECONNREFUSED 127.0.0.1:5432` 时，检查 `DATABASE_URL` 是否被 `.env.production` 中的开发地址覆盖。
出现 `password authentication failed` 时，检查密码变量和旧数据卷是否一致。
出现 `relation "users" does not exist` 时，先确认 `db-init` 是否成功完成，再检查应用连接的数据库名是否为 `meeting_booking`。

数据备份要先覆盖 PostgreSQL，再考虑 Redis。
Redis 的缓存可以重建，任务 Stream 和未完成状态需要单独评估。
上传卷要一起备份，否则数据库有文件记录，磁盘上却没有文件。

现在应用和依赖已经能按同一条命令启动。
下一章在入口前加 Nginx，处理 HTTPS、代理头、上传大小和发布切换。

## 本章小结

Compose 用服务描述容器，用同一个网络提供 DNS 名称，用命名卷保存 PostgreSQL、Redis 和上传目录。

`depends_on` 和健康检查控制启动顺序，业务表的准备要单独完成。
容器内连接数据库使用服务名，生产编排不把数据库端口直接暴露给公网。
`down` 保留卷，`down -v` 会删除数据，执行前必须确认和备份。

## 参考链接

- [Docker Compose Documentation](https://docs.docker.com/compose/)
- [Compose file reference](https://docs.docker.com/reference/compose-file/)
- [Compose: Control startup order](https://docs.docker.com/compose/how-tos/startup-order/)
- [PostgreSQL Official Docker Image](https://hub.docker.com/_/postgres)
- [Redis Official Docker Image](https://hub.docker.com/_/redis)

---

← [第 113 章 Docker Compose 是什么与基础用法](./10-Compose编排API、PostgreSQL与Redis.md) · [返回教程目录](../../README.md) · [第 115 章 Nginx 反向代理、location 与流式响应](./11-Nginx反向代理、HTTPS与上传限制.md) →
