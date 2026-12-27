# 第 62 章 在 Ubuntu 24.04 安装 Docker Engine 29 和 Compose v2

上一章用 `docker run hello-world` 认识了容器，但命令能执行的前提是机器上装了 Docker Engine，并且 daemon 正在运行。

本章把安装过程拆成一条条可检查的命令。

先确认 Ubuntu 版本和 CPU 架构，再配置 Docker 官方 apt 仓库。

接着安装 Engine、containerd、Buildx 和 Compose 插件，最后验证 `hello-world` 和 `docker compose version`。

版本基线固定为 Ubuntu 24.04 LTS、Docker Engine 29 和 Compose v2。

具体小版本号以 Docker 官方仓库当时提供的 29.x 为准，用 `apt-cache policy docker-ce` 查看即可。

Ubuntu 上安装 Docker Engine 要走 Docker 官方的 apt 仓库。
`apt-key`、旧式仓库和安装脚本的写法已经过时，下面使用 Docker 官方 apt 仓库的当前配置步骤。

### 本章的安装范围

本书的服务器基线只有 Ubuntu 24.04，因此这里完整展开 Ubuntu 上的 Docker Engine 与 Compose 插件安装。

CentOS、Debian、Windows 和 macOS 的安装页面分别对应其他主机环境，不并入服务器主线，也不在这里逐条抄写不同发行版的仓库命令。

Windows 和 macOS 本地开发使用 Docker Desktop，它通过 Linux 虚拟机提供 Docker Engine；它适合开发机练习，不替代 Ubuntu 服务器上的 Engine 安装。

这样取舍的原因很实际：服务器部署、卷路径、systemd 服务、防火墙和权限都围绕 Ubuntu 24.04 展开，混入多套系统的安装命令只会增加无关分支。

![Docker 官方 apt 仓库安装流程](../assets/18-docker-install-flow.png)

*图 1：从卸载冲突包、导入 GPG 公钥、添加 apt 源，到安装软件包和验证 daemon 的顺序。*

![镜像、容器、网络和卷需要 Docker Engine 支撑](../assets/27-docker-architecture.png)

*图 2：安装完成后的 Docker Engine 负责管理镜像、容器、网络和卷；apt 安装的是这套运行时，不是单个镜像。*

## 安装前先确认主机

安装 Docker 前至少要确认四件事：发行版是 Ubuntu 24.04，CPU 架构是 amd64 或 arm64，磁盘还有空间，机器上没有冲突的旧软件包。

下面命令都是只读检查。

```bash
cat /etc/os-release
uname -m
dpkg --print-architecture
df -h /
free -h
systemctl is-active docker || true
```

| 命令 | 回答的问题 | 关键结果 |
| --- | --- | --- |
| `cat /etc/os-release` | 发行版和版本 | `VERSION_ID="24.04"`、`UBUNTU_CODENAME=noble` |
| `uname -m` | 内核看到的机器架构 | `x86_64` 或 `aarch64` |
| `dpkg --print-architecture` | Debian 包架构 | `amd64` 或 `arm64` |
| `df -h /` | 根分区空间 | 至少留出几 GB 给镜像和容器 |
| `free -h` | 内存情况 | 容器多时内存要留余量 |
| `systemctl is-active docker` | 是否已有 Docker 服务 | `active` 或 `inactive` |

如果 `VERSION_ID` 不是 `24.04`，不要继续照抄本章的仓库配置，先回到第 55 章确认机器到底是哪台。

如果 `dpkg --print-architecture` 是 `arm64`，Docker 官方仓库同样支持，后面命令里的 `$(dpkg --print-architecture)` 会自动写入正确架构。

若根分区只剩几百 MB，先清理日志或扩容，安装镜像和拉取 hello-world 都会失败。

```bash
dpkg -l | grep -E 'docker|containerd|runc' || true
which docker || true
```

`dpkg -l` 列出已安装的 Debian 包，`which docker` 查 PATH 里有没有旧 docker 命令。

两条都不修改系统。

看到 `docker.io`、`docker-compose`、`docker-doc`、`podman-docker`、`containerd`、`runc` 等名字时先记下来，下一步决定是否需要卸载。

## 卸载可能冲突的旧包

Ubuntu 自带的 `docker.io`、旧版 `docker-compose` v1、Podman 的 Docker 兼容层等，和 Docker 官方仓库提供的 `docker-ce` 可能争夺同一个命令或 daemon。

安装前建议移除这些冲突包，但卸载前要确认没有正在运行的业务容器依赖它们。

```bash
for pkg in docker.io docker-doc docker-compose docker-compose-v2 podman-docker containerd runc; do
  sudo apt-get remove "$pkg"
done
```

这条循环会逐个尝试卸载七个包。

没有安装的包会提示 `Package ... is not installed, so not removed`，这不算失败。

若看到某个包含有被依赖的容器数据，先停止并询问或恢复，再继续。

卸载 Debian 包通常不会删除 `/var/lib/docker` 里的镜像、容器和卷，但为了稳妥，生产机在执行前先按本书第 122 章做数据备份。

执行后复查：

```bash
command -v docker || true
systemctl status docker --no-pager || true
```

如果命令已经消失、服务状态显示 `could not be found`，说明旧入口清理干净。

失败边界是不要在同一台机器上混装多个 Docker 发行版；命令看起来能跑，实际可能连到不同的 socket 或旧版本 daemon，后面排查会非常混乱。

## 配置 Docker 官方 apt 仓库

### 安装证书和下载工具

apt 通过 HTTPS 访问 Docker 仓库时需要 CA 证书，用 `curl` 下载 GPG 公钥。

先把软件索引刷新，再安装这两个基础包。

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl
```

`apt-get update` 刷新 Ubuntu 官方仓库索引，`-y` 让安装不交互确认。

重点看最后是否出现 `Unable to locate package` 或网络错误。

如果 `apt-get update` 因第三方源报错，先修那个源，不要带着错误继续安装。

### 创建 keyring 目录和下载 GPG 公钥

现代 apt 用 `/etc/apt/keyrings/` 目录和 `signed-by=` 指定公钥，不再使用已废弃的 `apt-key add`。

下面三步创建目录、下载公钥、设置可读权限。

```bash
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
ls -l /etc/apt/keyrings/docker.asc
```

| 命令片段 | 作用 | 参数解释 |
| --- | --- | --- |
| `install -m 0755 -d` | 创建目录并设权限 | `-m` 指定模式，`-d` 表示目录 |
| `curl -fsSL` | 下载公钥文件 | `-f` 失败返回错误，`-s` 安静，`-S` 显示错误，`-L` 跟随重定向 |
| `-o 路径` | 指定输出文件 | 覆盖前确认路径正确 |
| `chmod a+r` | 所有用户可读 | 公钥不是秘密，但必须 apt 可读 |

执行后 `ls -l` 看到 `docker.asc` 非空且权限可读。

失败时先测 `curl -I https://download.docker.com/linux/ubuntu/gpg`。

如果返回 403 或超时，检查代理、DNS 和企业网络策略；如果文件为空，不要继续写 apt 源。

### 写入 apt 源文件

Docker 官方 Ubuntu 仓库需要两个变量。

`dpkg --print-architecture` 给出 `amd64` 或 `arm64`；`/etc/os-release` 的 `UBUNTU_CODENAME` 给出 Ubuntu 24.04 的代号 `noble`。

用命令生成源行，避免手写错架构或代号。

```bash
echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
cat /etc/apt/sources.list.d/docker.list
```

执行后 `cat` 应显示类似下面这一行：

```text
deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu noble stable
```

如果你看到 `noble` 被替换成别的代号，说明 `/etc/os-release` 不是 Ubuntu 24.04。

`tee` 需要 `sudo`，`> /dev/null` 只是避免同时打印到屏幕并写入文件。

失败边界：不要把公钥路径写错，不要用 `[trusted=yes]` 绕过签名验证。

### 刷新索引并核对候选版本

```bash
sudo apt-get update
apt-cache policy docker-ce
```

`apt-get update` 应该能在 Docker 仓库行显示 `Hit` 或 `Get`，没有 GPG 错误。

`apt-cache policy docker-ce` 会列出 `Installed`、`Candidate` 和来源。

Candidate 应是 `5:29.x` 这一类版本，来源指向 `https://download.docker.com/linux/ubuntu noble/stable`。

如果 Candidate 为空，检查上面的 `docker.list` 是否写进了正确文件、架构是否匹配、apt 更新是否被网络阻断。

## 安装 Docker Engine、Buildx 和 Compose 插件

Docker Engine 由几个软件包组成：

| 包名 | 作用 | 为什么需要 |
| --- | --- | --- |
| `docker-ce` | Docker Engine 的 daemon 和运行组件 | 运行容器的核心 |
| `docker-ce-cli` | `docker` 命令行客户端 | 你敲的命令 |
| `containerd.io` | 容器运行时 | daemon 的底层依赖 |
| `docker-buildx-plugin` | BuildKit 构建插件 | 第 111、112 章构建镜像 |
| `docker-compose-plugin` | Compose v2 | 第 113、114 章多容器编排 |

执行安装：

```bash
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

apt 会下载并解包，安装完成后自动启动 `docker.service`。
终端可能刷很多解包行，最后看到设置新包和完成即可。

如果提示依赖冲突，先回到上一节检查旧包是否卸载；如果卡在 `Configuring`，看是否磁盘满或服务启动超时。

不要用 `--force-yes` 或忽略依赖的选项强行安装。

确认安装版本：

```bash
dpkg -l | grep -E 'docker-ce|containerd.io|docker-buildx|docker-compose'
```

重点看 `ii` 状态，表示包已安装。

具体小版本会随仓库更新，本文基线是 Docker Engine 29.x 和 Compose v2.x。

## 验证 Docker 服务和第一个容器

### 查看 daemon 状态

```bash
sudo systemctl status docker --no-pager
sudo systemctl is-enabled docker
sudo journalctl -u docker -n 30 --no-pager
```

`systemctl status` 应显示 `Active: active (running)`；`is-enabled` 通常输出 `enabled`，表示开机自启。

`journalctl` 显示最近 30 行 daemon 日志，用于排查启动失败。

若状态是 `failed`，先看日志里有没有 `failed to start daemon`、配置 JSON 错误或端口冲突，再修配置。

### 查看客户端和服务端版本

```bash
sudo docker version
sudo docker info | head -40
```

`docker version` 会显示 Client 和 Server 两段，Server Version 应是 29.x。

`docker info` 能看到 Server Version、Storage Driver、Cgroup Driver、Operating System、Kernel Version、Total Memory 等。

只有在 Server 段出现时，才说明 CLI 真正连上了 daemon。

若提示 `Cannot connect to the Docker daemon`，先查 `systemctl status docker`，不要急着重装。

### 运行 hello-world

```bash
sudo docker run --rm hello-world
```

执行后应看到拉取镜像和 `Hello from Docker!` 输出，带 `--rm` 会在退出后自动删除容器记录。

第一次拉取失败多半是 Registry 网络问题；读取 `/etc/docker/daemon.json` 是否配置了不可用的镜像加速器，必要时暂时移走配置再重启 daemon。

不要随意把第三方脚本管道给 `sh` 解决网络问题。

### 验证 Compose v2 是插件

```bash
sudo docker compose version
docker compose version --short || true
```

`docker compose version` 应输出 `Docker Compose version v2.x`。

这里命令是 `docker compose`，中间有空格，表示 Compose 作为 Docker CLI 插件运行；旧教程里的 `docker-compose` 是独立 Python 程序 v1，不应再作为新项目基线。

如果提示 `docker: 'compose' is not a docker command`，说明 `docker-compose-plugin` 没有安装成功，回到上一节检查包名和 apt 输出。

## 普通用户执行 docker 的方式

### 先用 `sudo` 验证

刚安装完成时，普通用户可能没有访问 `/var/run/docker.sock` 的权限。

此时敲 `docker ps` 会报 `permission denied while trying to connect to the Docker daemon socket`。

先用 `sudo docker ps` 确认安装本身正常，再决定权限方案。

```bash
docker ps
sudo docker ps
```

这不是 Docker 安装失败，而是服务端 socket 默认只允许 root 或 docker 组访问。

生产机上是否把运维用户加入 docker 组，要看主机是否允许多个管理员、是否使用了 rootless Docker 或专门跳板。

### 把用户加入 docker 组

```bash
getent group docker
sudo usermod -aG docker "$USER"
newgrp docker
id -Gn
docker run --rm hello-world
```

| 命令 | 作用 | 注意 |
| --- | --- | --- |
| `getent group docker` | 查看组是否存在 | 显示成员列表 |
| `usermod -aG docker "$USER"` | 把当前用户追加到 docker 组 | `-a` 不能省，否则会清空其他附加组 |
| `newgrp docker` | 当前 shell 切到新组上下文 | 或者退出 SSH 重新登录 |
| `id -Gn` | 确认新组已生效 | 应看到 `docker` |

`usermod` 成功不会输出内容，但当前已登录终端不会立刻刷新组身份，所以需要 `newgrp` 或重新登录。

安全边界必须写清：加入 docker 组相当于拿到接近 root 的权限，因为可以启动挂载宿主机根目录的特权容器。

多人共用服务器时，不要让无关账号加入 docker 组；生产环境优先最小权限和审计。

## 镜像加速和 daemon 配置的边界

国内访问 Docker Hub 慢时可以配置镜像加速。

官方机制是编辑 `/etc/docker/daemon.json`，在 `registry-mirrors` 里列出可信的镜像站，然后重启 Docker。

镜像站是否可用、是否同步最新镜像会随时间变化，因此本章不写死某个第三方地址。

```bash
sudo mkdir -p /etc/docker
sudoedit /etc/docker/daemon.json
```

文件示例，只在你确认镜像站可信时填入：

```json
{
  "registry-mirrors": [
    "https://<trusted-mirror.example>"
  ]
}
```

修改后先确认 JSON 合法，再重启：

```bash
python3 -m json.tool /etc/docker/daemon.json
sudo systemctl restart docker
sudo systemctl status docker --no-pager
docker info | grep -A3 'Registry Mirrors'
```

`python3 -m json.tool` 只验证语法，不验证镜像站内容。

`daemon.json` 写错会导致 daemon 起不来，此时用 `journalctl -u docker` 看错误，删掉错误行或恢复备份后重启。

失败边界：不要同时写 `registry-mirrors` 和 Docker Desktop 的配置；不要从不信任的镜像站拉取生产镜像，镜像内容可能被替换。

## 升级、固定版本和卸载

### 查看可安装版本

```bash
apt-cache madison docker-ce
apt-cache policy docker-compose-plugin
```

`apt-cache madison` 列出仓库里可安装的 docker-ce 版本，左侧是版本字符串，右侧是来源。

`policy` 显示 Compose 插件的已安装和候选版本。

升级前先阅读 Docker release notes，确认是否有不兼容变化。

### 常规升级

```bash
sudo apt-get update
sudo apt-get install --only-upgrade docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

`--only-upgrade` 只升级已安装的包，不会额外安装新包。

升级完重新执行 `docker version` 和 `docker compose version`。

生产升级要安排在维护窗口，并提前备份卷数据；容器运行时升级不一定会停掉所有业务，但 daemon 重启会影响正在运行的容器。

### 卸载软件包和清理数据

```bash
sudo apt-get purge docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin docker-ce-rootless-extras
```

这条命令只卸载软件包，不会自动删除镜像、容器、卷和 `/var/lib/docker`。

真正清理数据需要手工删除 `/var/lib/docker` 和 `/var/lib/containerd`。

删除前必须确认所有 PostgreSQL 数据卷、上传文件和备份已经保全，并停止所有依赖容器。

生产机上不要为了“重装试试”执行数据目录删除。

```bash
sudo rm -rf /var/lib/docker
sudo rm -rf /var/lib/containerd
sudo rm /etc/apt/sources.list.d/docker.list
sudo rm /etc/apt/keyrings/docker.asc
```

上面是卸载清理命令，会永久删除本地镜像、容器和卷数据，只在确认要彻底移除 Docker 的练习机上执行。

只要还要保留会议室项目的数据，就不要运行这两条 `rm -rf`。

## 完整示例：从新机器到验证通过

把前面关键步骤串起来，一台新的 Ubuntu 24.04 练习主机可以按下面顺序走。

执行前确认这是练习机，且没有旧 Docker 业务容器。

```bash
cat /etc/os-release
sudo apt-get update
sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
apt-cache policy docker-ce
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl is-active docker
sudo docker version
sudo docker run --rm hello-world
sudo docker compose version
```

执行过程中每一步都能停下来检查：仓库写对没有、Candidate 是否来自 Docker 官方源、daemon 是否 active、hello-world 是否退出码 0、Compose 是否显示 v2。

如果某一步失败，先回到对应小节修原因，不要继续执行后面的命令。

`apt-get install -y` 只在你看清包列表后使用，生产机建议去掉 `-y` 逐项确认。

## 常见失败先查哪里

### Docker Desktop 装在哪台机器上

Docker Desktop 是 Windows 和 macOS 上带图形界面的桌面发行版，内部会启动一台 Linux 虚拟机来运行容器；而本书服务器主线是在 Ubuntu 24.04 上直接安装 Docker Engine。

两者都能执行 `docker run`，但网络、文件挂载、内存和端口行为有差异，不要把 macOS 上的路径 `~/Desktop` 原样写进服务器 Compose 或 Dockerfile。

```bash
docker version --format '{{json .Server}}' | head -c 500
docker context ls
```

`docker context ls` 显示当前 CLI 指向哪个 daemon，默认是 `default`。

在桌面环境里可能还有 `desktop-linux` 等上下文；连哪台就操作哪台的镜像和容器。

执行 `docker context use default` 前先确认你要连的是哪个环境，不要误把生产上下文当成本地练习机。

### 安装完成后的最小验证清单

```bash
systemctl is-active docker
sudo docker version --format '{{.Server.Version}}'
sudo docker compose version
sudo docker run --rm hello-world
```

这四条应依次通过：服务 active、Server 版本为 29.x、Compose 显示 v2.x、hello-world 输出欢迎信息。

只要有一条失败，先修这一条，不要继续写 Compose。
会议室项目的服务器上，部署脚本也会先检查这几项，再开始拉镜像。

### `NO_PUBKEY` 或 GPG 签名错误

先确认 `/etc/apt/keyrings/docker.asc` 存在且非空，再检查 `/etc/apt/sources.list.d/docker.list` 里的 `signed-by=` 路径是否完全一致。

不要用 `apt-key add` 或关闭签名验证绕过问题。

### `The repository ... does not have a Release file`

多半是 Ubuntu 代号写错，或者把其他发行版仓库地址写进了 `docker.list`。

重新检查 `$VERSION_CODENAME` 是否为 `noble`，以及 URL 是否包含 `/linux/ubuntu`。

用 `cat /etc/apt/sources.list.d/docker.list` 对照官方命令输出。

### `Cannot connect to the Docker daemon`

```bash
systemctl status docker --no-pager
journalctl -u docker -n 80 --no-pager
```

先看 daemon 是否启动，再看 `daemon.json` 语法、端口冲突和权限。

修完以后 `sudo systemctl restart docker`，再用 `docker version` 确认 Server 段出现。

不要把普通用户权限问题误判为 daemon 挂掉。

### `permission denied while trying to connect to the Docker daemon socket`

先 `sudo docker ps` 验证 daemon，再决定是否把用户加入 docker 组。

加入组后要重新登录或 `newgrp docker`；执行 `id -Gn` 确认组列表真的包含 `docker`。

## 和会议室预订项目的关系

第 62 章完成后，宿主机具备运行后续所有容器的基础。

第 63 章从 Docker Hub 拉取 Redis、Nginx 镜像；第 64 章完整练习容器命令；第 65、66 章管理端口、卷和网络。

第 113、114 章用 Compose 把 NestJS API、PostgreSQL 17、Redis 8 和 Nginx 编排在一起。

Compose v2 是 `docker compose` 插件，不需要额外安装旧版 `docker-compose`。

生产服务器上安装完成后，记住三件事：普通用户不要全部加入 docker 组；`/etc/docker/daemon.json` 只放可信配置；删除 `/var/lib/docker` 之前先确认数据库卷和上传文件已备份。

## 本章小结

- 在 Ubuntu 24.04 安装 Docker Engine 29，先确认系统版本和架构。
- 卸载冲突包，准备 `ca-certificates` 和 `curl`。
- 把 Docker 官方 GPG 公钥放到 `/etc/apt/keyrings/docker.asc`。
- 用 `signed-by=` 写入 `/etc/apt/sources.list.d/docker.list`。
- 刷新 apt 后安装 `docker-ce`、`docker-ce-cli`、`containerd.io`、`docker-buildx-plugin` 和 `docker-compose-plugin`。
- 用 `systemctl status docker`、`docker version`、`docker run --rm hello-world` 和 `docker compose version` 验证。
- 加入 docker 组接近 root 权限；卸载时区分删包和删数据目录。

## 参考链接

- [菜鸟教程：Ubuntu Docker 安装](https://www.runoob.com/docker/ubuntu-docker-install.html)
- [菜鸟教程：Docker 镜像加速](https://www.runoob.com/docker/docker-mirror-acceleration.html)
- [菜鸟教程：Docker Desktop](https://www.runoob.com/docker/docker-desktop.html)
- [Docker Docs：Install Docker Engine on Ubuntu](https://docs.docker.com/engine/install/ubuntu/)
- [Docker Docs：Linux post-installation steps](https://docs.docker.com/engine/install/linux-postinstall/)
- [Docker Docs：Install Docker Compose](https://docs.docker.com/compose/install/linux/)
- [Docker Docs：Daemon configuration](https://docs.docker.com/engine/daemon/)
- [Docker Docs：Uninstall Docker Engine](https://docs.docker.com/engine/install/ubuntu/#uninstall-docker-engine)
- [Ubuntu Server documentation：Package management](https://documentation.ubuntu.com/server/how-to/software/package-management/)

---

← [第 61 章 Docker 是什么、为什么需要](61-Docker是什么与为什么需要.md) · [返回教程目录](../README.md) · [第 63 章 Docker 镜像和仓库](63-Docker镜像与仓库.md) →
