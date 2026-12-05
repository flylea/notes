# 第 19 章 set 与 shopt

脚本默认会继续执行失败命令，未定义变量会变成空字符串，管道最后一段成功就算成功。这些默认行为在运维脚本里很危险。

先看一个失败不停止的例子：

```bash
$ cat > loose.sh <<'SCRIPT'
#!/usr/bin/env bash
cd /no/such/dir
echo "still running"
SCRIPT
$ bash loose.sh
loose.sh: line 2: cd: /no/such/dir: No such file or directory
still running
```

【预期输出】

`cd` 已经失败，脚本却继续执行。加上严格模式后，失败会立刻停止。

## 19.1 set -euo pipefail

```bash
$ cat > strict.sh <<'SCRIPT'
#!/usr/bin/env bash
set -euo pipefail

cd /no/such/dir
echo "不会执行"
SCRIPT
$ bash strict.sh
strict.sh: line 4: cd: /no/such/dir: No such file or directory
```

【预期输出】

三个选项分别负责：

- `-e`：普通命令失败时退出。
- `-u`：使用未定义变量时报错。
- `-o pipefail`：管道中任意一段失败，整条管道就算失败。

![图 19-1 set -e 不会自动检查管道中间的命令](assets/ch19-pipefail.svg)

`set -e` 有几个例外。`if`、`while`、`until` 的条件里失败不会退出：

```bash
$ if grep -q pattern file; then echo "found"; fi
```

条件命令放在 `if` 后面时，返回 1 只会走 `else`，不会让脚本退出。脚本要根据匹配结果做判断，正该这样写。

`&&`、`||` 左侧的失败也不会触发 `-e`：

```bash
$ false && echo "不会执行"
$ echo "脚本继续"
脚本继续
```

【预期输出】

命令替换出现在别的命令参数里时，失败只影响那条命令的退出码。`echo "$(false)"` 里，`false` 返回 1，但 `echo` 执行成功，所以脚本继续：

```bash
$ echo "result=$(false)"
result=
$ echo "still here"
still here
```

【预期输出】

直接写成 `output="$(false)"` 时，退出码会传给赋值语句，`set -e` 会让脚本退出。关键步骤不要只依赖 `set -e`，该写 `|| exit 1` 就写。

## 19.2 set -x 跟踪执行

`set -x` 会把每条要执行的命令打印出来，前面加 `+`：

```bash
$ cat > trace.sh <<'SCRIPT'
#!/usr/bin/env bash
set -x
name="notes"
echo "$name"
SCRIPT
$ bash trace.sh
+ name=notes
+ echo notes
notes
```

【预期输出】

调试完用 `set +x` 关闭：

```bash
$ set -x
$ echo hello
+ echo hello
hello
$ set +x
```

【预期输出】

行号不够时，改 `PS4`：

```bash
$ PS4='+${BASH_SOURCE}:${LINENO}: '
```

把 `PS4` 改成包含 `${BASH_SOURCE}` 和 `${LINENO}` 的字符串，`set -x` 的输出就会带上文件名和行号。

## 19.3 shopt 调整通配符

`shopt` 控制 Bash 自己的选项。`nullglob` 让没有匹配的通配符展开为空：

```bash
$ shopt -s nullglob
$ for file in ./*.py; do echo "$file"; done
```

没有 `*.py` 时，循环一次也不执行。没有 `nullglob`，循环会拿到字面量 `./*.py`。

`globstar` 让 `**` 递归匹配目录：

```bash
$ shopt -s globstar
$ echo **/*.log
```

打开 `globstar` 后，`**` 可以跨目录匹配，所以 `**/*.log` 会列出子目录里的日志。

`nocaseglob` 忽略文件名大小写：

```bash
$ shopt -s nocaseglob
```

打开 `nocaseglob` 后，文件名比较不再区分大小写，所以 `*.log` 也会匹配 `ACCESS.LOG`。

`shopt -u` 关闭选项。`shopt` 不带参数时列出所有选项和当前状态。

严格模式和调试选项能提前暴露问题。下一章看脚本出错后怎样定位，以及临时文件和信号怎样清理。
