# 第 61 章 Docker 是什么、为什么需要

你在本地 macOS 上把会议室 API 跑得好好的，部署到 Ubuntu 服务器却提示 Node 版本不匹配、缺少系统库，或者数据库配置换了路径。

传统部署要把运行时、依赖库、配置和目录结构一项项在服务器上重装，机器一换环境就漂移。

Docker 想解决的问题很具体：把“能运行的一套程序及其依赖”打包成镜像，让同一份镜像在开发机、测试机和服务器上以相同方式启动。

这一章先不用安装 Docker，也不急着写 Dockerfile。

先从 hello-world 认识几个对象：镜像、容器、仓库、卷、网络，然后运行第一个容器，再用 `ps`、`logs`、`stop` 看它的状态。

文中的命令和参数以 Docker Engine 29 的行为为准，演示镜像使用 `hello-world`、`ubuntu:24.04`、`nginx:stable` 这类中性例子。

![镜像、容器、卷、网络和镜像仓库的整体关系](../assets/27-docker-architecture.png)

*图 1：镜像被容器引用，容器运行时可以挂载卷、连接网络；镜像可以从 Registry 拉取，也可以推送回去。*

## Docker 是什么、不是什么

Docker 是一套构建、分发和运行容器的工具平台。

你写一个 `Dockerfile` 描述怎么把程序装进镜像，用 `docker build` 构建镜像，用 `docker push` 把镜像推到仓库，再用 `docker run` 从镜像创建并启动容器。

容器里的进程仍然运行在宿主机的 Linux 内核上，只是被隔离在自己的文件系统、进程空间、网络和资源限制里。

需要先把三个常见说法分开：

1. **Docker 不是虚拟机。**
   虚拟机模拟整套硬件并运行另一个操作系统内核；容器复用宿主机内核，隔离的是进程看到的资源。
2. **Docker 不是镜像仓库：** Docker Hub 是仓库服务，Docker Engine 是本地运行时，`docker` 命令是客户端，三者一起工作但不是同一个东西。
3. **Docker 不是“轻量一点的虚拟机”。**
   容器很适合打包无状态服务，但没有独立内核，Windows 容器和 Linux 容器的内核边界也不同。

![虚拟机与容器共享内核的边界对比](../assets/32-container-vm-compare.png)

*图 2：虚拟机里每台机器有自己的完整操作系统内核；容器共享宿主机内核，启动更快、占用更少，但隔离级别不同。*

### Docker 的应用场景

Docker 的典型应用场景有四类：

- 微服务架构：每个服务独立容器化，便于管理和扩展。
- CI/CD 流水线：与 Jenkins、GitLab CI 等工具集成，实现自动化构建和测试。
- 开发环境标准化：新成员一键启动全套依赖服务，如数据库、消息队列。
- 云原生基础：Kubernetes 等编排工具基于 Docker 管理容器集群。

### Docker 的核心优势

- 跨平台一致性：解决“在我机器上能跑”的问题，确保开发、测试、生产环境一致。
- 资源高效：容器直接共享主机内核，不用虚拟化整个操作系统，节省内存和 CPU。
- 快速部署：秒级启动容器，支持自动化扩缩容。
- 隔离性：每个容器拥有独立的文件系统、网络和进程空间。

### Docker 的核心概念

- 容器（Container）：轻量化的运行实例，包含应用代码、运行时环境和依赖库；基于镜像创建，与其他容器隔离，共享主机操作系统内核。
- 镜像（Image）：只读模板，定义容器的运行环境；通过分层存储优化空间和构建速度。
- Dockerfile：文本文件，描述如何自动构建镜像，例如指定基础镜像、安装软件、复制文件。
- 仓库（Registry）：存储和分发镜像的平台，如 Docker Hub，或自建的私有仓库。

### 为什么需要容器

传统部署有三类麻烦。
第一是环境差异：开发机 Node 24、服务器 Node 22，或者本地装了图像处理库而服务器没装。

第二是依赖冲突：两个项目需要同一个包的不同版本，装在宿主机全局环境会互相影响。

第三是发布不可复现：手工执行的一串命令漏了一步，下次就不知道当时怎么装成功的。

镜像把文件系统和启动命令固定下来，容器每次从同一个镜像创建，环境差异就缩小了。
镜像分层让多个镜像共享基础层，拉取和存储更省空间。

容器启动接近普通进程启动速度，适合 API 这种需要快速扩缩和重启的服务。

类比的边界：容器像“只带自己行李、共用酒店水电的房间”，虚拟机像“各自带一套水电系统的独立房子”。

这个类比只帮助理解共享内核，不代表容器没有安全边界；容器仍可通过卷访问宿主机文件，也可以申请特权，生产环境要按最小权限配置。

### Docker 与虚拟机的区别

虚拟机模拟一整套硬件，再在自己的虚拟硬件上启动一个完整操作系统；容器直接使用宿主机内核，只隔离进程看到的文件系统、网络、进程和资源。

| 对比项 | 虚拟机 | Docker 容器 |
| --- | --- | --- |
| 隔离单位 | 一台虚拟计算机 | 一个或一组进程 |
| 操作系统 | 每个虚拟机运行完整客户机系统 | 共享宿主机 Linux 内核 |
| 启动速度 | 通常需要几十秒到分钟级 | 通常接近启动普通进程 |
| 资源占用 | 需要为每个系统预留 CPU、内存和磁盘 | 省去重复内核，按进程占用资源 |
| 镜像大小 | 常见为 GB 级 | 常见为 MB 到数百 MB |
| 运行不同内核 | 可以运行 Windows、Linux 等不同系统 | Linux 容器依赖 Linux 内核；Windows 容器依赖 Windows 容器运行时 |
| 隔离强度 | 虚拟化边界更强 | 依赖 namespace、cgroup 和安全配置，不能当成完整虚拟机 |

需要运行不同操作系统、要求强硬件隔离或使用内核模块时，虚拟机更合适。

部署同一套 Linux 后端、隔离依赖、快速扩容和保持开发生产环境一致时，容器更轻便。

容器化还强调“不可变基础设施”：应用和依赖在构建时做成镜像，部署时不再登录容器手工改文件；配置通过环境变量、挂载文件或密钥注入，修复问题就重新构建并发布新镜像。

这样做的价值是可重复：同一份镜像加上同一组配置，开发、测试和生产环境启动的是同一套文件系统与启动命令。

## 容器是怎么在 Linux 上隔离出来的

容器并不是一个神秘的新进程类型。
它仍然是 Linux 上的进程，只是启动时被套上了几层内核能力：

- **namespace** 隔离进程能看到什么。
  PID namespace 让容器里的进程以为自己是 1 号进程；mount namespace 提供独立文件系统视图；network namespace 提供独立网卡、IP、端口；UTS、IPC、USER 等命名空间继续隔离主机名、进程间通信和用户。
- **cgroup** 限制进程能用多少资源。
  内存上限、CPU 配额、进程数上限由 cgroup 控制，容器里跑满内存不会无限拖垮宿主机。
- **联合文件系统** 叠加只读镜像层和可写容器层。
  镜像决定初始内容，容器运行时的写入落在自己的可写层，删除容器后这层通常也没了。
- **capabilities、seccomp、AppArmor** 等安全机制缩小进程能调用的内核权限。

这些能力都来自 Linux 内核。

macOS 上的 Docker Desktop 会先启动一个轻量 Linux 虚拟机，再把容器放进那台虚拟机里。

所以你在 macOS 上看到的 Docker 网络、文件共享和性能，和直接运行在 Ubuntu 服务器上的 Docker Engine 并不完全一样。

本书的服务器主线固定为 Ubuntu 24.04 + Docker Engine 29。

## Docker Desktop、Docker Machine 和 Swarm 在本教程中的位置

Docker Desktop 是 macOS、Windows 上带图形界面的本地开发环境，内部运行一台轻量 Linux 虚拟机，再把 Docker Engine、镜像、容器和卷放进虚拟机里。

它适合在自己电脑上练习和开发，但本书的服务器主线是 Ubuntu 24.04 上直接安装 Docker Engine；两者的网络、挂载路径和资源行为有差异，不能把桌面环境的路径原样复制到服务器。

Docker Machine 是早期用来创建和远程管理 Docker 主机的工具，已经被 Docker Desktop、Terraform 和云平台工具取代。

Docker Swarm 是 Docker 自带的多主机集群编排模式，由 manager 和 worker 节点组成。

本教程部署单台 Ubuntu 服务器，使用 Docker Compose 管理同一主机上的多个容器，因此不展开 Docker Machine 和 Swarm 的安装与集群操作。

这个边界要明确：不展开不等于它们不存在，而是单机全栈部署主线不需要先掌握多主机集群。

## Docker Engine、CLI、daemon 和仓库

很多人第一次看架构图会被一堆名词卡住。
可以先记成“客户端发请求，daemon 干活，镜像仓库供下载”：

| 对象 | 用白话解释 | 本章怎么遇到 |
| --- | --- | --- |
| `docker` CLI | 你输入的命令行客户端 | 每一条 `docker ...` |
| `dockerd` | 后台守护进程，接收 API 请求 | `docker version`、`systemctl status docker` |
| containerd | 管理镜像和容器生命周期 | daemon 内部组件，日常不直接敲 |
| runc | 按 OCI 规范创建容器进程 | daemon 调用的底层运行时 |
| Registry | 存放镜像的仓库，如 Docker Hub | `docker pull hello-world` |
| Image | 只读模板，带多层文件系统和元数据 | `docker images` |
| Container | 镜像加运行参数和可写层 | `docker ps` |
| Volume | 由 Docker 管理的持久化数据 | 第 65 章 |
| Network | 容器之间和容器对外的通信规则 | 第 66 章 |
| Dockerfile | 构建镜像的步骤文件 | 第 111 章 |
| Compose | 用 YAML 描述多个容器服务的组合 | 第 113 章 |

官方架构里，Docker Engine 由 `dockerd`、API、CLI 以及 containerd、runc 等组件配合组成。

你只需要记住：`docker` 命令默认通过本地 socket 和 `dockerd` 通信；没有运行 daemon 时，命令会报 `Cannot connect to the Docker daemon`。

第 62 章安装完成后会验证这一点。

## 第一个 Docker 容器：`hello-world`

### `docker version`：核对客户端和服务端

`docker version` 分别显示当前命令行客户端和连接到的 daemon 的版本。

```text
docker version [--format '模板']
```

```bash
docker version
docker version --format '{{.Client.Version}}'
docker version --format '{{.Server.Version}}'
docker version --format '{{.Server.Components}}'
```

| 字段 | 是什么 | 用来判断什么 |
| --- | --- | --- |
| `Client` | 你当前运行的 `docker` 客户端 | 命令来自哪个 CLI |
| `Server` | 实际执行任务的 Docker Engine daemon | 服务端是否运行、版本是多少 |
| `API version` | CLI 与 daemon 使用的 Engine API | 客户端和服务端是否兼容 |
| `Context` | 当前 Docker 上下文 | 命令连的是本地、桌面环境还是远程主机 |
| `OS/Arch` | 操作系统和 CPU 架构 | 为什么某镜像提示 manifest 不匹配 |
| `containerd`、`runc` | daemon 依赖的容器运行时组件 | 深度排查运行时问题 |

执行普通 `docker version` 后至少应同时看到 Client 和 Server 两段。

如果只有 Client 段并报 `Cannot connect to the Docker daemon`，说明 CLI 已安装，但 daemon 没运行或当前用户连不上 socket。

`--format` 使用 Go 模板取值，适合脚本判断版本；字段不存在时可能输出空字符串，不能把空输出当成版本正确。

`docker --version` 只打印客户端版本的一行文字，适合快速确认 CLI；确认 daemon 与镜像架构仍要用 `docker version`。

失败边界：`permission denied while trying to connect to the Docker daemon socket` 是账号没有 socket 权限，和 daemon 崩溃是两回事。

先看错误文本，再分别检查 `systemctl status docker` 和用户组。

### `docker info`：看 Docker 环境全貌

`docker info` 显示 daemon 的总体状态，包括容器和镜像数量、存储驱动、cgroup、日志驱动、运行时、操作系统、内核和资源。

```text
docker info [--format '模板']
```

```bash
docker info
docker info --format '{{.ServerVersion}}'
docker info --format '{{.Driver}} {{.LoggingDriver}} {{.CgroupDriver}}'
docker info --format '{{.OperatingSystem}} {{.KernelVersion}} {{.Architecture}}'
```

| 输出字段 | 含义 | 什么时候看 |
| --- | --- | --- |
| `Server Version` | Docker Engine 版本 | 确认安装或升级结果 |
| `Containers` / `Running` / `Paused` / `Stopped` | 容器数量分布 | 确认有没有已有工作负载 |
| `Images` | 本地镜像数量 | 粗略判断磁盘占用来源 |
| `Storage Driver` | 镜像层存储驱动，常见为 `overlay2` | 查看层、磁盘和性能差异 |
| `Logging Driver` | 默认日志驱动 | 日志轮转和集中采集前必看 |
| `Cgroup Driver` / `Cgroup Version` | cgroup 管理方式 | 资源限制和 systemd 集成 |
| `Plugins` | 可用的卷、网络、日志插件 | 确认某驱动是否支持 |
| `Kernel Version` / `Operating System` | 宿主机内核和发行版 | 容器行为与内核能力相关 |
| `Docker Root Dir` | 镜像、容器和卷的数据根目录 | 磁盘占用排查 |
| `Registry Mirrors` | 已配置的镜像加速站 | 拉取异常时核对 |
| `WARNING` | daemon 警告，如缺少 swap 限制支持 | 判断资源限制是否可用 |

执行后先看 `Server:` 段是否存在，再看 `Storage Driver`、`Logging Driver`、`Operating System`、`Kernel Version` 和 `Docker Root Dir`。

这些字段能快速回答“这是不是一台干净的练习机”“用的是不是 overlay2”“日志有没有轮转基础”。

失败边界：`docker info` 只说明 daemon 报告的当前状态，不等于镜像已经安全或配置已经正确；容器数量多时还要用 `docker ps -a`、`docker system df` 对照。

版本或 daemon 连接失败时，错误文本和 `docker version` 一致：`Cannot connect to the Docker daemon` 先查服务，`permission denied` 先查当前用户权限。

第 62 章安装完成后会把这两条命令作为验收项，并说明把用户加入 `docker` 组的风险与刷新会话的方法。

### 运行 `hello-world`

hello-world 只做一件事：打印一段欢迎信息后退出。

正因为简单，适合观察“镜像被拉取 → 容器被创建 → 进程执行 → 容器退出”的完整过程。

```text
docker run [选项] 镜像名[:标签]
```

```bash
docker run hello-world
```

执行时终端会先显示 `Unable to find image 'hello-world:latest' locally`，接着从仓库拉取几层，然后运行容器并打印 `Hello from Docker!` 等内容。

再次执行时镜像已经在本地，就不会重复下载。
最后容器退出，但容器记录还在，可以用 `docker ps -a` 看到。

这里的 `docker run` 等价于三步：`docker pull` 拉镜像，`docker create` 创建容器，`docker start` 启动容器。

任何一步失败都不会继续。

若拉取超时，先检查网络和镜像仓库访问；若提示 `Cannot connect to the Docker daemon`，先查 Docker 服务；若提示端口或名称冲突，那是后面运行长期服务时才会遇到的问题。

### 用 `docker ps` 看容器

`docker ps` 默认只列出正在运行的容器。

`docker run hello-world` 完成后退出了，所以默认看不到它，要加 `-a` 看所有容器，包括已退出的。

```bash
docker ps
docker ps -a
docker ps -a --last 1
docker ps -a --format 'table {{.ID}}\t{{.Image}}\t{{.Status}}\t{{.Names}}'
```

| 选项 | 作用 | 看什么 |
| --- | --- | --- |
| `-a` / `--all` | 包含已停止容器 | 排查看退出原因 |
| `-q` | 只显示容器 ID | 脚本批量处理 |
| `--last 1` | 最近创建的 1 个 | 快速找刚才的容器 |
| `--format` | 自定义列 | 表格输出更清楚 |
| `-f status=exited` | 按状态过滤 | 找失败退出的容器 |

执行 `docker ps -a` 后，重点看 `CONTAINER ID`、`IMAGE`、`STATUS` 和 `NAMES`。

`STATUS` 里的 `Exited (0) ...` 表示进程正常退出并返回 0。

`Exited (1)` 通常表示命令报错，要结合 `docker logs` 看。

`Up 5 minutes` 表示正在运行。

若容器名是随机生成的，可以在 `docker run` 时加 `--name` 指定一个易读的名字。

![菜鸟教程公开的容器文件视图示意](../assets/17-docker-file-image-container-runoob.png)

*图 3：镜像、容器和文件系统层的关系。*
*菜鸟教程公开图片，用于认识对象关系，不代表当前版本界面。*

### 用 `docker logs` 看输出

后台运行的容器不会把日志一直打在你的终端上，`docker logs` 用来读取主进程写到标准输出和标准错误的内容。

```bash
docker logs <container-id>
docker logs -f <container-id>
docker logs --tail 50 <container-id>
docker logs --since 10m <container-id>
```

| 选项 | 作用 |
| --- | --- |
| `-f` | 持续跟踪输出，按 Ctrl+C 退出 |
| `--tail N` | 只看最后 N 行 |
| `--since` | 看某个时间之后 |
| `--timestamps` | 给每行加时间戳 |

`hello-world` 的日志就是那段欢迎信息。
日志大量时不要不带 `--tail` 一次倾倒几千行。

会议室项目的 NestJS 日志应该写到 stdout，才能被 `docker logs` 收集；如果应用只写文件且不挂载出来，容器删掉后日志也一起没了。

## 最小交互：进入 Ubuntu 24.04 容器

`docker run hello-world` 是一次性命令。

想看到“容器是一个带着独立文件系统的运行环境”，可以用 `ubuntu:24.04` 启动一个交互式 Bash。

```bash
docker run --rm -it ubuntu:24.04 bash
```

| 参数 | 作用 | 不写的后果 |
| --- | --- | --- |
| `--rm` | 容器退出后自动删除容器记录 | 每次练习都留下已退出容器 |
| `-i` | 保持标准输入打开 | 交互输入立刻结束 |
| `-t` | 分配伪终端 | 提示符和行编辑不正常 |
| `bash` | 覆盖镜像默认命令 | 使用镜像默认命令 |

![菜鸟教程公开的 docker run -it 演示截图](../assets/17-docker-run-it-runoob.png)

*图 4：使用 `-it` 进入交互式容器。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系，不代表 Docker 29 当前输出。*

进入容器后，提示符通常变成 `root@一串容器ID:/#`。

在容器里执行 `cat /etc/os-release` 和 `pwd`，可看到这是 Ubuntu 24.04 的文件系统，而不是宿主机的根目录。

输入 `exit` 退出，容器随之停止，因为带了 `--rm`，`docker ps -a` 不会再留下它。

失败边界：不带 `-it` 时 Bash 可能立刻退出；只带 `-t` 没有 `-i` 会看不到交互输入；在容器里随便执行 `rm -rf` 只影响容器层，但仍可能删掉挂载卷里的数据，第 65 章前不要在容器里操作宿主机目录。

![菜鸟教程公开的容器退出演示](../assets/17-docker-exit-runoob.png)

*图 5：在容器内执行 `exit` 退出主进程。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

## 在后台运行一个 Nginx 容器

一次性命令的输出看了就结束，真实服务通常要在后台持续运行。

用 `nginx:stable` 演示：它监听容器内的 80 端口，`docker run` 把宿主机的一个端口转发进去。

```bash
docker run -d --name web-demo -p 8080:80 nginx:stable
docker ps --filter name=web-demo
```

`-d` 表示后台运行，容器启动后立即把容器 ID 打出来并返回提示符；`--name web-demo` 给容器一个固定名字；`-p 8080:80` 把宿主机 8080 端口转发到容器 80。

执行后 `docker ps` 应看到 `web-demo` 状态为 `Up`，`PORTS` 显示 `0.0.0.0:8080->80/tcp`。

用 `curl` 验证：

```bash
curl -I http://127.0.0.1:8080
```

如果返回 HTTP 状态码，说明端口转发和 Nginx 都正常；如果 `Connection refused`，先看 `docker ps` 里容器是否还活着，再看 `docker logs web-demo`。

如果提示 `port is already allocated`，说明宿主机 8080 已被别的进程占用，换一个端口前先用 `ss -ltnp | grep :8080` 查占用者。

若提示容器名冲突，先处理旧的 `web-demo`，不要盲目重复 `docker run` 生成更多同名失败记录。

## 查看、停止和删除容器

### `docker logs` 与 `docker inspect`

```bash
docker logs web-demo
docker inspect web-demo
docker inspect --format '{{.State.Status}}' web-demo
docker inspect --format '{{json .NetworkSettings.Ports}}' web-demo
```

`docker logs web-demo` 看 Nginx 启动和访问日志；`docker inspect` 输出完整 JSON，包括镜像 ID、启动命令、环境变量、挂载、网络、状态和退出码。

JSON 很长时用 `--format` 取一个字段。
`docker inspect` 不修改容器，排错时很安全。

字段路径以 Docker Engine 29 输出为准，不同版本可能新增字段，但常见字段稳定。

### `docker stop` 与 `docker start`

```bash
docker stop web-demo
docker ps -a --filter name=web-demo
docker start web-demo
docker ps --filter name=web-demo
```

`docker stop` 默认先给容器主进程发送 `SIGTERM`，等待一段时间后若仍未退出再发送 `SIGKILL`。

默认等待秒数可用 `--time` 指定。

停止后容器还在，`docker ps -a` 能看到 `Exited (0)`；`docker start` 会重新启动同一个容器，保留原来的端口和挂载设置。

![菜鸟教程公开的 docker stop 演示截图](../assets/17-docker-stop-runoob.png)

*图 6：停止一个运行中的容器。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

如果 `docker stop` 卡很久，说明主进程没有及时响应 `SIGTERM`，先看日志再考虑更长的等待时间，不要一上来就 `docker kill`。

`docker ps -a` 能区分“停止但保留”和“已经删除”。

失败边界：容器停止后端口不再监听，`curl` 会连接被拒绝；再次 `start` 前要确认端口没有被其他进程抢走。

### `docker rm` 与 `docker rmi`

```bash
docker rm web-demo
docker rm -f web-demo
docker images
```

`docker rm` 删除已停止的容器；正在运行的容器默认拒绝删除，需要先停止，或用 `-f` 强制停止并删除。

强制删除可能留下未清理资源和未写入数据。

`docker images` 看本地镜像，`docker rmi nginx:stable` 删镜像前必须确认没有容器还在引用它。

会议室项目的数据库数据不能只靠容器可写层，删容器前要确认数据在命名卷或数据库备份里。

## Docker 对象之间怎么协作

把这一章出现的对象放进会议室项目，会更容易记住：

```text
Registry（拉取镜像）
    │ docker pull / docker run
    ▼
Image（只读模板）
    │ docker create / docker start
    ▼
Container（运行中的隔离进程）
    ├── Volume（PostgreSQL 数据、上传文件）
    ├── Network（API 连数据库、连接 Redis）
    └── Port mapping（宿主机端口转发到容器端口）
```

Dockerfile 用于构建自己的 NestJS 镜像，Compose 用于把 API、PostgreSQL、Redis 和 Nginx 一起编排。

第 111、112 章写 Dockerfile，第 113、114 章写 Compose，第 117 章写上线。

现在不用记住所有参数，只要遇到一个 `docker` 命令时能判断它操作的是镜像、容器、仓库、卷还是网络。

从结构上看，一个 Compose 文件描述多个服务，每个服务由镜像启动容器，服务之间通过网络连接，通过卷保存数据。

![Docker 官方文档中的 Compose 应用示意](../assets/17-compose-application-docker-docs.png)

*图 7：Docker 官方文档的 Compose 应用结构示意，说明一个应用可以由多个容器服务、网络和卷组成。*
*来源：Docker Docs。*

## 常见失败先查哪里

### `Cannot connect to the Docker daemon`

```bash
systemctl status docker
sudo systemctl start docker
docker info | head
```

先确认 daemon 是否运行。

如果服务启动失败，看 `journalctl -u docker -n 50 --no-pager`。

不要因为报错就反复重装 Docker，先看服务状态和日志。

### `permission denied while trying to connect to the Docker daemon socket`

当前用户没有访问 `/var/run/docker.sock` 的权限。

第 62 章会讲把小范围用户加入 `docker` 组的方法。

注意 `docker` 组权限接近 root，因为能启动特权容器，生产机上不要给所有用户都加。

### `pull access denied` 或拉取超时

先确认镜像名和标签拼写正确，再确认网络能访问 Registry。

公共镜像可能是 `hello-world:latest`、`ubuntu:24.04`、`nginx:stable`；公司私有仓库还需要 `docker login`。

认证失败不要把密码写进命令行历史或提交到仓库。

### 容器启动后马上退出

用 `docker ps -a` 看退出码，用 `docker logs 容器名` 看错误。

常见原因是命令路径不对、缺少环境变量、配置文件读取失败，或者主进程在前台运行后又退出。

容器需要一个持续运行的前台主进程，不能靠 `&` 把进程丢到后台后让容器“空转”。

### 端口被占用或容器名冲突

`port is already allocated` 先用 `ss -ltnp | grep :端口` 查谁占用。

`Conflict. The container name is already in use` 用 `docker ps -a --filter name=...` 找旧容器，再决定复用、改名还是删除。

不要用随机端口掩盖冲突。

## 和会议室预订项目的关系

会议室项目的最终拓扑是多个容器协作：NestJS API 容器监听 3000，PostgreSQL 17 容器把数据写入命名卷，Redis 8 容器缓存会话和限流数据，Nginx 容器或宿主机 Nginx 对外监听 80、443。

你现在用 `web-demo` 练习的 `docker run`、`docker ps`、`docker logs`、`docker stop`、`docker rm`，到第 64 章会扩展成完整操作手册。

学习顺序不要倒过来：先在宿主机上理解 Linux 用户、端口、进程和文件，再用容器隔离它们。

否则遇到“容器里服务没起来”时，不知道是 Node 进程、端口、挂载文件还是镜像本身的问题。

## 本章小结

- Docker 用镜像打包应用和依赖，用容器运行隔离进程。
- 仓库用来分发镜像，卷用来保存数据，网络用来连接服务。
- 容器共享 Linux 内核，通过 namespace、cgroup 和联合文件系统隔离资源。
- 容器不是完整虚拟机。
- `docker version`、`docker info` 查看环境。
- `docker run` 拉镜像并启动容器，`docker ps -a` 查看所有容器。
- `docker logs` 看输出，`docker stop`、`docker start`、`docker rm` 管理生命周期。
- 下一章会在 Ubuntu 24.04 上安装 Docker Engine 29 和 Compose v2。

## 参考链接

- [菜鸟教程：Docker 教程](https://www.runoob.com/docker/docker-tutorial.html)
- [菜鸟教程：Docker 基础概念](https://www.runoob.com/docker/docker-intro.html)
- [菜鸟教程：Docker Hello World](https://www.runoob.com/docker/docker-hello-world.html)
- [菜鸟教程：Docker 架构](https://www.runoob.com/docker/docker-architecture.html)
- [菜鸟教程：Docker Desktop](https://www.runoob.com/docker/docker-desktop.html)
- [菜鸟教程：Docker Machine](https://www.runoob.com/docker/docker-machine.html)
- [菜鸟教程：Swarm 集群管理](https://www.runoob.com/docker/docker-swarm.html)
- [菜鸟教程：docker version 命令](https://www.runoob.com/docker/docker-version-command.html)
- [菜鸟教程：docker info 命令](https://www.runoob.com/docker/docker-info-command.html)
- [Docker Docs：Docker overview](https://docs.docker.com/get-started/docker-overview/)
- [Docker Docs：Docker Engine](https://docs.docker.com/engine/)
- [Docker Docs：Storage drivers](https://docs.docker.com/engine/storage/drivers/)
- [Docker Docs：Networking overview](https://docs.docker.com/engine/network/)
- [Docker Docs：Compose overview](https://docs.docker.com/compose/)
- [Linux man-pages：namespaces](https://man7.org/linux/man-pages/man7/namespaces.7.html)

---

← [第 60 章 SSH、域名、DNS、端口和防火墙](60-SSH域名DNS端口与防火墙.md) · [返回教程目录](../README.md) · [第 62 章 在 Ubuntu 24.04 安装 Docker Engine 29 和 Compose v2](62-安装DockerEngine29与Compose2.md) →
