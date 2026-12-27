# 第 59 章 Linux 软件、进程、服务和日志

服务器上装了哪些软件、某个程序有没有在跑、它占了多少内存、失败了在哪看日志，这些问题每天都在部署时出现。

本章把软件包管理、进程观察、systemd 服务和日志查看拆成一个个可复制的小操作。

示例命令以 Ubuntu 24.04 为准，练习时可以逐条执行，但涉及安装、停止和清理的命令要先看清说明，再在虚拟机或练习主机上执行。

![软件包、systemd 服务、进程和日志之间的关系](../assets/15-linux-systemd-process.png)

*图 1：apt 负责安装软件包，systemd 负责拉起服务进程，进程把日志交给 journald。*

## 先用一句话理解 apt

`apt` 是 Ubuntu 的软件包管理命令行工具。

它从一个或多个软件仓库读取“有哪些包、版本是多少、依赖哪些包”的索引，再帮你下载、安装、升级或删除软件包。

服务器上安装 Node.js 构建工具、Nginx、curl、PostgreSQL 客户端等，通常都通过它完成。

apt 是 Debian 和 Ubuntu 家族的包管理工具；如果你在 CentOS、RHEL 或 Fedora 上，对应的工具是 yum 或 dnf。

本书的主线服务器固定为 Ubuntu 24.04，所以后续只用 apt，不把两套命令混在一起练。

apt 有两种容易混淆的文件：仓库索引和已安装的软件包。

`apt update` 更新的是索引，不安装新版本；`apt upgrade` 才根据索引升级已安装的软件。

很多新手把这两步说反，结果看到“有 20 个包可以升级”却不知道下一步做什么。

```bash
apt --version
apt --help | head
ls /etc/apt/sources.list.d
```

第一条看 apt 版本，第二条看常用选项，第三条看额外仓库配置文件。
执行后只是读取信息，不修改系统。

如果 `apt --version` 提示 command not found，先确认你登录的是 Ubuntu，而不是 macOS 或精简容器。

会议室项目镜像的构建阶段会装少量软件，生产容器里尽量不装无关包。

## apt 命令逐项练习

### `apt update`：刷新软件仓库索引

白话说法：apt 先问仓库“最近有哪些包和版本”，把目录写在本地。
它不改变已安装的版本。

```text
sudo apt update
```

![菜鸟教程公开的 apt update 演示截图](../assets/15-apt-update-runoob.png)

*图 2：刷新软件包索引。*
*菜鸟教程公开截图，旧版终端，仅用于看命令和结果关系，不代表本教程环境结果。*

执行后重点看三类行：`Hit` 表示索引没有变化，`Get` 表示下载了新索引，最后的 `Fetched` 显示下载量。

如果出现 `Ign` 或网络错误，先检查 DNS、代理和 `/etc/apt/sources.list.d/` 中是否配置了失效仓库。

常见失败有四种：

- 忘记 `sudo` 会提示权限不足。
- 另一个 apt 进程正在运行会提示 `Could not get lock /var/lib/dpkg/lock-frontend`。
- 仓库签名过期会提示 `NO_PUBKEY`。
- 磁盘满会提示 `No space left on device`。

先修原因，不要强行删除 `/var/lib/dpkg/lock-*`，那可能让包数据库损坏。

在会议室项目里，每次在服务器上安装新工具前先 `apt update`，能避免“包版本太旧找不到”的假故障。

Docker 的 apt 安装也要求刷新索引，但软件源配置在第 62 章单独讲。

### `apt upgrade`：升级已安装的软件包

白话说法：按照刚刷新的索引，把已安装的包升级到仓库提供的新版本。

```text
sudo apt upgrade
```

![菜鸟教程公开的 apt upgrade 演示截图](../assets/15-apt-upgrade-runoob.png)

*图 3：升级已安装的软件包。*
*菜鸟教程公开截图，旧版终端，仅用于看命令和结果关系。*

执行后 apt 会列出待升级包大小，并询问是否继续。
输入 `y` 回车才会下载安装。

重点看顶部“The following packages will be upgraded”和底部“upgraded, newly installed, to remove”，后者如果出现不认识的删除项，先中止。

常用参数：

| 参数 | 作用 | 什么时候用 |
| --- | --- | --- |
| `-y` / `--yes` | 自动回答 yes | 只在确认变更列表的脚本里使用 |
| `--dry-run` | 只模拟，不真正执行 | 先看会改哪些包 |
| `--with-new-pkgs` | 允许安装新依赖 | 新版本需要新增依赖时 |
| `--only-upgrade` | 只升级已安装的包 | 和 `apt install` 合用，避免顺带安装 |
| `--no-upgrade` | 已安装就不升级 | 只做安装检查时 |

![菜鸟教程公开的 --only-upgrade 演示截图](../assets/15-apt-only-upgrade-runoob.png)

*图 4：使用 `--only-upgrade` 限制升级范围。*
*菜鸟教程公开截图，旧版终端，仅用于看命令和结果关系。*

![菜鸟教程公开的 --no-upgrade 演示截图](../assets/15-apt-no-upgrade-runoob.png)

*图 5：使用 `--no-upgrade` 时，已安装的包不重复升级。*
*菜鸟教程公开截图，旧版终端，仅用于看命令和结果关系。*

失败边界是升级生产服务器上的数据库或运行时可能引入兼容变化，不能看到有更新就无脑 `upgrade`。

会议室项目在真正上线时先看 release notes，先在测试环境验证，再安排维护窗口。

### `apt install`：安装软件包

白话说法：把指定软件包以及它缺少的依赖装到系统里。

```text
sudo apt install 包名
```

```bash
sudo apt install curl
```

![菜鸟教程公开的 apt install 演示截图](../assets/15-apt-install-runoob.png)

*图 6：安装 curl。*
*菜鸟教程公开截图，旧版终端，仅用于看命令和结果关系。*

执行后 apt 会解析依赖，列出“newly installed”“upgraded”“to remove”三组包名，再询问确认。

成功后可以用 `curl --version` 验证命令是否存在。

若提示 `Unable to locate package`，先执行 `apt update` 并确认包名拼写；若提示依赖冲突，先看完整输出，不要连续重试覆盖提示。

常用参数：

| 参数 | 作用 | 边界 |
| --- | --- | --- |
| `-y` | 自动确认 | 先看清包列表 |
| `--no-install-recommends` | 不安装推荐包 | 镜像构建时可减小体积 |
| `--reinstall` | 重装已安装包 | 只在文件损坏时考虑 |
| `--dry-run` | 演练 | 推荐先跑 |
| `=版本号` | 指定版本 | 需要该版本仍在仓库中 |

会议室项目的 Node 构建镜像里安装 curl 方便健康检查，但运行镜像应只保留运行所需内容。

宿主机上装 `curl`、`ca-certificates` 等基础工具前，也要记录在部署文档里，别人才能复现。

### `apt remove`、`apt purge` 与 `apt autoremove`

白话说法：`remove` 卸掉程序但通常留下配置，`purge` 连配置一起删，`autoremove` 清掉不再被依赖的自动安装包。

```bash
sudo apt remove curl
sudo apt purge curl
sudo apt autoremove
```

![菜鸟教程公开的 apt remove 演示截图](../assets/15-apt-remove-runoob.png)

*图 7：卸载软件包。*
*菜鸟教程公开截图，旧版终端，仅用于看命令和结果关系。*

![菜鸟教程公开的 apt autoremove 演示截图](../assets/15-apt-autoremove-runoob.png)

*图 8：清理不再需要的自动安装依赖。*
*菜鸟教程公开截图，旧版终端，仅用于看命令和结果关系。*

执行 `remove` 或 `purge` 前先看它列出的包，确认不包含正在运行的服务依赖。

`autoremove` 前先用 `apt autoremove --dry-run` 看清单。

失败边界是不要在生产机上随意 `purge` 基础运行库，也不要为了腾空间删掉数据库客户端或容器运行时。

会议室项目迁移到新版本时，旧版本的构建工具可以清理，但清理前先确认没有回滚脚本依赖它。

练习时可以安装再卸载 `cowsay` 这类无关键包，观察每一步的输出和配置残留。

### `apt search`、`apt show` 与 `apt list`

白话说法：不知道包名时先搜索，不确定用途时先看详情，已经装了的包可以列出。

```bash
apt search nginx
apt show nginx
apt list --installed | head
apt list --upgradable
```

![菜鸟教程公开的 apt search 演示截图](../assets/15-apt-search-runoob.png)

*图 9：搜索软件包。*
*菜鸟教程公开截图，旧版终端，仅用于看命令和结果关系。*

![菜鸟教程公开的 apt show 演示截图](../assets/15-apt-show-runoob.png)

*图 10：查看包详情。*
*菜鸟教程公开截图，旧版终端，仅用于看命令和结果关系。*

![菜鸟教程公开的 apt list --upgradable 演示截图](../assets/15-apt-list-upgradable-runoob.png)

*图 11：列出可升级的包。*
*菜鸟教程公开截图，旧版终端，仅用于看命令和结果关系。*

`apt search` 的关键词会匹配包名和描述，结果可能很多；`apt show` 可以看版本、依赖、安装后大小和来源仓库。

`apt list --installed` 输出很长，通常配合 `grep` 或 `less` 使用。

执行后若结果为空，可能是索引还没更新，或者仓库里确实没有这个名字。

会议室项目安装前先 `apt show` 看替代包和版本，避免把无关的桌面组件装到服务器。

### `apt-cache policy`：确认版本来自哪个仓库

```bash
apt-cache policy nginx
```

输出会显示已安装版本、候选版本以及各仓库的优先级。

安装 Docker 时常用它确认候选版本来自 Docker 官方仓库，而不是 Ubuntu 自带的旧版本。

如果候选版本和你预期的不一致，先检查软件源文件和优先级，不要直接强制安装。

## 进程：谁正在运行

程序安装在磁盘上只是文件，运行起来才会变成进程。
进程有 PID、父进程 PPID、所属用户、CPU 和内存占用以及启动命令。

服务启动失败、端口被占用、内存飙升，最后都要落到具体的进程上。

### `ps`：拍一张进程快照

`ps` 显示当前进程的静态快照。
它不会持续刷新，适合查一次就结束。

```text
ps [选项]
```

```bash
ps -ef
ps aux
ps -ef | grep node
pgrep -af node
```

| 写法 | 作用 | 看什么 |
| --- | --- | --- |
| `ps -ef` | 显示所有进程及父子关系 | PID、PPID、UID、命令 |
| `ps aux` | BSD 风格，显示 CPU、内存等 | `%CPU`、`%MEM`、`COMMAND` |
| `ps -p PID -o pid,ppid,user,cmd` | 只看指定进程并选列 | 查一个进程的详情 |
| `pgrep -af 关键词` | 按名称列 PID 和完整命令 | 避免 `grep` 匹配到自己 |
| `ps -o pid,ppid,stat,etime,cmd -p PID` | 看状态和运行时长 | 诊断僵尸进程 |

执行 `ps -ef | grep node` 时，最后一列如果是 `[node] <defunct>`，表示进程已经结束但父进程还没回收，叫僵尸进程；不要用 `kill -9` 去“杀掉”它，要找到父进程处理。

`pgrep -af node` 还会匹配你自己的 shell 命令，看到不认识的 PID 时用 `ps -p PID -o pid,ppid,user,cmd` 再确认。

会议室项目的 Node 进程直接跑在宿主机上时，`ps` 能看到 `node dist/main`。

如果跑在容器里，宿主机看到的是容器运行时和子进程；此时应优先用 `docker ps` 和 `docker exec`，不要在宿主机上随便杀子进程。

### `top` 与 `uptime`：持续看负载

```bash
top
top -o %MEM
```

`top` 默认每几秒刷新一次，按 `q` 退出，按 `P` 按 CPU 排序，按 `M` 按内存排序。

顶部一行有 `load average`，三个数字分别是过去 1、5、15 分钟的平均负载。

`uptime` 可以用一行输出同样三个数字。
负载高低要和 CPU 核数一起看，不能看到 2.0 就断言服务器卡死。

`top` 里重点看 `%Cpu(s)` 的 `id` 空闲比例、`MiB Mem` 的可用内存、`RES` 常驻内存。

失败边界是 `top` 显示瞬时状态，一个定时任务会在几秒内把 CPU 拉高，不要只凭一帧下结论。

会议室项目的统计任务如果突然把 CPU 占满，先看是哪个 PID，再看它执行的命令和最近改动。

### `kill`：向进程发送信号

`kill` 不是只有“强制杀进程”一种用法。

它默认发送 `TERM` 信号，意思是请进程自己收尾退出；`KILL` 信号才由内核立即终止，程序没有机会保存或清理。

```text
kill [-信号] PID
```

```bash
kill -TERM 12345
kill -HUP 12345
kill -9 12345
kill -l
```

| 信号 | 数字 | 含义 | 什么时候用 |
| --- | --- | --- | --- |
| `TERM` | 15 | 请求进程优雅退出 | 首选 |
| `INT` | 2 | 类似按 Ctrl+C | 前台交互程序 |
| `HUP` | 1 | 重载或挂断 | 某些守护进程重载配置 |
| `KILL` | 9 | 立即终止，不能忽略 | 只在前几种无效时使用 |
| `0` | 0 | 只检查进程是否存在 | 脚本判断存活 |

执行前必须先用 `ps -p PID -o pid,user,cmd` 确认这个 PID 是你要停的进程，并核对它属于哪个用户。

`kill -9` 可能留下半写入文件、未释放的锁或孤儿子进程，所以只作为最后手段。

`kill -0 PID` 不发送信号，只检查权限和进程是否存在，常用于脚本健康判断。

会议室项目的 API 接收 `SIGTERM` 后应该停止接收新请求，等待当前请求结束，再关闭数据库连接。

第 120 章会展开优雅退出；这里先建立“停进程要给它收尾时间”的意识。

### 前后台任务：`jobs`、`bg`、`fg`

在交互式 Shell 里运行一个耗时命令，可以按 `Ctrl+Z` 暂停，再用 `bg` 放到后台，用 `fg` 调回前台。

`&` 在命令末尾直接放到后台。

```bash
sleep 300 &
jobs
fg %1
```

执行 `jobs` 会列出当前 Shell 的后台作业号和状态。
`%1` 是作业号，不是 PID。

关闭 SSH 窗口后，普通后台作业通常也会收到挂断信号；需要长期运行的服务交给 systemd 或 Docker，不要用 `nohup` 硬撑成生产服务。

失败边界是暂停的进程仍占内存，忘记处理会让端口一直被占用。

## systemd：让服务在后台有秩序地运行

systemd 是 Ubuntu 的初始化系统和服务管理器。
它负责开机启动服务、崩溃重启、收集状态和日志。

和手工 `node dist/main &` 相比，systemd 服务有明确的用户、工作目录、环境文件、重启策略和停止信号。

![systemd 管理服务进程和日志的层次](../assets/15-linux-systemd-process.png)

*图 12：systemd 根据 unit 启动进程，运行状态和退出信息进入 journal。*

### `systemctl status`：服务现在好不好

```text
systemctl status 服务名
```

```bash
systemctl status nginx
systemctl status ssh
systemctl status docker
```

输出里最关键的是 `Active:` 一行：`active (running)` 表示正在运行，`inactive (dead)` 表示未启动，`failed` 表示启动或运行失败。

下面还会显示主 PID、内存、启动时间和最近几行日志。
按 `q` 退出分页。

如果提示 `Unit nginx.service could not be found`，说明系统里没有这个 unit，可能是软件未安装、服务名写错，或者它实际运行在 Docker 容器里。

会议室项目里 Nginx 可能跑在宿主机，也可能跑在容器，先用 `systemctl status` 和 `docker ps` 分辨位置。

### `systemctl start`、`stop`、`restart`、`reload`

```bash
sudo systemctl start nginx
sudo systemctl stop nginx
sudo systemctl restart nginx
sudo systemctl reload nginx
```

| 子命令 | 做什么 | 什么时候用 |
| --- | --- | --- |
| `start` | 启动当前停止的服务 | 安装后或手动停止后 |
| `stop` | 停止服务 | 维护、排障、切换版本 |
| `restart` | 停止再启动 | 配置或程序更新后 |
| `reload` | 让支持的进程重读配置 | 改 Nginx 配置且进程支持热加载 |
| `try-restart` | 仅在运行中才重启 | 不想拉起已停服务时 |

执行后立刻用 `systemctl status 服务名` 看 `Active` 和最近日志。

`reload` 失败最常见的原因是配置语法错误，先运行 `nginx -t` 验证再 reload。

不要在完全不知道服务是什么的情况下 `stop` 数据库或 SSH；`sshd` 被你停掉后可能无法再远程登录。

### `systemctl enable`、`disable` 与 `is-active`

```bash
sudo systemctl enable nginx
sudo systemctl disable nginx
systemctl is-active nginx
systemctl is-enabled nginx
```

`enable` 设置开机自启，不会立刻启动当前服务；`start` 立刻启动，不会自动设置开机自启。

`is-active` 输出 `active` 或 `inactive`，`is-enabled` 输出 `enabled` 或 `disabled`，它们的退出码也适合写脚本。

执行后要看状态文本，不能只看命令有没有报错。
会议室项目上线时，部署文档要写清哪些服务应设为 `enabled`，哪些按需启动。

### `systemctl daemon-reload` 与 unit 文件位置

systemd 的 unit 文件通常在 `/etc/systemd/system/`（管理员自定义）和 `/usr/lib/systemd/system/`（软件包自带）。

修改 unit 文件后必须先 `sudo systemctl daemon-reload`，再 `restart` 服务，否则 systemd 还在使用旧配置。

```bash
systemctl cat nginx
systemctl list-units --type=service --state=running
sudo systemctl daemon-reload
```

`systemctl cat` 会叠加显示服务的所有 unit 片段，适合查看实际生效的配置。

执行 `daemon-reload` 后没有输出是正常的。

失败边界是不要直接编辑 `/usr/lib/systemd/system` 下软件包自带文件，升级会被覆盖；自定义服务写到 `/etc/systemd/system/` 并起清晰名字。

### 写一个最小 systemd 服务

下面示例把会议室 API 当作一个本地 Node 进程托给 systemd。

假设构建产物是 `/opt/meeting-api/dist/main.js`，运行用户是 `meetingapi`，环境文件在 `/opt/meeting-api/config/app.env`。

先在练习机上确认 Node 路径，再创建 unit 文件。

```ini
[Unit]
Description=Meeting Room API
After=network.target

[Service]
Type=simple
User=meetingapi
Group=meetingapp
WorkingDirectory=/opt/meeting-api
EnvironmentFile=/opt/meeting-api/config/app.env
ExecStart=/usr/bin/node /opt/meeting-api/dist/main.js
Restart=on-failure
RestartSec=3
TimeoutStopSec=30
KillSignal=SIGTERM

[Install]
WantedBy=multi-user.target
```

把这个文件保存为 `/etc/systemd/system/meeting-api.service`，然后加载并启动：

```bash
sudo systemctl daemon-reload
sudo systemctl start meeting-api
sudo systemctl status meeting-api
```

`WorkingDirectory` 决定相对路径的起点，`EnvironmentFile` 提供环境变量，`User` 和 `Group` 决定进程权限，`ExecStart` 必须写绝对路径。

`Restart=on-failure` 表示非正常退出才重启，`KillSignal=SIGTERM` 让程序有机会优雅退出。

失败时先看 `systemctl status` 的 `ExecStart` 和退出码，再看 `journalctl -u meeting-api`。

这只是一个最小示例，真实项目还要考虑依赖服务和健康检查，第 120 章会继续完善。

## journalctl：查 systemd 和内核日志

`journalctl` 读取 journald 收集的日志。

服务启动失败的详细原因通常不在 `systemctl status` 的几行摘要里，而在 journal 中。

```text
journalctl [选项]
```

```bash
journalctl -u meeting-api -n 50 --no-pager
journalctl -u meeting-api -f
journalctl -u meeting-api --since "10 minutes ago"
journalctl --disk-usage
```

| 选项 | 作用 | 使用提示 |
| --- | --- | --- |
| `-u 服务名` | 只看某个 systemd unit | 最常用 |
| `-n 数字` | 最后 N 行 | 先看最近日志 |
| `-f` | 持续跟踪新日志 | Ctrl+C 退出 |
| `--since` / `--until` | 按时间范围过滤 | 支持 `10 minutes ago` |
| `-p err` | 只看错误级别 | 快速筛选 |
| `--no-pager` | 不分页直接输出 | 管道和复制时使用 |
| `--disk-usage` | 查看 journal 占用 | 磁盘排查 |

`journalctl -u meeting-api -f` 适合一边请求接口一边看日志，但不要把包含令牌的完整请求体打到日志里。

若提示 `No journal files were found`，先确认服务是否用 systemd 启动，以及 journal 是否被容器或宿主机隔离。

清理 journal 用 `sudo journalctl --vacuum-time=7d` 这类受限命令，先看 `--disk-usage`，不要直接删 `/var/log/journal`。

会议室项目如果 API 运行在 Docker 容器里，日志先用 `docker logs` 看；运行在 systemd 下则用 `journalctl -u`。

两套日志入口不要混着查，否则会误以为“没有日志”。

## 磁盘、内存和系统概况

![df、du、free 和 uptime 回答不同的问题](../assets/15-linux-resources.png)

*图 13：磁盘空间看 df，目录占用看 du，内存看 free，系统负载看 uptime。*

### `df`：文件系统还有多少空间

```bash
df -h
df -h /
df -i
```

| 选项 | 作用 | 看什么 |
| --- | --- | --- |
| `-h` | 人类可读单位 | 常规检查 |
| `-T` | 显示文件系统类型 | 区分 overlay、ext4、xfs |
| `-i` | 显示 inode 使用量 | 有空间却无法创建文件时查 |
| `-a` | 包括伪文件系统 | 一般只看真实挂载 |

`df -h` 的 `Use%` 接近 100% 时，写入日志、数据库、镜像都会失败。

`df -i` 的 inode 用尽也会报 `No space left on device`，但 `df -h` 可能还有空间。

失败边界是 `df` 看的是文件系统总量，不告诉你具体哪个目录占满，下一步用 `du`。

### `du`：哪个目录占了多少

```bash
du -sh /var/log
du -h --max-depth=1 /var/log | sort -h
du -sh /opt/meeting-api/* 2>/dev/null
```

`-s` 汇总，`-h` 可读单位，`--max-depth=1` 只看一层子目录。

`sort -h` 按人类可读大小排序，最大的通常在最后。

执行时权限不足的目录会输出 `Permission denied`，可以加 `sudo` 或重定向 `2>/dev/null`。

不要看到大目录就直接 `rm -rf`，先确认它是不是数据库卷、正在写的日志或备份。

会议室项目常见占用来自上传文件、Docker 镜像层、数据库卷和日志。

第 67 章会讲 Docker 的清理边界，第 117 章上线和第 122 章备份恢复会继续讲保留与恢复策略。

### `free`：内存和交换空间

```bash
free -h
free -m
cat /proc/meminfo | head
```

重点看 `available` 而不是 `free`。

Linux 会把空闲内存用于缓存，`buff/cache` 高不一定是内存泄漏；`available` 表示还能给新进程使用的大致内存。

`swap` 使用量持续增长，说明物理内存不够。

执行后若看到 OOM 或服务被 killed，结合 `dmesg -T | grep -i oom` 查内核日志，但不要随意改 swap 或内核参数。

### `lsblk`、`nproc` 与 `lscpu`

```bash
lsblk
nproc
lscpu | head -20
```

`lsblk` 看块设备和挂载点，`nproc` 看可用 CPU 核数，`lscpu` 看架构、型号和虚拟化信息。

会议室项目估算容器资源时，先知道主机有几核、多少内存，再分配 PostgreSQL 和 Node 的限制，不能在小机器上无上限地开多个容器。

### `fdisk`、`mkfs`、`fsck`、`mount` 与 `umount`：磁盘管理的其余动作

磁盘管理常拆成几个动作，最常用的三个命令是 `df`、`du` 和 `fdisk`。

| 命令 | 英文全称 | 作用 |
| --- | --- | --- |
| `df` | disk free | 列出文件系统的整体磁盘使用量 |
| `du` | disk used | 检查某个目录占用了多少磁盘空间 |
| `fdisk` | — | 查看和管理磁盘分区表 |
| `mkfs` | make filesystem | 在分区上建立文件系统（格式化） |
| `fsck` | file system check | 检查并修复不一致的文件系统 |
| `mount` / `umount` | — | 挂载、卸载文件系统 |

`fdisk -l` 列出系统能识别到的磁盘和分区，只读不改。

`sudo fdisk /dev/<磁盘设备名>` 进入交互式分区界面：`n` 新建分区，`d` 删除分区，`p` 打印分区表，`w` 写入并退出，`q` 不保存退出。

对正在使用的系统盘做分区操作可能直接毁掉系统，只在临时练习盘或虚拟机上演练。

分区建好后要格式化：`sudo mkfs -t ext4 /dev/<分区设备名>`，`-t` 指定文件系统类型；Ubuntu 上常见的类型是 `ext4`。

`sudo fsck -t ext4 /dev/<分区设备名>` 检查文件系统的一致性，通常在文件系统没有挂载时执行。

对已经挂载、正在读写的分区运行 fsck 可能造成损坏，开机时系统会自动检查上次未正常卸载的分区。

挂载就是把分区接到目录树上：`sudo mount /dev/<分区设备名> /mnt/<挂载点>`；卸载用 `sudo umount /mnt/<挂载点>`。

报 `target is busy` 说明还有进程或当前目录在使用挂载点，先 `cd` 出来，再用 `lsof` 或 `fuser -m` 查谁占用。

会议室项目的服务器上，云厂商往往已经把系统盘和挂载配置好，日常只要会用 `df` 和 `du` 看空间；需要加数据盘时，按云厂商文档挂载，并把开机自动挂载写进 `/etc/fstab`。

## 完整示例：安装一个工具并托给 systemd 观察

以下示例在练习主机上执行。
它先查包信息，再安装 `curl`，接着用一个临时 unit 运行简单命令，最后查看日志并清理。

不要在生产机上创建名为 `meeting-demo` 的假服务。

```bash
apt-cache policy curl
sudo apt update
sudo apt install -y curl
curl --version
```

安装完成后，`command -v curl` 应指向 `/usr/bin/curl`。

若安装失败，按前面的顺序检查权限、锁、网络和磁盘。
接下来创建一个最小 unit：

```bash
sudo tee /etc/systemd/system/meeting-demo.service >/dev/null <<'EOF'
[Unit]
Description=Meeting demo unit
After=network.target

[Service]
Type=oneshot
ExecStart=/usr/bin/curl -fsS https://example.com
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl start meeting-demo
sudo systemctl status meeting-demo --no-pager
journalctl -u meeting-demo -n 20 --no-pager
```

`Type=oneshot` 适合执行一次就退出的任务，`RemainAfterExit=yes` 让它在退出后仍显示为 active。

最后清理：

```bash
sudo systemctl disable --now meeting-demo
sudo rm /etc/systemd/system/meeting-demo.service
sudo systemctl daemon-reload
```

这一组命令把 apt 安装、systemd 状态、journal 日志串起来。

执行时如果某一步失败，先看那条命令自己的提示，不要直接把后面的命令全部重跑。

尤其是 `rm` 那一步，必须先确认路径是刚才创建的临时 unit。

## 边界与常见错误

### 把 `apt update` 当成升级

`apt update` 只刷新索引，不升级已安装的包。
看到“有包可以升级”后，要再执行 `apt upgrade`。

反过来，如果只想升级已安装的包，可以使用 `sudo apt upgrade --only-upgrade`，不要用 `apt install 包名` 意外安装新包。

### 用 `kill -9` 代替排查

`kill -9` 会让进程突然消失，可能留下未写完的文件和锁。

先查 `systemctl status`、日志和端口，再尝试 `systemctl stop` 或 `kill -TERM`。

会议室 API 收到 `SIGTERM` 后需要完成收尾，直接 `-9` 会让正在提交的预订事务中断。

### 在容器里用 systemctl

普通 Docker 容器通常没有 systemd 作为 PID 1，运行 `systemctl` 会报 `System has not been booted with systemd`。

容器里的服务用容器主进程管理和 `docker logs` 查看；宿主机上的服务才用 `systemctl`。

第 61、62 章会讲清宿主和容器的边界。

### 磁盘满时删除正在使用的文件

删除日志文件后空间不一定立刻释放，因为进程还持有文件句柄。
正确做法是让日志轮转，或重启写入该文件的进程。

用 `lsof +L1` 可以找到已删除但仍被占用的文件，确认后再处理。
会议室项目要限制日志大小，避免把磁盘写满。

## 和会议室预订项目的关系

部署会议室项目时，先用 `apt` 安装必要的系统工具和 Docker 仓库依赖，再用 `systemctl status docker` 确认容器运行时正常。

服务状态用 `ps`、`ss` 和 `journalctl` 检查，主机资源用 `df`、`du`、`free` 查看。

API 运行在 Docker 里时，日志看 `docker logs`；运行在 systemd 里时，日志看 `journalctl -u`。

两条路径不要混。

第 60 章会继续往网络层走，查看端口监听、SSH 登录、DNS 和防火墙；第 61 章会把这里学到的软件、进程、日志概念映射到 Docker 容器里。

现在你只需要做到：每敲一条命令，知道它是在改软件包、改进程、看服务状态，还是看资源。

## 本章小结

- `apt update` 刷新索引，`apt upgrade` 升级包，`apt install` 安装。
- `apt remove`、`apt purge`、`apt autoremove` 负责卸载和清理。
- `apt search`、`apt show`、`apt list` 用来查询软件包。
- 进程用 `ps`、`pgrep`、`top` 观察，用 `kill` 发送信号。
- 停进程优先用 `TERM`，让它有机会优雅退出。
- `systemctl` 管理服务生命周期，`journalctl` 查看日志。
- `df`、`du`、`free`、`uptime` 分别回答磁盘、目录、内存和负载问题。
- `fdisk` 管分区，`mkfs` 建文件系统，`fsck` 做检查，`mount` 和 `umount` 挂载与卸载。

## 参考链接

- [菜鸟教程：Linux apt 命令](https://www.runoob.com/linux/linux-comm-apt.html)
- [菜鸟教程：Linux yum 命令](https://www.runoob.com/linux/linux-yum.html)
- [菜鸟教程：Linux 磁盘管理](https://www.runoob.com/linux/linux-filesystem.html)
- [Ubuntu Server documentation：Package management](https://documentation.ubuntu.com/server/how-to/software/package-management/)
- [Ubuntu Server documentation：Software management](https://documentation.ubuntu.com/server/how-to/software/)
- [systemctl manual](https://www.freedesktop.org/software/systemd/man/latest/systemctl.html)
- [journalctl manual](https://www.freedesktop.org/software/systemd/man/latest/journalctl.html)
- [Linux man-pages：signal](https://man7.org/linux/man-pages/man7/signal.7.html)
- [procps-ng：ps](https://man7.org/linux/man-pages/man1/ps.1.html)

---

← [第 58 章 Linux 用户、组和权限](58-Linux用户组与权限.md) · [返回教程目录](../README.md) · [第 60 章 SSH、域名、DNS、端口和防火墙](60-SSH域名DNS端口与防火墙.md) →
