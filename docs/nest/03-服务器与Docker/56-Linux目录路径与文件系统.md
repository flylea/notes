# 第 56 章 Linux 目录、路径与文件系统

在 Windows 或 macOS 上，你可能习惯双击“文件管理器”找文件。

服务器通常只有终端，必须先弄清三件事：文件放在哪个目录、当前人在哪个目录、应该写绝对路径还是相对路径。

这一章只讲路径和目录，下一章再讲创建、复制、删除文件。

## 文件系统是什么、为什么从根目录开始

文件系统是操作系统组织磁盘上文件和目录的规则。
Linux 把整个文件系统画成一棵树，最顶层只有一个根目录，写作 `/`。

所有目录、普通文件、设备、进程信息都挂在这棵树下。

Windows 有 `C:\`、`D:\` 等多个盘符；Linux 没有“盘符”这个概念。

磁盘分区要挂载到某个目录，例如 `/`、`/home` 或 `/data`，然后通过目录树访问。

你在容器里看到的 `/` 是容器自己的根文件系统视图，不是宿主机的 `/`，第 61 章以后会再解释。

![Linux 文件系统从根目录开始的目录树](../assets/12-linux-filesystem-tree.png)

*图 1：根目录 `/` 是最上层，`/home`、`/etc`、`/var`、`/usr` 等目录从它向下展开。*

## 根目录和常见目录各自负责什么

Linux 目录名称有长期形成的约定。
知道一个目录通常放什么，比死记所有子目录更重要。

| 目录 | 主要用途 | 会议室项目中的例子 |
| --- | --- | --- |
| `/` | 根目录，整个目录树的起点 | `cd /` 回到最顶层 |
| `/home` | 普通用户的家目录所在处 | `/home/deploy/meeting-api` |
| `/root` | root 用户的家目录 | 不建议把项目放这里 |
| `/etc` | 系统和软件的配置文件 | `/etc/nginx/nginx.conf` |
| `/var` | 经常变化的数据、日志、缓存 | `/var/log/nginx/access.log` |
| `/usr` | 系统安装的软件、库和共享资源 | `/usr/bin/node`、`/usr/local/bin/docker` |
| `/opt` | 第三方独立软件可放这里 | `/opt/meeting-tools` |
| `/srv` | 可选的服务数据目录 | `/srv/meeting-bookings` |
| `/tmp` | 临时文件目录，重启后不保证保留 | 临时下载文件 |
| `/dev` | 设备文件视图 | `/dev/null`、`/dev/sda` |
| `/proc` | 内核和进程的虚拟文件视图 | `/proc/cpuinfo` |
| `/sys` | 设备和内核对象的虚拟文件视图 | 查看设备信息 |
| `/run` | 当前启动周期的运行时数据 | 进程号、socket 文件 |
| `/lib`、`/lib64` | 系统运行库 | 程序启动时加载 |
| `/bin`、`/sbin` | 基本命令；现代 Ubuntu 通常链接到 `/usr/bin`、`/usr/sbin` | `ls`、`cat`、`ip` |
| `/boot` | 启动内核和引导程序文件 | 不手工改 |
| `/media`、`/mnt` | 可移动介质和临时挂载点 | 挂载额外磁盘 |

![菜鸟教程公开的 Linux 根目录用途示意图](../assets/12-linux-dir-purpose-runoob.png)

*图 2：菜鸟教程用一张图解释了 `/bin`、`/etc`、`/home`、`/usr`、`/var` 等目录。*
*来源：菜鸟教程《Linux 系统目录结构》，图中内容为通用 Linux 约定，具体系统以实际目录为准。*

先执行 `ls /`，看看根目录下都有哪些名字。

下面是旧版 Ubuntu 的显示效果：

![菜鸟教程公开的 ls / 输出截图](../assets/12-ls-root-runoob.png)

*图 3：菜鸟教程公开截图，旧版 Ubuntu 环境中执行 `ls /` 的显示效果，仅用于对照根目录下的目录名，不代表 Ubuntu 24.04 的完整列表。*
*来源：菜鸟教程《Linux 系统目录结构》。*

### 为什么不要把项目一股脑放进 `/root`

`/root` 是 root 用户的家目录，普通用户通常不能进入。

若把会议室项目放在 `/root/meeting-api`，以后用普通用户运行 Node 进程时会遇到权限错误。

项目代码可以放在 `/home/deploy/meeting-api` 或 `/srv/meeting-bookings`，具体放在哪里要和服务运行用户、权限、备份一起决定。

## 绝对路径、相对路径和家目录的区别

### 绝对路径

绝对路径从根目录 `/` 开始写，不管当前在哪个目录，指向都一样。
例如：

```text
/etc/nginx/nginx.conf
/home/deploy/meeting-api/prisma/contract.prisma
```

看到以 `/` 开头的路径，就可以按目录逐层读：从根目录进入 `home`，再进入 `deploy`，再进入 `meeting-api`。

配置文件中写绝对路径的好处是不依赖启动时的工作目录，但迁移目录时要一起改。

### 相对路径

相对路径不从 `/` 开始，而是相对当前工作目录计算。
例如当前在 `/home/deploy`：

```text
meeting-api/prisma/contract.prisma
```

它表示 `/home/deploy/meeting-api/prisma/contract.prisma`。

如果当前目录变成 `/tmp`，同样的相对路径就指向 `/tmp/meeting-api/...`，很可能不存在。

脚本中如果依赖相对路径，要先确认脚本从哪里运行。

### 家目录和几个特殊写法

家目录是当前用户登录后的默认目录，普通用户通常是 `/home/用户名`，root 是 `/root`。

Shell 提供了几个简写：

| 写法 | 含义 | 例子 |
| --- | --- | --- |
| `~` | 当前用户的家目录 | `cd ~` |
| `.` | 当前目录 | `cp ./a.txt ./b.txt` |
| `..` | 上一级目录 | `cd ..` |
| `-` | 上一次所在目录（`cd` 专用） | `cd -` |
| `/` | 根目录 | `ls /` |

### 当前目录如何决定相对路径

![当前工作目录如何决定相对路径的最终位置](../assets/12-linux-path-resolution.png)

*图 4：同一条相对路径会随着当前工作目录变化指向不同位置。*

## 最小操作：pwd、ls、cd 和 man

这一节把四个最常用命令逐个拆开。

每一条都可以直接在练习服务器上执行，都是只读或只改变当前目录，不会修改业务文件。

### pwd：我现在在哪里

```bash
pwd
```

`pwd` 打印当前工作目录的绝对路径。
它没有常用参数，遇到“我明明进了目录，怎么命令找不到文件”时，先执行 `pwd`。

如果不清楚当前目录，后面的相对路径都无从算起。

### ls：这个目录里有什么

```bash
ls
```

`ls` 列出目录内容。
默认只显示非隐藏名称，并按列排列。
下面是它的常用选项：

| 命令 | 作用 | 什么时候用 |
| --- | --- | --- |
| `ls` | 列出当前目录名称 | 先看有什么 |
| `ls /etc/nginx` | 列出指定目录 | 不想先 `cd` 过去 |
| `ls -l` | 长格式：权限、属主、大小、修改时间、名称 | 看文件属性和权限 |
| `ls -a` | 包括 `.`、`..` 和隐藏文件 | 看不到 `.env` 时 |
| `ls -la` | 长格式加隐藏文件 | 服务器上最常用组合 |
| `ls -lh` | 大小用 K、M、G 等易读单位 | 看日志或镜像文件大小 |
| `ls -lt` | 按修改时间从新到旧排序 | 找最近修改的配置或日志 |
| `ls -R` | 递归列出子目录 | 小目录预览，大目录输出很多 |

下面逐条看一个实际组合：

```bash
ls -la /etc/nginx
```

`-l` 让每个文件显示为一行，`-a` 把隐藏文件也列出来，`/etc/nginx` 是参数。

执行后你会看到类似 `drwxr-xr-x` 开头的权限列、用户名和组、大小、日期以及文件名。

第一列以 `d` 开头表示目录，以 `-` 开头表示普通文件，第 58 章会详细解释这些字符。

```bash
ls -lh /var/log
```

`-h` 把字节数显示得更易读，适合判断哪个日志文件很大。

名称以 `.` 开头的文件默认不显示，例如 `.env`、`.gitignore`，要用 `ls -a` 才看得见。

隐藏文件不是失败，也不是安全保护，只是命名约定。

### cd：切换当前目录

`cd` 是 change directory 的缩写，用来改变当前工作目录。
它的常用形式如下：

| 命令 | 作用 |
| --- | --- |
| `cd /etc/nginx` | 进入绝对路径目录 |
| `cd meeting-api` | 进入当前目录下的 `meeting-api` |
| `cd ..` | 回到上一级目录 |
| `cd ~` | 回到家目录 |
| `cd` | 不带参数时也回到家目录 |
| `cd -` | 回到上一次所在目录 |
| `cd /` | 回到根目录 |

实际试一遍：

```bash
cd /etc
pwd
ls
```

这三条连起来看最清楚：`cd /etc` 把当前目录切到 `/etc`，`pwd` 确认位置，`ls` 查看配置目录。

成功后提示符前面可能显示当前目录名。

若提示 `No such file or directory`，先执行 `pwd` 再检查拼写。

```bash
cd -
pwd
```

`cd -` 回到上一次目录。

它适合在两个目录之间来回切换，例如在项目目录和 Nginx 配置目录之间查配置，不需要重复输入两个很长的绝对路径。

### man：查看命令的权威手册

```bash
man ls
```

`man` 打开 `ls` 的手册页。
按空格翻页，按 `b` 向上翻，按 `/` 搜索关键词，按 `q` 退出。

遇到不认识的参数时，先看 `man 命令名`，不要只凭网上旧文章猜。

```bash
ls --help
```

`--help` 通常输出更短的使用摘要，适合快速查参数。

`man` 更完整，`--help` 更轻量，两者都可以；如果命令属于 Bash 内建命令，例如 `cd`，则用 `help cd`。

## 最小例子：从任意目录回到项目配置

假设你当前在 `/tmp`，要查看会议室项目的 Nginx 配置。
最稳妥的方式是写绝对路径：

```bash
pwd
ls /home/deploy/meeting-api
cd /home/deploy/meeting-api
pwd
ls -la
```

每一步都在验证位置：先用绝对路径查看，再切换目录，再用 `pwd` 确认。

只有确认位置后，才可以继续使用 `./` 开头的相对路径。
例如：

```bash
cat ./package.json
```

这里 `./package.json` 指当前目录下的 `package.json`。

如果你此时在 `/home/deploy` 而不是项目目录，`cat ./package.json` 会提示文件不存在，而 `cat /home/deploy/meeting-api/package.json` 不依赖当前目录。

排错时先分清是路径错，不要急着重装软件。

## 完整示例：检查会议室项目会用到哪些目录

下面是一段只读巡检，帮助你建立“配置、日志、数据、程序、临时文件分开放”的直觉：

```bash
ls -ld /etc/nginx /var/log/nginx /srv /opt /tmp
ls -la /etc/nginx
ls -lah /var/log
df -h /
```

`ls -ld` 只显示目录本身的权限和时间，不展开里面内容；`/etc/nginx` 是配置，`/var/log/nginx` 是日志，`/srv` 适合服务数据，`/opt` 适合独立第三方软件，`/tmp` 是临时目录。

`df -h /` 查看根文件系统剩余空间，确认日志和镜像不会把磁盘写满。

## 路径展开与通配符的边界

### 通配符由 Shell 先展开

```text
/etc/nginx/*.conf
```

这里 `*.conf` 不是某个叫星号的文件名。

Shell 会在执行命令前先找出 `/etc/nginx` 下所有以 `.conf` 结尾的文件，把匹配到的路径逐个作为参数传给命令。

若没有匹配项，Bash 默认会把 `*.conf` 原样留给命令，很多命令会报找不到文件。

```bash
printf '%s\n' /etc/nginx/*.conf
```

`printf` 只打印参数，不会修改文件。
这个例子适合观察 Shell 实际展开成了什么。

不要把 `rm *.log` 这类命令和通配符测试混在一起，执行删除前先单独用 `ls` 或 `printf` 看匹配范围。

### 隐藏文件不是安全文件

`.env` 只是以点开头，`ls -a` 就能看到，任何有读权限的进程都能读取。

密钥不能靠“加个点”保护，而应通过文件权限、环境变量或密钥管理限制。
后面第 58 章会讲权限，第 117 章上线时会讲密钥。

### 临时目录不是持久存储

`/tmp` 可能在重启时清空，也可能被系统按时间清理。
上传文件、数据库数据、需要审计的日志不能只放在 `/tmp`。

会议室项目把 PostgreSQL 数据放在 Docker 命名卷，把应用日志输出到 stdout 或受管日志目录，原因就在这里。

### 不要编辑 `/proc` 或 `/sys` 里的普通文件

`/proc`、`/sys` 看起来像目录树，但里面的文件多数是内核实时生成的虚拟文件。

读取它们可以看进程和系统信息，随手写入可能改变内核参数甚至破坏系统。

新手先只读不写，确需修改时使用 `sysctl` 等正式工具并先查文档。

### 符号链接可能把你带到别处

`/bin` 在现代 Ubuntu 常是 `/usr/bin` 的符号链接。

`ls -l /bin` 看到的 `l` 开头那一行表示链接。

进入 `/bin` 后 `pwd` 可能显示 `/bin` 或 `/usr/bin`，取决于 Shell 的逻辑路径显示方式。

判断真实路径可以用 `readlink -f 路径`，第 57 章会讲链接操作。

## 与后续章节和会议室项目的关系

后面部署会议室系统时，你会同时操作四类路径：

| 路径 | 所属环境 | 用途 |
| --- | --- | --- |
| `/home/deploy/meeting-api` | 宿主机 | 项目源码或发布目录 |
| `/etc/nginx/conf.d/meeting.conf` | 宿主机或 Nginx 容器 | 反向代理配置 |
| `/var/lib/docker/volumes/...` | 宿主机 | Docker 管理的卷数据，通常不手工编辑 |
| `/var/lib/postgresql/data` | PostgreSQL 容器内部 | 数据库数据目录，要挂载到命名卷 |

路径属于哪个环境，必须在写挂载和配置前问清楚。

容器里的 `/etc/nginx` 和宿主机的 `/etc/nginx` 不是同一棵树；容器里的 `/var/lib/postgresql/data` 不挂卷也会随容器删除。

第 57 章会在目录树上实际创建、复制、查找和删除文件，第 65 章再把这些路径映射进容器。

## 再补几个常用路径工具

目录操作会用到 `pwd`、`ls`、`cd`、`mkdir`、`rmdir` 等命令。

`pwd`、`ls`、`cd` 已经讲过，下面补上用来拆路径、查真实位置和确认链接目标的工具。

它们能帮你在写挂载路径、Nginx 配置和日志目录时不靠猜。

### `basename` 和 `dirname`：从路径里取文件名或目录

```bash
basename /etc/nginx/nginx.conf
basename /etc/nginx/nginx.conf .conf
dirname /etc/nginx/nginx.conf
dirname relative/path/file.txt
```

`basename` 取最后一段文件名，第二个例子带后缀参数会顺便去掉 `.conf`；`dirname` 取前面的目录部分。

输出分别是 `nginx.conf`、`nginx`、`/etc/nginx`、`relative/path`。

失败边界：这些命令只做字符串拆分，不会检查文件是否真的存在；路径末尾带斜杠时结果可能和你的直觉不同，先用 `printf '%s\n'` 确认变量内容。

### `readlink -f` 和 `realpath`：找到链接最终指向哪里

```bash
ls -l /bin
readlink /bin
readlink -f /bin/sh
realpath ./docs
```

`readlink /bin` 显示直接目标，`readlink -f` 会沿着符号链接解析到最终绝对路径，`realpath` 做类似的事情。

现代 Ubuntu 上 `/bin` 常指向 `/usr/bin`，执行后就能看到差异。

失败边界：`readlink -f` 对不存在的路径或循环链接可能返回空或报错；删除链接前必须用 `ls -l` 确认它在链接别处，不要带尾斜杠递归删除。

### `mkdir` 和 `rmdir` 的最小学生用法

```bash
mkdir -p "$HOME/tmp/meeting/conf"
mkdir -m 750 "$HOME/tmp/meeting/private"
rmdir "$HOME/tmp/meeting/private"
ls -ld "$HOME/tmp/meeting/conf"
```

`-p` 自动补齐不存在的父目录，`-m` 在创建时直接指定权限，`rmdir` 只删除空目录。

执行 `rmdir` 的目录里如果还有文件会报 `Directory not empty`，这是保护机制，不是命令故障；需要删内容时回到第 57 章先确认文件再处理。

`mkdir` 已存在同名目录加 `-p` 不会报错，这适合脚本重复执行。

### 用 `printf` 看 Shell 展开后的参数

```bash
printf '<%s>\n' "$HOME"/meeting-*.md
printf '<%s>\n' "$HOME"/does-not-exist-*.md
```

第一条中的通配符先由 Shell 展开，`printf` 收到匹配到的文件名；第二条没有匹配时，很多 Shell 会把带星号的字符串原样传给命令。

因此“命令输出一个带星号的路径”往往表示根本没匹配到文件，不是找到了一个特殊文件。

会议室项目清理日志前先用这种只读方式看实际匹配范围。

### 文件系统、挂载点和磁盘位置

```bash
findmnt /
findmnt /home || true
df -T "$HOME"
stat -c '%d %n' "$HOME" /tmp
```

Linux 的目录树是一棵逻辑树，不同子目录可能挂载不同磁盘或文件系统。

`findmnt /` 看根挂载，`df -T` 看文件系统类型，`stat -c '%d'` 看设备 ID；两个路径的设备 ID 不同，说明它们可能不在同一文件系统，跨文件系统移动文件会更慢。

执行这些命令只读，不会改挂载。
第 65 章做 Docker 绑定时，要确认宿主机目录所在的文件系统有足够空间。

### `ls` 的常用参数组合

虽然前面已经看过 `ls -l` 和 `ls -a`，这里把常见组合集中一下。

它们经常出现在实际排错里，顺序和参数含义要一次记清。

| 组合 | 作用 | 适合看什么 |
| --- | --- | --- |
| `ls -la` | 全部文件加详细信息 | 隐藏的 `.env`、`.ssh` |
| `ls -lh` | 人类可读大小 | 日志、压缩包大小 |
| `ls -lt` | 按修改时间新到旧 | 刚生成的文件 |
| `ls -ltr` | 按时间旧到新 | 看最新输出在最后 |
| `ls -ld` | 看目录自身 | 目录权限 |
| `ls -li` | 显示 inode | 硬链接和同一文件多个名字 |
| `ls -R` | 递归列出 | 小目录，大目录会刷屏 |

```bash
ls -lah /var/log | head
ls -lt "$HOME" | head
ls -li /etc/hosts /etc/hostname
```

执行后注意 `ls -lh` 看到的文件大小和 `du -h` 的磁盘占用可能不同，因为稀疏文件、块对齐和硬链接会影响；`ls -li` 的第一列 inode 和链接数可以判断两个名字是否指向同一内容。

失败边界：`ls` 遇到无权限目录会报 `Permission denied`，根因是第 58 章的权限，不是文件不存在。

## 再补 `man` 手册的章节和查找方法

`man` 不只有命令用法，还分章节：1 是用户命令，5 是配置文件格式，7 是概念和协议，8 是系统管理命令。

遇到 `/etc/fstab`、`sshd_config` 这类文件时，查第 5 节比直接搜网页更准确。

```bash
man 5 passwd
man 5 fstab
man -k password | head
```

`man 5 passwd` 看的是 `/etc/passwd` 文件格式，不是 `passwd` 改密码命令；`man -k 关键词` 按描述搜索手册页，等价于 `apropos`。

执行后按空格翻页、`q` 退出，搜索不到时可能需要安装 `man-db` 或索引未生成。

不要把网页上的旧手册内容当成当前系统行为，手册页版本和系统版本一致更可靠。

```bash
man ls | col -b | head -40
```

`col -b` 去掉退格控制字符，方便把手册输出给文本工具处理。
这里只读。

会议室项目写 Nginx 或 Compose 配置前，先确认当前系统上实际安装版本的手册或官方文档，路径和默认值以实际环境为准。

### 查不到手册时先确认包名

```bash
command -v man
dpkg -l man-db 2>/dev/null | tail -1
```

精简容器里可能没有 `man`，此时 `man: command not found` 不代表命令本身有问题。

查命令是否存在用 `command -v 命令`，查软件包用 `dpkg -l`。

本书的服务器基线 Ubuntu 24.04 通常带 `man-db`，容器镜像则可能刻意省略手册和文档以减小体积。

## 本章小结

- Linux 用一棵从 `/` 开始的目录树组织文件。
- `/etc` 放配置，`/var` 放日志和变化数据，`/home` 放普通用户目录，`/usr` 放系统程序，`/tmp` 只适合临时文件。
- 绝对路径从 `/` 开始，相对路径相对当前工作目录。
- `~`、`.`、`..` 和 `-` 是常用路径简写。
- `pwd` 确认当前目录，`ls` 查看内容，`cd` 切换目录，`man` 查看手册。
- 每次删除、复制或挂载前，先用 `pwd` 和 `ls` 确认自己在操作哪棵树。

## 参考链接

- [菜鸟教程：Linux 系统目录结构](https://www.runoob.com/linux/linux-system-contents.html)
- [菜鸟教程：Linux 文件与目录管理](https://www.runoob.com/linux/linux-file-content-manage.html)
- [GNU Coreutils manual：ls](https://www.gnu.org/software/coreutils/manual/html_node/ls-invocation.html)
- [Ubuntu Server documentation](https://documentation.ubuntu.com/server/)
- [Linux man-pages：path_resolution](https://man7.org/linux/man-pages/man7/path_resolution.7.html)

---

← [第 55 章 服务器与 Linux 是什么](55-服务器与Linux是什么.md) · [返回教程目录](../README.md) · [第 57 章 Linux 文件和目录操作](57-Linux文件和目录操作.md) →
