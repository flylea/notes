# 第 17 章 find 与 xargs

`ls` 只能列出一个目录。日志分布在几层子目录里，或者文件名有几十种后缀时，靠 `ls` 一层层翻很慢。

`find` 从指定目录向下走，按条件挑出文件。先看一个最小例子：

```bash
find /var/log -type f -name '*.log'
```

【预期输出】

```text
/var/log/nginx/access.log
/var/log/nginx/error.log
/var/log/notes-demo/app.log
```

`/var/log` 是起点，`-type f` 只要普通文件，`-name '*.log'` 按文件名匹配。`-name` 后面的模式要加引号，否则 Shell 会先把 `*.log` 展开成当前目录的文件名。

## 17.1 从一个目录往下找

`find` 的第一个参数是起点，后面的参数组成筛选条件。最常用的条件是 `-type` 和 `-name`：

```bash
find /etc/nginx -type f -name '*.conf'
find /var/www -type d -name 'public'
```

第一条只找普通文件，第二条只找目录。`-type f` 里的 `f` 是 file，`-type d` 里的 `d` 是 directory。

`-name` 区分大小写。要找 `.LOG` 和 `.log`，可以写 `-iname '*.log'`：

```bash
find /var/log -type f -iname '*.log'
```

`-iname` 的 `i` 表示忽略大小写。它和 `grep -i` 的思路一样，只是作用在文件名上。

一次给多个条件时，`find` 会把它们按“并且”处理。上面的命令表示：在 `/var/log` 下面，类型是普通文件，并且名字匹配 `*.log`。

## 17.2 用时间、大小和目录排除缩小范围

日志目录里往往混着旧文件、压缩包和缓存。`-mtime` 按修改时间筛选，`-size` 按大小筛选：

```bash
find /var/log -type f -name '*.log' -mtime +7
find /var/log -type f -name '*.log' -size +100M
```

第一条找修改时间在 7 天以前的文件，第二条找大于 100 MB 的文件。数字前面的 `+` 表示“超过”，`-` 表示“小于”，不带符号表示“正好等于这个范围”。

`-mtime` 的单位是天。想看更精确的时间，可以用 `-newermt`：

```bash
find /etc/nginx -type f -name '*.conf' -newermt '2026-12-01'
```

这条命令找 2026-12-01 之后修改过的配置文件。日期格式要写清楚，避免把月和日写反。

目录树很深时，可以跳过某些目录：

```bash
find /var/www -type d -name node_modules -prune -o -type f -name '*.js' -print
```

`-prune` 表示不要进入匹配到的目录，`-o` 表示“否则”。这条命令先跳过 `node_modules`，再打印其他位置里的 `.js` 文件。`-print` 不能省，因为 `-o` 会把输出条件带到另一边。

## 17.3 找到后交给另一个命令

`find` 只负责找。找到之后要压缩、删除或查看，可以用 `-exec`：

```bash
find . -type f -name '*.log' -exec gzip {} \;
```

`-exec` 后面跟命令，`{}` 是当前找到的文件名，`\;` 表示命令结束。分号必须转义，否则 Shell 会把它当成命令分隔符。

`\;` 会给每个文件启动一次命令。文件很多时，启动开销很大。把结尾换成 `+`，`find` 会把一批文件一起交给命令：

```bash
find . -type f -name '*.log' -exec gzip {} +
```

`+` 适合能一次接收多个文件名的命令，例如 `gzip`、`rm`、`chmod`。要先确认命令支持多个参数，再使用这种写法。

通配符展开和 `find`/`xargs` 处理文件的方式不同。Shell 展开 `*.log` 时受参数长度限制；`find` 一边找一边处理，不需要先把所有文件名塞进一行命令。

## 17.4 文件名里有空格或换行

普通文件名用换行分隔看不出问题，名字里带空格时就会暴露：

```bash
find . -type f -print0 | xargs -0 ls -l
```

`-print0` 用 NUL 字符分隔文件名，`xargs -0` 按 NUL 读取。空格和换行都只是文件名的一部分，不会再被拆成两个参数。

`-r` 表示没有输入时不执行命令：

```bash
find . -type f -name '*.log' -print0 | xargs -0 -r gzip
```

没有匹配文件时，没有 `-r` 的 `xargs` 可能仍然执行一次 `gzip`，然后因为没有文件名而报错。加上 `-r`，没有输入就什么也不做。

不要写 `for f in $(find . -type f)`。命令替换会按空白分词，文件名里的空格和换行会把一个文件拆成多个参数。要遍历文件，用 `find -print0 | xargs -0`，或者用 `find -exec`。

## 17.5 删除前先打印

`find` 常被用来批量删除旧文件。删除前先把目标打印出来：

```bash
find /var/log -type f -name '*.log' -mtime +30 -print
```

【预期输出】

```text
/var/log/notes-demo/2026-10-01.log
/var/log/notes-demo/2026-10-02.log
```

确认路径、时间和文件名都对，再把 `-print` 换成 `-delete`。`-delete` 不会进回收站，删除后只能靠备份或快照恢复。

生产机上先做三件事：

1. 确认起点目录没有写错，尤其是 `/`、`/var` 这类大目录。
2. 用 `-mtime`、`-name` 把范围缩到足够小。
3. 先打印一遍，再执行删除；有条件就先打快照。

下一章用 `grep` 筛日志，用 `sed` 改文本，用 `awk` 按列统计。

上一章：[第 16 章 重定向与管道](16-重定向与管道.md) · 下一章：[第 18 章 grep 与文本处理](18-grep与文本处理.md)
