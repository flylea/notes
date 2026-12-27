# 第 70 章 用 Docker 启动 PostgreSQL 17，连接 psql，创建角色、数据库和模式

教程主线不在 Ubuntu 宿主机重复安装 PostgreSQL，而是让 PostgreSQL 17 运行在 Docker 容器里。
这样版本、数据目录和启动参数都能写在 Compose 中，也能和 Redis、NestJS 使用同一个内部网络。
容器只是一个运行外壳，数据仍然需要命名卷保存。

本章的目标是得到一套可重复使用的本地练习环境：容器 `nest-pg`、命名卷 `nest_pg_data`、业务角色 `app_user`、业务数据库 `meeting_app` 和模式 `booking`。
所有密码都通过环境变量或交互式隐藏输入提供，不写进脚本和 Git。

![PostgreSQL 17 容器、命名卷、角色、数据库与 psql 连接](../assets/17-postgres-docker.png)

*图 1：容器负责运行服务，命名卷保存数据；应用角色只拥有业务库权限，psql 既可通过 `docker exec` 进入，也可按需从本机转发端口访问。*

## 用 Docker 启动 PostgreSQL 17

先确认 Docker Engine 和 Compose 已按第 62 章安装。
创建命名卷：

```bash
docker volume create nest_pg_data
```

在启动容器前，用环境变量保存账号和初始管理员密码。
交互式读取可以避免把密码写进 shell 历史：

```bash
export POSTGRES_USER=postgres
export POSTGRES_DB=postgres
read -rsp 'PostgreSQL superuser password: ' POSTGRES_SUPERUSER_PASSWORD
export POSTGRES_SUPERUSER_PASSWORD
printf '\n'
```

启动容器：

```bash
docker run -d --name nest-pg \
  --restart unless-stopped \
  -e POSTGRES_USER="$POSTGRES_USER" \
  -e POSTGRES_DB="$POSTGRES_DB" \
  -e POSTGRES_PASSWORD="$POSTGRES_SUPERUSER_PASSWORD" \
  -p 127.0.0.1:5432:5432 \
  -v nest_pg_data:/var/lib/postgresql/data \
  postgres:17
```

逐项解释这些参数：

- `-d` 让容器在后台运行，`--name nest-pg` 给容器稳定名字；
- `POSTGRES_USER` 和 `POSTGRES_DB` 只在**首次初始化空卷**时用于创建超级用户和默认数据库；
- `POSTGRES_PASSWORD` 只通过环境变量传入，不写进镜像；
- `-p 127.0.0.1:5432:5432` 只绑定宿主机 loopback，便于本机工具调试，不暴露公网；
- `-v nest_pg_data:/var/lib/postgresql/data` 把数据库数据目录放进命名卷。

如果 `postgres:17` 镜像不存在，Docker 会先从仓库拉取。
容器启动第一次初始化需要几秒钟，尤其是新建卷时；不要看到 `docker ps` 里有容器就认为数据库已经接受连接。
用镜像自带的客户端检查：

```bash
docker logs nest-pg
docker exec nest-pg pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"
```

日志中应看到数据库系统完成启动、可以接受连接。
`pg_isready` 返回 accepting connections 才说明端口已就绪。
若初始化失败，查看日志中的权限、卷路径或内存信息；常见原因是之前用同一个卷初始化了不同账号，后来改环境变量并不会重建数据库。

### 命名卷的初始化边界

PostgreSQL 官方镜像只在数据目录为空时执行初始化脚本并创建 `POSTGRES_USER`、`POSTGRES_DB`。
一旦 `nest_pg_data` 里已有数据库文件，再次设置不同的 `POSTGRES_DB` 不会创建第二个数据库，也不会修改已有账号密码。
需要新初始化时：

1. 先确认卷里没有要保留的数据，并做备份；
2. 停止并删除容器；
3. 只有明确要丢弃数据时，才删除旧卷；
4. 重新创建卷并启动容器。

不要在未备份时执行 `docker volume rm nest_pg_data`。
日常备份使用 `pg_dump` 或 `pg_dumpall` 导出逻辑数据，第 122 章会讲备份与恢复。

## 用 psql 创建角色、数据库和模式

`psql` 是 PostgreSQL 的交互式客户端。
容器里已经包含客户端，不需要在 Ubuntu 宿主机安装 PostgreSQL 服务端或额外客户端。
进入数据库：

```bash
docker exec -it nest-pg psql -U postgres -d postgres
```

如果提示输入超级用户密码，输入刚设置的 `POSTGRES_SUPERUSER_PASSWORD`。
下面创建业务角色：

```sql
CREATE ROLE app_user LOGIN;
\password app_user
CREATE DATABASE meeting_app OWNER app_user;
\connect meeting_app
CREATE SCHEMA booking AUTHORIZATION app_user;
ALTER ROLE app_user IN DATABASE meeting_app
  SET search_path = booking, public;
```

`\password app_user` 会在 psql 内部提示输入两次密码，并显示隐藏字符；不要在聊天、工单或代码里粘贴明文密码。
`CREATE ROLE app_user LOGIN` 只允许登录，没有给它创建数据库、创建角色或超级用户权限。
`CREATE DATABASE meeting_app OWNER app_user` 把业务库所有权交给这个角色，之后在 `meeting_app` 里创建表和索引都以它身份执行。

PostgreSQL 的数据库、模式和用户不是同一个层级：

- 一个 PostgreSQL 实例可以有多个数据库；
- 一个数据库里可以有多个模式（schema）；
- 表、视图、函数和索引属于某个模式；
- 角色是实例级的登录身份，通过 `GRANT` 获得不同对象权限。

这里使用 `booking` 模式存放业务表，避免把应用对象和扩展、系统对象混在一起。
设置 `search_path = booking, public` 后，用户连接 `meeting_app` 时未加模式名的 `CREATE TABLE rooms` 会落到 `booking.rooms`。
写全名 `booking.rooms` 则更明确，ORM 契约中也会使用 schema 映射。

用元命令检查结果：

```text
\du
\l
\dn
\dt booking.*
\q
```

`\du` 看角色，`\l` 看数据库，`\dn` 看模式，`\dt booking.*` 看该模式下的表，`\q` 退出。
`\dt` 看不到表时，先检查当前数据库和 `search_path`，而不是马上重建。

## 应用连接串和权限边界

NestJS 或 Prisma 8 需要连接字符串。
不要把真实密码写进代码；在本地 `.env` 中保留占位符，部署时由 secret 注入：

```text
DATABASE_URL=postgresql://app_user:<app-db-password>@127.0.0.1:5432/meeting_app
PGHOST=127.0.0.1
PGPORT=5432
PGDATABASE=meeting_app
PGUSER=app_user
```

在 Compose 内部，`DATABASE_URL` 的主机名应改为服务名 `postgres`，例如 `postgresql://app_user:<app-db-password>@postgres:5432/meeting_app`。
这是因为容器里的 `localhost` 指应用容器自己；第 66 章已经解释过网络边界。

生产环境应用角色不应使用 `postgres` 超级用户。
应用只应拥有它需要的数据库对象权限；迁移或部署任务可以使用单独的管理角色，避免应用容器拿到整个实例的所有权限。
密码轮换时更新 secret 并重启连接，旧的会话和连接池要按运维流程清理。

### 本机 psql 与容器内 psql

使用容器内客户端：

```bash
docker exec -it nest-pg psql -U app_user -d meeting_app
```

从其他容器也可以按服务名访问：在 Compose 网络中执行 `psql -h postgres -U app_user -d meeting_app`。
宿主机上的 GUI 客户端可以连接 `127.0.0.1:5432`，前提是容器端口映射到了 loopback；这属于本地练习便利，不应把 `5432` 直接开放给公网。

连接失败时按层次判断：先确认容器 `docker ps` 状态和 `pg_isready`，再确认主机、端口、数据库、用户名和认证方式。
`password authentication failed` 是认证问题，`could not connect to server` 是网络或进程问题，`database does not exist` 是库名或初始化问题。
不要把网络错误和认证错误都归咎于“PostgreSQL 没装好”。

## 用 SQL 查看当前环境

进入 `psql` 后，先确认当前用户、数据库和模式：

```sql
SELECT current_user, current_database(), current_schema();
```

再查看版本：

```sql
SELECT version();
```

查看表和列信息使用 `\d booking.rooms`（表还没建立时返回找不到关系）。
第 71 章开始写 `SELECT`，第 72 章创建会议室核心表。
查询前先运行 `SELECT current_schema()`，可以避免把表建到 `public` 或错误模式里。

练习结束后，可以停止容器而不删除数据：

```bash
docker stop nest-pg
docker start nest-pg
```

停止再启动后命名卷还在，角色和数据库也会保留。
只有明确要清理练习环境时才删除容器；删除容器后卷仍存在，下一次重新挂载同一个卷即可继续使用。
若要把数据库交给同事或 CI，应导出 SQL/转储文件或构建初始化脚本，不能只复制一个正在运行的容器目录。

## 角色、数据库和模式的区别

PostgreSQL 集群里的“角色”相当于可以登录或拥有权限的账号，`CREATE ROLE app_user LOGIN` 创建可登录用户；数据库是相互隔离的命名空间，连接时必须选择一个数据库；模式（schema）是数据库内部的命名空间，表和函数属于某个模式。
应用角色 `app_user` 拥有数据库 `meeting_app`，并在其中创建 `booking` 模式。
表名 `booking.room` 由模式名和表名组成，未写模式时由 `search_path` 决定解析顺序。
把表都放在 `booking` 模式而不是直接堆在 `public`，便于权限控制和迁移，但不能误以为模式是数据库备份边界。

生产账号应使用最小权限。
应用连接账号只需要连接数据库、使用目标模式、对所需表读写和使用序列，不需要创建新角色或超级用户权限；管理账号只用于初始化和运维。
不要在应用里使用 `postgres` 超级用户，否则一个 SQL 注入或 ORM 配置错误就可能访问整个集群。
`GRANT` 授权后要检查 `\dn+`、`\dp` 或系统目录确认权限；`REVOKE` 默认不会自动撤销通过角色继承来的权限，设计角色分组比直接给个人授权更清晰。

## psql 的元命令和连接边界

`psql` 里以反斜杠开头的命令是客户端元命令，不是 SQL。
`\l` 列出数据库，`\du` 列出角色，`\dn` 列出模式，`\dt booking.*` 列出表，`\d+ booking.booking` 查看列、索引、外键和存储参数，`\x` 切换扩展显示，`\timing` 显示执行时间，`\q` 退出。
元命令在本地解析，有些会查询系统目录，不会改变业务数据；不要把 `\dt` 误写成 SQL 发给数据库。

连接串 `postgresql://app_user:<password>@postgres:5432/meeting_app?schema=booking` 中的主机名在容器网络里是 Compose 服务名，端口是容器内监听的 5432，数据库名是 `meeting_app`。
本机用 `psql -h 127.0.0.1 -p 5432` 时连的是发布到宿主机的端口，连到的是同一个数据库服务。
若想避免把数据库端口暴露给宿主机，可以在容器里执行 `docker exec -it nest-pg psql -U app_user -d meeting_app`，或者通过 SSH 本地端口转发访问。
连接串和错误信息里都不要打印真实密码，`PGPASSWORD` 只在必要时临时使用并避免进入 shell history。

## 启动前的四项检查

在运行 `postgres:17` 之前，先确认前一部分的容器基础已经可用：

```bash
docker version
docker compose version
docker info --format '{{.ServerVersion}}'
```

第一条确认 CLI 可以连接 daemon。

第二条确认 Compose v2 可用。

第三条只输出服务端版本，方便核对环境。

如果 `docker info` 报权限错误，说明当前用户尚未获得 Docker socket 权限。

不要直接在本章用 `sudo` 长期运行所有命令。

按第 58 章的用户组和第 62 章的安装步骤解决。

再检查名称是否被占用：

```bash
docker ps -a --filter name='^/nest-pg$'
docker volume ls --filter name='^nest_pg_data$'
```

已有同名的停止容器或卷时，先判断它是否就是想要的练习环境。

直接重复创建会因容器名或卷已存在失败。

## `docker run` 参数逐项读

```bash
docker run -d \
  --name nest-pg \
  --restart unless-stopped \
  -e POSTGRES_USER="$POSTGRES_USER" \
  -e POSTGRES_DB="$POSTGRES_DB" \
  -e POSTGRES_PASSWORD="$POSTGRES_SUPERUSER_PASSWORD" \
  -p 127.0.0.1:5432:5432 \
  -v nest_pg_data:/var/lib/postgresql/data \
  postgres:17
```

每一项都改变一个运行边界：

| 参数 | 含义 | 写错后的症状 |
| --- | --- | --- |
| `-d` | 后台运行 | 不加会占用当前终端 |
| `--name nest-pg` | 固定容器名 | 重复运行提示名称冲突 |
| `--restart unless-stopped` | daemon 重启或异常退出后恢复 | 重启主机后容器仍在停止 |
| `POSTGRES_USER` | 首次初始化超级用户 | 空卷初始化后改它不会修改旧角色 |
| `POSTGRES_DB` | 首次初始化默认数据库 | 类似，已有数据目录不会重新执行 |
| `POSTGRES_PASSWORD` | 初始化密码 | 不传会拒绝初始化 |
| `-p 127.0.0.1:5432:5432` | 只发布到本机回环地址 | 写成 `-p 5432:5432` 可能暴露到所有网卡 |
| `nest_pg_data:/var/lib/postgresql/data` | 数据放命名卷 | 不写卷，删除容器后数据库消失 |
| `postgres:17` | 镜像名和主版本 | 用 `latest` 无法知道下次拉取拿了什么 |

`-e` 后面的值来自当前 shell。

如果变量为空，初始化脚本可能使用空密码或直接拒绝。

先确认变量已设置，再执行命令：

```bash
printf '%s\n' "user=$POSTGRES_USER" "db=$POSTGRES_DB"
```

不要把 `POSTGRES_SUPERUSER_PASSWORD` 的值打印出来。

## 查看容器状态而不是猜测

启动后立即执行：

```bash
docker ps --filter name='^/nest-pg$'
```

`STATUS` 显示 `Up` 只表示容器主进程仍在运行。

数据库可能还在初始化数据目录。

接着看日志：

```bash
docker logs --tail 100 nest-pg
```

官方镜像初始化时会创建数据目录、执行入口脚本并启动 PostgreSQL。

看到 `database system is ready to accept connections` 才说明监听完成。

再运行：

```bash
docker exec nest-pg \
  pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"
```

`pg_isready` 返回 accepting connections 表示连接检查成功。

它不等于业务数据库和表已经创建。

如果命令反复失败，用 `docker ps -a` 看容器是否已退出。

容器退出后用 `docker logs nest-pg` 看最后一条初始化错误。

常见原因包括旧卷、目录权限、无效字符集或错误密码变量。

## `psql` 的常用连接参数

```bash
docker exec -it nest-pg \
  psql -h 127.0.0.1 -p 5432 -U postgres -d postgres
```

在容器内部执行时，`-h 127.0.0.1` 指向容器自己的回环地址。

不写 `-h` 时，`psql` 可能使用 Unix socket。

- `-h` 指定主机；
- `-p` 指定端口；
- `-U` 指定数据库角色；
- `-d` 指定数据库名。

角色名和数据库名是两个不同参数。

`-U app_user` 只说明用什么身份登录，不说明要进入哪个数据库。

`-d meeting_app` 才指定连接目标数据库。

参数写反时会出现“角色不存在”或“数据库不存在”。

连接成功后可执行：

```text
\conninfo
\timing on
```

`\conninfo` 显示当前数据库、用户、主机和端口。

`\timing` 让后续 SQL 显示客户端测量耗时。

它只用于观察，不会改变服务端执行计划。

## 用 `createuser`、`createdb` 或 SQL 创建对象

psql 内也可以使用 SQL：

```sql
CREATE ROLE app_user LOGIN PASSWORD 'password';
```

不推荐把明文密码写进脚本文件和 shell history。

交互式：

```text
CREATE ROLE app_user LOGIN;
\password app_user
```

`\password` 由客户端隐藏输入。

创建数据库：

```sql
CREATE DATABASE meeting_app
  OWNER app_user
  ENCODING 'UTF8';
```

创建模式：

```sql
\connect meeting_app
CREATE SCHEMA booking AUTHORIZATION app_user;
```

`CREATE DATABASE` 不能在事务块中执行。

它必须在当前连接没有打开事务时运行。

数据库创建后需要重新连接才能在其内部建模式。

`\connect meeting_app` 会切换当前数据库。

## 角色权限怎样验证

应用角色不应是超级用户。

查看角色属性：

```text
\du app_user
```

输出中的 `Superuser`、`Create DB`、`Create role` 应为 `no`。

查看数据库和模式权限：

```text
\l meeting_app
\dn+ booking
```

查看表权限：

```text
\dp booking.*
```

`app_user` 作为模式拥有者后，可以创建该模式下对象。

后续应用查询只需要 `USAGE` 和 `SELECT/INSERT/UPDATE/DELETE`。

如果应用账号拥有整个数据库，要确认它是否还需要创建新模式的权限。

最小权限原则不是给每个命令再加一层权限。

而是把“应用运行账号”和“初始化管理账号”分开。

迁移和建表通常由部署管理员负责。

应用容器只获得运行时需要的对象权限。

## 连接串中的特殊字符

数据库密码可能包含 `@`、`:`、`/` 等 URL 保留字符。

直接拼进 `postgresql://` 时必须先做 URL 编码。

更稳妥的做法是分别传 `PGHOST`、`PGPORT`、`PGUSER`、`PGDATABASE` 和环境密码。

如果库要求单一 `DATABASE_URL`，由配置模块用标准 URL 编码生成。

不要在日志里打印完整连接串。

需要排查连接目标时只输出主机、端口和数据库名。

密码字段用 `<redacted>` 替换。

## 命名卷的生命周期

```bash
docker volume inspect nest_pg_data

docker stop nest-pg
docker rm nest-pg
docker volume ls
```

删除容器后，卷仍然存在。

重新启动一个新容器并挂载同名卷：

```bash
docker run -d \
  --name nest-pg \
  -e POSTGRES_USER="$POSTGRES_USER" \
  -e POSTGRES_DB="$POSTGRES_DB" \
  -e POSTGRES_PASSWORD="$POSTGRES_SUPERUSER_PASSWORD" \
  -p 127.0.0.1:5432:5432 \
  -v nest_pg_data:/var/lib/postgresql/data \
  postgres:17
```

数据目录不是空的。

镜像不会再次创建同名角色和数据库。

`POSTGRES_USER` 和 `POSTGRES_DB` 对已有数据卷不再有初始化作用。

忘记这一点时，容易误以为换一个密码变量就能重置旧账号。

真正备份应使用：

```bash
docker exec -i nest-pg \
  pg_dump -U app_user -d meeting_app \
  --format=custom > meeting_app.dump
```

`pg_dump` 导出逻辑数据。

它不依赖宿主文件系统路径，也不能用复制卷目录代替。

恢复和校验放到备份章节系统说明。

## 容器内网络名与宿主机地址

应用在 Compose 内访问数据库时使用服务名：

```text
postgresql://app_user:<app-db-password>@postgres:5432/meeting_app
```

这里的 `postgres` 是 Compose 服务名。

容器内的 `127.0.0.1` 指应用容器自己。

从宿主机上的 `psql` 访问时：

```bash
psql \
  -h 127.0.0.1 \
  -p 5432 \
  -U app_user \
  -d meeting_app
```

这里才连接到发布到宿主机的 loopback 端口。

两种地址连接同一个数据库实例，但角色和网络路径不同。

不要把 `localhost` 从应用容器里当成数据库。

![容器运行 PostgreSQL daemon，命名卷保存数据目录，客户端通过端口或容器网络连接](../assets/27-docker-architecture.png)

*图 03.26-2：镜像只提供软件，容器提供运行状态，命名卷提供持久数据；三者可以分别重建和检查。*

## 本章小结

PostgreSQL 17 由 `postgres:17` 容器运行，数据放在命名卷，容器可以重建而数据保留。
角色、数据库和模式是三个不同层级：角色登录，数据库隔离对象，模式组织表；应用应使用低权限业务角色，而不是 `postgres` 超级用户。
psql 可以通过 `docker exec` 使用容器内客户端，也可以通过 loopback 端口从宿主机连接。
环境变量只在空卷首次初始化时生效，修改配置前先理解卷的生命周期和备份边界。

## 参考链接

- [PostgreSQL 17：Tutorial](https://www.postgresql.org/docs/17/tutorial.html)
- [PostgreSQL 17：psql](https://www.postgresql.org/docs/17/app-psql.html)
- [PostgreSQL 17：CREATE ROLE](https://www.postgresql.org/docs/17/sql-createrole.html)
- [PostgreSQL 17：CREATE DATABASE](https://www.postgresql.org/docs/17/sql-createdatabase.html)
- [Docker Hub：postgres 官方镜像](https://hub.docker.com/_/postgres)
- [菜鸟教程：PostgreSQL 教程](https://www.runoob.com/postgresql/postgresql-tutorial.html)

---

← [第 69 章 主键、外键、关系基数、ER 图与范式](69-主键外键与范式.md) · [返回教程目录](../README.md) · [第 71 章 SQL 分类、标识符、结果表与 SELECT 基础](71-SQL是什么与SELECT基础.md) →
