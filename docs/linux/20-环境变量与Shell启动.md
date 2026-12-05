# 第 20 章 环境变量与 Shell 启动

同一台机器上，你在终端里执行 `node -v` 能看到版本，systemd 启动的服务却报 `node: command not found`。程序没有换，换的是它启动时拿到的环境。

环境变量就是一组键值对。Shell 启动程序时，把其中一部分交给程序。程序能不能找到 `node`，读的是 `PATH`；读哪个配置文件，取决于 Shell 以什么方式启动。

## 20.1 变量怎样传给子进程

先看一个最小实验：

```bash
NAME=notes
bash -c 'echo $NAME'
export NAME
bash -c 'echo $NAME'
```

【预期输出】

```text

notes
```

第一次执行子 Shell 时输出为空，因为 `NAME` 只存在于当前 Shell。`export` 之后，变量进入环境块，子进程才能读到。

这也解释了为什么改完 `.bashrc` 要执行 `source ~/.bashrc`，或者重新打开终端。文件只是定义了变量，正在运行的 Shell 不会自动重新读取。

`export` 只影响当前 Shell 和它启动的后续进程。已经启动的服务不会因为你在另一个终端里改了变量就跟着变。

## 20.2 PATH 决定命令从哪里来

Shell 执行外部命令时，会按 `PATH` 里的目录顺序查找同名可执行文件。找到第一个就停止，后面的同名程序不再看。

```bash
echo "$PATH"
command -v node
type -a node
```

【预期输出】

```text
/home/deploy/.nvm/versions/node/v26.14.0/bin:/usr/local/bin:/usr/bin:/bin
/home/deploy/.nvm/versions/node/v26.14.0/bin/node
node is /home/deploy/.nvm/versions/node/v26.14.0/bin/node
node is /usr/bin/node
```

`echo "$PATH"` 输出一串用冒号分隔的目录。`command -v node` 告诉你最终会执行哪个文件。`type -a node` 把所有能找到的都列出来。

同名程序装了两份时，排在前面的目录先赢，和版本新旧无关。nvm、pyenv、asdf 这类版本管理工具，都是通过修改 `PATH` 改变命令来源。

想确认某个路径是不是同一个文件，可以用 `readlink -f`：

```bash
readlink -f "$(command -v node)"
```

这条命令把软链接一路解析到最终文件。路径不同但最终文件相同，说明只是入口不同；最终文件也不同，才是真的装了两份。

## 20.3 登录 Shell 读哪些文件

SSH 登录、`su -`、`sudo -i` 启动的是登录 Shell。图形界面里打开终端、执行 `bash -c`、运行脚本，启动的是非登录 Shell。两者读的文件不一样。

Ubuntu 的默认顺序大致是：

- 登录 Shell：`/etc/profile`，然后读 `~/.bash_profile`、`~/.bash_login`、`~/.profile` 中第一个存在的文件。
- 非登录交互 Shell：`/etc/bash.bashrc`，然后读 `~/.bashrc`。
- 非交互 Shell：通常不读 `.bashrc`，除非设置了 `BASH_ENV`。

登录 Shell 先读 `/etc/profile`，再读用户目录的 profile 文件；非登录交互 Shell 读 `.bashrc`。只把变量写进 `.bashrc`，登录时不一定生效。

Ubuntu 的 `~/.profile` 里通常有一段：

```bash
if [ -n "$BASH_VERSION" ] && [ -f "$HOME/.bashrc" ]; then
  . "$HOME/.bashrc"
fi
```

这段代码让登录 Shell 也去读 `.bashrc`。删掉它，登录后的终端就少了别名和提示符配置。

排查“我在 `.bashrc` 里 export 了，为什么 SSH 上来没有”时，先看当前是不是登录 Shell，再看变量写在了哪个文件。可以把测试变量分别写进 `.profile` 和 `.bashrc`，重新登录后对比。

## 20.4 sudo 和 systemd 拿到的是另一套环境

`sudo` 默认会重置环境。`sudo node -v` 用的是 root 的 `PATH`，不是你的。

```bash
sudo env | grep '^PATH='
sudo -i env | grep '^PATH='
```

【预期输出】

```text
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
PATH=/root/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
```

第一条直接执行命令，只保留 sudo 允许的少数变量。第二条模拟一次 root 登录，会读 root 的 profile。两种方式拿到的 `PATH` 都可能和你的终端不同。

需要保留变量时可以用 `sudo -E`，但生产环境不建议把整个用户环境带进 root 命令。更稳的做法是写绝对路径：

```bash
sudo /usr/bin/systemctl restart notes-demo
```

systemd 更彻底。它启动服务时不经过 Shell，不读任何用户的 `.bashrc` 或 `.profile`，也不继承你 SSH 会话里的 `PATH`。unit 里要么写绝对路径，要么显式声明 `Environment=PATH=...`。

最稳的 unit 写法是绝对路径：

```ini
ExecStart=/usr/bin/node /opt/notes-demo/current/server.js
```

这段配置不关心登录用户的 `PATH`。需要调用 `npm` 脚本时，再显式声明：

```ini
Environment=PATH=/usr/local/bin:/usr/bin:/bin
Environment=NODE_ENV=production
ExecStart=/usr/bin/node /opt/notes-demo/current/server.js
```

这里的 `PATH` 和 `NODE_ENV` 都由 unit 显式提供，不会从你的 SSH 会话继承。

变量多时用独立文件：

```ini
EnvironmentFile=/etc/notes-demo.env
```

文件格式是 `KEY=VALUE`，一行一个，不要写 `export`。权限收到 `600` 或 `640`，避免普通用户读到密钥。改完执行 `systemctl daemon-reload`，再重启服务。

## 20.5 服务找不到命令时怎么查

先看 unit 最终长什么样：

```bash
systemctl cat notes-demo
systemctl show notes-demo -p Environment -p EnvironmentFiles
```

`systemctl cat` 显示 unit 和 drop-in 合并后的结果。`systemctl show` 看 systemd 实际解析出的环境声明。两个命令都没有看到 `PATH`，`ExecStart` 又用了相对命令名，服务就容易找不到程序。

再看进程启动时真正拿到的环境：

```bash
sudo cat "/proc/$(systemctl show -p MainPID --value notes-demo)/environ" | tr '\0' '\n'
```

`/proc/<PID>/environ` 是进程启动时的环境块。`sudo cat` 以 root 身份读这个文件，管道后面的 `tr '\0' '\n'` 再把 NUL 分隔改成换行。它比 unit 文件更接近实际值。

如果服务已经退出，没有 `MainPID`，可以临时用干净环境复现：

```bash
env -i /bin/bash --noprofile --norc -c '/usr/bin/node --version'
```

`env -i` 清空环境，`--noprofile --norc` 跳过启动文件。这样能看出程序是否依赖你终端里的某个变量。

修复时优先写绝对路径，或者在 unit 里明确写 `Environment=`。不要指望 systemd 去读用户的 `.bashrc`。

下一章讲权限：为什么文件明明在那儿，`cat` 却报 `Permission denied`。

上一章：[第 19 章 vim](19-vim.md) · 下一章：[第 21 章 权限与用户](21-权限与用户.md)
