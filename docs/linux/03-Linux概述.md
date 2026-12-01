# 第 3 章 Linux 概述

第 1 章把服务器拆成了硬件，第 2 章把系统装了起来。这一章回答“按下开机键之后发生了什么”：机器怎么找到硬盘上的系统、内核怎么接管硬件、登录服务什么时候起来。理解了这条链路，SSH 连不上时你才知道该从哪一段查。

这一章还会把几个经常混在一起的概念分开：内核和发行版、GNU 和 Linux、Unix 和 Linux、FHS 和 Windows 的盘符。最后用一台真实 VPS 做一次体检。

## 3.1 本章目标

1. 画出从开机到 SSH 登录的六个阶段，指出哪一段由云厂商负责、哪一段你能看到日志。
2. 说清内核、发行版、GNU、开源许可证四者的关系。
3. 用 `hostnamectl`、`systemd-analyze`、`ls` 读出系统身份、启动耗时和目录结构。

## 3.2 从按下电源到登录

这是本章最重要的一条链路。VPS 上你通常看不到 UEFI 画面（那是云厂商的事），但链路的后半段完全一样；本地虚拟机则能看到全程。

把它想成一场接力赛：**固件把棒交给 GRUB，GRUB 交给内核，内核交给 initramfs，initramfs 交给 systemd，systemd 再把 sshd 拉起来。** 任何一棒掉了，你看到的都只是“连不上”，但真正的原因完全不同。

![图 3-1 开机与 SSH 登录链路](assets/ch03/ch03-boot.svg)

图 3-1 开机与 SSH 登录链路。结论：登录失败可能卡在链路任何一段；“连不上”先分清是网络没通、sshd 没起，还是账号/密钥被拒。

六个阶段可以先用这张表理解，不需要一上来背参数：

| 阶段 | 这一步在做什么 | 坏了会怎样 |
|---|---|---|
| UEFI / BIOS | 主板通电后做开机自检（POST），找到可启动设备 | 机器起不来，云控制台可能只显示启动失败 |
| GRUB | 引导程序选择并加载内核 `vmlinuz` 和初始内存盘 `initrd` | 卡在启动菜单，或提示找不到内核 |
| 内核 vmlinuz | 接管 CPU、内存、驱动，先挂载 initramfs | 内核 panic，屏幕或日志出现 `Kernel panic` |
| initramfs | 一个临时小系统，负责加载磁盘驱动并找到真正的根分区 | 卡在 `emergency mode`，常见原因是 `fstab` 或磁盘 |
| systemd | 用户态第一个进程（PID 1），按依赖启动各项服务 | 某个服务起不来，系统可能仍能登录，但功能缺失 |
| sshd / getty | 启动 SSH 服务或本地登录终端，等待认证 | `Connection refused` 或 `Permission denied` |

VPS 上通常看不到前四步，但你能在系统里查后两步。先记住“每一棒负责什么”，比背 `vmlinuz`、`initramfs` 这些名字有用。

SSH 连不上时，先按这个顺序问自己，不要一上来就重装系统：

1. **网络通不通？** 本机能不能 `ping` 到公网 IP，云安全组有没有放行 22。
2. **端口有没有人听？** 控制台里 `ss -tulpn | grep :22`，看 `sshd` 是否在监听。
3. **sshd 有没有拒绝你？** `systemctl status ssh`、`journalctl -u ssh` 看认证失败还是服务没起。
4. **密钥/用户对不对？** `ssh -v` 会告诉你卡在版本交换、公钥验签还是会话建立。

这四步分别对应“链路、服务、认证、账号”。先分层，再查命令，比盲目重启有效得多。

几个容易混淆的名词：

| 名词 | 作用 | 出问题时看什么 |
|---|---|---|
| UEFI / BIOS | 硬件自检，找引导程序 | 云控制台的启动日志、VNC |
| GRUB | 选内核、传启动参数 | `/boot/grub/grub.cfg`、`/etc/default/grub` |
| 内核 vmlinuz | 管理硬件与进程 | `dmesg`、`journalctl -k` |
| initramfs | 启动早期的最小文件系统 | `lsinitramfs`、`update-initramfs` |
| systemd | PID 1，启动并管理服务 | `systemctl`、`journalctl -b` |

在 VPS 上做“体检”的三条命令：

```bash
systemd-analyze                  # 本次启动总耗时，以及固件/引导/内核/用户态各占多少
systemd-analyze blame | head     # 哪些服务最拖时间
journalctl -b -p err --no-pager  # 本次启动以来的错误级日志
```

两个补充概念：

- **运行级别（runlevel）** 是 SysV 时代的说法，systemd 用 **target** 代替。`multi-user.target` 约等于原来的运行级别 3，`graphical.target` 约等于 5。
- **PID 1** 是用户态的第一个进程，所有进程都是它的后代。容器里的 PID 1 往往是你的应用本身，所以它必须负责回收僵尸进程——这也是“容器里不要随便跑一个不会处理信号的脚本”的原因。

> 向后指：第 4 章会具体处理“SSH 连不上”的三类错误；第 12 章会把 systemd unit、`journalctl`、`target` 讲透。

## 3.3 从 Unix 到 Linux，再到发行版

### 2.2.1 四条时间线

1. 1969 年，贝尔实验室的 Ken Thompson、Dennis Ritchie 做出 Unix；1973 年用 C 重写，获得可移植性。
2. 1983 年，Richard Stallman 发起 GNU 计划，目标是做一个自由的操作系统，产出了 GCC、Bash、Emacs、coreutils，但缺一个可用的内核。
3. 1991 年，Linus Torvalds 发布 Linux 内核；1992 年改用 GPL 许可证。GNU 工具 + Linux 内核，才组成完整的 GNU/Linux 系统。
4. 1993 年 Debian 诞生，2004 年 Ubuntu 基于 Debian 发布；Red Hat 系则走出 RHEL → CentOS → Rocky/Alma 的分支。

### 2.2.2 内核与发行版

这段历史不需要背年份，只要记住一句话：**Unix 提供了设计思想，GNU 提供了大量工具，Linux 补上了内核，发行版把这一整套打包成普通人能安装的系统。** 这就像有人定了菜系，有人准备了锅碗瓢盆，有人写了菜谱，最后餐厅把它们组合成一份能直接点的套餐。

**内核**只做一件事：管理硬件资源，向上提供系统调用。它不知道什么是 `apt`，也不带 Nginx、Python、桌面环境。

**发行版** = 内核 + GNU 工具 + 包管理器 + 软件仓库 + 默认配置 + 支持周期。你装的 Ubuntu 是一个发行版，不是“一个 Linux”。

![图 3-2 Linux 发行版谱系](assets/ch03/ch03-distro.svg)

图 3-2 Linux 发行版谱系。结论：同一个内核，不同发行版 = 不同的包管理、默认配置与支持周期；换发行版，先换包管理器和防火墙。

主流分支：

| 家族 | 代表 | 包管理 | 防火墙 | 典型场景 |
|---|---|---|---|---|
| Debian 系 | Debian、Ubuntu、Mint | `apt` / `dpkg` | `ufw` / nftables | 云服务器、开发、桌面 |
| RHEL 系 | RHEL、Fedora、CentOS Stream、Rocky、Alma | `dnf` / `rpm` | `firewalld` | 企业、付费支持、RHEL 兼容 |
| SUSE 系 | SLES、openSUSE | `zypper` / `rpm` | `firewalld` | 欧洲企业、SAP |
| 独立系 | Arch、Alpine、Gentoo | `pacman` / `apk` / `portage` | `nftables` / `iptables` | 桌面、容器、极致定制 |

选型建议：

- 学习和大多数云服务器场景，直接用 **Ubuntu LTS**。软件新、文档多、社区大。
- 追求稳定、不追新，选 **Debian stable**。软件版本偏旧，但可靠。
- 公司要求 RHEL 兼容，选 **Rocky Linux / AlmaLinux**。命令、包、生态与 RHEL 基本一致。
- 容器镜像追求小，选 **Alpine**。但它是 musl libc，不是 glibc，某些二进制依赖会踩坑。
- 桌面折腾、想理解系统组装，选 **Arch**。不适合生产服务器。

不要在生产环境追非 LTS 的最新版。Ubuntu 的 LTS 每两年一个，支持 5 年；非 LTS 只有 9 个月，升级压力大。对个人项目来说，**“文档多、遇到问题能搜到”比“版本最新”重要得多**，这也是本笔记默认 Ubuntu 24.04 的原因。

## 3.4 文件系统第一眼：FHS

Linux 只有一棵目录树，所有磁盘都“挂”在某个目录上。FHS（Filesystem Hierarchy Standard）规定了各目录的职责。

你可以把它想成一栋楼的门牌规则：`/etc` 是配电间和说明书，`/var` 是每天都在增加的仓库，`/usr` 是公共设备间，`/opt` 是整包租出去的独立办公室。新磁盘不是“多出来一个盘符”，而是“在这栋楼里开一个新的门”。

![图 3-3 FHS 目录树与四个高频位置](assets/ch03/ch03-fhs.svg)

图 3-3 FHS 目录树与四个高频位置。结论：配置在 `/etc`，数据在 `/var`，程序在 `/usr`，第三方整包在 `/opt`。

先记住四个：

| 目录 | 放什么 | 典型文件 |
|---|---|---|
| `/etc` | 系统和软件的配置 | `/etc/nginx/nginx.conf`、`/etc/ssh/sshd_config` |
| `/var` | 运行中会变化、会增长的数据 | `/var/log/nginx/access.log`、`/var/www`、`/var/lib/mysql` |
| `/usr` | 只读的程序、库、文档 | `/usr/bin/node`、`/usr/lib`、`/usr/share` |
| `/opt` | 第三方独立软件，整包安装 | `/opt/app/bin`、`/opt/app/data` |

其余目录用到再查：

- `/home`：普通用户的家目录；`/root` 是 root 的家，不在 `/home` 下。
- `/tmp`：临时文件，很多系统会在重启时清空。
- `/boot`：内核 `vmlinuz`、`initrd`、GRUB 配置。
- `/dev`：设备文件，如 `/dev/sda`、`/dev/null`。
- `/proc`、`/sys`：内核暴露的伪文件系统，不占磁盘。
- `/run`：本次启动的运行时状态，通常是 tmpfs。
- `/srv`：服务数据，如网站、FTP。

Ubuntu 做了 **usrmerge**：`/bin`、`/sbin`、`/lib` 都是指向 `/usr` 下对应目录的符号链接。看到 `ls -l /bin` 显示 `-> usr/bin` 不是异常。

> 向后指：第 5 章会解释 inode、硬链接、挂载和 `/etc/fstab`；第 11 章会解释目录的 `x` 位为什么比文件的 `r` 位更容易让人踩坑。

## 3.5 开源许可证：先看你有没有“分发”

“开源”不等于“免费”，更不等于“可以随便用”。代码的版权默认归作者所有；许可证是作者授予你的权利清单。

许可证不是价格标签，而是使用说明书。它告诉你：能不能商用、能不能改、改了要不要公开、把代码交给别人时要不要带版权声明。先看义务，再看功能。

![图 3-4 常见开源许可证的义务对比](assets/ch03/ch03-license.svg)

图 3-4 常见开源许可证的义务对比。结论：先判断有没有分发/提供网络服务，再看许可证类型；GPL/AGPL 不等于不能用，但要知道义务。

| 许可证 | 类型 | 你可以 | 你必须 | 典型项目 |
|---|---|---|---|---|
| GPLv2/v3 | 强 copyleft | 使用、修改、分发 | 分发时源码同样以 GPL 开放 | Linux 内核、Git |
| AGPL | 强 copyleft（含网络） | 使用、修改 | 提供网络服务也要开放源码 | Grafana、MongoDB 旧版 |
| LGPL | 弱 copyleft | 链接使用 | 修改库本身要开放 | glibc |
| MIT | 宽松 | 几乎任意使用 | 保留版权与许可声明 | Node.js、React |
| Apache 2.0 | 宽松 + 专利授权 | 商用、修改、分发 | 保留声明、标注修改 | Kubernetes、Kafka |
| BSD | 宽松 | 商用、修改 | 保留版权声明 | Nginx（BSD 类） |

三个常见误区：

1. **“内部使用不用管许可证”**：大多数情况下义务确实很少，但“内部使用”不包括把服务开放给外部客户。AGPL 明确把“通过网络提供服务”也算作分发。
2. **“MIT 就可以随便用”**：MIT 很宽松，但仍要求保留版权声明；你不能把别人的版权声明删掉，宣称是自己写的。
3. **“GPL 不能商用”**：GPL 允许商用，只是要求你在分发衍生作品时以 GPL 开放源码。真正要小心的是闭源产品里链接 GPL 库。

给公司选依赖时，先看许可证再谈功能。前端项目可以用 `license-checker`，Python 用 `pip-licenses`，Go 用 `go-licenses`。这不是法律意见，但能帮你提前发现明显的风险。

## 3.6 VPS 是什么

VPS（Virtual Private Server）是云厂商用虚拟化技术切出来的一台“虚拟机”。你看到的是一台拥有独立 IP、独立 root、独立内核的机器；实际上它和别的租户共享物理硬件。

用租房打比方：**云厂商是房东，管楼体、总电闸和门禁；你是租户，管自己房间里的家具、电器和门锁。** 你可以换房间里的灯泡、装自己的路由器，但不能去动整栋楼的配电房。这个边界，决定了哪些问题该找云厂商，哪些问题必须自己修。

![图 3-5 VPS 的层次与控制边界](assets/ch03/ch03-vps.svg)

图 3-5 VPS 的层次与控制边界。结论：云厂商管硬件与虚拟化，你管操作系统与进程；快照和控制台是两条退路。

这张图解释了三件在后面的章节会反复用到的事：

1. **为什么 VPS 上看不到 BIOS 画面**：UEFI/GRUB 阶段在云平台完成，你能看到的日志从内核开始。
2. **为什么改 `sshd_config` 前要先确认控制台能登录**：如果 SSH 被你改坏，VNC/救援模式是唯一的退路。
3. **为什么改配置前要打快照**：快照备份的是“虚拟机磁盘”，回滚会把整块盘恢复到某个时间点，不只是某个文件。

## 3.7 实验：给 VPS 做一次体检

**前置**：能 SSH 登录 VPS，有 sudo 权限。**不要**在这一步改任何配置。

```bash
# 1. 系统身份
uname -a
cat /etc/os-release
lscpu | sed -n '1,16p'

# 2. 资源盘子
free -h
lsblk -f
df -hT

# 3. 启动链路
systemd-analyze
systemd-analyze blame | head -n 10
journalctl -b -p err --no-pager | tail -n 30

# 4. 网络身份
ip -br addr
ip route
ss -tulpn
```

不要抄别人的输出，也不要把输出里的公网 IP、密钥指纹、邮箱直接贴到公开仓库。你需要记录的是“字段”和“结论”，不是具体数字。

| 命令 | 看什么 | 结论写什么 |
|---|---|---|
| `uname -a` | 内核版本、架构 | 例如 `6.8.0-xx-generic x86_64` |
| `cat /etc/os-release` | 发行版、版本代号 | 例如 Ubuntu 24.04 LTS |
| `lscpu` | 核心数、线程数、缓存 | 2 vCPU 是 1 核 2 线程，还是 2 核？ |
| `free -h` | 总内存、可用内存、swap | `available` 才是应用真正能用的量 |
| `lsblk -f` | 磁盘、分区、文件系统、挂载点 | 根分区是 ext4 还是 xfs？ |
| `df -hT` | 使用率、文件系统类型 | 根分区还剩多少？inode 是否紧张？ |
| `systemd-analyze` | 启动总耗时 | 固件、引导、内核、用户态各占多少？ |
| `journalctl -b -p err` | 本次启动的错误 | 有没有驱动、服务、磁盘错误？ |
| `ip -br addr` | 网卡与 IP | 哪张网卡有公网/内网地址？ |
| `ss -tulpn` | 监听端口与进程 | 22、80、443 分别是谁在听？ |

**验证问题**（答案写到你自己的实验记录里）：

1. 你的根分区是 ext4 还是 xfs？`df -T` 的哪一列告诉你的？
2. `free -h` 里 `available` 为什么小于 `total`？`buff/cache` 是“被浪费的内存”吗？
3. `ss -tulpn` 里监听 `0.0.0.0:22` 和 `127.0.0.1:3000` 有什么区别？
4. `systemd-analyze blame` 排第一的服务，是否真的“有问题”？
5. 你的 VPS 有没有 swap？没有的话，2G 内存跑 Node + Nginx 会有什么风险？

## 3.8 常见误解 FAQ

**Q1：Linux 是一个操作系统吗？**

严格说，Linux 是内核。你装的 Ubuntu、Debian、Rocky 才是完整操作系统（发行版）。日常说“我装了个 Linux”，通常指“装了个 Linux 发行版”。

**Q2：`free -h` 显示可用内存很少，是不是内存不够？**

不一定。Linux 会把空闲内存拿来做 `buff/cache`，加速磁盘读写。看 `available` 列，不要看 `free` 列。真正危险的是 `available` 很低且 swap 频繁使用。

**Q3：`df` 显示磁盘满了，但 `du` 找不到大文件？**

常见原因是“文件被删除，但进程还持有句柄”。`du` 看不到已删除的文件，`df` 仍然统计着。用 `sudo lsof +L1` 找到进程，重启它即可释放。

**Q4：2G 内存的 VPS 能跑 Node + Nginx 吗？**

能跑，但要看你怎么跑。一个 Node 进程常驻几百 MB，构建时可能飙到 1G 以上；再开 MySQL、Docker、CI，很容易 OOM。建议加 swap、限制 Node 堆大小、构建在本地或 CI 做，别在 2G 机器上同时跑构建和生产服务。

**Q5：Ubuntu 和 Debian 的命令一样吗？**

大部分一样，因为 Ubuntu 基于 Debian。差异主要在包版本、默认配置、`ufw`/`netplan` 等工具，以及 RHEL 系完全不同的 `dnf`/`firewalld`。本笔记默认 Ubuntu 24.04，Debian 12 的差异会单独标注。

**Q6：开源软件可以商用吗？**

看许可证。MIT/BSD/Apache 2.0 通常可以商用闭源；GPL/AGPL 允许商用，但分发或提供网络服务时有开源义务。不要用“开源 = 免费 = 随便用”做判断。

**Q7：CPU 使用率不高，为什么系统还是很慢？**

可能卡在 I/O、网络、锁、内存换页。看 `top` 的 `wa`（I/O wait）、`iostat`、`ss`、`journalctl`。CPU 不忙不等于系统健康。

**Q8：VPS 需要装桌面吗？**

不需要。服务器用 SSH + 命令行管理，装桌面只会多占内存、多开端口、多留攻击面。需要图形界面时，用本地浏览器访问 Web 控制台即可。

**Q9：本地 `npm run dev` 正常，部署到 VPS 就 502？**

502 是 Nginx 在说“我把请求转给后端了，但后端没人应”。先看 `systemctl status notes-demo`、`ss -lntp | grep 3000`、`journalctl -u notes-demo`，不要第一反应去改 Nginx。第 20 章会完整走一遍 502 的定位顺序。

## 3.9 排错

| 现象 | 原因 | 解决 | 预防 |
|---|---|---|---|
| `systemd-analyze: command not found` | 在容器/WSL1/非 systemd 环境 | 换真实 VPS 或启用 systemd 的 WSL2 | 先 `ps -p 1 -o comm=` 确认 PID 1 |
| `lsb_release: command not found` | 最小化镜像没装 `lsb-release` | 直接看 `/etc/os-release` | 不要依赖 `lsb_release` |
| `free` 显示可用内存很少 | Linux 把空闲内存拿来做缓存 | 看 `available` 列 | 不要用“已用”判断内存不足 |
| 系统时间差 8 小时 | 时区没设 | `sudo timedatectl set-timezone Asia/Shanghai` | 初始化时就设 |
| `df` 满了但 `du` 找不到大文件 | 文件被删除但进程仍持有句柄 | `sudo lsof +L1` 找到进程后重启 | 日志轮转（第 20 章） |
| `lscpu` 显示 1 核 2 线程 | 超线程/云厂商 vCPU 口径 | 按 vCPU 理解，不要按物理核 | 买机器前确认 vCPU 定义 |

## 3.10 自测

<details>
<summary>1. 内核和发行版的区别是什么？</summary>

内核负责管理 CPU、内存、磁盘、网络等硬件资源，并向上提供系统调用；发行版是内核加 GNU 工具、包管理器、软件仓库、默认配置和支持周期的完整产品。Ubuntu、Debian、Rocky 都是发行版。
</details>

<details>
<summary>2. 从 UEFI 到 sshd，按顺序说出关键阶段。</summary>

UEFI 自检 → 从 ESP 加载 GRUB → GRUB 加载内核与 initramfs → 内核初始化硬件并挂载根文件系统 → 启动 systemd（PID 1）→ 到达 default.target → 启动 ssh.service → 等待登录。
</details>

<details>
<summary>3. 为什么应用不能直接写磁盘？</summary>

应用运行在用户态，没有硬件访问特权；必须通过 `open/write/fsync` 等系统调用进入内核态，由文件系统和设备驱动完成实际写入。这样才能做权限检查、缓存、调度和故障隔离。
</details>

<details>
<summary>4. `/etc`、`/var`、`/usr`、`/opt` 各放什么？</summary>

`/etc` 放配置；`/var` 放会变化的数据（日志、缓存、数据库）；`/usr` 放只读的程序与库；`/opt` 放第三方整包软件。
</details>

<details>
<summary>5. GPL 和 MIT 最大的区别是什么？</summary>

GPL 是强 copyleft：分发衍生作品时必须以 GPL 开放源码；MIT 是宽松许可：保留版权与许可声明后，可以闭源分发。内部使用通常不触发 GPL 的分发义务，但 AGPL 会把“提供网络服务”也算进去。
</details>

<details>
<summary>6. 为什么“内存比 SSD 快约 1000 倍”会影响系统设计？</summary>

因为数据库、缓存、消息队列的很多设计都是在“把热数据放在更快的一层”。理解层级后，你就知道为什么要加 Redis、为什么要建索引、为什么跨地域调用要尽量合并。
</details>

<details>
<summary>7. `0.0.0.0:22` 和 `127.0.0.1:3000` 有什么区别？</summary>

`0.0.0.0` 表示监听所有网卡，外部机器可以连；`127.0.0.1` 只监听本机回环，外部连不上。把数据库、内部 API 绑定在 `127.0.0.1` 是常见的安全做法。
</details>

<details>
<summary>8. VPS 上为什么看不到 BIOS 画面？</summary>

因为 UEFI/GRUB 阶段由云厂商的虚拟化平台完成，你拿到的是一台已经启动到内核的虚拟机。你能验证的是内核日志、systemd 服务、sshd 状态。
</details>

## 3.11 延伸阅读

- OSTEP《操作系统导论》：<https://pages.cs.wisc.edu/~remzi/OSTEP/>，重点读“进程”“虚拟内存”“文件系统”三部分。
- `missing-semester-cn`：<https://github.com/missing-semester-cn/missing-semester-cn.github.io>，补 Shell 与工具链。
- `dunwu/linux-tutorial`：<https://github.com/dunwu/linux-tutorial>，中文命令与运维速查。
- 内核选读：`0xAX/linux-insides`：<https://github.com/0xAX/linux-insides>，等第 12 章学完再看。
- 发行版图标：Simple Icons，<https://simpleicons.org/>，CC0 1.0；品牌商标归各自所有者。

上一章：[第 2 章 安装 Linux](02-安装Linux.md) · 下一章：[第 4 章 接管一台服务器](04-接管一台服务器.md)
