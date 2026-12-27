# 第 55 章 服务器与 Linux 是什么

你在浏览器里打开会议室预订页面，点一下“提交预订”，页面会发一个请求。

这个请求最终落到另一台一直在运行的计算机上：它收到请求，查数据库，算清楚会议室有没有空，再把结果返回给你。

这样一台对别人提供服务的计算机，就是服务器；它运行的操作系统、接收请求的程序和保存数据的数据库，一起组成了我们后面要部署的系统。

这一章先把这些名词讲清楚。
你先不用背命令，只要知道后面每一章会在服务器上操作什么、为什么要这样操作。

![Linux 从硬件、内核、发行版到 Shell 与用户进程的层次](../assets/11-linux-stack.png)

*图 1：Linux 服务器从硬件、内核、发行版到用户进程的层次关系。*

## Linux 的历史和名字

Linux 内核最初只是由芬兰人林纳斯·托瓦兹（Linus Torvalds）在赫尔辛基大学上学时出于个人爱好而编写的。

1991 年，他参考了 Minix 和 Unix 的思想，写出了一个能在个人电脑上运行的内核。

Linux 的英文解释是 Linux is not Unix，意思是“Linux 不是 Unix”。

它不属于 Unix 的源代码，但命令风格、目录结构和权限模型都和 Unix 一脉相承，所以叫“类 Unix 操作系统”。

今天你在服务器上敲的 `ls`、`cd`、`chmod`，这套命令风格就是从那个年代传承下来的。

## Linux 是什么样的操作系统

Linux 是一套免费使用和自由传播的类 Unix 操作系统，是一个基于 POSIX 和 UNIX 的多用户、多任务、支持多线程和多 CPU 的操作系统。

这句话里术语很多，先逐个说清楚。

| 术语 | 白话解释 | 在服务器上的样子 |
| --- | --- | --- |
| 类 Unix | 用法和思想和 Unix 相似，但不是 Unix 本身 | 同样的终端命令、目录结构和文件权限 |
| POSIX | 一套规定操作系统接口的标准 | 按 POSIX 写的程序可以方便地在不同 Unix 系统间移植 |
| 多用户 | 一台机器可以同时有多个用户登录 | 你用 `deploy` 登录，同事用 `ops` 登录，各有自己的家目录和权限 |
| 多任务 | 同时运行多个进程 | Nginx、Node、PostgreSQL 一起运行，由内核调度 CPU |
| 多线程 | 一个进程里可以并发执行多个执行流 | Node 进程内部有线程池，数据库进程有大量工作线程 |
| 多 CPU | 操作系统可以使用多个 CPU 核心 | 用 `nproc` 看核数，用 `lscpu` 看型号和架构 |
| 32 位和 64 位 | 指令和内存寻址的位宽 | 今天的新服务器几乎都是 64 位，镜像要选 `amd64` 或 `arm64` |

Linux 能运行主要的 UNIX 工具软件、应用程序和网络协议。

它支持 32 位和 64 位硬件，继承了 Unix 以网络为核心的设计思想，是一个性能稳定的多用户网络操作系统。

## Linux 是开源的

Linux 遵循 GNU 通用公共许可证（GPL）。

任何个人和机构都可以自由地使用 Linux 的所有底层源代码，也可以自由地修改和再发布。

由于 Linux 是自由软件，任何人都可以创建一个符合自己需求的 Linux 发行版。

开源不等于没有版权：GPL 的要求是，你修改了源代码并对外发布时，也要按同样的许可证公开修改后的源代码。

对学习者来说，好处是随时可以阅读内核源代码、从发行版官网下载安装镜像、查看命令的手册页，不需要向某一家公司购买授权。

第 61 章要讲的 Docker Engine 同样以开源许可证发布；你在 Docker Hub 上看到的每个镜像，也会在页面里标明它使用的许可证和维护者。

## Linux 用在哪里

今天各种场合都有使用各种 Linux 发行版，从嵌入式设备到超级计算机，并且在服务器领域确立了地位。

常见的服务器环境是 LAMP（Linux + Apache + MySQL + PHP）或 LNMP（Linux + Nginx + MySQL + PHP）组合。

在这两组缩写里，Linux 是最底层的操作系统，Apache 或 Nginx 是 Web 服务器，MySQL 是数据库，PHP 是后端语言。

本书的会议室预订项目是同一层思路的另一种组合：Ubuntu 上通过 Docker 运行 NestJS（Node.js 后端）、PostgreSQL 17 和 Redis 8，最外层由 Nginx 接收请求。

除了服务器，Linux 也运行在路由器、机顶盒、智能设备、汽车和超级计算机里，Android 手机的底层同样是 Linux 内核。

## 服务器上的 Linux 没有图形桌面

桌面上的 Windows 和 macOS 有窗口、菜单和弹窗；服务器上的 Linux 通常只给你一个终端。

出了问题，没有按钮可以点，只能看日志、敲命令。

所以接下来几章的重点，就是把常用的 Linux 命令练熟。

## 服务器、主机和服务分别是什么

平时说“服务器”，可能指三种东西：

1. 机房里的服务器硬件，也就是主机。
2. 主机上运行的操作系统，例如 Ubuntu Linux。
3. 接收请求的程序，例如 NestJS API、Nginx 或 PostgreSQL。

日常交流里会把三者都叫“服务器”，但排错时必须分开。

例如“网站打不开”可能是主机停电，可能是 Ubuntu 没启动，可能是 Nginx 没监听 80 端口，也可能是 NestJS 进程崩了。

只有先分清对象，才知道下一步该检查谁。

### 为什么前端也要懂服务器

前端开发者熟悉浏览器、接口地址和 JSON，但接口不是凭空出现的。

写出 `POST /api/bookings` 只是定义了入口，真正处理请求的程序需要运行在一个有 Node.js 的进程里，进程需要一台机器，机器需要操作系统、网络、磁盘和防火墙。

上线时这些环节任何一处没配对，前端看到的都是“请求失败”。

学习服务器不是为了转去做运维，而是为了知道：

- API 代码最终在哪里运行；
- 为什么本地 `localhost:3000` 到了服务器上不能直接让外网访问；
- 数据库为什么要单独运行在容器里并限制端口；
- 日志、磁盘、内存和进程为什么会影响接口能不能响应。

## 操作系统、内核和发行版是什么

### 操作系统负责管理硬件和进程

服务器通电后，硬件不会自己知道怎么处理网络包或读写磁盘。

操作系统负责管理 CPU、内存、磁盘、网卡这些硬件资源，也负责给程序分配进程、文件和用户权限。

你在终端里输入的每一条命令，最后都要经过操作系统才能作用到硬件。

### 内核是操作系统最靠近硬件的一层

内核（kernel）是操作系统里直接管理硬件和进程的核心。

Linux 内核负责进程调度、内存管理、文件系统、网络协议栈和设备驱动。

Docker 的 namespace 和 cgroup 就来自 Linux 内核，所以后面讲容器时会反复看到“共享宿主机内核”这句话。

### 发行版把内核和一套工具打包起来

单独一个 Linux 内核并不能直接拿来当服务器用。

发行版（distribution）会把内核、启动工具、包管理器、系统服务、命令行工具和默认配置打包在一起。

Ubuntu、Debian、Fedora、CentOS、Arch Linux 都是发行版，它们的内核都叫 Linux，但包管理器、默认配置和升级节奏不同。

### 主流发行版和家族

Linux 的发行版说简单点，就是将 Linux 内核与应用软件做一个打包。

目前市面上较知名的发行版有：Ubuntu、Red Hat、CentOS、Debian、Fedora、SuSE、openSUSE、Arch Linux、SolusOS 等。

按家族来记，比死背名字清楚：

- Debian 家族：Debian，以及派生的 Ubuntu、Linux Mint。
  安装包后缀是 `.deb`，命令行包管理器是 `apt`。
- Fedora 家族：Fedora，以及相关的 Red Hat Enterprise Linux（RHEL）、CentOS。
  安装包后缀是 `.rpm`，用 `dnf` 或 `yum` 管理。
- SUSE 家族：SuSE、openSUSE，企业管理工具是 `zypper`。
- 其他：Arch Linux、SolusOS 等，各有自己的包管理器和更新节奏。

![菜鸟教程公开的 Linux 发行版与发行家族关系图](../assets/11-linux-distro-tree-runoob.jpg)

*图 2：Linux 内核在上，下面是 Debian、Fedora、SUSE 等发行家族和各自的发行版。*
*菜鸟教程公开图片，用于理解发行版关系。*

![菜鸟教程公开的常见 Linux 发行版标识](../assets/11-linux-distro-logos-runoob.jpg)

*图 3：常见 Linux 发行版。*
*菜鸟教程公开图片，仅作识别用途。*

### 发行版、内核和 Shell 的区别

| 名称 | 是什么 | 在本书里的例子 |
| --- | --- | --- |
| Linux 内核 | 管理硬件、进程、文件和网络的核心 | `uname -r` 能看到内核版本 |
| 发行版 | 内核加软件包、工具和配置的整体 | Ubuntu 24.04 LTS |
| Shell | 读取你输入的命令并交给系统执行的程序 | Bash、zsh |
| 终端 | 让你输入命令、显示输出的窗口或程序 | macOS 的“终端”、VS Code 终端 |

很多初学者把这几样都叫“Linux”，这会导致后面看不懂错误信息。

比如“zsh: command not found”说明 Shell 找不到命令，并不代表内核坏了；“Ubuntu 24.04”说的是发行版版本，不是内核版本。

## 终端和 Shell 不是同一个东西

终端是一个窗口，负责显示字符和接收键盘输入；Shell 是运行在这个窗口里的程序，负责解析命令。

你在终端里输入 `echo $SHELL`，实际是让 Shell 打印它自己的路径。

常见的 Shell 有 Bash 和 zsh，Ubuntu 服务器默认使用 Bash。

### 查看当前使用哪个 Shell

```bash
echo "$SHELL"
```

`echo` 把后面的内容原样打印出来。

`$SHELL` 是 Shell 变量，保存当前登录用户使用的 Shell 路径，常见结果是 `/bin/bash` 或 `/bin/zsh`。

如果输出为空，可以执行 `ps -p $$ -o comm=` 查看当前进程名。

### 查看 Shell 版本

```bash
bash --version
```

`--version` 是最常见的长选项，意思是“只显示版本文本后退出”。

这里查看的是 Bash 的版本，不是 Ubuntu 版本，也不是 Linux 内核版本。

三个版本分别由不同命令查看，后面会逐个演示。

### 用 `help` 看 Shell 内建命令

```bash
help echo
```

`echo` 既是程序也可能是 Shell 内建命令。

`help` 是 Bash 的内建帮助命令，专门解释 Bash 自己的命令。

`help`、`command --help` 和 `man` 是三种不同的帮助入口，查 `cd` 这类内建命令时用 `help cd` 会更直接。

## 本地电脑、远程主机和云服务器是什么关系

你现在用的 macOS 或 Windows 电脑叫本地电脑，屏幕、键盘和你坐在一起。

会议室系统最终运行的机器通常在机房或云厂商那里，叫远程主机。

你通过 SSH 从本地终端登录远程主机，输入的命令在远程主机上执行，本地终端只负责显示。

云服务器是云厂商提供的远程主机。

你购买一台实例后，会得到公网 IP、登录用户名和密钥，然后像使用普通 Ubuntu 主机一样登录。

阿里云、腾讯云等厂商的购买和登录流程大同小异；网页按钮会变，但拿到实例后我们关心的是同一组 Linux 概念：主机地址、SSH 端口、用户名、系统盘和公网防火墙。

![菜鸟教程公开的服务器入口、端口和内部服务示意图](../assets/11-server-ports.png)

*图 4：外部请求先到服务器入口，再按端口进入 Nginx、API 或数据库；数据库不应该直接暴露到公网。*

### 本地终端和远程终端的关系

```text
你的电脑                          远程服务器
终端 + SSH 客户端  ──加密连接──▶  sshd + Bash + 你的程序
```

在 SSH 里输入 `ls`，列出来的是远程服务器当前目录的文件，不是你本地桌面的文件。

理解这一点以后，就不会把本地路径 `/Users/dailei/...` 和服务器路径 `/home/deploy/...` 混在一起。

## 为什么服务器通常选 Ubuntu LTS

Ubuntu 是以 Debian 为基础的 Linux 发行版，LTS 表示长期支持版本。

Ubuntu 24.04 LTS 是本书固定的服务器基线，原因是：

- 软件包管理、Docker 官方安装文档和社区问答覆盖充分；
- `apt`、`systemd`、`ufw` 等工具和命令在大量服务器上一致；
- LTS 版本适合需要长期运行的业务服务器；
- Docker、PostgreSQL、Redis 对 Linux 服务器支持稳定。

“服务器用 Ubuntu”并不表示你的 Docker 容器里也一定要运行完整 Ubuntu。

容器镜像只打包应用需要的部分，NestJS 镜像可以是 `node:26-slim` 或基于 Ubuntu 的精简基础镜像。

第 61 章以后会区分“宿主机操作系统”和“容器里的操作系统文件”。

## 最小操作：确认一台机器运行的系统

下面几条命令在任何 Linux 主机上都可以尝试。
它们不会改业务数据，适合作为你与服务器的第一次对话。

请逐条执行，不要一次粘贴整组后只看最后一行。

### 我是谁

```bash
whoami
```

`whoami` 打印当前登录用户名。

比如你用 `ubuntu` 登录，就显示 `ubuntu`；用 `root` 登录，就显示 `root`。

后面配置文件权限和 `sudo` 时，首先要确认自己当前是谁。

### 这台机器叫什么

```bash
hostname
```

`hostname` 打印主机名。
云服务器通常会给你一个自动生成的名字。

主机名用于在局域网中识别机器，不等于域名，也不等于公网 IP。

### 当前在哪个目录

```bash
pwd
```

`pwd` 是 print working directory 的缩写，打印当前工作目录。

刚登录时通常是 `/home/你的用户名` 或 `/root`。
后面所说的“相对路径”就是相对这个目录计算的。

### 内核版本

```bash
uname -r
```

`uname` 打印系统信息，`-r` 只显示内核 release 版本。
结果类似 `6.x.x-...-generic`。

它和 Ubuntu 版本不是一回事，升级内核后这个值才会变化。

### 发行版版本

```bash
cat /etc/os-release
```

`cat` 把文件内容完整输出，`/etc/os-release` 是发行版提供的标准信息文件。

输出里通常能看到 `PRETTY_NAME="Ubuntu 24.04.x LTS"`、`VERSION_ID="24.04"` 和 `ID=ubuntu`。

确认安装 Docker 和选择 apt 仓库时，Ubuntu 版本以这个文件为准，而不是凭感觉猜。

### 看看已经运行了多久

```bash
uptime
```

`uptime` 显示当前时间、开机时长、登录用户数和平均负载。
第一次登录先看它，可以知道机器是不是刚重启过，负载是否异常。

平均负载后面第 59 章会结合 CPU 和内存一起解释。

## 一条命令由哪几部分组成

Linux 命令的基本格式是：

```text
命令 [选项] [参数]
```

例如：

```bash
uname -r
cat /etc/os-release
```

第一条里 `uname` 是命令，`-r` 是短选项，表示只显示内核版本；第二条里 `cat` 是命令，`/etc/os-release` 是参数，表示要读取该文件。

短选项通常用一个减号加字母，长选项通常用两个减号加单词，比如 `ls -a` 和 `ls --all` 表示相同含义。

### 查看一个命令的说明

```bash
man uname
```

`man` 打开 manual 手册，是官方命令说明的传统入口。
按空格翻页，按 `q` 退出。

新手最容易卡在 `man` 里面出不来，记住 `q` 就行。
想查看简短的选项摘要，可以使用 `uname --help`。

### `--help` 和 `man` 选哪个

| 方式 | 适合做什么 | 例子 |
| --- | --- | --- |
| `命令 --help` | 快速看用法和常用选项 | `cat --help` |
| `man 命令` | 看完整手册、参数和退出状态 | `man cat` |
| `help 内建命令` | 查 Bash 自己的内建命令 | `help cd` |

### 用历史命令减少重复输入

```bash
history
```

`history` 列出当前用户执行过的命令。
按键盘上方向键可以取回上一条命令。

不要把带密码或密钥的命令直接留在历史里，后面讲 SSH 和 Docker 登录时会专门说明。

## 完整示例：第一次登录服务器后的检查

假设你已经通过 SSH 登录到一台 Ubuntu 24.04 练习服务器，依次执行下面几条只读命令：

```bash
whoami
hostname
pwd
uname -r
cat /etc/os-release
uptime
df -h /
free -h
```

这几条命令分别回答：当前用户是谁、机器叫什么、人在哪个目录、内核是什么版本、发行版是什么、运行了多久、根分区还有多少空间、内存剩余多少。

你不需要一次记住所有输出，只要知道每个命令回答哪个问题。
后面的权限、软件、日志和 Docker 安装都会反复使用这套观察方法。

> 这些命令不会启动 Docker，也不会连接会议室数据库。
> 它们是你每登录一台新主机时都可以做的低风险检查。

## 边界与常见错误

### 把终端和服务器混为一谈

在本地 macOS 终端执行 `uname` 得到的是 macOS 内核信息，不是远程 Linux 服务器。

解决方法是先看命令提示符或终端标题，或者执行 `hostname` 确认当前会话在哪里。

### 把发行版名字当作内核版本

Ubuntu 24.04 是发行版版本，`uname -r` 才是内核版本。

安装软件包时看发行版版本，学习 Docker namespace、cgroup 时看内核特性，二者不要混用。

### 一上来就用 root 做所有事

`whoami` 显示 `root` 时拥有最大权限，一条 `rm` 或错误的 `chmod` 就可能破坏系统。

服务器上应使用普通用户登录，需要特权时再用 `sudo`。
第 58 章会讲清用户、权限和 sudo。

### 把命令复制到错误机器执行

本地终端、跳板机和生产服务器可能同时开着几个窗口。
执行会改状态的命令前，先用 `hostname` 和 `pwd` 确认环境。

特别是 `rm`、`docker prune`、数据库删除这类操作，不能只看终端标签颜色就点回车。

### 以为“能 ping 通”或“能 SSH”就代表服务正常

SSH 能登录只说明 22 端口和 sshd 正常，不代表 443 端口上的 Nginx 正常，更不代表 NestJS 能连上数据库。

后面第 60、66 章会把端口、DNS、防火墙和容器网络逐层分开检查。

## 和会议室预订项目的关系

会议室系统的最终运行环境是 Ubuntu 24.04 服务器：NestJS API 监听 3000 端口，PostgreSQL 17 监听 5432，Redis 8 监听 6379，Nginx 对外监听 80 和 443。

你现在先建立对象关系：

| 项目组件 | 运行在哪 | 如何观察 |
| --- | --- | --- |
| NestJS API | 服务器上的 Node 进程或 Docker 容器 | `ps`、`ss`、`journalctl`、`docker logs` |
| PostgreSQL 17 | 独立 Docker 容器 | `docker ps`、`psql` |
| Redis 8 | 独立 Docker 容器 | `docker ps`、`redis-cli` |
| Nginx | 宿主机或容器 | `systemctl` 或 `docker ps` |

后面每学一个服务器命令，都可以先问：它是在看主机、看进程、看端口、看文件权限，还是在看容器？

弄清层次后再排错，比盲目重启有效得多。

## 系统启动过程

Linux 的启动过程可以分成 5 个阶段：内核引导、运行 init、系统初始化、建立终端、用户登录。

下面按这个顺序看 Ubuntu 服务器按下电源后发生了什么。

**1. 内核引导**

计算机通电后，固件（传统 BIOS 或现代 UEFI）做开机自检，再按设定从硬盘或网络启动。

引导程序 GRUB 把内核和 initramfs 读进内存；云服务器里的“开机”由云平台模拟，过程一样。

**2. 运行 init**

内核启动完成后创建 1 号进程。

老一些的系统用 SysV init 或 Upstart，现代 Ubuntu 用 systemd；它按照运行级别（systemd 里叫 target）决定启动哪些服务。

**3. 系统初始化**

启动脚本完成激活交换分区、检查磁盘、加载内核模块等基础工作。

systemd 把这类工作拆成了一个个 unit，由 `systemctl` 管理。

**4. 建立终端**

系统准备好后开出登录终端。

传统系统会打开 6 个文本终端 tty1 到 tty6，等待用户输入用户名。

**5. 用户登录**

用户输入用户名和密码，或者由 SSH 密钥验证身份。

验证通过后，系统启动该用户的 Shell，并进入他的家目录。

Ubuntu 上最后几步可以简化成：内核挂载真正的根文件系统，systemd 作为 PID 1 启动基础服务，`sshd` 开始监听 22 端口等待远程登录。

你在第 59 章看到的 `systemctl` 和 `journalctl` 就是管理后面这一段。

```bash
ps -p 1 -o pid,comm,args
systemctl is-system-running
```

第一条确认 1 号进程通常是 `systemd`，第二条看系统整体状态，正常常见 `running`。

执行后如果看到 `degraded`，说明某个单元失败，继续用 `systemctl --failed` 查具体服务，不要直接重启整台机器掩盖问题。

```bash
systemctl --failed --no-pager
systemctl list-dependencies ssh
```

`--failed` 列出失败单元，`list-dependencies` 看 SSH 依赖的启动单元。

它们只读取状态。

会议室项目的练习机如果重启后 Docker 容器没起来，先查 Docker 服务是否启用，再查容器的重启策略，而不是只怀疑容器本身。

## 准备练习环境：云服务器、WSL2 或虚拟机

最省事的是购买一台 Ubuntu 24.04 云服务器；本地想先体验命令，可以在 Windows 上使用 WSL2，或者在 macOS、Windows、Linux 上用虚拟机装一个 Ubuntu Server 24.04。

三条路最终都会让你面对一个 Linux 用户空间和 Bash。

### 云服务器

云服务器（Elastic Compute Service，ECS）是云厂商提供的远程主机：不用提前买硬件，在控制台点几下就能创建一台 Linux 服务器，用完可以删除。

在云厂商控制台买服务器时按这个顺序选：地域和可用区 → 操作系统镜像（选 Ubuntu 24.04 LTS）→ CPU、内存、系统盘和带宽（练习选最低档）。

然后选登录方式（root 密码或 SSH 密钥，密钥登录更安全，第 60 章会讲）、公网 IP 和安全组（先只放行 22 端口，后续需要时再放行 80、443）。

拿到公网 IP 后，用 SSH 从本地终端登录。

你不需要把任何云账号或密钥交给教程；本书的服务器命令一律使用 `<server-ip>` 这类占位符。

### WSL2

WSL（Windows Subsystem for Linux）是微软为 Windows 用户提供的子系统，可以在 Windows 上原生运行 Linux 工具，例如 Bash、apt、Node.js。

在 Windows 10 2004 以上或 Windows 11 上，开启 CPU 虚拟化后，用一条命令安装 WSL2 和默认的 Ubuntu：

```bash
wsl --install
```

装完以后重启一次系统。

```bash
wsl --list --verbose
wsl --shutdown
```

第一条查看已安装的发行版和各自的 WSL 版本，第二条关闭所有 WSL 实例。

在 WSL 里，Windows 的 C 盘挂在 `/mnt/c`；在 Windows 里访问 WSL 文件，可以在资源管理器地址栏输入 `\\wsl$`。

要在 WSL 里跑 Docker，必须用 WSL2。

### 虚拟机安装 Ubuntu

如果要在本地用虚拟机装 Ubuntu Server：下载 Ubuntu 24.04 的 ISO 镜像，在虚拟机软件里新建虚拟机并把 ISO 挂到虚拟光驱，跟着向导选语言、时区、磁盘分区、用户名和密码，最后把引导程序装到磁盘。

注意选与主机 CPU 匹配的架构：常见的是 `amd64`（x86）和 `arm64`。

### 确认自己在哪种环境

```bash
uname -s
uname -r
cat /etc/os-release | head -5
```

这三条只读命令在不同环境显示不同结果：WSL 里是 Microsoft 的 Linux 内核，云服务器里可能是虚拟化内核，Docker 容器里看到的是宿主机内核。

判断“我在哪”要看完整证据：主机名、用户、发行版、是否在容器里，而不是只看终端窗口颜色。

```bash
test -f /.dockerenv && echo "inside-docker" || echo "not-docker-or-unknown"
hostname
```

`/.dockerenv` 是很多 Docker 容器里存在的标记文件，但这不是所有容器运行时都保证的通用检测方法，只能作为线索。

真正判断容器隔离边界要看挂载、cgroup、PID 1 和容器运行时。

会议室项目部署时，API 进程知道自己运行在容器里，日志和配置路径应该按容器设计，而不是硬编码 macOS 的 `/Users/...`。

## 命令的类型与查找顺序

并不是所有命令都能 `--help` 或 `man`。
Shell 内建命令、别名、外部程序和函数，查找顺序不同。

`type` 可以告诉你一个名字最终是哪种类型。

```bash
type cd
type ls
type -a echo
command -v bash
```

`type cd` 通常显示 `cd is a shell builtin`，`type ls` 显示可执行文件路径或别名，`type -a echo` 会列出所有匹配。

`command -v` 只输出可执行入口。

执行后如果 `type` 显示 alias，说明你的 `.bashrc` 里可能改了默认参数；排查“为什么我的 ls 和教程不一样”时先看这个。

```bash
alias
echo "$PATH" | tr ':' '\n'
```

`alias` 列出当前 Shell 的别名，`PATH` 决定外部命令搜索顺序。

失败边界：不要把来历不明的 alias 和 PATH 配置复制到服务器 root 的 `.bashrc`，也不要在 `PATH` 里加入当前目录 `.`，否则可能误执行同名恶意程序。

## 退出码和命令组合

Linux 命令通过退出码告诉脚本成功或失败，0 表示成功，非 0 表示失败。

`&&` 表示前一条成功才执行后一条，`||` 表示前一条失败才执行后一条，`;` 表示无论成功都继续。

```bash
id deploy >/dev/null 2>&1 && echo "user-ready" || echo "user-missing"
false || echo "fallback-works"
true; echo "exit-code=$?"
```

`$?` 是上一条命令的退出码，三条命令分别演示条件成功、失败回退和退出码读取。
执行完最后一行显示 `exit-code=0`。

不要用 `cmd1 || true` 掩盖所有错误，那会让脚本在失败后继续跑并留下更难查的问题；会议室部署脚本应在关键步骤失败时停下并输出具体阶段。

## 运行级别、重启与关机

早期 Linux 用 0 到 6 共 7 个运行级别（runlevel）表示开机后进入的状态：0 停机、1 单用户维护、3 多用户命令行、5 图形界面、6 重启。

Ubuntu 24.04 用 systemd 的 target 取代了这套说法。

常见 target 有 `poweroff.target`、`rescue.target`、`multi-user.target`、`graphical.target`、`reboot.target`。

服务器通常运行在 `multi-user.target`，不需要图形桌面。

```bash
systemctl get-default
systemctl list-units --type=target --state=active
```

第一条输出默认 target，常见是 `multi-user.target`；第二条列出当前激活的 target。

执行后只读，不改系统。

`reboot`、`poweroff`、`shutdown` 会断开所有登录用户和业务，本书只在你自己可重新进入的练习机上使用，而且要先确认没有正在运行的数据库写入任务。

```bash
uptime
who
```

关机前先看还有多少登录会话和运行时长，必要时通知其他用户。

关机或重启前先运行一次 `sync`，把内存里的数据写到磁盘。

`shutdown -h now` 立刻关机，`shutdown -r now` 立刻重启。

`reboot` 等同于 `shutdown -r now`，`halt` 等同于 `shutdown -h now`，`poweroff` 关机并断电。

在 systemd 的 Ubuntu 上，还可以用 `systemctl poweroff`、`systemctl reboot`、`systemctl halt`。

远程服务器重启后，SSH 会断开几分钟；如果防火墙规则写错或服务没设开机启动，你可能回不去。

因此改网络和防火墙前保留云控制台入口，这是第 60 章会反复强调的安全边界。

## 本章小结

- 服务器可以指提供服务的硬件主机，也可以指主机上运行的程序。
- Linux 内核 1991 年由林纳斯·托瓦兹创建，受 Minix 和 Unix 启发，按 GPL 开源。
- Linux 是类 Unix、遵循 POSIX 的多用户、多任务、多线程、多 CPU 操作系统。
- 发行版是 Linux 内核加应用软件的打包，常见家族有 Debian、Fedora、SUSE。
- Linux 是内核，Ubuntu 是使用 Linux 内核的发行版。
- 终端是窗口，Shell 是解释命令的程序。
- `whoami`、`hostname`、`pwd`、`uname -r`、`cat /etc/os-release` 和 `uptime` 用来观察主机。
- Linux 启动分为内核引导、运行 init、系统初始化、建立终端、用户登录五个阶段；systemd 用 target 表示运行状态。
- 练习环境可以用云服务器、WSL2 或虚拟机安装 Ubuntu。
- 第 56 章会沿着文件系统，继续看 Linux 的目录树。

## 参考链接

- [菜鸟教程：Linux 教程](https://www.runoob.com/linux/linux-tutorial.html)
- [菜鸟教程：Linux 简介](https://www.runoob.com/linux/linux-intro.html)
- [菜鸟教程：Linux 安装](https://www.runoob.com/linux/linux-install.html)
- [菜鸟教程：WSL 安装 Linux](https://www.runoob.com/linux/windows-wsl-linux.html)
- [菜鸟教程：Linux 云服务器](https://www.runoob.com/linux/linux-cloud-server.html)
- [菜鸟教程：Linux 系统启动过程](https://www.runoob.com/linux/linux-system-boot.html)
- [Ubuntu Server documentation](https://documentation.ubuntu.com/server/)
- [Ubuntu 24.04 LTS release notes](https://documentation.ubuntu.com/release-notes/24.04/)
- [GNU Bash manual](https://www.gnu.org/software/bash/manual/bash.html)

---

← [第 54 章 REPL 与交互式调试](../02-NestJS进阶与工程化/04-工程化与工具/54-REPL与交互式调试.md) · [返回教程目录](../README.md) · [第 56 章 Linux 目录、路径与文件系统](56-Linux目录路径与文件系统.md) →
