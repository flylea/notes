# 第 10 章 环境变量与 Shell 启动

同一台机器上，你在终端里敲 `node -v` 能看到版本，服务却报 `node: command not found`。程序没有变，变的是它拿到的环境。这一章解释环境变量从哪来、`PATH` 怎么决定命令找不找得到、为什么 `systemctl` 启动的服务看不到你在 `.bashrc` 里配的东西。

## 10.1 本章目标

1. 能解释 `PATH` 的查找顺序，知道 `which`、`command -v`、`type` 的区别。
2. 能说清登录 shell 和非登录 shell 分别读哪些启动文件。
3. 能让 systemd 服务稳定找到 Node，不依赖某个用户的 `.bashrc`。

## 10.2 先做一次：看命令从哪里来

```bash
echo "$PATH"
command -v node
type -a node
```

`echo "$PATH"` 输出一串用冒号分隔的目录。Shell 执行一条命令时，如果它不是内置命令，就按这个顺序去每个目录里找同名可执行文件，找到第一个就用，后面的不再看。

`command -v node` 告诉你最终会执行哪个文件；`type -a node` 把所有能找到的都列出来。装了 nvm 的机器上，`type -a` 经常能看到两三个 `node`，这解释了很多“版本怎么又变了”的问题。

![图 10-1 PATH 是从左到右的第一个命中](assets/ch10/ch10-path.svg)

图 10-1 `PATH` 从左到右查找，第一个命中就停止。结论：同名程序装了两份时，赢的是排在前面的目录，不是版本更新的那个。

## 10.3 变量、导出与环境

Shell 里的变量分成两种：

```bash
NAME=notes          # 只存在于当前 shell
export NAME         # 导出后，子进程也能看到
env | grep '^NAME=' # 查看已经导出的变量
```

没有 `export` 的变量只属于当前 Shell，`bash -c 'echo $NAME'` 这种子进程读不到。`export` 之后，变量会进入环境块，被 `execve` 传给子进程，子进程再传给它的子进程。

这也解释了为什么改完 `.bashrc` 要 `source ~/.bashrc` 或重开终端：文件只是定义了变量，当前正在运行的 Shell 不会自动重新读取。

几个特殊变量值得记住：

| 变量 | 含义 | 常见用途 |
|---|---|---|
| `PATH` | 命令查找目录 | 决定 `node`、`npm` 是否可用 |
| `HOME` | 当前用户主目录 | `~` 展开的依据 |
| `USER` | 当前用户名 | 脚本里判断身份 |
| `SHELL` | 登录 Shell 路径 | 不等于当前正在跑的 Shell |
| `LANG` | 语言与编码 | 影响排序、日期格式 |

`LANG` 很容易被忽略。`sort` 在 `LANG=zh_CN.UTF-8` 和 `LANG=C` 下的排序结果可能不同，日志统计脚本要在固定环境下跑，否则同一份日志会算出不同顺序。

## 10.4 登录 shell 与非登录 shell

SSH 登录、`su -`、`sudo -i` 启动的是**登录 Shell**；在图形界面开终端、执行 `bash -c`、运行脚本启动的是**非登录 Shell**。两者读的文件不一样：

![图 10-2 登录与非登录 Shell 的启动文件](assets/ch10/ch10-shell-load.svg)

图 10-2 登录 Shell 先读 `/etc/profile`，再读用户目录的 profile 文件；非登录交互 Shell 读 `.bashrc`。结论：把环境变量只写进 `.bashrc`，登录时反而不一定生效。

Ubuntu 的默认顺序大致是：

- 登录 Shell：`/etc/profile` → `~/.profile`（如果存在 `~/.bash_profile` 则读它）。
- 非登录交互 Shell：`/etc/bash.bashrc` → `~/.bashrc`。
- 非交互 Shell（脚本）：不读 `.bashrc`，除非 `BASH_ENV` 指定。

所以“我在 `.bashrc` 里 export 了，为什么 SSH 上来没有”这类问题，先看当前是不是登录 Shell，再看变量写在了哪个文件。

`.profile` 里通常会有一段：

```bash
if [ -n "$BASH_VERSION" ] && [ -f "$HOME/.bashrc" ]; then
  . "$HOME/.bashrc"
fi
```

它让登录 Shell 也去读 `.bashrc`。这段不是装饰，删掉之后，登录后的终端就没有别名和提示符配置了。

## 10.5 sudo 会重置环境

`sudo` 默认不继承当前用户的大部分环境变量，这是安全设计。`sudo node -v` 用的是 root 的 `PATH`，不是你的。

```bash
sudo env | grep PATH
sudo -i env | grep PATH
```

`sudo -i` 模拟一次 root 登录，会读 root 的 profile；`sudo` 直接执行命令，只保留 `env_reset` 允许的少数变量。两种方式拿到的 `PATH` 可能都和你终端里的不一样。

需要保留变量时用 `sudo -E`，但生产环境不建议把整个环境带进 root 命令。更稳的做法是写绝对路径：

```bash
sudo /usr/bin/systemctl restart notes-demo
```

## 10.6 systemd 的环境是干净的

systemd 启动服务时不会读任何用户的 `.bashrc`、`.profile`，也不会继承你 SSH 会话里的 `PATH`。它给服务的环境只有 unit 里写的 `Environment=`、`EnvironmentFile=`，加上 systemd 自己的默认值。

这就是“终端里 `node -v` 正常，服务报找不到 node”的根因。

![图 10-3 systemd 不经过 Shell，环境由 unit 决定](assets/ch10/ch10-systemd-env.svg)

图 10-3 systemd 直接 `exec` 可执行文件，不启动交互 Shell。结论：unit 里要么写绝对路径，要么显式声明 `Environment=PATH=...`。

两种写法：

```ini
# 写法一：绝对路径，最稳
ExecStart=/usr/bin/node /opt/notes-demo/current/server.js
```

```ini
# 写法二：声明 PATH，适合需要调用 npm 脚本的场景
Environment=PATH=/usr/local/bin:/usr/bin:/bin
Environment=NODE_ENV=production
ExecStart=/usr/bin/node /opt/notes-demo/current/server.js
```

需要一批变量时用文件：

```ini
EnvironmentFile=/etc/notes-demo.env
```

文件格式是 `KEY=VALUE`，一行一个，不要写 `export`。改完要 `systemctl daemon-reload` 再重启服务。

验证服务实际拿到的环境：

```bash
sudo systemctl show notes-demo -p Environment
sudo tr '\0' '\n' < /proc/$(systemctl show -p MainPID --value notes-demo)/environ
```

第二条命令读的是进程启动时的真实环境块，比猜配置文件可靠。

## 10.7 检查点

**检查点 1**：确认最终执行的是哪个 node。

```bash
type -a node
readlink -f "$(command -v node)"
```

预期只看到一个路径，或者看到多个但第一行就是你要的版本。多个路径时，用 `PATH` 的顺序解释谁赢。

**检查点 2**：确认 systemd 服务里的 PATH。

```bash
systemctl show notes-demo -p Environment
```

预期能看到你显式写的 `PATH`，或者为空但 `ExecStart` 用了绝对路径。两者都没有，服务迟早会在重启后找不到命令。

**检查点 3**：验证 `.bashrc` 是否被登录 Shell 读取。

```bash
ssh server 'echo $MY_TEST_VAR'
```

在 `.profile` 里 `export MY_TEST_VAR=ok` 后再测，预期输出 `ok`；只写在 `.bashrc` 里通常为空。

## 10.8 常见错误

| 现象 | 先查什么 | 命令 | 常见原因 |
|---|---|---|---|
| 服务报 `command not found` | unit 的 `ExecStart` | `systemctl cat notes-demo` | 用了相对命令名，PATH 里没有 |
| 终端里版本对，服务里版本不对 | 两边的 PATH | `systemctl show -p Environment` | nvm 只改了当前 Shell |
| `sudo node` 找不到 | sudo 重置环境 | `sudo env \| grep PATH` | root 的 PATH 不含 nvm 目录 |
| 脚本手动跑正常，cron 跑失败 | cron 的环境 | `env -i /bin/bash script.sh` | cron 不读 `.bashrc` |
| 中文排序结果不一致 | `LANG` | `locale` | 两边的 locale 不同 |

## 10.9 命令表

| 命令 | 作用 | 关键参数 | 注意 |
|---|---|---|---|
| `echo $VAR` | 查看变量 | 加引号防空格 | 未导出时子进程看不到 |
| `export` | 导出变量 | `export -n` 取消导出 | 只影响当前 Shell 及其子进程 |
| `env` | 查看环境 | `-i` 清空环境 | 排查“干净环境”问题 |
| `command -v` | 查命令位置 | 比 `which` 更可靠 | 不执行命令 |
| `systemctl show` | 查 unit 属性 | `-p Environment` | 改完要 daemon-reload |

## 10.10 自测

1. 没有 `export` 的变量，为什么子进程读不到？
2. 登录 Shell 和非登录 Shell 分别读哪些文件？
3. `sudo node` 和 `sudo -i node` 的环境差在哪？
4. 为什么 systemd 服务不能依赖 `.bashrc`？
5. `EnvironmentFile` 里的变量要不要写 `export`？

## 10.11 延伸阅读

- Bash 手册：<https://www.gnu.org/software/bash/manual/bash.html>
- systemd.exec 环境相关：<https://www.freedesktop.org/software/systemd/man/systemd.exec.html>
- Ubuntu 环境变量说明：<https://help.ubuntu.com/community/EnvironmentVariables>

上一章：[第 9 章 vi / vim](09-vi-vim.md) · 下一章：[第 11 章 权限与用户：谁能动什么](11-权限与用户.md)
