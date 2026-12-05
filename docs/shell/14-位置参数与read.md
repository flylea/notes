# 第 14 章 位置参数与 read

脚本经常需要调用方传值。部署脚本可能这样调用：

```bash
$ ./deploy.sh production v1.4.2
```

脚本要拿到 `production` 和 `v1.4.2`，还要在参数缺失时给出提示。

## 14.1 位置参数

Bash 把脚本参数放进一组特殊变量：

```bash
$ cat > args.sh <<'SCRIPT'
#!/usr/bin/env bash
echo "script=$0"
echo "count=$#"
echo "first=${1:-}"
echo "all=$*"
SCRIPT
$ chmod +x args.sh
$ ./args.sh api v2
script=./args.sh
count=2
first=api
all=api v2
```

【预期输出】

`$0` 是脚本名，`$1` 是第一个参数，`$#` 是参数个数，`$*` 是所有参数拼成的字符串。第十个参数要写 `${10}`，`$10` 会被理解成 `$1` 后面跟一个 `0`。

`${1:-}` 在参数缺失时返回空字符串，避免 `set -u` 直接报错。

![图 14-1 位置参数与 "$@" 的传递](assets/ch14-positional.svg)

## 14.2 "$@" 和 $*

转发参数时，写 `"$@"`：

```bash
$ cat > show-args.sh <<'SCRIPT'
#!/usr/bin/env bash
printf 'arg: [%s]\n' "$@"
SCRIPT
$ chmod +x show-args.sh
$ ./show-args.sh "hello world" second
arg: [hello world]
arg: [second]
```

【预期输出】

`"$@"` 把每个参数原样传给下一个命令，带空格的参数仍然是一个整体。`"$*"` 会把所有参数拼成一个字符串，适合写日志，不适合转发。

规则很简单：转发参数用 `"$@"`，写日志才考虑 `"$*"`。

## 14.3 shift 和 read

`shift` 丢掉第一个参数，后面的参数左移一位：

```bash
$ cat > shift.sh <<'SCRIPT'
#!/usr/bin/env bash
while [[ $# -gt 0 ]]; do
  echo "处理：$1"
  shift
done
SCRIPT
$ chmod +x shift.sh
$ ./shift.sh a b c
处理：a
处理：b
处理：c
```

【预期输出】

`shift 2` 一次丢两个，处理“选项 + 值”时很有用。`shift` 超过参数个数会报错，循环条件要先判断 `$#`。

`read` 从标准输入读一行，存进变量：

```bash
$ read -r -p "项目名：" project
项目名：notes-demo
$ echo "$project"
notes-demo
```

【预期输出】

`-r` 不让反斜杠被当成转义符，`-p` 显示提示。脚本从文件读时，通常写 `while IFS= read -r line`，后面循环一章会展开。

## 14.4 一个小的参数解析器

参数少时，一个 `while` 加 `case` 就够了：

```bash
$ cat > deploy.sh <<'SCRIPT'
#!/usr/bin/env bash
env_name="staging"
tag="latest"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env) env_name="${2:?--env 需要一个值}"; shift 2 ;;
    --tag) tag="${2:?--tag 需要一个值}"; shift 2 ;;
    -h|--help) echo "用法：$0 [--env production] [--tag v1.0.0]"; exit 0 ;;
    *) echo "未知参数：$1" >&2; exit 2 ;;
  esac
done

echo "env=${env_name}, tag=${tag}"
SCRIPT
$ chmod +x deploy.sh
$ ./deploy.sh --env production --tag v1.4.2
env=production, tag=v1.4.2
```

【预期输出】

`"${2:?}"` 在缺少值时立即退出，`shift 2` 跳过选项和值，未知参数写到 stderr，退出码用 `2`。这种写法比一次判断十几个参数清楚。

参数能拿到了，下一步要决定：条件满足时做什么，不满足时做什么。
