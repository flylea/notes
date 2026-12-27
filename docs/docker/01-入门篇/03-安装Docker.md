# 第三章 安装 Docker

本章介绍如何在 Linux、macOS 和 Windows 10/11 上安装 Docker。各平台的完整说明见 Docker 官方[安装指南](https://docs.docker.com/get-started/get-docker/)。

Docker Engine 有 `stable` 和 `test` 两个更新频道。`test` 频道包含预发布版本，`test.docker.com` 脚本默认使用该频道，只应在测试环境中使用。

## 安装方式选择指南

### 生产环境 vs 开发环境

**生产服务器**从 Docker 官方 APT 或 RPM 仓库安装，便于固定版本，并通过包管理器获取安全更新。升级前先在测试环境验证。Docker Engine 由 Moby 项目维护者和社区支持，Docker 公司[不为它提供技术支持](https://docs.docker.com/engine/install/#support)。

**开发环境**按操作系统选择：

* Linux 同样优先使用官方仓库，一次性测试环境可以使用 `get.docker.com` 脚本；
* macOS 和 Windows 使用 Docker Desktop，规模较大的企业和政府机构需要付费订阅。

### 国内用户的网络优化建议

安装软件包和拉取镜像使用不同的服务器，需要分别配置：

* **安装软件包**：访问 `download.docker.com` 较慢时，可以改用[清华大学](https://mirrors.tuna.tsinghua.edu.cn/help/docker-ce/)、腾讯云（`https://mirrors.cloud.tencent.com/docker-ce`）等软件源镜像，把后文命令中的 `https://download.docker.com` 换成镜像地址。使用 RPM 仓库时，还要替换 `/etc/yum.repos.d/docker-ce.repo` 中的地址。各镜像覆盖的发行版和同步进度不同，安装前先确认其中有所需版本。
* **拉取镜像**：安装完成后，按 [3.9 镜像加速器](#s-3-9)配置。

## 详细安装指南

* [Ubuntu](#s-3-1)
* [Debian](#s-3-2)
* [Fedora](#s-3-3)
* [CentOS](#s-3-4)（含 Rocky Linux、AlmaLinux）
* [Raspberry Pi](#s-3-5)
* [Linux 离线安装](#s-3-6)
* [macOS](#s-3-7)
* [Windows 10/11](#s-3-8)
* [镜像加速器](#s-3-9)
* [开启实验特性](#s-3-10)

<a id="s-3-1"></a>

## 3.1 Ubuntu

本节介绍在 Ubuntu 上安装 Docker Engine。脚本安装（3.1.3）、用户组（3.1.5）和安装验证（3.1.6）同样适用于其他 Linux 发行版，后面几节不再重复。

### 为什么推荐 APT 源安装而不是脚本？

官方脚本（`get.docker.com`）安装的也是 Docker APT 仓库中的软件包，区别在于能否控制安装过程：

* 脚本默认安装最新稳定版，用它反复部署可能带来意外的大版本升级；
* 脚本直接安装依赖和推荐软件包，不请求确认，多数安装参数无法调整；
* 脚本不适合升级已有的 Docker，后续升级仍要使用包管理器。

因此，生产环境应自行配置 APT 仓库，并固定经过验证的版本。

> 警告：Ubuntu 仓库自带的 `docker.io` 等软件包不由 Docker 官方维护，并且与本节安装的软件包冲突。请先配置 Docker APT 源，再执行安装命令。

### 3.1.1 准备工作

#### 系统要求

根据 [Docker 官方安装指南](https://docs.docker.com/engine/install/ubuntu/)，以下 64 位 [Ubuntu](https://ubuntu.com/server) 版本受支持：

* Ubuntu 26.10（Stonking Stingray）
* Ubuntu 26.04 LTS（Resolute Raccoon）
* Ubuntu 24.04 LTS（Noble Numbat）
* Ubuntu 22.04 LTS（Jammy Jellyfish）

Docker 为这些版本提供 amd64、arm64、armhf 和 ppc64el 软件包，LTS 版本另有 s390x。非 LTS 版本只维护 9 个月，生产环境应选择提供 5 年标准支持的 LTS 版本。

> **警告**：Ubuntu 20.04 LTS 已不在 Docker 的支持列表中，应升级到 24.04 LTS 或 26.04 LTS。Ubuntu Pro 的扩展安全维护（ESM）不改变 Docker 的支持范围。

主机使用 `ufw` 或 `firewalld` 时，容器发布的端口会绕过防火墙规则，安装前请阅读 [3.4.3 防火墙注意事项](#s-3-4)。

#### 卸载旧版本

卸载可能冲突的非官方软件包：

```bash
$ sudo apt remove $(dpkg --get-selections docker.io docker-compose docker-compose-v2 docker-doc docker-buildx podman-docker containerd runc | cut -f1)
```

卸载不会删除 `/var/lib/docker/` 中的镜像、容器、卷和网络。

### 3.1.2 使用 APT 安装

安装基础依赖，并添加 Docker 的仓库签名密钥：

```bash
$ sudo apt update
$ sudo apt install ca-certificates curl
$ sudo install -m 0755 -d /etc/apt/keyrings
$ sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
$ sudo chmod a+r /etc/apt/keyrings/docker.asc
```

添加 Docker 仓库：

```bash
$ sudo tee /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
```

使用软件源镜像时，替换 `URIs` 中的域名部分。需要测试频道时，将 `Components: stable` 改为 `Components: test`。

更新 APT 缓存，安装 Docker Engine 及常用 CLI 插件：

```bash
$ sudo apt update
$ sudo apt install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

如需固定版本，先列出可用版本，再指定版本安装，并阻止自动升级：

```bash
$ apt list --all-versions docker-ce
$ VERSION_STRING=5:29.10.2-1~ubuntu.24.04~noble
$ sudo apt install docker-ce=$VERSION_STRING docker-ce-cli=$VERSION_STRING containerd.io docker-buildx-plugin docker-compose-plugin
$ sudo apt-mark hold docker-ce docker-ce-cli
```

### 3.1.3 使用脚本自动安装

开发和测试环境可以使用官方脚本。先下载脚本并检查内容，再用 `--dry-run` 查看它将执行的命令：

```bash
$ curl -fsSL https://get.docker.com -o get-docker.sh
$ sudo sh ./get-docker.sh --dry-run
```

确认无误后安装稳定版：

```bash
$ sudo sh ./get-docker.sh
```

加上 `--channel test` 可以安装测试频道的版本，加上 `--mirror Aliyun` 可以从阿里云镜像下载，但该镜像没有 Rocky Linux 和 Fedora 45 的软件包。以后升级时使用包管理器，不要重复运行脚本。

### 3.1.4 启动 Docker

在 Ubuntu 上，安装完成后 Docker 服务会自动启动，并随系统启动。如果服务没有运行，执行：

```bash
$ sudo systemctl enable --now docker
```

### 3.1.5 建立 docker 用户组

`docker` 命令默认通过 [Unix socket](https://en.wikipedia.org/wiki/Unix_domain_socket) 与守护进程通信，只有 `root` 用户和 `docker` 组的成员可以访问该 socket。把用户加入 `docker` 组后，执行 `docker` 命令时不必再加 `sudo`。

> ⚠️ **安全警告：`docker` 用户组等同于 `root` 权限**
>
> 组内用户可以取得主机的 root 权限，例如在容器中挂载主机根目录。多用户共享的服务器不要把普通用户加入该组，可以改用 [18.3.3 介绍的 Rootless 模式](../04-实战篇/18-安全.md#s-18-3)，以非 root 用户运行守护进程和容器。

官方软件包在安装时已经创建 `docker` 组，只需加入当前用户：

```bash
$ sudo usermod -aG docker $USER
```

注销并重新登录后生效。

### 3.1.6 测试 Docker 是否安装正确

```bash
$ docker run --rm hello-world
Unable to find image 'hello-world:latest' locally
...
Hello from Docker!
This message shows that your installation appears to be working correctly.
...
```

看到 `Hello from Docker!`，说明客户端、守护进程、镜像拉取和容器启动均正常。

### 3.1.7 镜像加速

从 Docker Hub 拉取镜像较慢时，可以配置[镜像加速器](#s-3-9)。

<a id="s-3-2"></a>

## 3.2 Debian

本节介绍在 Debian 上安装 Docker Engine，步骤与 Ubuntu 基本相同，仓库地址和版本代号不同。

### APT 源安装的必要性

生产环境使用 Docker 官方 APT 仓库，理由见 [3.1 Ubuntu](#s-3-1)。

> 警告：Debian 仓库自带的 `docker.io` 等软件包不由 Docker 官方维护，并且与本节安装的软件包冲突。请先配置 Docker APT 源，再执行安装命令。

### 3.2.1 准备工作

#### 系统要求

根据 [Docker 官方安装指南](https://docs.docker.com/engine/install/debian/)，以下 [Debian](https://www.debian.org/intro/about) 版本受支持：

* Debian 13 Trixie（stable）
* Debian 12 Bookworm（oldstable，完整支持已于 2026 年 7 月 11 日结束，LTS 至 2028 年 6 月 30 日）

Docker 提供 amd64、arm64、armhf（ARMv7）和 ppc64el 软件包。新部署建议使用 Debian 13。

> **注意**：Debian 11 Bullseye 的长期支持已于 2026 年 8 月 31 日结束，Docker 也不再支持该版本。

主机使用 `ufw` 或 `firewalld` 时，安装前请阅读 [3.4.3 防火墙注意事项](#s-3-4)。

#### 卸载旧版本

卸载可能冲突的非官方软件包：

```bash
$ sudo apt remove $(dpkg --get-selections docker.io docker-compose docker-doc docker-buildx podman-docker containerd runc | cut -f1)
```

### 3.2.2 使用 APT 安装

安装基础依赖，并添加 Docker 的仓库签名密钥：

```bash
$ sudo apt update
$ sudo apt install ca-certificates curl
$ sudo install -m 0755 -d /etc/apt/keyrings
$ sudo curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
$ sudo chmod a+r /etc/apt/keyrings/docker.asc
```

添加 Docker 仓库：

```bash
$ sudo tee /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/debian
Suites: $(. /etc/os-release && echo "$VERSION_CODENAME")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
```

> Debian testing 和 [Kali Linux](https://www.kali.org/docs/policy/kali-linux-relationship-with-debian/) 等衍生发行版的代号与 Docker 仓库中的目录不对应，需要把 `Suites` 改为相应的 Debian 稳定版代号，例如 `trixie`。

使用软件源镜像时，替换 `URIs` 中的域名部分。需要测试频道时，将 `Components: stable` 改为 `Components: test`。

更新 APT 缓存，安装 Docker Engine 及常用 CLI 插件：

```bash
$ sudo apt update
$ sudo apt install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

固定版本的方法与 [3.1.2](#s-3-1) 相同，版本号以 `apt list --all-versions docker-ce` 的输出为准。

### 3.2.3 使用脚本自动安装

开发和测试环境也可以使用官方脚本，用法见 [3.1.3](#s-3-1)。

### 3.2.4 启动 Docker

安装完成后 Docker 服务会自动启动，并随系统启动。如果服务没有运行，执行：

```bash
$ sudo systemctl enable --now docker
```

### 3.2.5 建立 docker 用户组

如需免 `sudo` 执行 `docker` 命令，把当前用户加入 `docker` 组，然后重新登录：

```bash
$ sudo usermod -aG docker $USER
```

> ⚠️ `docker` 组的权限等同于 `root`，加入前请阅读 [3.1.5](#s-3-1) 的安全警告。

### 3.2.6 测试 Docker 是否安装正确

```bash
$ docker run --rm hello-world
```

输出 `Hello from Docker!` 表示安装成功。

### 3.2.7 镜像加速

从 Docker Hub 拉取镜像较慢时，可以配置[镜像加速器](#s-3-9)。

<a id="s-3-3"></a>

## 3.3 Fedora

本节介绍在 Fedora 上安装 Docker Engine。

### YUM/DNF 源安装的策略建议

Fedora 仓库提供由 Fedora 维护的 `moby-engine`，发布时间通常略晚于 Docker 官方软件包，并与 `docker-ce` 冲突，两者只能选择其一。本节使用 Docker 官方仓库。

### 3.3.1 准备工作

#### 系统要求

Docker 支持 Fedora 45 和 Fedora 44，提供 x86\_64、aarch64 和 ppc64le 软件包。[官方安装指南](https://docs.docker.com/engine/install/fedora/)还列有 Fedora 43，但该版本已于 2026 年 12 月 2 日停止维护，不应再用于新部署。

#### 卸载旧版本

卸载可能冲突的旧版本和发行版软件包：

```bash
$ sudo dnf remove docker \
                  docker-client \
                  docker-client-latest \
                  docker-common \
                  docker-latest \
                  docker-latest-logrotate \
                  docker-logrotate \
                  docker-selinux \
                  docker-engine-selinux \
                  docker-engine
```

如果安装过 `moby-engine`，也要一并卸载。

### 3.3.2 使用 dnf 安装

添加 Docker 仓库：

```bash
$ sudo dnf config-manager addrepo --from-repofile https://download.docker.com/linux/fedora/docker-ce.repo
```

需要测试频道时，启用 `docker-ce-test`；改为 `enabled=0` 则停用：

```bash
$ sudo dnf config-manager setopt docker-ce-test.enabled=1
```

#### 安装 Docker

安装 Docker Engine 及常用 CLI 插件：

```bash
$ sudo dnf install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

提示导入 GPG 公钥时，确认指纹为 `060A 61C5 1B55 8A7F 742B 77AA C52F EB6B 621E 9F35`。

如需安装指定版本，先列出可用版本，再把第二列冒号之后的部分（例如 `29.10.2-1.fc45`）填入 `<VERSION_STRING>`：

```bash
$ dnf list docker-ce --showduplicates | sort -r
docker-ce.x86_64    3:29.10.2-1.fc45    docker-ce-stable
...

$ sudo dnf install docker-ce-<VERSION_STRING> docker-ce-cli-<VERSION_STRING> containerd.io docker-buildx-plugin docker-compose-plugin
```

### 3.3.3 使用脚本自动安装

开发和测试环境也可以使用官方脚本，用法见 [3.1.3](#s-3-1)。

### 3.3.4 启动 Docker

通过 DNF 安装后，Docker 服务不会自动启动。启动服务并设为随系统启动：

```bash
$ sudo systemctl enable --now docker
```

如果启动失败，并且 `journalctl -u docker` 中有 `failed to find iptables`，执行以下命令后重新启动：

```bash
$ sudo alternatives --set iptables /usr/bin/iptables-nft
$ sudo systemctl restart docker
```

### 3.3.5 建立 docker 用户组

如需免 `sudo` 执行 `docker` 命令，把当前用户加入 `docker` 组，然后重新登录：

```bash
$ sudo usermod -aG docker $USER
```

> ⚠️ `docker` 组的权限等同于 `root`，加入前请阅读 [3.1.5](#s-3-1) 的安全警告。

### 3.3.6 测试 Docker 是否安装正确

```bash
$ docker run --rm hello-world
```

输出 `Hello from Docker!` 表示安装成功。

### 3.3.7 镜像加速

从 Docker Hub 拉取镜像较慢时，可以配置[镜像加速器](#s-3-9)。

<a id="s-3-4"></a>

## 3.4 CentOS

本节以 CentOS Stream 为例介绍安装步骤，并说明 Rocky Linux 和 AlmaLinux 的不同之处。

### 3.4.1 准备工作

#### 系统要求

Docker 为以下发行版分别提供安装指南和 RPM 仓库：

| 发行版                                                               | 支持的主版本 | 仓库文件                                                      |
| ----------------------------------------------------------------- | ------ | --------------------------------------------------------- |
| [CentOS Stream](https://docs.docker.com/engine/install/centos/)   | 9、10   | `https://download.docker.com/linux/centos/docker-ce.repo` |
| [Rocky Linux](https://docs.docker.com/engine/install/rockylinux/) | 8、9、10 | `https://download.docker.com/linux/rocky/docker-ce.repo`  |
| [AlmaLinux](https://docs.docker.com/engine/install/almalinux/)    | 8、9、10 | `https://download.docker.com/linux/alma/docker-ce.repo`   |

CentOS Stream 需要启用 `centos-extras` 仓库，该仓库默认启用。

> **警告**：CentOS Linux 8 和 7 已分别于 2021 年 12 月 31 日和 2024 年 6 月 30 日停止维护，仍在使用的服务器应迁移到受支持的发行版。CentOS Stream 9 将于 [2027 年 5 月 31 日](https://www.centos.org/cl-vs-cs/)停止维护，需要更长维护期时可以选择 Rocky Linux 或 AlmaLinux。

#### 卸载旧版本

首次安装 Docker 官方软件包前，卸载可能冲突的发行版软件包：

```bash
$ sudo dnf remove docker \
                  docker-client \
                  docker-client-latest \
                  docker-common \
                  docker-latest \
                  docker-latest-logrotate \
                  docker-logrotate \
                  docker-engine
```

在 Rocky Linux 和 AlmaLinux 上，还要卸载 `podman` 和 `runc`。执行前确认没有业务依赖 Podman。

### 3.4.2 使用 dnf 安装

安装 `dnf-plugins-core`，并添加 Docker 仓库。Rocky Linux 和 AlmaLinux 用户请换成上表中对应的仓库文件：

```bash
$ sudo dnf -y install dnf-plugins-core
$ sudo dnf config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo
```

需要测试频道时执行：

```bash
$ sudo dnf config-manager --set-enabled docker-ce-test
```

#### 安装 Docker

安装 Docker Engine 及常用 CLI 插件：

```bash
$ sudo dnf install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

提示导入 GPG 公钥时，确认指纹为 `060A 61C5 1B55 8A7F 742B 77AA C52F EB6B 621E 9F35`。安装指定版本的方法见 [3.3.2](#s-3-3)。

### 3.4.3 防火墙注意事项

使用 `ufw` 或 `firewalld` 管理防火墙时，容器发布的端口会[绕过这些工具设置的规则](https://docs.docker.com/engine/network/packet-filtering-firewalls/)。仅供本机访问的端口应绑定到回环地址，例如 `-p 127.0.0.1:8080:80`。

需要限制外部访问时，添加规则的位置取决于 Docker 使用的防火墙后端：

* iptables（默认）：把规则写入 `DOCKER-USER` 链，Docker 会先处理其中的规则；
* nftables（Engine 29.0 引入的[实验性后端](https://docs.docker.com/engine/network/firewall-nftables/)）：没有 `DOCKER-USER` 链，规则应写入单独的表，不要修改 Docker 创建的表。

修改防火墙规则后，从另一台主机访问测试容器的端口，确认规则已经生效。

### 3.4.4 使用脚本自动安装

开发和测试环境也可以使用官方脚本，用法见 [3.1.3](#s-3-1)。

### 3.4.5 启动 Docker

通过 DNF 安装后，Docker 服务不会自动启动。启动服务并设为随系统启动：

```bash
$ sudo systemctl enable --now docker
```

### 3.4.6 建立 docker 用户组

如需免 `sudo` 执行 `docker` 命令，把当前用户加入 `docker` 组，然后重新登录：

```bash
$ sudo usermod -aG docker $USER
```

> ⚠️ `docker` 组的权限等同于 `root`，加入前请阅读 [3.1.5](#s-3-1) 的安全警告。

### 3.4.7 测试 Docker 是否安装正确

```bash
$ docker run --rm hello-world
```

输出 `Hello from Docker!` 表示安装成功。

### 3.4.8 镜像加速

从 Docker Hub 拉取镜像较慢时，可以配置[镜像加速器](#s-3-9)。

### 3.4.9 添加内核参数

低于 28.0 的 Docker 可能在 `docker info` 中输出以下警告：

```
WARNING: bridge-nf-call-iptables is disabled
WARNING: bridge-nf-call-ip6tables is disabled
```

Docker Engine 28.0 起[按需加载相应的内核模块](https://docs.docker.com/engine/release-notes/28/#2800)，不再输出这些警告，也无须手动设置。暂时不能升级的旧版本，可以加载 `br_netfilter` 模块并启用这两个参数：

```bash
$ echo br_netfilter | sudo tee /etc/modules-load.d/br_netfilter.conf
$ sudo modprobe br_netfilter
$ sudo tee /etc/sysctl.d/99-docker-bridge.conf <<EOF
net.bridge.bridge-nf-call-iptables = 1
net.bridge.bridge-nf-call-ip6tables = 1
EOF
$ sudo sysctl --system
```

<a id="s-3-5"></a>

## 3.5 Raspberry Pi

本节介绍在 Raspberry Pi OS 上安装 Docker Engine。

### 树莓派运行 Docker 的现实考虑

* **内存**：Raspberry Pi Zero 2 W 只有 512 MB 内存，只适合运行少量轻量容器。同时运行多个服务时，应选用内存更大的 Raspberry Pi 4 或 5。
* **存储**：拉取镜像、构建和写日志都要读写存储设备，microSD 卡容易成为瓶颈。长期运行的设备建议使用 SSD。
* **镜像架构**：镜像需要提供 `linux/arm64` 或 `linux/arm/v7` 版本，只有 `linux/amd64` 版本的镜像无法直接运行。使用第三方镜像前，可以用 `docker buildx imagetools inspect <镜像>` 查看支持的平台。

### 3.5.1 系统要求

Raspberry Pi OS 基于 Debian，当前版本对应 Debian 13 Trixie，上一版本对应 Debian 12 Bookworm。先查看系统的架构和版本代号：

```bash
$ dpkg --print-architecture
$ . /etc/os-release && echo "$VERSION_CODENAME"
```

| 系统与设备                               | 架构      | 软件包来源              |
| ----------------------------------- | ------- | ------------------ |
| 64 位 Raspberry Pi OS                | `arm64` | Docker 的 Debian 仓库 |
| 32 位 Raspberry Pi OS，处理器为 ARMv7 或更新 | `armhf` | Docker 的 Debian 仓库 |
| Raspberry Pi 1、Zero 和 Zero W（ARMv6） | `armhf` | 官方软件包不支持           |

> **重要提醒**：Docker 从 Engine 29 起[不再发布 32 位 Raspberry Pi OS 专用软件包](https://docs.docker.com/engine/install/raspberry-pi-os/)。原来的 `raspbian` 仓库停留在 28.5.2，也没有 Trixie 目录，不要再用于新安装。

### 3.5.2 使用 APT 安装

如果以前配置过 `raspbian` 仓库，先删除旧的源文件：

```bash
$ sudo rm -f /etc/apt/sources.list.d/docker.list /etc/apt/sources.list.d/docker.sources
```

然后按 [3.2.1 和 3.2.2](#s-3-2) 卸载冲突的软件包，并添加 Docker 的 Debian 仓库。其中的命令会自动填入版本代号和架构，64 位与 32 位系统通用。

#### 安装 Docker

安装前确认候选版本来自 `https://download.docker.com/linux/debian`：

```bash
$ sudo apt update
$ apt-cache policy docker-ce
$ sudo apt install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

### 3.5.3 使用脚本自动安装

开发和测试环境也可以使用官方脚本，用法见 [3.1.3](#s-3-1)。32 位 Bookworm 系统除外：脚本仍会为它配置 `raspbian` 仓库，只能安装到 28.5.2，应按 3.5.2 安装。

### 3.5.4 启动 Docker

安装完成后 Docker 服务会自动启动，并随系统启动。如果服务没有运行，执行：

```bash
$ sudo systemctl enable --now docker
```

### 3.5.5 建立 docker 用户组

如需免 `sudo` 执行 `docker` 命令，把当前用户加入 `docker` 组，然后重新登录：

```bash
$ sudo usermod -aG docker $USER
```

> ⚠️ `docker` 组的权限等同于 `root`，加入前请阅读 [3.1.5](#s-3-1) 的安全警告。

### 3.5.6 测试 Docker 是否安装正确

```bash
$ docker run --rm hello-world
```

输出 `Hello from Docker!` 表示安装成功。

### 3.5.7 镜像加速

从 Docker Hub 拉取镜像较慢时，可以配置[镜像加速器](#s-3-9)。

<a id="s-3-6"></a>

## 3.6 Linux 离线安装

服务器无法访问公网时，先在联网机器上下载安装材料，再复制到离线环境安装。本节以 RHEL 系发行版为例；Debian 和 Ubuntu 可以[手动下载 `.deb` 软件包](https://docs.docker.com/engine/install/debian/#install-from-a-package)安装。

### 3.6.1 CentOS/Rocky/AlmaLinux 离线安装 Docker

少量服务器可以直接分发 RPM 文件（3.6.1.1）；服务器较多时，搭建本地仓库更便于统一安装和升级（3.6.1.2）。

> 注意：联网机器应与离线目标机的发行版、版本和架构一致，否则下载的 RPM 和依赖可能无法安装。以下以 Rocky Linux 9 为例，其他发行版请使用 [3.4.1](#s-3-4) 列出的仓库地址。

#### 3.6.1.1 本地 RPM 文件安装：推荐

##### 查询可用的软件版本

```bash
$ sudo dnf -y install dnf-plugins-core createrepo_c gnupg2
$ repo_base=https://download.docker.com/linux/rocky
$ sudo dnf config-manager --add-repo "$repo_base/docker-ce.repo"
$ dnf list --showduplicates docker-ce docker-ce-cli
```

```
docker-ce.aarch64            3:29.10.2-1.el9                     docker-ce-stable
docker-ce-cli.aarch64        1:29.10.2-1.el9                     docker-ce-stable
```

##### 下载到指定文件夹

从列表中选定 Engine 与 CLI 共有的版本和发行号，例如 `29.10.2-1.el9`。两个 RPM 的 epoch（冒号之前的数字）不同，指定版本时只使用冒号之后的部分。`--resolve --alldeps` 会[一并下载联网机器上已安装的依赖](https://dnf-plugins-core.readthedocs.io/en/latest/download.html)，供离线目标机使用。

```bash
read -r -p '输入列表中的版本号和发行号（例如 29.10.2-1.el9）> ' version
rpm_dir=$(mktemp -d)
dnf download --resolve --alldeps --downloaddir="$rpm_dir" \
  "docker-ce-${version}" \
  "docker-ce-cli-${version}" \
  containerd.io \
  docker-buildx-plugin \
  docker-compose-plugin
```

在同一终端下载 Docker 的 RPM 签名公钥，显示完整指纹，并为这批 RPM 生成本地仓库索引：

```bash
curl -fsSL "$repo_base/gpg" -o "$rpm_dir/docker.gpg"
gpg --show-keys --fingerprint "$rpm_dir/docker.gpg"
createrepo_c "$rpm_dir"
```

对照 [Docker 官方安装指南](https://docs.docker.com/engine/install/rockylinux/)，确认主密钥指纹为 `060A 61C5 1B55 8A7F 742B 77AA C52F EB6B 621E 9F35`，然后将整个 `$rpm_dir` 目录复制到目标机，包括 `repodata/`、公钥和 RPM。

##### 在目标服务器进入文件夹后安装

进入复制好的目录，导入发行版公钥和已核对的 Docker 公钥。依赖包由发行版签名，缺少发行版公钥时签名检查会失败；下面以 Rocky Linux 9 为例，其他发行版换成 `/etc/pki/rpm-gpg/` 下对应的文件。安装时只指定下面五个 Docker 包，由 DNF 从本地仓库选择缺少的依赖。不要直接指定 `./*.rpm`，否则会同时安装目录中的全部软件包，可能与现有软件冲突。

```bash
$ sudo rpm --import /etc/pki/rpm-gpg/RPM-GPG-KEY-Rocky-9
$ sudo rpm --import ./docker.gpg
$ sudo dnf --disablerepo='*' --repofrompath="docker-offline,file://$PWD" \
    --enablerepo=docker-offline --setopt=docker-offline.gpgcheck=1 \
    install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

##### 锁定软件版本（可选）

需要锁定版本时，在上面的 `dnf download` 和 `dnf install` 命令中都加上 `python3-dnf-plugin-versionlock`，安装后执行：

```bash
$ sudo dnf --disablerepo='*' versionlock add docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
$ sudo dnf --disablerepo='*' versionlock list
```

锁定后 `dnf upgrade` 不再更新这些软件包。升级前先解锁：

```bash
$ sudo dnf --disablerepo='*' versionlock delete docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

#### 3.6.1.2 本地仓库服务器搭建安装 Docker

下图中，联网服务器 A 用 `reposync` 同步 Docker 软件包，经移动存储复制到离线服务器 B；B 作为仓库服务器，从发行版 ISO 补充系统软件包，再通过 HTTP 供 C 至 N 等客户端安装。

![使用本地仓库离线安装 Docker](../assets/images/offline-repo.svg)

##### 挂载 ISO 镜像搭建本地 File 源

Docker 依赖的系统软件包来自发行版的 DVD 版 ISO，其中 `BaseOS` 和 `AppStream` 是两个独立的仓库。在服务器 B 上停用原有网络源并挂载 ISO：

```bash
$ repo_backup="/etc/yum.repos.d/backup-$(date +%Y%m%d%H%M%S)"
$ sudo mkdir -p "$repo_backup"
$ sudo find /etc/yum.repos.d -maxdepth 1 -type f -name '*.repo' -exec mv {} "$repo_backup"/ \;

# 使用 ISO 文件时，改为 sudo mount -o loop,ro <文件名>.iso /mnt
$ sudo mount /dev/cdrom /mnt
```

添加本地源。其他发行版或版本请把 `gpgkey` 换成 `/etc/pki/rpm-gpg/` 下对应的公钥文件：

```bash
$ sudo tee /etc/yum.repos.d/local-base.repo <<EOF
[local-baseos]
name=Local BaseOS
baseurl=file:///mnt/BaseOS
enabled=1
gpgcheck=1
gpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-Rocky-9

[local-appstream]
name=Local AppStream
baseurl=file:///mnt/AppStream
enabled=1
gpgcheck=1
gpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-Rocky-9
EOF
$ sudo dnf clean all
$ sudo dnf install -y createrepo_c httpd
```

##### 根据本地文件搭建 BaseOS/AppStream 网络源

把两个仓库复制到 Apache 的网站目录，并在防火墙中放行 HTTP。目录中已有仓库索引，不需要重新生成：

```bash
$ sudo mkdir -p /var/www/html/base
$ sudo cp -R /mnt/BaseOS /mnt/AppStream /var/www/html/base/
$ sudo systemctl enable --now httpd
$ sudo firewall-cmd --permanent --add-service=http
$ sudo firewall-cmd --reload
```

##### 下载 Docker CE 仓库内容

在联网服务器 A 上同步 Docker CE 的 RPM 包，并下载签名公钥。`--newest-only` 只下载每个软件包的最新版本，需要历史版本时去掉该参数：

```bash
$ sudo dnf -y install dnf-plugins-core
$ sudo dnf config-manager --add-repo https://download.docker.com/linux/rocky/docker-ce.repo
$ mkdir -p /tmp/docker-ce
$ dnf reposync --repo=docker-ce-stable --newest-only --norepopath --download-path=/tmp/docker-ce
$ curl -fsSL https://download.docker.com/linux/rocky/gpg -o /tmp/docker-ce/docker.gpg
```

##### 创建仓库索引

将 `/tmp/docker-ce` 复制到服务器 B 的 `/var/www/html/docker-ce`，然后在 B 上生成索引，并恢复目录的 SELinux 标签，否则 Apache 可能无权读取：

```bash
$ sudo createrepo_c /var/www/html/docker-ce/
$ sudo restorecon -R /var/www/html/docker-ce
```

##### DNF 客户端设置

在各客户端上停用原有网络源，改用服务器 B。把 `x.x.x.x` 换成 B 的地址：

```bash
$ repo_backup="/etc/yum.repos.d/backup-$(date +%Y%m%d%H%M%S)"
$ sudo mkdir -p "$repo_backup"
$ sudo find /etc/yum.repos.d -maxdepth 1 -type f -name '*.repo' -exec mv {} "$repo_backup"/ \;
$ sudo tee /etc/yum.repos.d/local-files.repo <<EOF
[local-baseos]
name=Local BaseOS
baseurl=http://x.x.x.x/base/BaseOS
enabled=1
gpgcheck=1
gpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-Rocky-9

[local-appstream]
name=Local AppStream
baseurl=http://x.x.x.x/base/AppStream
enabled=1
gpgcheck=1
gpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-Rocky-9

[docker-ce-stable]
name=Docker CE Stable
baseurl=http://x.x.x.x/docker-ce
enabled=1
gpgcheck=1
gpgkey=http://x.x.x.x/docker-ce/docker.gpg
EOF
```

##### 安装 Docker

```bash
$ sudo dnf makecache
$ sudo dnf install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

提示导入 Docker 公钥时，按 3.6.1.1 给出的指纹核对。

### 3.6.2 验证离线安装

离线机器无法拉取测试镜像，需要在联网机器上按目标服务器的架构下载并导出 `hello-world`。以下以 x86\_64 为例，目标机为 aarch64 时将平台改为 `linux/arm64`。联网机器的 Docker 需支持 [`docker image save --platform`（API 1.48 起）](https://docs.docker.com/reference/cli/docker/image/save/)。

```bash
$ platform=linux/amd64
$ docker pull --platform="$platform" hello-world:latest
$ docker image save --platform="$platform" -o hello-world.tar hello-world:latest
```

将 `hello-world.tar` 复制到离线目标机，在归档文件所在目录执行：

```bash
$ sudo systemctl enable --now docker
$ sudo docker image load -i hello-world.tar
$ sudo docker run --pull=never --rm hello-world:latest
```

输出 `Hello from Docker!` 表示目标机已用本地镜像成功启动容器。

<a id="s-3-7"></a>

## 3.7 macOS

### Mac 用户的特殊考虑

Linux 容器需要 Linux 内核，因此 Docker Desktop 在 macOS 上运行一个轻量级 Linux 虚拟机，`docker` 命令实际操作的是虚拟机中的守护进程。使用时需要注意：

* 挂载的 macOS 目录要经过虚拟机文件共享，读写大量小文件时比在 Linux 上慢；
* 虚拟机会占用一部分内存，上限可以在 Docker Desktop 的设置中调整。

### 3.7.1 系统要求

[Docker Desktop for Mac](https://docs.docker.com/desktop/setup/install/mac-install/) 支持当前版本及前两个主要版本的 macOS，至少需要 4 GB 内存。Apple 发布新的主要版本后，Docker 会停止支持其中最旧的版本。

Apple Silicon 机型建议安装 Rosetta 2，少数可选的命令行工具仍依赖它：

```bash
$ softwareupdate --install-rosetta
```

### 3.7.2 安装

> \[!WARNING] **商业许可限制**：Docker Desktop 对小型企业（少于 250 名员工且年收入低于 1000 万美元）、个人使用、教育和非商业开源项目免费。其他专业用途以及政府机构使用，需要[付费订阅](https://www.docker.com/legal/docker-subscription-service-agreement)。

#### 手动下载安装

按处理器类型下载安装包：

* [Apple Silicon](https://desktop.docker.com/mac/main/arm64/Docker.dmg)
* [Intel](https://desktop.docker.com/mac/main/amd64/Docker.dmg)

双击 `Docker.dmg`，将 Docker 图标拖到 `Applications` 文件夹。

### 3.7.3 运行

从“应用程序”中打开 Docker。首次启动时需要接受订阅服务协议。默认配置不需要管理员密码；4.88.0 及更早的版本会在安装过程中询问配置方式，选择推荐设置时需要输入密码。

启动后，菜单栏右侧会出现显示 Docker 运行状态的鲸鱼图标，点击它可以打开操作菜单。

在终端检查 Docker 的版本和状态：

```bash
$ docker version
$ docker info
```

两条命令都能返回服务端信息后，运行一个 [Nginx 服务器](https://hub.docker.com/_/nginx/)：

```bash
$ docker run -d -p 80:80 --name webserver nginx:1.30-alpine
```

访问 <http://localhost>，看到 `Welcome to nginx!` 说明安装成功。

停止并删除容器：

```bash
$ docker stop webserver
$ docker rm webserver
```

### 3.7.4 替代容器运行时

除 Docker Desktop 外，macOS 上常用的工具还有 [OrbStack](https://orbstack.dev/) 和 [Colima](https://github.com/abiosoft/colima)，三者都可以使用标准的 `docker` 命令。

| 特性         | Docker Desktop | OrbStack         | Colima                           |
| ---------- | -------------- | ---------------- | -------------------------------- |
| 图形界面       | 有              | 有                | 无，仅命令行                           |
| 许可         | 大型企业和政府机构需付费   | 个人非商业用途免费，商业用途付费 | MIT 许可证                          |
| Kubernetes | 内置             | 内置               | 用 `colima start --kubernetes` 启用 |

OrbStack 可以[迁移 Docker Desktop 的数据](https://docs.orbstack.dev/install)，包括容器、卷和镜像。Colima 使用独立的虚拟机，原有镜像需要重新拉取，或用 `docker image save` 和 `docker image load` 转移；卷中的数据需要另行备份和恢复。

### 3.7.5 镜像加速

从 Docker Hub 拉取镜像较慢时，可以配置[镜像加速器](#s-3-9)。

<a id="s-3-8"></a>

## 3.8 Windows 10/11

本节介绍在 Windows 10/11 上安装 Docker Desktop。

### Windows 上的 Docker：运行原理理解

Linux 容器需要 Linux 内核，Docker Desktop for Windows 可以用以下三种后端提供 Linux 环境：

| 后端             | 安装模式                 | 特点                                                |
| -------------- | -------------------- | ------------------------------------------------- |
| **WSL 2**（默认）  | 单用户或所有用户             | 与 WSL 发行版集成，可在其中直接使用 Docker                       |
| **Hyper-V**    | 仅所有用户，需要管理员权限        | 使用独立虚拟机，与 WSL 发行版隔离                               |
| **Docker VMM** | 单用户或所有用户，仅支持 x86\_64 | 使用独立虚拟机，空闲时向 Windows 归还内存；WSL 发行版中只能使用 Docker CLI |

多数用户使用默认的 WSL 2 即可。安装后可以[在设置中切换后端](https://docs.docker.com/desktop/features/vmm/)，但原有的镜像、容器和卷不会随之迁移。

运行 Windows 容器需要 Windows 专业版或企业版，并以“所有用户”模式安装 Docker Desktop。

### 3.8.1 系统要求

[Docker Desktop for Windows](https://docs.docker.com/desktop/setup/install/windows-install/) 的主要要求如下：

* **操作系统**：64 位 Windows 10 22H2（build 19045），或 64 位 Windows 11 23H2（build 22631）及更高版本，限企业版、专业版和教育版；不支持 Windows Server。
* **硬件**：8 GB 内存，处理器支持二级地址转换（SLAT），并在 BIOS/UEFI 中启用硬件虚拟化。
* **WSL 2 后端**：启用 WSL 2，版本不低于 2.1.5。
* **Hyper-V 后端**：启用 Hyper-V 和 Containers 功能。
* **Docker VMM 后端**：启用 Windows Hypervisor Platform 和 Virtual Machine Platform 功能。

Docker 只支持仍在微软服务期内的 Windows 版本。微软已于 2025 年 10 月 14 日结束对 Windows 10 的支持，并于 2026 年 11 月 10 日结束对 [Windows 11 23H2 企业版和教育版](https://learn.microsoft.com/lifecycle/products/windows-11-enterprise-and-education)的支持，专业版更早。新安装的机器应使用更新的 Windows 11 版本。

### 3.8.2 安装

Docker Desktop 的许可条件与 macOS 版相同，企业和政府机构用户安装前请阅读 [3.7.2](#s-3-7)。

**手动下载安装**

* [x86\_64 安装包](https://desktop.docker.com/win/main/amd64/Docker%20Desktop%20Installer.exe)
* [Microsoft Store 版本（x86\_64）](https://apps.microsoft.com/detail/XP8CBJ40XLBWKX)
* [Arm 早期访问版](https://desktop.docker.com/win/main/arm64/Docker%20Desktop%20Installer.exe)

双击 `Docker Desktop Installer.exe`，选择安装模式和后端。默认的单用户模式不需要管理员权限；以后要更换安装模式，必须卸载后重新安装。

**使用** [**winget**](https://learn.microsoft.com/windows/package-manager/winget/) **安装**

```powershell
winget install Docker.DockerDesktop
```

### 3.8.3 在 WSL2 运行 Docker

使用 WSL 2 后端时，可以在 WSL 发行版的终端中直接执行 `docker` 命令：

1. 执行 `wsl --version` 查看版本。如果低于 2.1.5 或没有显示版本信息，执行 `wsl --update`。
2. 执行 `wsl -l -v`，确认发行版的 `VERSION` 为 2；否则执行 `wsl --set-version <发行版名称> 2`。
3. 如果在该发行版中安装过 Docker Engine 或 Docker CLI，先将其卸载，避免与 Docker Desktop 冲突。
4. 在 Docker Desktop 中打开 **Settings** > **Resources** > **WSL Integration**，启用该发行版，然后点击 **Apply**。

### 3.8.4 运行

Docker Desktop 安装后不会自动启动。在 Windows 搜索栏输入 **Docker**，点击 **Docker Desktop**，首次启动时需要接受订阅服务协议。

启动过程中，任务栏会出现鲸鱼图标。图标静止后，就可以在 PowerShell 中使用 Docker。

### 3.8.5 镜像加速

从 Docker Hub 拉取镜像较慢时，可以配置[镜像加速器](#s-3-9)。

<a id="s-3-9"></a>

## 3.9 镜像加速器

国内从 Docker Hub 拉取镜像较慢或失败时，可以配置镜像加速器（registry mirror）。Docker 会先向加速器请求镜像，请求失败时再访问 Docker Hub。加速器[只对 Docker Hub 的镜像有效](https://docs.docker.com/docker-hub/image-library/mirror/)，不影响 `quay.io`、`registry.k8s.io` 等其他仓库。

> ⚠️ **注意**：国内多数公共 Docker Hub 加速服务已经关闭，其余站点的可用性经常变化。配置前请先在 [docker-practice/docker-registry-cn-mirror-test](https://github.com/docker-practice/docker-registry-cn-mirror-test/actions) 查看最近一次测试结果。

### 3.9.1 推荐配置方案

1. **云服务器用户**：优先使用所在云平台提供的内网加速器，见 3.9.8。
2. **本地开发和自有机房用户**：在能够访问 Docker Hub 的机器上自建 [pull-through cache](https://docs.docker.com/docker-hub/image-library/mirror/#run-a-registry-as-a-pull-through-cache)，由自己控制缓存内容和可用性。
3. **有 HTTP 代理的用户**：为守护进程[配置代理](https://docs.docker.com/engine/daemon/proxy/)，直接访问 Docker Hub。

使用第三方公共加速器前，先确认其服务条款和缓存策略。标签指向的内容由加速器返回，重要镜像应按摘要（digest）拉取，防止内容被替换。

下文用 `https://<your-registry-mirror>` 表示加速器地址。

### 3.9.2 Ubuntu 22.04+、Debian 12+、Rocky/Alma/CentOS Stream 9+

这些发行版使用 [systemd](https://systemd.io/) 管理 Docker 服务。先检查启动参数中是否设置过加速器：

```bash
$ systemctl cat docker | grep -e '--registry-mirror'
```

如果有输出，执行 `systemctl cat docker` 找到 `ExecStart=` 所在的文件，删除 `--registry-mirror` 参数及其值，再执行 `sudo systemctl daemon-reload`。同一选项同时出现在启动参数和配置文件中时，Docker 无法启动。

编辑 `/etc/docker/daemon.json`，文件不存在时新建，已有其他配置时只添加 `registry-mirrors` 字段：

```json
{
  "registry-mirrors": [
    "https://<your-registry-mirror>"
  ]
}
```

检查配置是否有效，然后重启服务：

```bash
$ sudo dockerd --validate --config-file=/etc/docker/daemon.json
$ sudo systemctl restart docker
```

`registry-mirrors` 也支持热加载。不希望重启影响运行中的容器时，可以执行 `sudo systemctl reload docker`。

### 3.9.3 Windows 10/11

点击任务栏托盘中的 Docker 图标，打开 **Settings** > **Docker Engine**，在 JSON 配置中添加与 3.9.2 相同的 `registry-mirrors` 字段，然后点击 **Apply**。

### 3.9.4 macOS

点击菜单栏中的 Docker 图标，打开 **Settings** > **Docker Engine**，其余步骤与 Windows 相同。

### 3.9.5 检查加速器是否生效

执行 `docker info`，确认输出中包含加速器地址：

```
Registry Mirrors:
 https://<your-registry-mirror>/
```

这只表示 Docker 已读取配置，不代表加速器可用。加速器失效时 Docker 会改从 Docker Hub 拉取，因此还要实际拉取一个本地没有的镜像，比较配置前后的速度。

### 3.9.6 Kubernetes 官方镜像地址迁移

Kubernetes 官方镜像已从 `k8s.gcr.io` 迁移到 `registry.k8s.io`，旧仓库[自 2023 年 4 月 3 日起不再发布新镜像](https://kubernetes.io/blog/2023/02/06/k8s-gcr-io-freeze-announcement/)。更新旧清单时替换域名即可，例如：

```
k8s.gcr.io/pause:3.9 → registry.k8s.io/pause:3.9
```

`registry-mirrors` 对这些镜像无效。网络受限时，可以把所需镜像同步到内部仓库，并在 kubeadm 配置中通过 `imageRepository` 指定，见 [14.1 使用 kubeadm 部署](../03-深入篇/14-部署Kubernetes.md#s-14-1)。

### 3.9.7 已停止服务的镜像列表

以下地址已停止公共服务，保留在配置中会拖慢拉取速度，请删除：

* <https://hub.atomgit.com>
* <https://dockerhub.azk8s.cn>
* <https://reg-mirror.qiniu.com>
* <https://registry.docker-cn.com>
* <https://hub-mirror.c.163.com>
* <https://mirror.baidubce.com>
* <https://docker.mirrors.ustc.edu.cn>

### 3.9.8 云服务商

以下加速器仅供云平台内部访问：

* [腾讯云 `https://mirror.ccs.tencentyun.com`](https://cloud.tencent.com/document/product/1207/45596)：仅支持腾讯云内网访问。
* [阿里云 `https://<你的 ID>.mirror.aliyuncs.com`](https://help.aliyun.com/document_detail/60750.html)：仅支持阿里云 ECS 访问，从其他机器访问会返回 HTTP 403。该服务已停止同步最新镜像，可能拉取失败，或使 `latest` 标签得到旧版本。`registry.cn-hangzhou.aliyuncs.com` 这类地址是容器镜像服务（ACR）的仓库域名，不能用作加速器。

<a id="s-3-10"></a>

## 3.10 开启实验特性

Docker CLI 和守护进程（`dockerd`）分别管理实验特性。实验特性可能在后续版本中修改或移除，不应在生产环境中依赖。

### 3.10.1 Docker CLI 的实验特性

从 `v20.10` 开始，Docker CLI 默认启用全部实验性命令，不需要配置。

### 3.10.2 开启 dockerd 的实验特性

编辑 `/etc/docker/daemon.json`，添加以下字段。使用 Docker Desktop 时，在 **Settings** > **Docker Engine** 中编辑：

```json
{
  "experimental": true
}
```

重启守护进程；Docker Desktop 点击 **Apply** 即可：

```bash
$ sudo systemctl restart docker
```

查看服务端是否已启用实验特性：

```bash
$ docker version --format '{{.Server.Experimental}}'
true
```

<a id="s-3-11"></a>

## 本章小结

| 平台                                             | 推荐方式                       | 说明                                        |
| ---------------------------------------------- | -------------------------- | ----------------------------------------- |
| **Ubuntu/Debian**                              | Docker 官方 APT 仓库           | 先卸载发行版自带的冲突软件包                            |
| **Fedora、CentOS Stream、Rocky Linux、AlmaLinux** | Docker 官方 RPM 仓库           | 各发行版使用不同的仓库地址，安装后需手动启动服务                  |
| **Raspberry Pi**                               | Docker 的 Debian 仓库         | 64 位系统使用 `arm64`，ARMv7 的 32 位系统使用 `armhf` |
| **离线环境**                                       | 本地 RPM 包或本地仓库              | 联网机器与目标机的发行版、版本和架构须一致                     |
| **macOS**                                      | Docker Desktop             | 规模较大的企业和政府机构需付费订阅                         |
| **Windows 10/11**                              | Docker Desktop（默认使用 WSL 2） | 许可条件与 macOS 版相同                           |

在 Linux 上，Docker 发布的端口可能绕过 `ufw` 和 `firewalld` 的规则。只供本机访问的端口应绑定到回环地址。`docker` 组成员可以取得 `root` 权限，只应把有权管理主机的用户加入该组。

### 安装后验证

```bash
$ docker version
$ docker run --rm hello-world
```

### 延伸阅读

* [镜像加速器](#s-3-9)：解决国内拉取镜像慢的问题
* [开启实验特性](#s-3-10)：启用守护进程的实验特性
* [Docker Hub](06-访问仓库.md#s-6-1)：官方镜像仓库
