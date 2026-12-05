# 第 10 章 inode 与链接

`df -h` 显示磁盘还有空间，创建文件却报 `No space left on device`。这通常是 inode 用完了，数据块还没用完。

要理解这件事，先分清三样东西：文件名、inode 和数据块。

## 10.1 文件名、inode 和数据块

做一个最小实验：

```bash
mkdir -p /tmp/inode-demo
cd /tmp/inode-demo
echo hello > a.txt
ln a.txt b.txt
ln -s a.txt c.txt
ls -li
```

`mkdir -p` 创建目录，`-p` 表示父目录不存在也一起建。`echo hello > a.txt` 把 `hello` 写进文件。`ln` 创建硬链接，`ln -s` 创建软链接。`ls -li` 的 `-i` 表示显示 inode 号。

【示例，未验证】

```text
131073 -rw-r--r-- 2 deploy deploy 6 Dec  1 10:00 a.txt
131073 -rw-r--r-- 2 deploy deploy 6 Dec  1 10:00 b.txt
131074 lrwxrwxrwx 1 deploy deploy 5 Dec  1 10:00 c.txt -> a.txt
```

第一列是 inode 号，属主和数字会因机器不同。`a.txt` 和 `b.txt` 的 inode 号相同，说明它们指向同一个 inode。`c.txt` 是另一个 inode，它的内容是路径 `a.txt`。

数据块存真正的内容。inode 存权限、属主、大小、时间戳、数据块指针和链接数。文件名不在 inode 里，它保存在目录里。目录本质上是一张“名字 → inode 号”的表。

目录项、inode 和数据块分管三件事。文件名在目录里，元数据在 inode 里，内容在数据块里。

`stat` 显示一个文件的 inode 信息：

```bash
stat a.txt
```

其中 `Links` 是硬链接数。`df -i` 显示 inode 使用率。`df -h` 还有空间，但 `df -i` 满了，说明小文件太多。

## 10.2 硬链接：同一个 inode 的另一个名字

接着上面的实验，删掉 `a.txt`，再读 `b.txt`：

```bash
rm a.txt
cat b.txt
```

`rm a.txt` 只删掉目录里的一个名字。`b.txt` 仍指向同一个 inode，所以还能读到 `hello`。

硬链接像同一个房间再挂一个门牌：两个名字指向同一份内容，删掉一个名字，房间还在。类比的边界：门牌不会增加房间，硬链接也不会复制数据。

链接数归零，并且没有进程打开这个文件时，数据块才会被回收。这也是为什么删了一个大日志，`df` 可能还是满的：写日志的进程还开着这个文件。

硬链接不能跨文件系统，也不能指向目录。原因是 inode 号只在单个文件系统内唯一，目录硬链接还会形成环。

## 10.3 软链接：保存路径的独立文件

接着上面的实验，读 `c.txt`：

```bash
cat c.txt
```

`c.txt` 是一个独立文件，内容是路径 `a.txt`。`a.txt` 已经被删掉，`c.txt` 变成悬空链接，`cat` 会报 `No such file or directory`。

把 `a.txt` 重新建出来：

```bash
echo hello > a.txt
cat c.txt
```

`c.txt` 又能读到内容了。软链接保存的是路径，目标重新出现，链接就恢复。硬链接保存的是 inode，目标名字删掉也不影响。

| 对比项 | 硬链接 | 软链接 |
|---|---|---|
| inode | 与目标相同 | 独立 inode |
| 跨文件系统 | 不可以 | 可以 |
| 指向目录 | 不可以 | 可以 |
| 目标删除后 | 仍可访问，链接数减一 | 悬空 |
| 典型用途 | 同一文件多个名字 | 版本切换、配置指向 |

硬链接共享 inode，软链接共享路径。前面的实验用 `a.txt` 演示了这一点。

## 10.4 发布目录为什么用软链接

部署时常见这样的结构：

```text
/opt/notes-demo/releases/20261201-1200/
/opt/notes-demo/releases/20261202-0900/
/opt/notes-demo/current -> releases/20261202-0900
```

`current` 是一个软链接。切换版本只需要改它指向哪个 release，再重启服务；回滚就是把链接指回上一个目录。

注意：软链接用相对路径时，是相对于链接所在目录解析的，不是相对于你执行命令的目录。写 `current -> releases/20261202-0900` 时，`releases` 是相对 `/opt/notes-demo` 解析的。

下一章把磁盘接到目录树上：`lsblk`、`mount` 和 `/etc/fstab`。
