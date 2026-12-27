# 第 113 章 Docker Compose 是什么与基础用法

一个后端至少需要 API、PostgreSQL、Redis 和 Nginx。
逐个执行 `docker run` 要记住端口、卷、网络和环境变量，还要自己处理启动顺序。
Docker Compose 用一份 YAML 描述一组服务、网络和卷，再用一条命令创建和管理。

![Compose 项目把 API、数据库、Redis 和 Nginx 放在同一个网络里](../assets/29-compose-topology.png)

*图 1：Compose 项目内的服务共享网络和 DNS，数据卷独立于容器生命周期。*

## 基本结构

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

## 变量和环境

Compose 支持 `${VAR}` 变量替换，值可以从 shell 环境、`.env` 文件或 `--env-file` 读取。
`env_file` 把文件中的变量注入容器环境，`environment` 可以覆盖同名变量。
不要把真实密码写进 YAML，也不要提交 `.env.production`。

```bash
docker compose config
docker compose --env-file .env.production -f compose.yaml config
```

`compose config` 检查 YAML 合并、变量替换和最终配置，不会启动容器。
修改 Compose 后先看最终配置，确认没有把数据库端口发布到公网。

## 常用命令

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

## 依赖、健康检查和 profile

`depends_on` 只控制启动顺序，不保证依赖永远可用。
配合 `condition: service_healthy` 可以让 API 等待 PostgreSQL 健康检查通过，但应用仍要处理数据库暂时断开和重连。
`profiles: ['init']` 可以让某个服务只在显式指定时运行，例如只执行一次数据库结构同步。

## 先理解 Compose 的几个名词

Compose 项目是同一份 YAML 和同一个 `name` 下的资源集合。
服务（service）是运行容器的模板，一个服务可以启动一个或多个副本；容器（container）是服务的运行实例；网络（network）让服务之间通过服务名通信；卷（volume）保存持久数据；配置（config）和密钥（secret）用来挂载只读文件。
`docker compose up` 会根据 YAML 创建或更新这些资源，`docker compose down` 删除容器和网络，但默认保留命名卷。

Compose 和 Docker Engine 的关系是“编排器与执行器”。
Compose 读取 YAML、解析变量、比较期望状态，再调用 Docker API 创建网络、卷和容器；它不负责容器内的进程管理。
因此 YAML 里写的是如何运行容器，不是服务器上的服务管理脚本。
`docker compose ps` 只显示这个项目的容器，`docker ps` 显示宿主机上所有容器，两者观察范围不同。

## 服务、镜像与构建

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

## 网络、服务名与隔离

Compose 默认创建一个桥接网络，服务名就是 DNS 名称，API 访问数据库写 `postgres:5432`，访问 Redis 写 `redis:6379`。
`localhost` 在容器里指向容器自身，不是宿主机也不是数据库容器，这是初学者最常见的连接错误。
多个 Compose 项目在同一宿主机上默认使用各自网络，服务名不会互相串；需要共享或隔离时显式声明 `networks`。

网络隔离可以缩小攻击面：把数据库放在 `internal` 网络，API 同时连接 `internal` 和 `edge` 网络，Nginx 只连接 `edge` 并发布 80/443。
这样数据库没有宿主端口，也不能被边缘网络直接访问。
单机 Compose 的网络隔离不是零信任边界，拥有 Docker daemon 权限的人仍能进入网络；它主要减少误发布和横向访问面。

## 变量替换与环境优先顺序

YAML 里的 `${VAR}` 在 Compose 解析配置时替换，替换来源包括 shell 环境、项目目录的 `.env` 或 `--env-file` 指定的文件。
`environment` 设置容器内的环境变量，`env_file` 把文件内容作为容器环境注入，两者同名时 `environment` 优先。
不要把容器环境变量和 Compose 变量混为一谈：`${POSTGRES_DB}` 在宿主机解析，`$POSTGRES_DB` 在容器内由 shell 或程序读取。

`.env` 通常放非敏感默认值和本地端口，`.env.production` 放服务器上的敏感配置并设置权限 600，不提交 Git。
Compose 变量没有设置时 `${VAR}` 会变成空字符串并可能只给出警告；关键变量使用 `${VAR:?必须设置}` 让配置直接失败，或在应用启动时校验并报错。
`docker compose config` 会输出解析后的 YAML，可能包含密码，所以不要把它的输出直接贴到公共日志或工单里。

## 启动、停止与一次性任务

`docker compose up -d` 根据 YAML 创建或更新容器；如果服务配置变化会重建容器，命名卷仍被保留。
`docker compose up -d api` 只针对某个服务和它声明的依赖。
`docker compose stop` 停止但保留容器，`docker compose start` 再启动；`down` 删除容器和网络。
`restart` 策略（如 `unless-stopped`）让容器退出后自动重启，但它不能修复错误配置导致的崩溃循环，需要在日志和健康状态里发现根因。

一次性任务用 `run --rm` 或 `profiles` 隔离。
例如数据库初始化服务只在 `--profile init` 时运行，`docker compose run --rm db-init` 会启动一个临时容器，任务结束即删除。
`depends_on` 对 `run` 也生效，可以等待数据库健康。
迁移或结构同步不应该在每个 API 副本启动时自动执行，多副本会并发竞争；正式数据库变更需要受控发布和备份，这点在后面部署章节继续说明。

## 查看状态的顺序

查看问题前先运行 `docker compose config` 确认最终 YAML 和变量解析，再运行 `docker compose ps -a` 看容器是否退出以及健康状态，然后看 `docker compose logs --tail=200 api`。
健康检查需要时间，`start_period` 内失败不计入重试次数；`docker inspect <container>` 可以看退出码、挂载和网络详情。
`exec` 只能进入正在运行的容器；容器已经退出时用 `docker logs` 或 `docker run --rm --entrypoint sh <image>` 检查镜像内容。

不要把 `docker compose down -v` 当作“重置环境”的快捷键。
它会删除数据库和上传卷，除非明确只是本地一次性练习数据，否则先备份。
不要把 `docker system prune -a --volumes` 当作清理磁盘的日常命令，它可能删除其他项目的镜像、容器和卷。
只清理当前项目明确无用的资源和旧镜像，并保留最近一次可回滚版本。

## 本章小结

Compose 用 YAML 描述 services、volumes 和 networks，服务名作为 DNS 名称，命名卷保存数据。
变量从 `--env-file`、`.env` 和 `environment` 注入，`config` 先检查最终配置。
`down` 保留卷，`down -v` 删除数据，依赖和健康检查只控制启动顺序。

## 参考链接

- [Docker Compose Documentation](https://docs.docker.com/compose/)
- [Compose file reference](https://docs.docker.com/reference/compose-file/)
- [Compose: Control startup order](https://docs.docker.com/compose/how-tos/startup-order/)
- [菜鸟教程：Docker Compose](https://www.runoob.com/docker/docker-compose.html)

---

← [第 112 章 多阶段构建、缓存与生产镜像](112-多阶段构建与镜像优化.md) · [返回教程目录](../README.md) · [第 114 章 Compose 编排 API、PostgreSQL、Redis 与备份](114-Compose编排完整服务.md) →
