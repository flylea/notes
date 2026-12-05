# 第 20 章 脚本除错与 trap

脚本出错时，最难的不是报错本身，而是不知道错在哪一行、留下了什么临时文件、下次还能不能重跑。

先看一个带跟踪的脚本：

```bash
$ cat > check.sh <<'SCRIPT'
#!/usr/bin/env bash
set -Eeuo pipefail

file="${1:?请提供文件}"
[[ -f "$file" ]] || { echo "不存在：$file" >&2; exit 1; }
echo "ok"
SCRIPT
$ bash -x check.sh missing.txt
```

【预期输出】

`bash -x` 会打印每条命令和展开后的值。`-E` 让错误 trap 在函数和子 Shell 里也生效。

## 20.1 记录失败位置

```bash
$ set -Eeuo pipefail
$ trap 'echo "ERROR at line ${LINENO}: ${BASH_COMMAND}" >&2' ERR
$ false
ERROR at line 3: false
```

【预期输出】

`LINENO` 是当前行号，`BASH_COMMAND` 是失败的命令。ERR trap 只负责报告，不会自动恢复。

静态检查用 ShellCheck：

```bash
$ sudo apt install -y shellcheck
$ shellcheck check.sh
```

ShellCheck 能发现没加引号的变量、不可移植语法和危险删除。它不能证明脚本逻辑一定正确，但能挡掉很多低级错误。

## 20.2 安全创建临时文件

固定名字的临时文件会被并发进程覆盖。用 `mktemp` 创建唯一名字：

```bash
$ tmpdir="$(mktemp -d)"
$ echo "$tmpdir"
/tmp/tmp.7Q2f9x
```

【预期输出】

清理时先确认变量非空、路径仍然是目录：

```bash
$ cleanup() {
>   if [[ -n "${tmpdir:-}" && -d "$tmpdir" ]]; then
>     rm -rf -- "$tmpdir"
>   fi
> }
$ trap cleanup EXIT
```

`trap cleanup EXIT` 在脚本正常结束、`exit` 和收到可处理信号时执行。不要把它套到业务目录上，只用于清理 `mktemp` 创建的临时目录。

![图 20-1 set -e 与 trap EXIT 的执行路径](assets/ch20-errexit.svg)

## 20.3 trap 处理信号

```bash
$ trap 'echo "收到 SIGTERM"; exit 143' TERM
$ trap 'echo "收到 SIGINT"; exit 130' INT
```

TERM 通常来自 `kill` 或 systemd 停止服务，INT 通常来自 `Ctrl + C`。退出码 `128 + 信号编号` 是常见约定：`143` 对应 TERM，`130` 对应 INT。

`SIGKILL` 不能被捕获。`kill -9` 会直接终止进程，不给清理机会。

## 20.4 用锁防止并发

备份脚本被 cron 和手动执行同时触发，会写坏同一个文件。用 `flock` 加锁：

```bash
$ exec 9>/var/lock/notes-backup.lock
$ if ! flock -n 9; then
>   echo "已有备份在运行" >&2
>   exit 0
> fi
```

【预期输出】

`exec 9>` 打开文件描述符 9，`flock -n` 拿不到锁就立即返回失败。需要等待一段时间：

```bash
$ flock -w 30 9 || { echo "等待锁超时" >&2; exit 1; }
```

锁文件要放在所有执行者都能访问的位置，通常是 `/var/lock` 或应用自己的运行目录。

除错、临时文件和锁都准备好了。最后一章把它们放进三个能直接运行的脚本。
