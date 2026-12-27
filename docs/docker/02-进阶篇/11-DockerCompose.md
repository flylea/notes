# 第十一章 Docker Compose

Docker Compose 用一个 YAML 文件定义多容器应用，并在单个 Docker 主机上运行它。跨主机集群编排应使用 Swarm、Kubernetes 或云厂商托管服务。

> ⚠️ **Compose V1 已停止支持**
>
> 用 Python 编写的 Compose V1（命令为 `docker-compose`）已于 2023 年中停止支持。现行版本用 Go 编写，是 Docker CLI 的官方插件，命令为 `docker compose`（中间为空格）。本书使用 Compose v5，它与 v2 功能一致。

## Docker Compose 解决什么问题？

假设一个 Web 应用由前端、后端、数据库三个容器组成，启动它们需要处理：

1. **启动顺序**：先启动数据库，再启动后端，最后启动前端
2. **网络连接**：三个容器需要能彼此通信
3. **卷挂载**：本地代码需要挂载到容器内
4. **环境变量**：每个服务的配置需要逐个设置

用 `docker run` 逐个启动，就要维护三条冗长的命令。**Compose 把这些配置记录在一个 YAML 文件中**，团队成员执行 `docker compose up` 即可得到相同的开发或测试环境。

本章先介绍安装、基本用法、命令和模板文件，再以四个 Web 应用为例说明具体配置。

* [简介](#s-11-1)
* [安装与卸载](#s-11-2)
* [使用](#s-11-3)
* [命令说明](#s-11-4)
* [Compose 模板文件](#s-11-5)
* [实战 Django](#s-11-6)
* [实战 Rails](#s-11-7)
* [实战 WordPress](#s-11-8)
* [实战 LNMP](#s-11-9)

<a id="s-11-1"></a>

## 11.1 简介

Compose 是 Docker 官方的开源项目，用于定义和运行多容器应用，前身是开源项目 Fig，代码在 [docker/compose 仓库](https://github.com/docker/compose)。

一个 `Dockerfile` 描述如何构建单个镜像，而一个 Web 项目往往需要 Web 服务、数据库、负载均衡等多个容器相互配合。Compose 用一个 `compose.yaml` 模板文件描述这些容器，把它们作为一个项目来管理。

### 11.1.1 概述

Compose 用声明式的 YAML 文件取代一连串手动执行的 `docker run` 命令，应用的启动、停止和重建各用一条命令即可完成。它主要解决三个问题：

* **环境一致性**：团队成员使用同一份文件，得到相同的服务、网络和数据卷配置。
* **服务依赖**：可以声明启动顺序，并等待数据库通过健康检查后再启动应用。
* **环境差异**：`compose.override.yaml` 会自动与主文件合并，其他环境的差异可以写入单独的文件，用 `-f` 指定。

### 11.1.2 模板文件规范

Compose 默认使用 `compose.yaml`，也兼容 `compose.yml`、`docker-compose.yaml`、`docker-compose.yml` 等文件名。

> **注意**：Compose Specification 的顶层 `version` 字段仅用于向后兼容，已标记为 obsolete，使用时会显示警告。新文件应省略该字段。

Compose 中有两个重要的概念：

* 服务 (`service`)：应用的一个组成部分，定义了使用的镜像和运行参数。一个服务可以运行多个容器实例。
* 项目 (`project`)：由一组关联的服务组成的完整应用，在 Compose 文件中定义。Compose 命令默认作用于整个项目。

Compose 从 v2 起改用 Go 编写，以 Docker CLI 插件的形式提供，2025 年发布的 v5 延续了这一形式。版本号从 v2 直接跳到 v5，是为了避免与旧的 Compose 文件格式版本（2.x、3.x）混淆。

<a id="s-11-2"></a>

## 11.2 安装与卸载

Docker Desktop 在 macOS、Windows 和 Linux 上默认包含 `docker compose`。如果在 Linux 上单独安装了 Docker Engine 和 Docker CLI，可按下面的方法安装 Compose CLI 插件。

### 11.2.1 Linux

建议先[配置 Docker 官方软件仓库](https://docs.docker.com/engine/install/)，再从中安装 Compose CLI 插件，这样可以随系统包管理器更新。

Ubuntu / Debian：

```bash
$ sudo apt-get update
$ sudo apt-get install docker-compose-plugin
```

Fedora / CentOS / RHEL 兼容发行版：

```bash
$ sudo dnf install docker-compose-plugin
```

如果是离线环境、需要锁定特定版本，或包管理器暂不覆盖你的架构，可以从[官方发布页](https://github.com/docker/compose/releases)手工安装。手工安装不会自动更新；下载 URL 中的版本号和架构（如 `x86_64`、`aarch64`）需要按目标机器替换。

```bash
$ DOCKER_CONFIG=${DOCKER_CONFIG:-$HOME/.docker}
$ mkdir -p $DOCKER_CONFIG/cli-plugins
$ curl -fSL https://github.com/docker/compose/releases/download/v5.8.1/docker-compose-linux-x86_64 -o $DOCKER_CONFIG/cli-plugins/docker-compose
$ chmod +x $DOCKER_CONFIG/cli-plugins/docker-compose
```

### 11.2.2 测试安装

```bash
$ docker compose version
Docker Compose version v5.x.x
```

### 11.2.3 卸载

通过软件仓库安装的，使用包管理器卸载：

```bash
$ sudo apt-get remove docker-compose-plugin
# 或
$ sudo dnf remove docker-compose-plugin
```

手工安装的，删除二进制文件：

```bash
$ rm "${DOCKER_CONFIG:-$HOME/.docker}/cli-plugins/docker-compose"
```

<a id="s-11-3"></a>

## 11.3 使用

本节通过一个访问计数器应用，介绍 Compose 的基本操作。

### 11.3.1 术语

示例包含 `web` 和 `redis` 两个服务 (`service`)，它们组成一个项目 (`project`)，两个概念的含义见 [11.1](#s-11-1)。项目名默认取自 Compose 文件所在的目录名。

### 11.3.2 准备示例

#### 应用代码

新建一个目录，在其中编写 `app.py` 文件：

```python
from flask import Flask
from redis import Redis

app = Flask(__name__)
redis = Redis(host='redis', port=6379)

@app.route('/')
def hello():
    count = redis.incr('hits')
    return 'Hello World! 该页面已被访问 {} 次。\n'.format(count)

if __name__ == "__main__":
    app.run(host="0.0.0.0")
```

#### Dockerfile

编写 `Dockerfile` 文件：

```docker
FROM python:3.14-slim
COPY . /code
WORKDIR /code
RUN pip install redis flask
CMD ["python", "app.py"]
```

#### compose.yaml

编写 `compose.yaml` 文件：

```yaml
services:
  web:
    build: .
    ports:
      - "127.0.0.1:5001:5000"

  redis:
    image: "redis:8-alpine"
```

### 11.3.3 启动与验证

#### 启动项目

```bash
$ docker compose up
```

打开 `http://127.0.0.1:5001` 并刷新页面，每次刷新，计数就会加 1。宿主机的 5001 端口只监听回环地址，并转发到容器内 Flask 的 5000 端口。

按下 `Ctrl-C` 停止项目。

#### 后台运行

```bash
$ docker compose up -d
```

#### 查看日志

```bash
$ docker compose logs -f
```

按下 `Ctrl-C` 退出日志查看，后台服务继续运行。

#### 在服务容器中执行命令

```bash
$ docker compose exec redis redis-cli get hits
"9"
```

实际计数取决于访问次数。核对后执行 `docker compose stop` 停止服务。

### 11.3.4 常用命令

#### 构建与重建

```bash
$ docker compose up -d --build
```

#### 运行一次性命令

```bash
$ docker compose run --rm web flask --app app routes
```

#### 验证与清理

```bash
$ docker compose config
$ docker compose down
```

> 💡 `docker compose down` 默认会删除容器和网络，但 **保留数据卷**。如需同时删除数据卷，请使用 `docker compose down -v`。

#### 延伸练习：三个后端共用一个计数器吗？

上面的应用把访问次数保存在 Redis 中。如果每个 Web 容器各自计数，刷新页面时又会看到什么？

打开 [docker-compose-files 的 HAProxy 示例](https://github.com/yeasy/docker-compose-files/tree/master/haproxy_web)，下载仓库并进入 `haproxy_web` 目录，运行 `docker compose up -d --wait`。连续刷新 [本地页面](http://127.0.0.1:8080/) 六次，观察 [simple-web](https://github.com/yeasy/simple-web) 显示的后端 IP 地址和访问次数。HAProxy 轮流把请求转给三个容器。同一 IP 前后两次的读数相差 1 还是 3？练习结束后运行 `docker compose down`。

<a id="s-11-4"></a>

## 11.4 命令说明

本节先按使用场景列出常用命令，再逐个说明各命令的格式和常用选项。

### 何时用哪个命令：场景化指南

**项目启动与停止**：

* `docker compose up`：首次启动项目，或让容器与修改后的 Compose 文件保持一致
* `docker compose stop`：停止容器但不删除
* `docker compose start`：启动已停止的容器
* `docker compose down`：停止并删除容器和网络，默认保留数据卷

**调试与查看**：

* `docker compose ps`：查看项目中的容器状态
* `docker compose logs`：查看容器日志
* `docker compose exec`：在运行中的容器内执行命令

**构建与更新**：

* `docker compose build`：重新构建镜像（修改 Dockerfile 后）
* `docker compose pull`：按 Compose 文件中的标签重新拉取镜像

**配置验证**：

* `docker compose config`：验证 `compose.yaml` 是否正确

### 11.4.1 命令对象与格式

大部分命令默认作用于项目中的所有服务，也可以在命令后指定一个或多个服务。

执行 `docker compose [COMMAND] --help` 或者 `docker compose help [COMMAND]` 可以查看某个命令的使用格式。

`docker compose` 命令的基本使用格式是

```bash
docker compose [-f=<arg>...] [options] [COMMAND] [ARGS...]
```

### 11.4.2 命令选项

* `-f, --file FILE` 指定使用的 Compose 模板文件，可以多次指定，后面的文件覆盖前面的同名配置。默认自动识别 `compose.yaml`（也兼容 `docker-compose.yml` 等）。
* `-p, --project-name NAME` 指定项目名称，默认使用 Compose 文件所在的目录名称。
* `--verbose` 输出更多调试信息。该选项仍然有效，但已从 `--help` 中隐藏，建议改用 `docker --log-level debug compose ...`。
* `-v, --version` 打印版本并退出。

### 11.4.3 命令使用说明

#### `build`

格式为 `docker compose build [options] [SERVICE...]`。

构建（重新构建）项目中的服务镜像。

如果服务没有指定 `image`，构建出的镜像以 `项目名-服务名` 命名，例如 web 项目中 db 服务的镜像是 `web-db`。（Compose V1 用下划线拼接为 `web_db`，加 `--compatibility` 可恢复这种命名。）

选项包括：

* `--no-cache` 构建镜像过程中不使用缓存。
* `--pull` 始终尝试拉取更新版本的基础镜像。

#### `config`

验证 Compose 文件，并输出合并、替换变量后的完整配置；文件有误时显示错误原因。输出中可能包含密码等敏感值，只需验证时使用 `-q`。

#### `down`

停止并删除项目的容器和网络。数据卷默认保留，加 `-v` 会同时删除 Compose 文件中声明的具名卷和容器的匿名卷；标记为 `external` 的网络和数据卷不会被删除。

#### `exec`

格式为 `docker compose exec [options] SERVICE COMMAND [ARGS...]`。

在运行中的服务容器内执行命令，例如 `docker compose exec web sh`。

#### `help`

获得一个命令的帮助。

#### `images`

列出项目中已创建的容器所使用的镜像。

#### `kill`

格式为 `docker compose kill [options] [SERVICE...]`。

通过发送 `SIGKILL` 信号来强制停止服务容器。

支持通过 `-s` 参数来指定发送的信号，例如通过如下指令发送 `SIGINT` 信号。

```bash
$ docker compose kill -s SIGINT
```

#### `logs`

格式为 `docker compose logs [options] [SERVICE...]`。

查看服务容器的输出。加 `-f` 持续输出新日志，加 `--tail` 限制显示的行数。默认用不同颜色区分各个服务，可以通过 `--no-color` 关闭。

#### `pause`

格式为 `docker compose pause [SERVICE...]`。

暂停服务容器。

#### `port`

格式为 `docker compose port [options] SERVICE [PRIVATE_PORT]`。

打印某个容器端口所映射的宿主机端口。Compose v5.6 起可以省略 `PRIVATE_PORT`，此时列出该服务的全部端口映射。

选项：

* `--protocol=proto` 指定端口协议，tcp（默认值）或者 udp。
* `--index=index` 如果同一服务存在多个容器，指定目标容器的序号。

#### `ps`

格式为 `docker compose ps [options] [SERVICE...]`。

列出项目中正在运行的容器。

选项：

* `-a` 同时列出已停止的容器。
* `-q` 只打印容器的 ID 信息。

#### `pull`

格式为 `docker compose pull [options] [SERVICE...]`。

拉取服务使用的镜像。

选项：

* `--ignore-pull-failures` 忽略拉取镜像过程中的错误。

#### `push`

把服务镜像推送到镜像仓库。

#### `restart`

格式为 `docker compose restart [options] [SERVICE...]`。

重启项目中的服务。该命令不会应用 Compose 文件的改动，修改配置后应执行 `docker compose up -d`。

选项：

* `-t, --timeout TIMEOUT` 指定重启前停止容器的超时秒数。未指定时使用服务的 `stop_grace_period`，其默认值为 10 秒。

#### `rm`

格式为 `docker compose rm [options] [SERVICE...]`。

删除已停止的服务容器，删除前会要求确认。运行中的容器会被跳过。

选项：

* `-f, --force` 不要求确认，直接删除。
* `-s, --stop` 先停止运行中的容器，再删除。
* `-v` 同时删除容器的匿名卷，具名卷不受影响。

#### `run`

格式为 `docker compose run [options] SERVICE [COMMAND] [ARGS...]`。

按服务的配置创建一个新容器，在其中执行一次性命令。例如：

```bash
$ docker compose run --rm web python manage.py migrate
```

该命令会先启动 `depends_on` 中声明的服务。与 `up` 启动的容器相比，有两点不同：

* 给定命令将会覆盖服务配置的启动命令；
* 不会发布 `ports` 中的端口，以避免冲突。

选项：

* `-d` 后台运行容器。
* `--name NAME` 为容器指定一个名字。
* `--entrypoint CMD` 覆盖镜像的入口点。
* `-e KEY=VAL` 设置环境变量值，可多次使用选项来设置多个环境变量。
* `-u, --user=""` 指定运行容器的用户名或者 uid。
* `--no-deps` 不启动依赖的服务。
* `--rm` 命令结束后自动删除容器。
* `-p, --publish=[]` 映射容器端口到宿主机。
* `--service-ports` 发布服务配置中的端口。
* `-T` 不分配伪 tty，适合在脚本中使用。

#### `scale`

格式为 `docker compose scale [SERVICE=REPLICAS...]`。

调整服务的容器数量。更常见的写法是使用 `docker compose up --scale`，可以同时创建或重建服务：

```bash
$ docker compose up -d --scale web=3 --scale worker=2
```

将启动 3 个容器运行 `web` 服务，2 个容器运行 `worker` 服务。指定数量多于现有容器时，创建并启动新容器；反之，停止并删除多余的容器。

> **说明**：指定了 `container_name` 的服务无法扩展到多个容器；映射了固定宿主机端口的服务，多个容器会发生端口冲突。需要扩缩容的服务应避免这两种配置，由其他服务通过服务名访问。

#### `start`

格式为 `docker compose start [SERVICE...]`。

启动已经存在的服务容器。

#### `stop`

格式为 `docker compose stop [options] [SERVICE...]`。

停止运行中的容器，但不删除。通过 `docker compose start` 可以再次启动这些容器。

选项：

* `-t, --timeout TIMEOUT` 停止容器的超时秒数，默认值同 `restart`。

#### `top`

查看各个服务容器内运行的进程。

#### `unpause`

格式为 `docker compose unpause [SERVICE...]`。

恢复处于暂停状态中的服务。

#### `up`

格式为 `docker compose up [options] [SERVICE...]`。

自动完成构建或拉取镜像、创建网络和数据卷、创建并启动服务容器的一系列操作。指定服务时，其依赖的服务也会一并启动。

默认情况下，`docker compose up` 在前台运行，同时打印所有容器的输出，按下 `Ctrl-C` 会停止所有容器。使用 `docker compose up -d` 则在后台运行。

如果容器已经存在，而服务的配置或镜像在容器创建后发生了变化，`docker compose up` 会停止并重新创建容器，已挂载的数据卷会保留；没有变化的容器不受影响。只想重新部署某个服务时，可以使用 `docker compose up --no-deps -d <SERVICE_NAME>`，不会影响其依赖的服务。

选项：

* `-d` 在后台运行服务容器。
* `--build` 启动容器前先构建镜像。
* `--no-build` 不自动构建缺失的服务镜像。
* `--no-deps` 不启动依赖的服务。
* `--force-recreate` 即使配置和镜像没有变化，也重新创建容器。
* `--no-recreate` 如果容器已经存在，则不重新创建，不能与 `--force-recreate` 同时使用。
* `--wait` 等待服务进入运行或健康状态后返回，通常与 `-d` 一起使用。
* `--no-color` 不使用颜色来区分不同服务的控制台输出。
* `-t, --timeout TIMEOUT` 停止容器的超时秒数，默认值同 `restart`。

#### `version`

格式为 `docker compose version`。

打印版本信息。

#### `watch`

格式为 `docker compose watch [SERVICE...]`。

监视源代码，文件变化时自动更新服务。服务需要定义 `develop` 配置段。例如：

```yaml
services:
  web:
    build: .
    develop:
      watch:
        - action: sync
          path: ./web
          target: /src/web
          ignore:
            - node_modules/
        - action: rebuild
          path: package.json
```

`sync` 把变化的文件同步到容器内，`rebuild` 则重新构建镜像并替换容器。

选项：

* `--no-up` 不自动构建和启动服务。
* `--quiet` 不显示构建输出。

<a id="s-11-5"></a>

## 11.5 Compose 模板文件

模板文件描述应用包含的服务、网络和数据卷。其中大部分服务指令与 `docker run` 的对应参数含义相同。

默认的模板文件名称为 `compose.yaml`（也兼容 `docker-compose.yml` 等历史文件名），格式为 YAML。

下面是一个最小示例，内容与仓库中的[完整 Compose 示例](https://github.com/yeasy/docker_practice/blob/master/examples/validated/compose/compose.yaml)一致，可用 `docker compose config` 校验。

```yaml
name: docker-practice

services:
  web:
    image: nginx:1.30-alpine
    ports:
      - "8080:80"
    restart: unless-stopped
```

每个服务都必须通过 `image` 指定镜像，或通过 `build` 指定构建镜像所需的 `Dockerfile`。

`Dockerfile` 中设置的 `CMD`、`EXPOSE`、`VOLUME`、`ENV` 等选项会自动生效，无需在 Compose 文件中重复设置。

下面分别介绍各个指令的用法。同一代码块中如果多次出现同一个指令，表示几种可选写法，使用时只能选择其中一种，重复的键会导致文件解析失败。

### 11.5.1 `build`

指定构建上下文的路径，可以是绝对路径，也可以是相对 Compose 文件所在目录的路径。默认使用该路径下的 `Dockerfile` 构建镜像。

```yaml
services:
  webapp:
    build: ./dir
```

也可以用 `context` 指定构建上下文，用 `dockerfile` 指定文件名，用 `args` 指定构建参数。

```yaml
services:
  webapp:
    build:
      context: ./dir
      dockerfile: Dockerfile-alternate
      args:
        buildno: 1
```

使用 `cache_from` 指定构建缓存的来源。

```yaml
services:
  webapp:
    build:
      context: .
      cache_from:
        - type=registry,ref=registry.example.com/web_app:buildcache
```

### 11.5.2 `cap_add, cap_drop`

添加或移除容器的内核能力 (capability)。建议先移除所有能力，再按需添加，例如只保留绑定 1024 以下端口的能力：

```yaml
cap_drop:
  - ALL
cap_add:
  - NET_BIND_SERVICE
```

### 11.5.3 `command`

覆盖容器启动后默认执行的命令。

```yaml
command: echo "hello world"
```

### 11.5.4 `configs`

把配置内容以文件形式提供给容器，默认位置为 `/<配置名>`。内容可以来自文件 (`file`)、环境变量 (`environment`) 或直接写在 Compose 文件中 (`content`)。`external` 类型的配置是 Swarm 对象，`docker compose` 不支持。

### 11.5.5 `cgroup_parent`

指定父 `cgroup` 组，容器将受该组的资源限制约束。宿主机使用 systemd cgroup 驱动时，名称必须是 `.slice` 形式。

```yaml
cgroup_parent: app.slice
```

### 11.5.6 `container_name`

指定容器名称。默认将会使用 `项目名称-服务名称-序号` 这样的格式（Compose V1 为下划线）。

```yaml
container_name: docker-web-container
```

> 注意：Docker 不允许多个容器具有相同的名称，因此指定容器名称后，该服务无法扩展 (scale)。

### 11.5.7 `deploy`

描述副本数、资源限制、更新策略等部署参数。`replicas`、`resources`、`restart_policy` 在 `docker compose up` 时生效；`mode`、`placement`、`update_config`、`rollback_config`、`endpoint_mode`、`labels` 只对 Swarm 有效，会被 Compose 忽略。

### 11.5.8 `devices`

指定设备映射关系。

```yaml
devices:
  - "/dev/ttyUSB1:/dev/ttyUSB0"
```

### 11.5.9 `depends_on`

声明服务之间的依赖，决定启动和停止的顺序。以下例子会先启动 `redis` 和 `db`，再启动 `web`。

```yaml
services:
  web:
    build: .
    depends_on:
      - db
      - redis

  redis:
    image: redis:8-alpine

  db:
    image: postgres:18-alpine
    environment:
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD}
```

> 注意：上述简写形式只保证容器的启动顺序，`web` 启动时，`redis` 和 `db` 可能尚未就绪。

如果需要等待依赖服务就绪，可以使用 `condition` 字段配合 `healthcheck`：

```yaml
services:
  web:
    build: .
    depends_on:
      db:
        condition: service_healthy
      redis:
        condition: service_healthy

  redis:
    image: redis:8-alpine
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 5

  db:
    image: postgres:18-alpine
    environment:
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD}
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -h 127.0.0.1 -U postgres"]
      interval: 5s
      timeout: 3s
      retries: 5
```

图 11-1 比较两种写法中 `web` 的启动时机：

![简写形式下 web 在 db 和 redis 启动后立即启动，两者可能尚未就绪；使用 service\_healthy 时，web 等到两者都为 healthy 后才启动](../assets/images/depends-on-health.svg)

图 11-1：`depends_on` 两种写法的启动时机

`condition` 支持三个值：

* `service_started`：容器启动即满足（默认）。
* `service_healthy`：容器的 `healthcheck` 状态为 healthy 时满足。
* `service_completed_successfully`：容器成功退出（退出码为 0）时满足，适用于初始化任务等一次性容器。

### 11.5.10 `dns`

自定义 `DNS` 服务器。可以是一个值，也可以是一个列表。

```yaml
dns: 8.8.8.8

dns:
  - 8.8.8.8
  - 114.114.114.114
```

### 11.5.11 `dns_search`

配置 `DNS` 搜索域。可以是一个值，也可以是一个列表。

```yaml
dns_search: example.com

dns_search:
  - domain1.example.com
  - domain2.example.com
```

### 11.5.12 `tmpfs`

挂载一个 tmpfs 文件系统到容器。

```yaml
tmpfs: /run
tmpfs:
  - /run
  - /tmp
```

### 11.5.13 `env_file`

从文件中获取环境变量，可以为单独的文件路径或列表。

相对路径以 Compose 文件所在目录为准。如果有变量与 `environment` 指令冲突，以后者为准。

```yaml
env_file: .env

env_file:
  - ./common.env
  - ./apps/web.env
  - /opt/secrets.env
```

环境变量文件的每一行采用 `变量名=值` 的格式，支持 `#` 开头的注释行。

```bash
## common.env: Set development environment

PROG_ENV=development
```

### 11.5.14 `environment`

设置环境变量，可以使用数组或字典两种格式。

只给定名称的变量会取运行 Compose 的主机上对应变量的值，可避免把敏感数据写入 Compose 文件。

```yaml
environment:
  RACK_ENV: development
  SESSION_SECRET:

environment:
  - RACK_ENV=development
  - SESSION_SECRET
```

值为 `true`、`false`、`yes`、`no` 等表示[布尔](https://yaml.org/type/bool.html)含义的词汇时，应放到引号里，避免被 YAML 解析器转换为布尔值。

### 11.5.15 `expose`

声明容器监听的端口，但不映射到宿主机。同一网络中的服务可以访问这些端口。

```yaml
expose:
 - "3000"
 - "8000"
```

### 11.5.16 `external_links`

> 注意：不建议使用该指令。

链接到 Compose 文件之外的容器，包括不由 Compose 管理的容器。

```yaml
external_links:
 - redis
 - database:mysql
 - database:postgresql
```

### 11.5.17 `extra_hosts`

类似 Docker 中的 `--add-host` 参数，指定额外的主机名映射。

```yaml
extra_hosts:
 - "googledns=8.8.8.8"
 - "db.example.com=192.0.2.10"
```

容器启动后，`/etc/hosts` 文件中会增加以下两行。

```bash
8.8.8.8 googledns
192.0.2.10 db.example.com
```

### 11.5.18 `healthcheck`

通过命令检查容器是否健康运行。检查命令在容器内执行，镜像中需要包含相应的工具。

```yaml
healthcheck:
  test: ["CMD", "curl", "-f", "http://localhost"]
  interval: 1m30s
  timeout: 10s
  retries: 3
```

### 11.5.19 `image`

指定镜像名称，可以带标签或摘要。如果镜像在本地不存在，`Compose` 会尝试拉取。

```yaml
image: ubuntu:24.04
image: registry.example.com/team/web:1.0
image: registry.example.com/team/web@sha256:<digest>
```

### 11.5.20 `labels`

为容器添加元数据 (metadata)，例如辅助说明信息。

```yaml
labels:
  com.startupteam.description: "webapp for a startup team"
  com.startupteam.department: "devops department"
  com.startupteam.release: "rc3 for v1.0"
```

### 11.5.21 `links`

> 注意：不推荐使用该指令。容器之间应通过 Docker 网络 (networks) 进行互联。

### 11.5.22 `logging`

配置容器的[日志驱动](https://docs.docker.com/engine/logging/configure/)，常用的有 `json-file`、`local`、`syslog`、`journald`、`fluentd`、`none` 等。

默认的 `json-file` 不会自动轮转日志，长期运行的服务应改用 `local`，或通过 `options` 限制日志大小：

```yaml
logging:
  driver: json-file
  options:
    max-size: "10m"
    max-file: "3"
```

发送到远程 syslog 服务器：

```yaml
logging:
  driver: syslog
  options:
    syslog-address: "tcp://192.168.0.42:123"
```

### 11.5.23 `network_mode`

设置网络模式，取值与 `docker run` 的 `--network` 参数类似，不能与 `networks` 同时使用。

```yaml
network_mode: "bridge"
network_mode: "host"
network_mode: "none"
network_mode: "service:[service name]"
network_mode: "container:[container name/id]"
```

### 11.5.24 `networks`

配置容器连接的网络。

```yaml
services:

  some-service:
    image: nginx:1.30-alpine
    networks:
     - some-network
     - other-network

networks:
  some-network:
  other-network:
```

### 11.5.25 `pid`

与宿主机共享进程命名空间。启用后，容器可以看到宿主机及其他容器的进程，并在权限允许时操作它们。

```yaml
pid: "host"
```

### 11.5.26 `ports`

把容器端口发布到宿主机，使用 `宿主机端口:容器端口` 格式；只指定容器端口时，宿主机端口随机选择。

```yaml
ports:
 - "3000"
 - "8000:8000"
 - "49100:22"
 - "127.0.0.1:8001:8001"
```

未指定 IP 时，端口绑定到宿主机的所有网络接口。只供本机访问的服务应像最后一行那样绑定到 `127.0.0.1`。

> 注意：端口映射应写成带引号的字符串，避免 `22:22` 这样的值被部分 YAML 解析器当作 60 进制数字。

### 11.5.27 `secrets`

把密码等敏感数据以文件形式挂载到容器的 `/run/secrets/<密钥名>`，避免写入镜像或环境变量。

```yaml
services:
  mysql:
    image: mysql:8.4
    environment:
      MYSQL_ROOT_PASSWORD_FILE: /run/secrets/db_root_password
    secrets:
      - db_root_password
      - my_other_secret

secrets:
  db_root_password:
    file: ./db_root_password.txt
  my_other_secret:
    environment: MY_OTHER_SECRET
```

内容可以来自文件 (`file`) 或环境变量 (`environment`)。来自文件的密钥直接绑定挂载到容器中，沿用宿主机上的文件权限，设置 `uid`、`gid`、`mode` 不起作用。`external` 类型的密钥是 Swarm 对象，`docker compose` 不支持。

### 11.5.28 `security_opt`

覆盖容器默认的安全选项。例如，禁止进程获得新权限，并指定 SELinux 标签的用户和角色：

```yaml
security_opt:
  - no-new-privileges:true
  - label:user:USER
  - label:role:ROLE
```

### 11.5.29 `stop_signal`

设置停止容器时发送的信号，默认为 `SIGTERM`。

```yaml
stop_signal: SIGUSR1
```

### 11.5.30 `sysctls`

配置容器内核参数。

```yaml
sysctls:
  net.core.somaxconn: 1024
  net.ipv4.tcp_syncookies: 0

sysctls:
  - net.core.somaxconn=1024
  - net.ipv4.tcp_syncookies=0
```

### 11.5.31 `ulimits`

指定容器的 ulimits 限制值。

例如，指定最大进程数为 65535，文件句柄数的软限制为 20000（应用可自行调整，但不能超过硬限制），硬限制为 40000。`nproc` 按用户而不是按容器计数。

```yaml
ulimits:
  nproc: 65535
  nofile:
    soft: 20000
    hard: 40000
```

### 11.5.32 `volumes`

设置挂载的数据卷或宿主机路径，格式为 `数据卷名称:容器路径` 或 `宿主机路径:容器路径`，末尾可以加访问模式，例如 `:ro` 表示只读。只写容器路径时创建匿名卷。

宿主机的相对路径以 Compose 文件所在目录为准，必须以 `./` 或 `../` 开头，否则会被当作数据卷名称。

```yaml
volumes:
 - /var/lib/mysql
 - ./cache:/tmp/cache
 - ~/configs:/etc/configs/:ro
```

使用数据卷名称时，必须在顶层 `volumes` 中声明。

```yaml
services:
  my_src:
    image: mysql:8.4
    environment:
      MYSQL_RANDOM_ROOT_PASSWORD: "yes"
    volumes:
      - mysql_data:/var/lib/mysql

volumes:
  mysql_data:
```

### 11.5.33 其他指令

`domainname`、`entrypoint`、`hostname`、`ipc`、`privileged`、`read_only`、`restart`、`shm_size`、`stdin_open`、`tty`、`user`、`working_dir` 等指令与 `docker run` 中对应参数的功能基本一致。

覆盖镜像的入口点。设置后，镜像中的 `CMD` 不再生效，需要时应同时指定 `command`。

```yaml
entrypoint: /code/entrypoint.sh
```

指定容器中运行应用的用户名。

```yaml
user: nginx
```

指定容器中的工作目录。

```yaml
working_dir: /code
```

指定容器的域名和主机名。

```yaml
domainname: example.com
hostname: test
```

MAC 地址应在服务的 `networks` 下按网络设置 `mac_address`，Docker Engine 25.0 起可能拒绝服务级别的 `mac_address`。

以特权模式运行容器。`privileged: true` 会显著扩大容器对宿主机设备和 Linux capability 的访问范围，生产环境应优先使用更窄的 `cap_add`、`devices` 或只读挂载；更多说明见 [内核能力机制](../04-实战篇/18-安全.md#s-18-4)。

```yaml
privileged: true
```

指定容器退出后的重启策略。生产环境中的长期运行服务推荐使用 `always` 或者 `unless-stopped`。

| 策略                         | 说明                                 |
| -------------------------- | ---------------------------------- |
| `no`                       | 默认值，不自动重启                          |
| `always`                   | 无论退出码如何，始终重启；Docker 守护进程启动时也会重启    |
| `on-failure[:max-retries]` | 仅在非零退出码时重启，可指定最大重试次数               |
| `unless-stopped`           | 类似 `always`，但手动停止的容器在守护进程重启后不会自动启动 |

```yaml
restart: always
```

以只读模式挂载容器的根文件系统。需要写入的目录应另外挂载数据卷或 `tmpfs`。

```yaml
read_only: true
```

保持标准输入打开，可以接受外部输入。

```yaml
stdin_open: true
```

分配一个伪终端。

```yaml
tty: true
```

### 11.5.34 `profiles`

按场景选择性启动服务。未指定 `profiles` 的服务始终启动；指定了 `profiles` 的服务仅在激活对应的 profile 时才启动。

```yaml
services:
  web:
    image: nginx:1.30-alpine

  debug:
    image: busybox:1.38
    profiles:
      - debug

  test:
    image: node:24-alpine
    profiles:
      - test
```

启动时通过 `--profile` 激活：

```bash
$ docker compose --profile debug up    # 启动 web + debug
$ docker compose up                    # 仅启动 web
```

也可以通过环境变量激活：

```bash
$ COMPOSE_PROFILES=debug,test docker compose up
```

在命令行中直接指定某个带 profile 的服务时，无需激活 profile，Compose 会启动该服务及其 `depends_on` 声明的依赖，但不会启动同一 profile 下的其他服务。如果依赖的服务也设置了 `profiles`，两者必须有共同的 profile，或另行激活依赖所属的 profile。

### 11.5.35 读取变量

Compose 模板文件可以引用主机的环境变量，以及项目目录（默认为 Compose 文件所在目录）下 `.env` 文件中的变量。同一变量在两处都有定义时，以主机环境变量为准。

```yaml
services:
  db:
    image: "mongo:${MONGO_VERSION}"
```

执行 `MONGO_VERSION=8.0 docker compose up` 会启动一个 `mongo:8.0` 镜像的容器。

也可以在 `.env` 文件中写入以下内容，再执行 `docker compose up`，启动的是 `mongo:8.2` 镜像的容器。

```bash
## 支持 # 号注释

MONGO_VERSION=8.2
```

变量未定义时，Compose 会显示警告并将其替换为空字符串。可以用 `${MONGO_VERSION:-8.0}` 指定默认值，或用 `${MONGO_VERSION:?未设置 MONGO_VERSION}` 在变量缺失时报错退出。

<a id="s-11-6"></a>

## 11.6 实战 Django

> 本小节内容适合 `Python` 开发人员阅读。

> **版本说明**：
>
> * Python：3.14-slim
> * PostgreSQL：18-alpine
> * Django：5.2 LTS（支持 Python 3.10 至 3.14、PostgreSQL 14 及以上版本）

本节使用 Docker Compose 配置并运行一个 **Django + PostgreSQL** 开发环境，并说明它与生产环境的差异。

### 11.6.1 架构概览

整体架构如图 11-2 所示：

![浏览器经 127.0.0.1:8000 访问 web 服务的 Django 应用，web 通过 db:5432 访问 PostgreSQL；项目目录挂载到 /code，数据库文件保存在 postgres\_data 数据卷](../assets/images/django-postgres.svg)

图 11-2：Django + PostgreSQL 的 Compose 架构

**关键点**：

* `web` 服务运行 Django 应用，8000 端口只对本机开放
* `db` 服务运行 PostgreSQL 数据库，不发布端口，只能在 Compose 网络内访问
* 两个服务连接到 Compose 自动创建的网络，`web` 通过服务名 `db` 访问数据库

### 11.6.2 准备工作

创建一个项目目录并进入：

```bash
$ mkdir django-docker && cd django-docker
```

生成一个随机的数据库密码，写入 `.env` 文件，Compose 会自动从中读取变量：

```bash
$ echo "POSTGRES_PASSWORD=$(openssl rand -hex 16)" > .env
$ echo ".env" | tee .gitignore .dockerignore
```

第二条命令避免把密码提交到 Git 或复制进镜像。

接下来创建 `Dockerfile`、`requirements.txt` 和 `compose.yaml` 三个文件。

### 11.6.3 步骤 1：创建 Dockerfile

```docker
FROM python:3.14-slim

## 防止 Python 缓冲 stdout/stderr，让日志实时输出

ENV PYTHONUNBUFFERED=1

## 设置工作目录

WORKDIR /code

## 先复制依赖文件，利用 Docker 缓存加速构建

COPY requirements.txt /code/

## 安装依赖

RUN pip install --no-cache-dir -r requirements.txt

## 复制项目代码

COPY . /code/
```

各指令的作用如下：

| 指令                         | 作用         | 说明                                     |
| -------------------------- | ---------- | -------------------------------------- |
| `FROM python:3.14-slim`    | 基础镜像       | `slim` 版本只包含运行 Python 所需的系统包，体积比完整版小很多 |
| `ENV PYTHONUNBUFFERED=1`   | 关闭输出缓冲     | 让 `print()` 和日志立即显示                    |
| `WORKDIR /code`            | 设置工作目录     | 后续命令都在此目录执行                            |
| `COPY requirements.txt` 在前 | 分层复制       | 只有 `requirements.txt` 变化时才重新安装依赖       |
| `--no-cache-dir`           | 不缓存 pip 下载 | 减小镜像体积                                 |

### 11.6.4 步骤 2：创建 requirements.txt

```txt
Django>=5.2.8,<6.0
psycopg[binary]>=3.2,<4.0
gunicorn>=27.0,<28.0
```

**依赖说明**：

| 包名                | 作用                   |
| ----------------- | -------------------- |
| `Django`          | Web 框架               |
| `psycopg[binary]` | PostgreSQL 数据库驱动     |
| `gunicorn`        | 生产环境 WSGI 服务器，开发时可不用 |

### 11.6.5 步骤 3：创建 compose.yaml

```yaml
services:
  db:
    image: postgres:18-alpine
    environment:
      POSTGRES_DB: django_db
      POSTGRES_USER: django_user
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -h 127.0.0.1 -U django_user -d django_db"]
      interval: 5s
      timeout: 5s
      retries: 5

  web:
    build: .
    command: python manage.py runserver 0.0.0.0:8000
    volumes:
      - .:/code
    ports:
      - "127.0.0.1:8000:8000"
    depends_on:
      db:
        condition: service_healthy
    environment:
      DEBUG: 'True'
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD}

volumes:
  postgres_data:
```

**配置说明**：

| 配置项                          | 作用                                                       |
| ---------------------------- | -------------------------------------------------------- |
| `${POSTGRES_PASSWORD:?...}`  | 从 `.env` 读取密码，变量缺失时报错退出                                  |
| `postgres_data` 数据卷          | 持久化数据库。没有它，删除并重建容器后，新容器无法使用原有数据                          |
| `healthcheck` + `depends_on` | 等待数据库就绪后再启动 Django                                       |
| `pg_isready -h 127.0.0.1`    | 首次初始化时，PostgreSQL 会临时启动一个只监听本地套接字的实例。通过 TCP 检查可避免把它误判为就绪 |
| `volumes: .:/code`           | 挂载代码目录，修改代码无需重新构建镜像                                      |

> ⚠️ PostgreSQL 18 起，官方镜像的数据卷应挂载到 `/var/lib/postgresql`；17 及更早版本为 `/var/lib/postgresql/data`，详见 [8.1 数据卷](08-数据管理.md#s-8-1)。

### 11.6.6 步骤 4：创建 Django 项目

用 `docker compose run` 在 `web` 服务的临时容器中执行一次性命令，在当前目录创建 Django 项目，`--rm` 表示命令结束后删除该容器：

```bash
$ docker compose run --rm web django-admin startproject mysite .
```

生成的目录结构：

```bash
django-docker/
├── compose.yaml
├── Dockerfile
├── requirements.txt
├── manage.py
└── mysite/
    ├── __init__.py
    ├── settings.py
    ├── urls.py
    ├── asgi.py
    └── wsgi.py
```

> 💡 **Linux 用户注意**：容器以 root 用户运行，生成的文件归 root 所有。如无法编辑，执行 `sudo chown -R $USER:$USER .`

### 11.6.7 步骤 5：配置数据库连接

在 `mysite/settings.py` 开头添加 `import os`，并把已有的 `DEBUG`、`ALLOWED_HOSTS` 和 `DATABASES` 替换为以下内容：

```python
DEBUG = os.environ.get('DEBUG') == 'True'

## 多个域名用空格分隔；DEBUG 为 True 时留空即可从 localhost 访问

ALLOWED_HOSTS = os.environ.get('ALLOWED_HOSTS', '').split()

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.postgresql',
        'NAME': 'django_db',
        'USER': 'django_user',
        'PASSWORD': os.environ['POSTGRES_PASSWORD'],
        'HOST': 'db',  # Docker Compose 服务名
        'PORT': 5432,
    }
}
```

`HOST` 是 `db` 而不是 `localhost`，因为 `localhost` 在容器中指向容器自身。Compose 网络中的服务通过服务名互相访问，Docker 内置的 DNS 会把 `db` 解析为 db 服务容器的 IP 地址。

### 11.6.8 步骤 6：启动应用

```bash
$ docker compose up
```

Compose 先启动 db 服务，等待健康检查通过后再启动 web 服务：

```bash
db-1   | PostgreSQL init process complete; ready for start up.
db-1   | LOG:  database system is ready to accept connections
web-1  | Watching for file changes with StatReloader
web-1  | Starting development server at http://0.0.0.0:8000/
```

打开浏览器访问 `http://localhost:8000`，可以看到 Django 欢迎页面。

### 11.6.9 常用开发命令

在另一个终端窗口执行：

```bash
## 执行数据库迁移

$ docker compose exec web python manage.py migrate

## 创建超级用户

$ docker compose exec web python manage.py createsuperuser

## 进入 Django shell

$ docker compose exec web python manage.py shell

## 进入 PostgreSQL 命令行

$ docker compose exec db psql -U django_user -d django_db
```

> 💡 服务已经运行时应使用 `exec`，它在现有容器中执行命令；`run` 则会创建新容器。

### 11.6.10 常见问题排查

#### Q1：数据库连接失败

**错误信息**：`django.db.utils.OperationalError`

| 原因              | 解决方案                                                        |
| --------------- | ----------------------------------------------------------- |
| 数据库尚未就绪         | 使用 `depends_on` + `healthcheck`                             |
| `HOST` 配置错误     | 使用服务名 `db` 而不是 `localhost`                                  |
| 修改过 `.env` 中的密码 | `POSTGRES_PASSWORD` 只在数据卷首次初始化时生效，需在数据库中用 `ALTER USER` 同步修改 |

```bash
## 调试：检查数据库是否正常运行

$ docker compose ps
$ docker compose logs db
```

#### Q2：代码修改没有生效

**可能原因**：

1. **开发服务器没有自动重载**：确保使用 `runserver` 而不是 `gunicorn`
2. **代码目录没有挂载**：检查 `compose.yaml` 中的 `volumes` 配置
3. **修改了 `requirements.txt` 或 `Dockerfile`**：执行 `docker compose up -d --build` 重新构建镜像

### 11.6.11 开发 vs 生产：关键差异

本节的配置只适用于 **开发环境**。生产环境需要以下调整：

| 配置项                | 开发环境                  | 生产环境                       |
| ------------------ | --------------------- | -------------------------- |
| **Web 服务器**        | `runserver`           | `gunicorn` + Nginx         |
| **DEBUG**          | `True`                | `False`                    |
| **数据库密码**          | 从 `.env` 读取           | 使用 Compose secrets 或外部密钥管理 |
| **SECRET\_KEY**    | `startproject` 生成的默认值 | 重新生成，并从外部密钥管理读取            |
| **代码**             | 挂载代码目录                | 使用 `COPY` 复制进镜像            |
| **ALLOWED\_HOSTS** | 留空                    | 具体域名                       |

生产环境使用单独的 `compose.prod.yaml`，下面只列出 web 服务中需要改动的部分：

```yaml
## compose.prod.yaml

services:
  web:
    build: .
    command: gunicorn mysite.wsgi:application --bind 0.0.0.0:8000
    # 不挂载代码，使用镜像内的代码

    environment:
      DEBUG: 'False'
      ALLOWED_HOSTS: 'example.com www.example.com'
    # ...

```

### 11.6.12 延伸阅读

* [Compose 模板文件](#s-11-5)：各配置项的用法
* [实战 WordPress](#s-11-8)：使用 secrets 管理密码的示例
* [数据管理](08-数据管理.md)：数据卷与数据持久化

<a id="s-11-7"></a>

## 11.7 实战 Rails

> 本小节内容适合 Ruby 开发人员阅读。

> **版本说明**：
>
> * Ruby：4.0
> * PostgreSQL：18-alpine
> * Rails：8.1（要求 Ruby 3.2 及以上版本）

本节使用 Docker Compose 配置并运行一个 **Rails + PostgreSQL** 开发环境。

### 11.7.1 架构概览

如图 11-3 所示，Rails 与 PostgreSQL 运行在同一个 Compose 网络中，`web` 通过服务名 `db` 访问数据库。

![浏览器经 127.0.0.1:3000 访问 web 服务的 Rails 应用，web 通过 db:5432 访问 PostgreSQL；项目目录挂载到 /myapp，数据库文件保存在 postgres\_data 数据卷](../assets/images/rails-postgres.svg)

图 11-3：Rails + PostgreSQL 的 Compose 架构

### 11.7.2 准备工作

创建项目目录，生成随机的数据库密码，并避免把密码和 Rails 主密钥复制进镜像：

```bash
$ mkdir rails-docker && cd rails-docker
$ echo "POSTGRES_PASSWORD=$(openssl rand -hex 16)" > .env
$ printf '.env\nconfig/master.key\n' > .dockerignore
```

接下来创建 `Dockerfile`、`Gemfile` 和 `compose.yaml` 三个文件。

### 11.7.3 步骤 1：创建 Dockerfile

```docker
FROM ruby:4.0

## 安装 Active Storage 处理图片所需的 libvips

RUN apt-get update -qq && \
    apt-get install -y --no-install-recommends libvips && \
    rm -rf /var/lib/apt/lists/*

## 设置工作目录

WORKDIR /myapp

## 先复制 Gemfile，利用缓存加速构建

COPY Gemfile Gemfile.lock /myapp/
RUN bundle install

## 复制应用代码

COPY . /myapp
```

`ruby:4.0` 镜像已包含编译原生扩展所需的工具和 PostgreSQL 客户端库。先复制 `Gemfile` 和 `Gemfile.lock`，只有依赖变化时才会重新执行 `bundle install`。

### 11.7.4 步骤 2：创建 Gemfile

创建一个初始的 `Gemfile`，稍后会被 `rails new` 覆盖：

```ruby
source 'https://rubygems.org'
gem 'rails', '~> 8.1.0'
```

创建空的 `Gemfile.lock`：

```bash
$ touch Gemfile.lock
```

### 11.7.5 步骤 3：创建 compose.yaml

```yaml
services:
  db:
    image: postgres:18-alpine
    environment:
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -h 127.0.0.1 -U postgres"]
      interval: 5s
      timeout: 5s
      retries: 5

  web:
    build: .
    command: bash -c "rm -f tmp/pids/server.pid && bundle exec rails s -p 3000 -b '0.0.0.0'"
    volumes:
      - .:/myapp
    ports:
      - "127.0.0.1:3000:3000"
    depends_on:
      db:
        condition: service_healthy
    environment:
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD}

volumes:
  postgres_data:
```

`rm -f tmp/pids/server.pid` 用于清理上次异常退出留下的 PID 文件，否则 Rails 会提示 `A server is already running` 并拒绝启动。其余配置项的含义与 [11.6 实战 Django](#s-11-6) 相同。

### 11.7.6 步骤 4：生成 Rails 项目

使用 `docker compose run` 生成项目骨架：

```bash
$ docker compose run --rm --no-deps web rails new . --force --database=postgresql --skip-docker
```

* `--no-deps`：生成项目时不需要启动数据库
* `--force`：覆盖已存在的文件，其中包括前面创建的 `Gemfile`
* `--database=postgresql`：配置使用 PostgreSQL
* `--skip-docker`：不生成 `Dockerfile`。Rails 默认会生成一份面向生产环境的 `Dockerfile`，与 `--force` 同用时会覆盖步骤 1 的文件

生成的目录结构：

```bash
$ ls
Dockerfile       Rakefile         config           log              test
Gemfile          app              config.ru        public           tmp
Gemfile.lock     bin              db               script           vendor
README.md        compose.yaml     lib              storage
```

> ⚠️ **Linux 用户**：如遇权限问题，执行 `sudo chown -R $USER:$USER .`

### 11.7.7 步骤 5：重新构建镜像

由于生成了新的 Gemfile，需要重新构建镜像以安装完整依赖：

```bash
$ docker compose build
```

### 11.7.8 步骤 6：配置数据库连接

在生成的 `config/database.yml` 中，为 `default` 部分添加 `host`、`username` 和 `password`，其余内容保持不变：

```yaml
default: &default
  adapter: postgresql
  encoding: unicode
  max_connections: <%= ENV.fetch("RAILS_MAX_THREADS") { 5 } %>
  host: db
  username: postgres
  password: <%= ENV["POSTGRES_PASSWORD"] %>

development:
  <<: *default
  database: myapp_development

test:
  <<: *default
  database: myapp_test
```

> ⚠️ 不要用同一个 `DATABASE_URL` 同时配置开发和测试环境。URL 中的数据库名优先于 `database` 字段，测试会直接操作开发数据库，可能清空其中的数据。

### 11.7.9 步骤 7：启动应用

```bash
$ docker compose up
```

输出示例：

```bash
db-1   | PostgreSQL init process complete; ready for start up.
db-1   | LOG:  database system is ready to accept connections
web-1  | => Booting Puma
web-1  | => Rails 8.1.4.1 application starting in development
web-1  | => Run `bin/rails server --help` for more startup options
web-1  | Puma starting in single mode...
web-1  | * Listening on http://0.0.0.0:3000
```

### 11.7.10 步骤 8：创建数据库

在另一个终端执行：

```bash
$ docker compose exec web rails db:create
Created database 'myapp_development'
Created database 'myapp_test'
```

访问 <http://localhost:3000> 查看 Rails 欢迎页面。

### 11.7.11 常用开发命令

```bash
## 数据库迁移

$ docker compose exec web rails db:migrate

## Rails 控制台

$ docker compose exec web rails console

## 运行测试

$ docker compose exec web rails test

## 生成脚手架

$ docker compose exec web rails generate scaffold Post title:string body:text

## 进入容器 Shell

$ docker compose exec web bash
```

### 11.7.12 常见问题

#### Q：数据库连接失败

检查 `config/database.yml` 中的 `host` 是否为 `db`，并确认 db 服务处于 healthy 状态：

```bash
$ docker compose ps
$ docker compose logs db
```

#### Q：修改 Gemfile 后找不到 Gem

依赖安装在镜像中，修改 `Gemfile` 后需要先更新 `Gemfile.lock`，再重新构建镜像：

```bash
$ docker compose run --rm --no-deps web bundle install
$ docker compose up -d --build
```

### 11.7.13 开发 vs 生产

| 配置项        | 开发环境             | 生产环境                                         |
| ---------- | ---------------- | -------------------------------------------- |
| Dockerfile | 本节的 `Dockerfile` | 可使用 `rails new` 默认生成的 `Dockerfile`           |
| Rails 服务器  | Puma（开发模式）       | Puma，前置反向代理                                  |
| 代码挂载       | 使用 volumes       | 代码打包进镜像                                      |
| 静态资源       | 动态编译             | 预编译 (`rails assets:precompile`)              |
| 数据库密码      | 从 `.env` 读取      | 使用 Compose secrets、Rails credentials 或平台密钥管理 |

### 11.7.14 延伸阅读

* [Compose 模板文件](#s-11-5)：各配置项的用法
* [数据管理](08-数据管理.md)：数据卷与数据持久化

<a id="s-11-8"></a>

## 11.8 实战 WordPress

> **版本说明**：
>
> * MySQL：8.4 LTS
> * WordPress：7.2

本节使用 Docker Compose 搭建一个包含 WordPress、MySQL 和持久化存储的单机环境，用于本地练习或演示。

***

### 11.8.1 项目结构

```bash
wordpress/
├── compose.yaml
├── uploads.ini         # PHP 上传配置
└── secrets/            # 本地密钥文件，不提交到 Git
    ├── db_root_password.txt
    └── db_password.txt
```

***

### 11.8.2 编写 `compose.yaml`

以下是单机最小配置，不能直接用于生产环境，需要补充的内容见 11.8.5。

```yaml
services:
  # 数据库服务

  db:
    image: mysql:8.4
    restart: always
    command:
      - --character-set-server=utf8mb4
      - --collation-server=utf8mb4_unicode_ci
    environment:
      MYSQL_ROOT_PASSWORD_FILE: /run/secrets/db_root_password
      MYSQL_DATABASE: wordpress
      MYSQL_USER: wordpress
      MYSQL_PASSWORD_FILE: /run/secrets/db_password
    secrets:
      - db_root_password
      - db_password
    volumes:
      - db_data:/var/lib/mysql
    networks:
      - wp_net
    healthcheck:
      # 首次初始化时的临时实例不监听 TCP，通过 127.0.0.1 检查可避免误判为就绪
      test: ["CMD", "mysqladmin", "ping", "-h", "127.0.0.1"]
      interval: 5s
      timeout: 5s
      retries: 20

  # WordPress 服务

  wordpress:
    image: wordpress:7.2
    restart: always
    ports:
      # 只对本机开放；生产环境应通过反向代理发布 HTTPS
      - "127.0.0.1:8000:80"
    environment:
      WORDPRESS_DB_HOST: db:3306
      WORDPRESS_DB_USER: wordpress
      WORDPRESS_DB_PASSWORD_FILE: /run/secrets/db_password
      WORDPRESS_DB_NAME: wordpress
    secrets:
      - db_password
    volumes:
      - wp_data:/var/www/html
      # 增加上传文件大小限制

      - ./uploads.ini:/usr/local/etc/php/conf.d/uploads.ini:ro
    depends_on:
      db:
        condition: service_healthy
    networks:
      - wp_net

volumes:
  db_data:  # 数据库持久化
  wp_data:  # WordPress 文件(插件/主题/上传)持久化

networks:
  wp_net:

secrets:
  db_root_password:
    file: ./secrets/db_root_password.txt
  db_password:
    file: ./secrets/db_password.txt
```

***

### 11.8.3 配置文件详解

#### 1. 密钥文件

不要把数据库密码写入 `compose.yaml`、`.env` 或 Git。本例使用 Compose secrets，从文件读取随机生成的密码：

```bash
$ mkdir -p -m 700 secrets
$ openssl rand -hex 24 > secrets/db_root_password.txt
$ openssl rand -hex 24 > secrets/db_password.txt
$ chmod 644 secrets/*.txt
$ echo "secrets/" >> .gitignore
```

目录权限 `700` 阻止宿主机上的其他用户读取密码。文件本身需要设为 `644`：密钥文件沿用宿主机权限挂载到容器，而 WordPress 以 `www-data` 用户读取密码，设为 `600` 时会因没有权限而无法连接数据库。

#### 2. 数据持久化

本例定义了两个数据卷：

* `db_data`：保存 MySQL 数据，重建容器后数据不丢失
* `wp_data`：保存 WordPress 的核心文件、插件、主题和上传的媒体文件

#### 3. PHP 上传限制

PHP 默认只允许上传不超过 2MB 的文件。创建 `uploads.ini` 提高限制：

```ini
file_uploads = On
memory_limit = 256M
upload_max_filesize = 64M
post_max_size = 64M
max_execution_time = 600
```

***

### 11.8.4 启动与运行

1. 启动服务：

```bash
$ docker compose up -d
```

2. 访问安装界面： 打开浏览器访问 `http://localhost:8000`
3. 查看日志：

```bash
$ docker compose logs -f
```

***

### 11.8.5 生产环境最佳实践

#### 1. 数据库备份

数据卷不能代替备份。在项目目录中定期运行以下脚本，每次导出使用单独的目录，失败时保留以前的备份。

```bash
#!/bin/bash
set -eu
umask 077
mkdir -p backups
stamp=$(date -u +%Y%m%dT%H%M%SZ)
dir=$(mktemp -d "backups/wordpress-$stamp-XXXXXX")
trap 'rm -f "$dir/.partial"; rmdir "$dir"' EXIT

docker compose exec -T db sh -e > "$dir/.partial" <<'SH'
cfg=$(mktemp)
trap 'rm -f "$cfg"' EXIT
password=$(cat /run/secrets/db_password)
printf '[client]\nuser=wordpress\npassword=%s\n' "$password" > "$cfg"
mysqldump --defaults-extra-file="$cfg" --no-tablespaces --comments --dump-date wordpress
SH

tail -n 1 "$dir/.partial" | grep -q '^-- Dump completed on '
mv "$dir/.partial" "$dir/backup.sql"
trap - EXIT
```

脚本检查导出命令的退出状态和文件末尾的[完成标记](https://dev.mysql.com/doc/refman/8.4/en/mysqldump.html#option_mysqldump_dump-date)。用 cron 调度时，任务失败应发出告警。将 `backups/` 排除在 Git 之外，把导出成功的 SQL 文件复制到另一台主机，定期在独立的数据库中试恢复。

#### 2. 使用 Nginx 反向代理

不要直接对外发布 WordPress 端口，应由 Nginx 等反向代理提供 HTTPS 访问。

#### 3. 使用 Redis 缓存

安装 Redis Object Cache 插件后，WordPress 可以用 Redis 作为对象缓存，减少数据库查询。先添加 Redis 服务：

```yaml
  redis:
    image: redis:8-alpine
    restart: always
    networks:
      - wp_net
```

该插件从 PHP 常量 `WP_REDIS_HOST` 读取 Redis 地址，官方镜像没有对应的环境变量，需要在 `wordpress` 服务的 `environment` 中通过 `WORDPRESS_CONFIG_EXTRA` 注入：

```yaml
      WORDPRESS_CONFIG_EXTRA: |
        define('WP_REDIS_HOST', 'redis');
```

#### 4. 固定版本并测试升级

将镜像标签固定到经过测试的具体版本，升级 WordPress、插件或数据库前先备份，并在测试环境中验证。

***

### 11.8.6 常见问题

#### Q：数据库连接错误

访问页面显示 “Error establishing a database connection” 时，依次检查：

1. 执行 `docker compose ps`，确认 db 服务处于 healthy 状态
2. 确认 `WORDPRESS_DB_HOST` 使用服务名 `db`
3. 确认 `secrets/db_password.txt` 的权限为 `644`
4. 确认密码与数据库初始化时使用的一致。`MYSQL_*` 变量只在数据卷首次初始化时生效，之后修改密码需在数据库中执行 `ALTER USER`

#### Q：无法上传大文件

确认已挂载 `uploads.ini`。修改该文件后需要重启容器：

```bash
$ docker compose restart wordpress
```

***

### 11.8.7 延伸阅读

* [Compose 模板文件](#s-11-5)：各配置项的用法
* [数据卷](08-数据管理.md#s-8-1)：数据卷的用法
* [Docker Hub WordPress](https://hub.docker.com/_/wordpress)：官方镜像文档

<a id="s-11-9"></a>

## 11.9 实战 LNMP

### 什么是 LNMP

LNMP 是一个常见的 Web 应用栈，由以下四个开源软件组合而成：

* **L**：Linux（操作系统）
* **N**：Nginx（Web 服务器）
* **M**：MySQL（数据库服务器）
* **P**：PHP（脚本语言）

### 使用 Docker Compose 部署 LNMP

本书维护者 [khs1994](https://github.com/khs1994) 的开源项目 [khs1994-docker/lnmp](https://github.com/khs1994-docker/lnmp) 使用 Docker Compose 搭建了一套完整的 LNMP 环境，适合用作开发环境。Kubernetes 部署方案见 [khs1994-docker/lnmp-k8s](https://github.com/khs1994-docker/lnmp-k8s)。

该项目包含的主要服务：

* **Nginx**：处理 HTTP 请求，把 PHP 请求转发给 PHP-FPM
* **PHP-FPM**：执行 PHP 代码，与 Nginx 通过 FastCGI 协议通信
* **MySQL/MariaDB**：关系型数据库
* **Redis**：可选的内存缓存，用于会话或缓存

安装后执行 `./lnmp-docker up` 即可启动，具体步骤见项目 [README](https://github.com/khs1994-docker/lnmp#readme)。示例使用固定的默认数据库密码，用于其他环境前必须修改。

<a id="s-11-10"></a>

## 本章小结

**Docker Compose 用一个 YAML 文件定义多容器应用的服务、网络和数据卷，并用一组命令管理整个项目。**

| 概念        | 要点                                                               |
| --------- | ---------------------------------------------------------------- |
| **服务与项目** | 服务 (service) 对应一组相同配置的容器，项目 (project) 由一组关联的服务组成                 |
| **版本**    | Compose 是 Docker CLI 插件，通过 `docker compose` 使用                   |
| **模板文件**  | 推荐命名为 `compose.yaml`，用 `docker compose config -q` 校验             |
| **启动与更新** | `docker compose up -d` 启动项目，配置或镜像变化时重建容器                         |
| **状态与日志** | `docker compose ps` 和 `docker compose logs`                      |
| **停止与清理** | `docker compose down` 移除容器和网络，默认保留命名卷                            |
| **启动顺序**  | `depends_on` 简写只保证启动顺序；等待就绪需配合 `healthcheck` 和 `service_healthy` |
| **敏感信息**  | 不写入 Compose 文件；用变量插值引用 `.env`，或用 `secrets` 挂载为文件                 |
| **实战示例**  | Django、Rails 和 WordPress 均由应用与数据库两个服务组成；LNMP 参考开源项目              |

### 延伸阅读

* [Compose 模板文件](#s-11-5)：各配置项的用法
* [Compose 命令说明](#s-11-4)：常用命令与选项
* [网络配置](09-网络配置.md)：Docker 网络基础
* [数据管理](08-数据管理.md)：数据卷管理
