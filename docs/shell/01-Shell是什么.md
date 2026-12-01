# 第 1 章 Shell 是什么

打开终端，输入：

```bash
echo $SHELL
```

输出可能是 `/bin/bash` 或 `/bin/zsh`。这个路径指向的程序，就是你正在用的 Shell。它坐在终端和内核之间，负责把你敲的一行字翻译成系统能执行的动作。

这一章先把三个容易混的东西分开：终端、Shell、内核；然后写出第一个脚本，搞清楚 `bash script.sh`、`./script.sh`、`source script.sh` 三种执行方式到底差在哪。

## 1.1 终端、Shell、内核

| 名字 | 是什么 | 你看到的 |
|---|---|---|
| 终端（terminal） | 一个显示文字、接收键盘输入的窗口程序 | iTerm2、Windows Terminal、VS Code 终端 |
| Shell | 读取命令、解析语法、调用程序的解释器 | bash、zsh、sh、fish |
| 内核（kernel） | 管进程、内存、文件、网络的系统核心 | 不直接和你对话，只接收系统调用 |

关系是：终端把按键交给 Shell，Shell 解析后通过系统调用请内核干活，内核把结果交回 Shell，Shell 再打印到终端。

![图 1-1 终端、Shell、内核的分工](assets/ch01/ch01-shell-layer.svg)

图 1-1 终端、Shell、内核的分工。结论：换终端不会改变 Shell 语法；换 Shell 才会改变提示符、补全和部分语法。

验证一下当前环境：

```bash
echo $0
ps -p $$ -o pid,comm,args
```

`$0` 是当前 Shell 或脚本的名字，`$$` 是当前 Shell 的进程号。`ps` 的输出能看到它到底是 `bash`、`zsh` 还是 `sh`。

`sh` 在 Ubuntu 上通常是 `dash`，语法比 bash 少。用 `sh script.sh` 跑一个写了 `[[ ]]` 或数组的脚本，可能报语法错误；这不是脚本写错了，而是解释器不对。所以脚本第一行要声明用哪个解释器。

## 1.2 第一个脚本

创建文件：

```bash
mkdir -p ~/shell-lab && cd ~/shell-lab
cat > hello.sh <<'SCRIPT'
#!/usr/bin/env bash
set -euo pipefail

name="${1:-world}"
echo "hello, ${name}"
SCRIPT
chmod +x hello.sh
./hello.sh
./hello.sh Linux
```

两次输出分别是 `hello, world` 和 `hello, Linux`。

逐行解释：

| 行 | 作用 |
|---|---|
| `#!/usr/bin/env bash` | shebang，告诉内核用环境里的 `bash` 执行这个文件 |
| `set -euo pipefail` | 出错就退出、用未定义变量报错、管道中任一段失败都算失败 |
| `name="${1:-world}"` | 取第一个参数；没有就用 `world` |
| `echo "hello, ${name}"` | 双引号里的变量会被替换 |

`#!/usr/bin/env bash` 比 `#!/bin/bash` 更可移植：前者在 `PATH` 里找 bash，后者写死路径。macOS 自带 bash 3.2，路径可能不同；用 `env` 能少踩一次坑。

## 1.3 三种执行方式

同样一个 `hello.sh`，三种跑法结果可能不同：

```bash
bash hello.sh      # 启动一个新 bash 进程执行脚本
./hello.sh         # 内核读 shebang，启动对应解释器执行
source hello.sh    # 在当前 Shell 里逐行执行，不新建进程
```

差别在“变量和 `cd` 会不会留在当前 Shell”：

```bash
cat > where.sh <<'SCRIPT'
#!/usr/bin/env bash
cd /tmp
export DEMO=inside
echo "脚本内：$(pwd)，DEMO=${DEMO}"
SCRIPT
chmod +x where.sh

bash where.sh
echo "bash 之后：$(pwd)，DEMO=${DEMO:-unset}"

source where.sh
echo "source 之后：$(pwd)，DEMO=${DEMO:-unset}"
```

预期：

- `bash where.sh` 之后，当前目录没变，`DEMO` 是 `unset`。
- `source where.sh` 之后，当前目录变成 `/tmp`，`DEMO` 是 `inside`。

![图 1-2 子进程执行与 source 执行的区别](assets/ch01/ch01-exec-modes.svg)

图 1-2 子进程执行与 source 执行的区别。结论：`bash script.sh` 和 `./script.sh` 都在子进程里跑，脚本里的 `cd`、变量不会影响父 Shell；`source` 在当前 Shell 里跑，会留下副作用。

什么时候用 `source`：

- 加载配置文件，例如 `source ~/.bashrc`。
- 让脚本里的函数、变量在当前终端生效。
- 跑一个只做环境准备的脚本。

日常执行脚本用 `bash script.sh` 或 `./script.sh`。`source` 要谨慎，它会污染当前会话。

`./hello.sh` 报 `Permission denied`，说明没有执行权限，补 `chmod +x hello.sh`。`bash hello.sh` 不需要执行权限，因为它只是把文件内容读给 bash。

## 1.4 Shell 家族与兼容性

| Shell | 常见位置 | 特点 |
|---|---|---|
| bash | `/bin/bash` | Linux 默认，数组、`[[ ]]`、`<<<` 都支持 |
| sh / dash | `/bin/sh` | POSIX 最小集，启动快，语法少 |
| zsh | `/bin/zsh` | macOS 默认，补全强，配置复杂 |
| fish | `/usr/bin/fish` | 语法与 bash 不同，不适合直接跑 bash 脚本 |

两个原则：

1. 脚本要跨机器跑，就写 `#!/usr/bin/env bash`，不要依赖 zsh 的特性。
2. 要在 Alpine、容器、老系统里跑，就用 POSIX 写法：`[ ]` 而不是 `[[ ]]`，不用数组，`function` 改成 `name()`。

检查脚本有没有用 bash 专有语法：

```bash
bash -n script.sh     # 只做语法检查，不执行
shellcheck script.sh  # 检查兼容性和常见错误，安装见第 9 章
```

## 1.5 脚本被执行的完整过程

执行 `./hello.sh` 时，发生的事情是：

1. Shell 看到命令是一个带 `/` 的路径，不再去 `PATH` 里找。
2. 检查文件有没有执行权限。
3. 读取前两个字节，发现是 `#!`。
4. 把 `#!/usr/bin/env bash` 后面的解释器路径交给内核。
5. 内核启动 `bash`，把脚本路径作为参数传进去。
6. bash 打开文件，逐行解析、执行。
7. 脚本退出，退出码返回给父 Shell。

这解释了三个常见现象：

- 没有 `#!` 的脚本，`./script.sh` 可能被当前 Shell 拿去执行，也可能报 `Exec format error`。
- `#!/usr/bin/env bash` 里 `env` 找不到 bash，会报 `bad interpreter`。
- 脚本里 `exit 1`，父 Shell 能通过 `$?` 看到 `1`。

```bash
./hello.sh
echo $?
```

`$?` 是上一条命令的退出码。`0` 表示成功，非 `0` 表示失败。第 9 章会用它做错误处理。

## 1.6 检查点

1. 运行 `echo $SHELL`、`echo $0`，说出两者的区别。
2. 写出 `hello.sh`，用 `bash`、`./`、`source` 各跑一次，观察 `pwd` 和变量变化。
3. 故意删掉 shebang，再执行 `./hello.sh`，记录报错。
4. 用 `bash -n` 检查一个语法正确的脚本，确认退出码是 `0`。

四个都过，再进第 2 章。

## 1.7 排错

| 现象 | 原因 | 解决 |
|---|---|---|
| `Permission denied` | 没有执行权限 | `chmod +x script.sh`，或改用 `bash script.sh` |
| `bad interpreter: No such file or directory` | shebang 路径不对，常见于 Windows 换行 | `file script.sh` 看是否有 CRLF；`sed -i 's/\r$//' script.sh` |
| `syntax error near unexpected token` | 用了当前解释器不支持的语法 | 确认 shebang；`bash -n` 定位行号 |
| `command not found`，但命令明明装了 | `PATH` 不含该目录 | 用绝对路径，或检查 Linux 第 10 章 |
| `source` 后终端行为异常 | 脚本改了 `cd`、`set -e`、变量 | 关掉终端重开；`source` 前先看清脚本内容 |

## 1.8 自测

1. 终端和 Shell 是一回事吗？分别举一个例子。
2. `bash script.sh` 和 `source script.sh` 对当前 Shell 的影响有什么不同？
3. `#!/usr/bin/env bash` 相比 `#!/bin/bash` 的优势是什么？
4. 脚本没有执行权限时，有哪两种办法能跑它？
5. `$?` 为 `1` 说明什么？

## 1.9 延伸阅读

- Bash 手册：<https://www.gnu.org/software/bash/manual/>
- POSIX Shell 规范：<https://pubs.opengroup.org/onlinepubs/9699919799/utilities/V3_chap02.html>
- ShellCheck：<https://www.shellcheck.net/>

下一章：[第 2 章 变量与字符串](02-变量与字符串.md)
