# 第 2 章 安装 Linux

纸上看得再多，也不如自己装一台。装完之后，你会有三个东西：一个能登录的账号、一台可以随便折腾的机器、一份随时能恢复的快照。后面所有章节都默认你已经拥有这三样。

这一章给三条安装路线：本地虚拟机、云服务器、Windows 的 WSL2。三条路最后都落到同一个结果——打开终端，能用普通用户执行 `sudo`，能用 SSH 连上去。

## 2.1 三条路怎么选

| 路线 | 适合谁 | 优点 | 代价 | 能不能练 SSH |
|---|---|---|---|---|
| 本地虚拟机 | 第一次装、想练分区和救援 | 免费，快照随便打，装坏了删掉重来 | 占内存，需要下载 ISO | 能，走 NAT 端口转发或桥接 |
| 云服务器 | 要练真实上线、域名、HTTPS | 有公网 IP，关机不丢数据，控制台能救援 | 每月几美元，误操作会影响线上 | 能，这是最真实的环境 |
| WSL2 | Windows 用户、只想练命令 | 几分钟装好，和 Windows 文件互通 | 不是完整服务器，开机链路和网络与 VPS 不同 | 不建议，端口和 systemd 有差异 |

学习顺序建议：先用虚拟机或 WSL2 把命令练熟，再买一台最便宜的 VPS 做第 4 章之后的实验。只装 WSL2 也能学完前 19 章，但第 20 章的上线流程必须在真实公网机器上做。

![图 2-1 三条安装路线都通向同一台可登录的 Ubuntu](assets/ch02/ch02-install-paths.svg)

图 2-1 三条安装路线都通向同一台可登录的 Ubuntu。结论：路线可以不同，验收标准相同：普通用户能登录、能 `sudo`、能联网装包、能打快照。

## 2.2 路线一：本地虚拟机装 Ubuntu Server

准备三样东西：

1. 虚拟化软件：macOS 用 UTM 或 VMware Fusion，Windows 用 VMware Workstation Player 或 VirtualBox。
2. Ubuntu Server 24.04 LTS 的 ISO：到 <https://ubuntu.com/download/server> 下载，文件名类似 `ubuntu-24.04.3-live-server-amd64.iso`。
3. 机器资源：2 核 CPU、4 GB 内存、25 GB 磁盘。低于 2 GB 内存，`apt` 和 Node 构建会很难受。

新建虚拟机时，几个选项这样选：

| 选项 | 选什么 | 原因 |
|---|---|---|
| 固件 | UEFI | 和现在的 VPS 一致，后面讲 GRUB 时对得上 |
| CPU / 内存 | 2 核 / 4 GB | 少于 2 GB，`npm ci` 容易 OOM |
| 磁盘 | 25 GB，单文件 | 够装系统、Node、Nginx 和一个 SQLite 库 |
| 网络 | NAT | 默认能出网；要从宿主机 SSH，需要加端口转发 |
| 显示 | 不装桌面 | 服务器版只有文本界面，正好练命令行 |

启动后进入安装器，按下面的顺序走：

1. 语言选 English。不是不能用中文，而是报错信息、日志、搜索结果都是英文，早适应早省事。
2. 键盘布局默认即可。
3. 安装类型选 `Ubuntu Server`，不要勾选额外的 snap 套件。
4. 网络保持 DHCP，记下安装器显示的 IP。
5. 存储选 `Use an entire disk`，并勾选 `Set up this disk as an LVM group`。LVM 后面可以在线扩容，第 14 章会用到。
6. 设置用户名。不要用 `root`，填一个普通用户，例如 `deploy`，密码设长一点。
7. 勾选 `Install OpenSSH server`。不勾的话，装完还要手动装。
8. 不要选任何“Featured Server Snaps”，装完系统再说。

安装完成后重启，用刚才的普通用户登录。先跑一组体检命令：

```bash
whoami
hostname
ip -brief address
df -h /
free -h
timedatectl
systemctl --failed
```

预期能看到：`whoami` 输出你的用户名；`ip` 里有一块 `enp0s1` 或 `ens33` 之类的主网卡；`df -h /` 的可用空间大于 15G；`free -h` 的内存接近 4G；`timedatectl` 显示 `System clock synchronized: yes`；`systemctl --failed` 输出 `0 loaded units listed`。

有一项不对，先别往下走。时间不同步会让 HTTPS 证书校验失败，内存不足会让后面的构建莫名其妙被杀掉。

### 从宿主机 SSH 进虚拟机

NAT 模式下，宿主机不能直接访问虚拟机的 22 端口。以 VirtualBox 为例，在“设置 → 网络 → 高级 → 端口转发”加一条：

| 名称 | 协议 | 主机端口 | 子系统端口 |
|---|---|---|---|
| ssh | TCP | 2222 | 22 |

然后在宿主机执行：

```bash
ssh -p 2222 deploy@127.0.0.1
```

第一次连接会问是否信任主机指纹，输入 `yes`。能进去，说明 SSH 服务正常，第 4 章的加固可以在这台机器上练。

## 2.3 路线二：云服务器

买 VPS 时只看四个参数：镜像、区域、配置、计费方式。

- 镜像选 Ubuntu 24.04 LTS 或 Debian 12，都是 64 位。不要选带面板的镜像，面板会遮住很多你正要学的东西。
- 区域选离你近的，国内业务选国内或香港，练习选最便宜的机房即可。
- 配置 1 核 1 GB 能跑通，但 `npm ci` 和 Docker 构建会吃紧，2 核 2 GB 更稳。
- 计费选按月，练习完记得销毁实例，否则会一直扣费。

创建实例时一般会让你选登录方式：

1. **SSH 密钥**（推荐）：把本地公钥 `~/.ssh/id_ed25519.pub` 的内容粘贴进去；或者让平台生成一对，下载私钥。
2. **密码**：平台把 root 密码发到邮箱或站内信。第一次能用它登录，之后应尽快改成密钥登录。

创建完成后，在控制台做三件事：

1. 找到“防火墙 / 安全组”，确认放行 22 端口。默认通常已放行，但有些平台只放行 ICMP。
2. 给系统盘打一个快照，命名写清日期，例如 `2026-12-02-initial`。
3. 记下公网 IP 和控制台的 VNC 入口。SSH 改坏时，VNC 是唯一的门。

第一次登录：

```bash
ssh root@203.0.113.10
```

把示例 IP 换成你的公网 IP。登录后先看系统版本：

```bash
cat /etc/os-release
uname -r
```

`/etc/os-release` 里的 `VERSION_ID` 应该是 `24.04` 或 `12`；`uname -r` 是内核版本，和发行版版本不是一回事，第 3 章会解释。

> ⚠️ 不要在生产服务器上直接练分区、`mkfs`、`dd`。这些操作在虚拟机里做，云服务器只做能回滚的实验。

## 2.4 路线三：Windows 的 WSL2

Windows 10 2004 以上或 Windows 11，打开 PowerShell（管理员），执行：

```powershell
wsl --install -d Ubuntu-24.04
```

装完重启，按提示设置 Linux 用户名和密码。进入 Ubuntu 后先升级：

```bash
sudo apt update && sudo apt upgrade -y
```

WSL2 默认不启用 systemd，而第 12 章的 `systemctl` 需要它。较新的 WSL 支持在 `/etc/wsl.conf` 里打开：

```ini
[boot]
systemd=true
```

保存后，在 PowerShell 执行 `wsl --shutdown`，再重新进入。验证：

```bash
systemctl is-system-running
```

输出 `running` 或 `degraded` 都说明 systemd 已经起来；输出 `offline` 说明没生效。

WSL2 的三个限制要提前知道：

- 它的“开机”不是真实 BIOS/GRUB 流程，第 3 章的开机链路只能在虚拟机或 VPS 上观察。
- 它和 Windows 共用网络，`ip addr` 里的地址不是公网 IP，不能直接拿来练 DNS 和防火墙。
- 它没有独立的磁盘分区，第 14 章的 `lsblk`、`fdisk` 结果会和服务器不同。

所以 WSL2 适合练第 5 到 13 章的命令，不适合做上线演练。

## 2.5 安装后的统一验收

不管走哪条路，装完都做同一组检查。五项全过，才算“装好了”：

| 检查 | 命令 | 通过标准 |
|---|---|---|
| 身份 | `id` | 有普通用户，uid 不是 0 |
| 提权 | `sudo -v` | 输入自己的密码后无报错 |
| 出网 | `curl -I https://ubuntu.com` | 返回 `HTTP/2 200` 或 `301/302` |
| 包管理 | `sudo apt update` | 最后一行不是 `E:` 开头 |
| 时间 | `timedatectl` | `System clock synchronized: yes` |

再确认 SSH 服务：

```bash
systemctl is-enabled ssh
systemctl is-active ssh
ss -lntp | grep ':22'
```

`enabled` 表示开机自启，`active` 表示现在正在跑，`ss` 能看到 22 端口处于 `LISTEN`。三个结果都对，第 4 章才有意义。

## 2.6 安装阶段最容易踩的四个坑

**装完重启，屏幕显示 `No bootable device`。** 虚拟机启动顺序不对，或者安装时把引导器写到了另一块盘。进固件设置，把系统盘放到第一启动项；还不行就重装，安装时确认引导盘选的是那块 25G 的磁盘。

**SSH 连接被拒绝（`Connection refused`）。** 服务没起来，或者端口没放行。先在控制台里执行 `systemctl status ssh`，再看云厂商安全组。`Connection refused` 是“有人拒绝”，`Connection timed out` 是“包没到”，两者排查方向不同，第 16 章会细讲。

**`sudo: command not found`。** 安装时没把用户加进 sudo 组，或者用的是极简镜像。用 root 执行 `usermod -aG sudo 你的用户名`，退出重新登录。

**WSL2 里 `systemctl` 报 `System has not been booted with systemd`。** `/etc/wsl.conf` 没写对，或者改完没有 `wsl --shutdown`。改配置后必须完整重启 WSL，只关终端窗口不算。

## 2.7 实验：装一台能反复重来的机器

**前置**：虚拟化软件或云账号；Ubuntu 24.04 ISO；30 分钟。

**步骤**：

1. 按 2.2 或 2.3 装好系统，创建普通用户 `deploy`。
2. 执行 2.5 的五项检查，把输出贴到笔记里。
3. 打一个快照，命名 `installed-clean`。
4. 故意执行 `sudo systemctl stop ssh`，确认新 SSH 连接失败。
5. 用控制台或快照恢复，确认能重新登录。

**预期**：第 4 步后 `ssh` 报 `Connection refused`；恢复后能正常登录。

**验证**：`systemctl is-active ssh` 回到 `active`，`ss -lntp` 重新看到 22 端口。

这个实验的意义不是学会停服务，而是提前体验一次“改坏了怎么回来”。后面每次动 `sshd`、防火墙、分区之前，都先问自己：快照在哪，控制台能不能进。

## 2.8 自测

1. 虚拟机网络选 NAT 时，宿主机为什么要做端口转发才能 SSH？
2. `uname -r` 和 `/etc/os-release` 里的版本号分别代表什么？
3. WSL2 为什么不适合练第 3 章的开机链路？
4. `Connection refused` 和 `Connection timed out` 的排查方向有什么不同？
5. 安装完成后，哪五项检查能证明系统“真的可用”？

## 2.9 延伸阅读

- Ubuntu Server 官方安装文档：<https://ubuntu.com/server/docs/installation>
- WSL 官方文档：<https://learn.microsoft.com/windows/wsl/>
- Debian 安装手册：<https://www.debian.org/releases/stable/amd64/>

上一章：[第 1 章 什么是 Linux](01-什么是Linux.md) · 下一章：[第 3 章 Linux 概述](03-Linux概述.md)
