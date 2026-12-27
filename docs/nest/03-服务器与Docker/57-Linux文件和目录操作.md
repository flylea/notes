# 第 57 章 Linux 文件和目录操作

上一章知道了文件放在哪里，这一章开始动手：怎样创建目录、创建空文件、复制、移动、改名、删除、找文件、看内容。

下面所有例子都在一个练习目录里完成，不会碰会议室项目的真实文件。
每一条命令先看它做什么，再看参数和结果，最后看边界。

先建立一个自己的练习目录：

```bash
mkdir -p "$HOME/linux-lab"
cd "$HOME/linux-lab"
pwd
```

`mkdir` 创建目录，`-p` 表示父目录不存在时一起创建，目录已存在也不报错。

`$HOME` 是当前用户家目录变量，`"$HOME/linux-lab"` 展开后类似 `/home/ubuntu/linux-lab`。

`cd` 切换到该目录，`pwd` 确认位置。
之后所有文件操作都在这里进行。

![Linux 文件与目录常用命令按操作类型分组](../assets/13-linux-file-commands-map.png)

*图 1：创建、复制、移动、删除、查找和读取分别对应不同命令，先按目的选命令，再查选项。*

## 处理目录的常用命令

### mkdir：创建目录

```bash
mkdir reports
```

当前在 `linux-lab` 下，这条命令创建 `reports` 子目录。
下面是常用参数：

| 参数 | 作用 | 例子 |
| --- | --- | --- |
| 无参数 | 创建单个目录，父目录必须存在 | `mkdir reports` |
| `-p` | 自动创建缺失的父目录，目录已存在不报错 | `mkdir -p data/2026/12` |
| `-v` | 打印实际创建过程 | `mkdir -pv backups/old` |
| `-m 755` | 创建时直接指定权限 | `mkdir -m 750 private` |

```bash
mkdir -pv data/2026/12 backups/old private
```

`-p` 让 `data/2026/12` 一次性创建完成，`-v` 会每条打印 `created directory`。

如果只想创建一个目录而父目录不存在，命令会报 `No such file or directory`，这不是磁盘坏，是缺少父目录。

### rmdir：删除空目录

```bash
rmdir reports
```

`rmdir` 只能删除空目录。
里面有文件时会报 `Directory not empty`，这是保护，不是故障。

要连内容一起删，应使用下一节的 `rm -r`，但必须确认路径。

把 `rmdir` 和 `rm` 分开讲，是为了先分清“删目录本身”和“删目录及内容”。

## 创建空文件与更新时间：touch

### touch：创建空文件或更新时间戳

```bash
touch notes.md
```

如果 `notes.md` 不存在，`touch` 创建一个 0 字节空文件；如果已经存在，只把访问时间和修改时间更新为现在。

常用选项：

| 命令 | 作用 |
| --- | --- |
| `touch file.txt` | 建空文件或更新时间 |
| `touch a.txt b.txt` | 一次创建多个文件 |
| `touch -c file.txt` | 文件不存在时不创建 |
| `touch -d "2026-12-25 10:00" file.txt` | 指定时间 |

```bash
touch -c draft.txt
ls
```

`-c` 表示 no-create，文件不存在就安静退出，不创建新文件。

`ls` 看不到 `draft.txt`，因为本来就不存在。
`touch` 只改时间或创建空文件，不会写入任何内容。

## 复制与移动：内容复制和位置改变

### cp：复制文件或目录

```bash
cp notes.md notes.backup.md
```

`cp` 把源文件内容复制到新文件，原文件保留。
常用参数：

| 参数 | 作用 | 注意 |
| --- | --- | --- |
| `cp 源 目标` | 复制文件 | 目标已存在会覆盖 |
| `cp -i 源 目标` | 覆盖前询问 | 交互操作推荐 |
| `cp -r 源目录 目标` | 递归复制目录 | 目标目录不存在会创建 |
| `cp -a 源目录 目标` | 归档复制，保留权限、时间、链接 | 备份配置常用 |
| `cp -u 源 目标` | 仅源更新时才覆盖 | 不等于同步工具 |

```bash
cp -i notes.md notes.backup.md
```

目标存在时 `-i` 会问是否覆盖。
脚本中不要依赖交互提示，应明确目标路径，必要时先备份。

```bash
mkdir -p src/demo copied
cp -a src/demo copied/
```

`cp -a src/demo copied/` 会把 `demo` 连同属性复制到 `copied/demo`。

注意末尾斜杠：复制目录时源目录末尾加 `/` 表示复制其内容；不加通常表示复制目录本身。

为减少歧义，复制前先 `ls -ld` 确认源和目标。

### mv：移动或重命名

```bash
mv notes.md notes.md.old
```

在同一目录里，`mv` 是改名；移动到另一个目录是改变位置。
常用参数：

| 参数 | 作用 |
| --- | --- |
| `mv 源 目标` | 移动文件或目录，或改名 |
| `mv -i 源 目标` | 覆盖前询问 |
| `mv -n 源 目标` | 不覆盖已有目标 |
| `mv -v 源 目标` | 显示移动过程 |

```bash
mkdir -p archive
mv -v notes.backup.md archive/
ls -l archive
```

`mv` 会删除原目录项，在文件系统同一分区内通常只改目录项，所以很快。
跨分区移动会实际复制再删除源，大文件时要考虑时间。

`mv` 和 `rm` 一样可能覆盖目标，执行前先看目标是否存在。

## 删除：不可撤销的对象操作

### rm：删除目录项

```bash
touch temp.txt
rm temp.txt
```

Linux 没有回收站。
`rm` 删除目录项后，普通用户通常无法从命令行恢复。
常用参数：

| 参数 | 作用 | 风险 |
| --- | --- | --- |
| `rm file` | 删除文件 | 不可恢复 |
| `rm -i file` | 删除前询问 | 交互操作更安全 |
| `rm -r dir` | 递归删除目录及内容 | 可能删掉整个项目 |
| `rm -f file` | 强制不询问 | 写错路径很危险 |
| `rm -rf dir` | 递归强制删除 | 不要和变量、通配符随意组合 |

```bash
mkdir -p temp-dir/sub
touch temp-dir/sub/a.txt
rm -ri temp-dir
```

`-r` 递归处理子目录，`-i` 每项询问。
新学习者练习删除目录时优先用 `rm -ri`，看清每一项再确认。

确认路径的方法：

```bash
pwd
ls -ld temp-dir
```

先看自己在哪里、准备删的目录是什么，再执行删除。

**不要执行 `rm -rf /`、`rm -rf ~`、`rm -rf $UNSET_VAR/...`**。

生产环境删除日志、上传文件时应当有备份、限权用户和保留策略，不能靠手快点。

## 链接：同一个内容能不能有多个名字

### ln：创建符号链接或硬链接

```bash
touch original.txt
ln original.txt hardlink.txt
ln -s original.txt softlink.txt
ls -li original.txt hardlink.txt softlink.txt
```

`ln` 默认创建硬链接，两个名字指向同一个 inode，`ls -li` 第一列 inode 号相同。

`ln -s` 创建符号链接，也叫软链接，它保存目标路径字符串，类似快捷方式。
常用参数：

| 命令 | 作用 |
| --- | --- |
| `ln 目标 链接名` | 创建硬链接 |
| `ln -s 目标 链接名` | 创建符号链接 |
| `ln -sf 目标 链接名` | 强制替换已有符号链接 |
| `readlink -f 链接` | 查看最终指向的真实路径 |

硬链接只能指向同一文件系统里的普通文件，不能指向目录；删除原名字只要还有一个硬链接，内容仍在。

符号链接可以指向目录和跨分区路径，但目标移动后会变成断链。

服务器发布常用“当前版本”符号链接指向某个版本目录，回滚时切换链接即可，但要避免误删目标目录。

## 查找和识别文件：find、stat 和 file

### find：按条件查找文件

```bash
find . -maxdepth 2 -type f -name '*.md'
```

`.` 是查找起点，`-maxdepth 2` 最多向下两层，`-type f` 只要普通文件，`-name '*.md'` 按文件名匹配，`*.md` 要加单引号避免被当前 Shell 提前展开。

常用条件：

| 条件 | 作用 | 例子 |
| --- | --- | --- |
| `-name '*.log'` | 按名字匹配，区分大小写 | `find . -name '*.log'` |
| `-iname '*.md'` | 忽略大小写 | `find . -iname '*.md'` |
| `-type f` / `-type d` | 文件或目录 | `find . -type d` |
| `-size +10M` | 大于 10 MB | `find /var/log -size +10M` |
| `-mtime -1` | 最近一天修改过 | `find . -mtime -1` |
| `-maxdepth 1` | 限制深度 | 只看当前层 |
| `-exec 命令 {} \;` | 对每个结果执行命令 | 先换成 `-print` 检查 |

```bash
find . -type f -name '*.md' -exec ls -lh {} \;
```

`-exec` 后面到 `\;` 之间的命令会对每个匹配文件执行一次，`{}` 代表当前文件。

执行删除或修改前，把 `-exec rm` 先改成 `-print` 看结果，确认范围后再改。

注意全局 `find / -name` 可能很慢并输出 `/proc` 权限错误，应从明确目录开始。

### stat：查看文件元数据

```bash
stat notes.md
```

`stat` 显示 inode、权限、大小、访问时间、修改时间、变更时间等元数据。

常用选项：

| 命令 | 作用 |
| --- | --- |
| `stat file` | 完整元数据 |
| `stat -c '%n %s %y' file` | 自定义格式：名字、字节数、修改时间 |
| `stat -f .` | 查看所在文件系统信息 |

```bash
stat -c '%n: %s bytes, modified %y' notes.md
```

`%n` 文件名，`%s` 字节数，`%y` 修改时间。
`ls -l` 更适合日常浏览，`stat` 适合脚本和精确排错。

创建时间在 Linux 不同文件系统上语义不同，不要把它当成跨平台稳定属性。

### file：判断内容类型

```bash
file notes.md
file /etc/nginx/nginx.conf
```

`file` 读取文件魔数和内容特征，告诉你它像文本、PNG、ELF 二进制还是符号链接。

扩展名只是名字，不能证明内容：上传的 `.jpg` 可能是脚本或 HTML，第 107 章会用文件内容校验上传。

常用 `file -b` 只输出类型描述，`file -i` 输出 MIME 类型。

## 读取文本：cat、tac、nl、more、less、head、tail

### cat：完整输出小文本

```bash
cat notes.md
```

`cat` 把文件内容连接到标准输出，适合小文件合并查看。
常用 `cat -n file` 显示行号。

不要用 `cat` 直接打开几百 MB 的日志，屏幕会疯狂滚动；大文件用 `less` 或 `tail`。

### tac、nl：倒序与行号

```bash
tac notes.md
nl -ba notes.md
```

`tac` 是 `cat` 反过来按行倒序输出，常用于先看最新追加内容不在末尾的日志。

`nl -ba` 给正文所有行加行号；`cat -n` 也显示行号但空行默认不编号。

它们只读，不会修改文件。

### less：分页看长文本

```bash
less /var/log/nginx/access.log
```

`less` 分页显示，空格翻页，`b` 上翻，`/关键词` 搜索，`n` 下一个匹配，`G` 到末尾，`g` 到开头，`q` 退出。

按 `F` 可像 `tail -f` 一样跟踪新内容。
less 不会一次把整个大文件读进内存，服务器上看日志更适合。

### more：更早的分页器

```bash
more /var/log/nginx/access.log
```

`more` 是比 `less` 更早的分页查看命令，常与 `cat`、`less`、`head`、`tail` 一起出现。

它每次显示一屏，按空格翻到下一页，按回车向下滚一行，按 `q` 退出。

`more` 的功能比 `less` 少：不能方便地往回翻，也不支持 `less` 那样丰富的搜索键。

所以日常看日志优先用 `less`；遇到只有 `more` 的精简系统，知道这几个按键也能应付。

三个分页工具的定位可以用一句话记住：`cat` 一次全倒出来，`more` 一屏一屏往下看，`less` 可以前后翻还能搜索。

### head 和 tail：看开头、结尾和持续输出

```bash
head -n 20 notes.md
tail -n 20 notes.md
tail -f /var/log/nginx/access.log
```

`head -n 20` 显示前 20 行，`tail -n 20` 显示最后 20 行。

`tail -f` 会持续等待文件追加并打印新行，按 `Ctrl+C` 退出。
常用参数：

| 命令 | 作用 |
| --- | --- |
| `head -n 20 file` | 前 20 行 |
| `head -c 100 file` | 前 100 字节 |
| `tail -n 50 file` | 最后 50 行 |
| `tail -f file` | 跟踪追加内容 |
| `tail -F file` | 跟踪并处理日志轮转，文件名重新创建也继续跟 |

生产日志通常被 logrotate 切割，`tail -f` 在文件改名后会跟旧文件，`tail -F` 会重新打开新文件。

`Ctrl+C` 只停当前跟踪，不是停 Nginx 或 Node 服务。

## 常用命令参数速查

| 命令 | 最常用写法 | 作用 |
| --- | --- | --- |
| `mkdir` | `mkdir -p path` | 创建目录及父目录 |
| `touch` | `touch file` | 创建空文件或更新时间 |
| `cp` | `cp -a src dst` | 复制保留属性 |
| `mv` | `mv -i src dst` | 移动或改名并询问覆盖 |
| `rm` | `rm -ri dir` | 交互递归删除 |
| `ln` | `ln -s target link` | 创建符号链接 |
| `find` | `find path -type f -name '*.conf'` | 按条件查文件 |
| `stat` | `stat file` | 看元数据 |
| `file` | `file file` | 判断内容类型 |
| `cat` | `cat file` | 输出完整小文件 |
| `less` | `less file` | 分页查看 |
| `head` | `head -n 20 file` | 前几行 |
| `tail` | `tail -F file` | 跟踪最新日志 |

## 完整示例：整理一次会议室项目部署暂存目录

下面是一段只读加少量创建的练习，模拟把 Nginx 配置和日志样本整理到项目目录：

```bash
mkdir -p "$HOME/meeting-stage"/{conf,backup,logs}
cd "$HOME/meeting-stage"
touch conf/meeting.conf
touch -c conf/missing.conf
cp conf/meeting.conf backup/meeting.conf.bak
find conf -type f -name '*.conf' -exec ls -lh {} \;
file conf/meeting.conf
stat -c '%n %s bytes' conf/meeting.conf
```

- `mkdir -p .../{conf,backup,logs}` 使用花括号展开，一次创建三个目录；
- `touch conf/meeting.conf` 建空占位文件，`-c` 不存在的文件不建；
- `cp` 备份到 `backup`，`find` 只列出 `.conf` 文件；
- `file` 和 `stat` 用来确认类型和大小；
- 这个示例没有删除业务文件，也没有改系统配置。

## 边界与常见错误

### 通配符在命令执行前已经展开

`rm *.log` 里的 `*.log` 先被 Shell 展开成当前目录匹配到的文件名。

如果你的当前目录和以为的不一样，删掉的可能是别的日志。

删除前先用 `pwd`、`ls` 或 `printf '%s\n' *.log` 确认。

### `cp` 和 `mv` 会覆盖同名目标

Linux 命令通常不会默认帮你确认覆盖。
需要交互用 `-i`，不想覆盖用 `-n`，重要文件先备份到独立目录。

`mv` 还可以覆盖只读文件所在目录中的目标，因为改的是目录项，不能只看目标权限。

### 文件存在不等于命令成功

命令退出码不是 0 表示失败。
常用 `echo $?` 查看上一条命令退出码，0 一般表示成功。

脚本里每步都要检查，不能只看屏幕上有没有滚动文字。

### 符号链接的目标可能不在当前目录

删除符号链接 `rm link` 只删链接本身，不会删目标；但 `rm link/` 带斜杠或递归跟随可能影响目标目录。

删除前用 `ls -l` 和 `readlink -f` 看清链接指向哪里。

### 读取命令不会修复损坏文件

`cat`、`less`、`head` 只是读显示，不会修编码、不会补换行，也不会替你解析 JSON。

文件显示乱码可能是二进制或编码不对，用 `file` 判断，不要用 `cat` 硬看二进制。

## 与后续章节和会议室项目的关系

会议室系统上线时，你会用这些命令检查 Nginx 配置、备份日志样本、确认上传目录里哪些文件太久没清理、查看 `package.json` 和 Prisma 契约文件。

第 58 章会在这些文件和目录上改权限，第 65 章会把宿主机目录挂载进容器，第 67 章清理 Docker 产生的日志和磁盘占用。

记住：所有删除、覆盖、移动操作，先确认 `pwd` 和路径，再执行。

## 再补常用文件工具：校验、比较和编辑

文件和目录操作除了复制、移动、删除，还要知道文件有没有被改坏、两份配置差异在哪、如何安全编辑远程服务器上的文本。

下面补的工具都围绕会议室项目的配置文件演练。

![find 按条件查找文件，stat 看元数据，file 判断类型](../assets/13-linux-find-read.png)

*图 2：查找、查看元数据和判断文件类型分别解决不同问题。*

### `sha256sum`：确认文件内容没有变化

下载安装包、脚本或镜像 tar 包后，经常要核对哈希。

`sha256sum` 计算文件内容的 SHA-256 摘要，只要内容改动一个字节，摘要就会完全不同。

```bash
sha256sum "$HOME/meeting-stage/conf/meeting.conf"
sha256sum "$HOME/meeting-stage/conf/meeting.conf" > "$HOME/meeting-stage/conf/meeting.conf.sha256"
sha256sum -c "$HOME/meeting-stage/conf/meeting.conf.sha256"
```

第一条打印摘要和文件名；第二条把摘要保存到校验文件；第三条按校验文件重新计算并输出 `OK` 或 `FAILED`。

执行后用 `cat` 查看校验文件内容。

失败边界：校验文件里保存的是路径，换目录后 `-c` 可能找不到相对文件名；哈希只能证明内容一致，不能证明来源可信，校验值要从可信渠道获取。

### `diff`：比较两份文本的差异

```bash
printf 'listen 80;\nserver_name old.example;\n' > "$HOME/meeting-stage/conf/old.conf"
printf 'listen 80;\nserver_name new.example;\n' > "$HOME/meeting-stage/conf/new.conf"
diff -u "$HOME/meeting-stage/conf/old.conf" "$HOME/meeting-stage/conf/new.conf" || true
diff -q "$HOME/meeting-stage/conf/old.conf" "$HOME/meeting-stage/conf/new.conf" || true
```

| 选项 | 作用 | 输出 |
| --- | --- | --- |
| 无选项 | 普通差异 | `>` 和 `<` 行 |
| `-u` | 统一格式差异 | `+` 新行，`-` 旧行 |
| `-q` | 只报告是否不同 | 相同无输出，不同提示 |
| `-r` | 递归比较目录 | 文件清单差异 |

执行 `diff` 后看到 `+server_name new.example;` 和 `-server_name old.example;`，说明新配置替换了域名行。

`diff` 发现差异时退出码是 1，脚本里要明确处理，不能把它当成命令崩溃。

失败边界：二进制文件应先用 `file` 判断，`diff` 对二进制只提示不同，不适合直接看内容。

### `vim` 的最小可用操作

服务器上不一定有图形编辑器，`vim` 通常预装或可安装。
新手只需先掌握打开、进入插入模式、保存退出和放弃修改四件事。

vi/vim 的快捷键很多，先掌握最常用的最小闭环。

```bash
vim "$HOME/meeting-stage/conf/meeting.conf"
```

打开文件后默认是普通模式，按 `i` 进入插入模式，屏幕底部出现 `-- INSERT --`，此时才能输入文字。

按 `Esc` 回到普通模式，输入 `:wq` 回车保存并退出，输入 `:q!` 回车放弃修改退出。

如果看到 `E37: No write since last change`，说明有未保存修改，先想清楚要保存还是放弃。

失败边界：不要在不熟悉的情况下按 `Ctrl+Z` 后直接关终端；不要让两个进程同时改同一个文件。

```text
普通模式 → i → 插入模式 → Esc → 普通模式 → :wq 保存退出
                                    └──────→ :q! 放弃退出
```

在普通模式下还可以用 `yy` 复制当前行、`dd` 删除当前行、`p` 粘贴、`/关键词` 搜索、`n` 下一个匹配。

它们都是编辑命令，练习时用临时文件，不要拿生产配置练手。

会议室项目的 Nginx 配置在 `sudo vim` 打开前先备份，改完用 `diff -u 备份 新文件` 检查，再用 `nginx -t` 验证语法。

### `echo`、重定向和 `tee`：写文件与追加

```bash
printf 'alpha\nbeta\n' > "$HOME/meeting-stage/conf/list.txt"
printf 'gamma\n' >> "$HOME/meeting-stage/conf/list.txt"
cat "$HOME/meeting-stage/conf/list.txt"
printf 'delta\n' | tee -a "$HOME/meeting-stage/conf/list.txt"
cat "$HOME/meeting-stage/conf/list.txt"
```

`>` 覆盖文件，`>>` 追加，`|` 把前一条输出交给后一条，`tee` 同时显示到屏幕并写文件，`-a` 表示追加。

执行后能看到四行文本。

失败边界：`>` 会在你还没反应过来时清空原文件，重要文件先备份；`sudo echo ... > /etc/file` 常常因重定向发生在 sudo 之前而失败，使用 `sudo tee` 或先进入 `sudo -i` 再确认路径。

### `wc`、`sort`、`uniq`：统计和去重

```bash
wc -l "$HOME/meeting-stage/conf/list.txt"
sort "$HOME/meeting-stage/conf/list.txt" | uniq -c
printf 'b\na\na\n' > "$HOME/meeting-stage/conf/letters.txt"
sort "$HOME/meeting-stage/conf/letters.txt" | uniq -c
```

| 命令 | 作用 | 常用选项 |
| --- | --- | --- |
| `wc` | 统计行、词、字节 | `-l` 行数，`-c` 字节 |
| `sort` | 排序文本 | `-r` 逆序，`-n` 数字排序 |
| `uniq` | 相邻重复行去重 | `-c` 统计次数 |
| `cut` | 按列切分 | `-d` 分隔符，`-f` 字段 |
| `tr` | 字符替换或删除 | `tr ':' '\n'` |

执行统计前先确认文件内容和编码，`uniq` 只处理相邻重复行，通常要先 `sort`。

失败边界：不要把二进制日志或图片喂给这些文本工具；日志统计结果只说明行数，不代表业务量，注意换行和采样范围。

### `find` 的组合边界

前面已经讲 `find` 按名称和类型查找，这里补两个容易出错的组合。

```bash
find "$HOME/meeting-stage" -type f -name '*.conf' -print
find "$HOME/meeting-stage" -type f -name '*.conf' -exec wc -l {} \;
find "$HOME/meeting-stage" -type f -size +1M -print
find "$HOME/meeting-stage" -maxdepth 2 -type d -print
```

`-print` 是普通打印，`-exec 命令 {} \;` 对每个结果执行命令，`-size +1M` 找大于 1 MiB 的文件，`-maxdepth` 限制深度。

执行前先只打印结果，不要直接 `-delete` 或 `-exec rm`。

失败边界：`find` 从当前或指定目录向下遍历，权限不足会打印错误继续跑；如果路径写错或变量为空，可能跑到根目录，先用 `pwd` 和 `echo` 确认起点。

## 打包、查看和压缩：`tar` 与 `gzip`

备份配置文件、打包日志或传递镜像文件时，常把多个文件合成一个归档。

`tar` 负责把目录树和文件元数据装进一个文件，`gzip` 负责压缩。

备份配置文件、打包日志时也会遇到这类命令。

### 创建归档

```text
tar -czvf 归档名.tar.gz 要打包的目录
```

```bash
mkdir -p "$HOME/meeting-stage/backup-demo/logs"
printf 'started\n' > "$HOME/meeting-stage/backup-demo/logs/app.log"
printf 'PORT=3000\n' > "$HOME/meeting-stage/backup-demo/app.env"
tar -czvf "$HOME/meeting-stage/backup-demo.tar.gz" -C "$HOME/meeting-stage" backup-demo
ls -lh "$HOME/meeting-stage/backup-demo.tar.gz"
```

| 参数 | 作用 | 说明 |
| --- | --- | --- |
| `-c` | 创建归档 | create |
| `-z` | 通过 gzip 压缩 | 生成 `.tar.gz` |
| `-v` | 显示打包文件 | 便于确认范围 |
| `-f 文件` | 指定归档文件 | 必须紧跟文件名 |
| `-C 目录` | 切换打包起点 | 避免把绝对路径带进归档 |
| `-t` | 列出归档内容 | 只读检查 |
| `-x` | 解压归档 | 会写文件 |

`-C "$HOME/meeting-stage"` 让归档里保存的是相对路径 `backup-demo/...`，解压到别处不会覆盖 `/home/...` 的原始绝对路径。

执行后 `ls -lh` 看到非空压缩包。

失败边界：不要用 `tar -czvf out.tar.gz /` 打包根目录，也不要把秘密文件一起打包后上传到公共位置。

### 先看内容，再解压

```bash
tar -tzvf "$HOME/meeting-stage/backup-demo.tar.gz"
mkdir -p "$HOME/meeting-stage/restore-demo"
tar -xzvf "$HOME/meeting-stage/backup-demo.tar.gz" -C "$HOME/meeting-stage/restore-demo"
find "$HOME/meeting-stage/restore-demo" -maxdepth 3 -type f -print
```

`-t` 只列出不解压，`-x` 解压到 `-C` 指定目录。

执行后应看到 `backup-demo/logs/app.log` 和 `backup-demo/app.env` 恢复在 `restore-demo` 下。

失败边界：解压前用 `-t` 看归档里有没有 `../` 路径、绝对路径或你不想覆盖的文件；解压到临时目录检查后再移动，能避免覆盖生产配置。

### 压缩与校验

```bash
gzip -k "$HOME/meeting-stage/backup-demo.tar"
ls -lh "$HOME/meeting-stage/backup-demo.tar.gz"
sha256sum "$HOME/meeting-stage/backup-demo.tar.gz"
```

`gzip -k` 保留原 tar 文件，生成 `.gz`；不加 `-k` 会删除原文件并报告压缩比例。

`sha256sum` 记录校验值，传输后用 `sha256sum -c` 核对。

执行后比较两个文件的大小，压缩率取决于内容类型，已压缩的图片、视频通常压缩不了多少。

失败边界：`gzip` 会修改或替换文件，重要归档先保留原始副本；`tar -czf` 已压缩的文件不要再重复大量压缩。

### 查看压缩包内容而不解压

```bash
tar -tzf "$HOME/meeting-stage/backup-demo.tar.gz" | head
ls -lh "$HOME/meeting-stage/backup-demo.tar.gz"
stat -c '%s bytes %n' "$HOME/meeting-stage/backup-demo.tar.gz"
```

`tar -tzf` 只列出压缩归档中的文件名，`head` 防止列表太长；`ls` 和 `stat` 确认归档大小和元数据。

执行这些命令不会解压覆盖任何文件，适合在恢复前先确认包内路径。

归档工具只处理文件，不自动备份权限、SELinux 标签或数据库事务状态，关键备份要配合校验和恢复演练。

### 归档和 Docker 镜像的区别

Docker 的 `docker save` 保存的是镜像层和元数据，`docker export` 保存容器文件系统；普通 `tar` 只保存你指定的文件和目录，不理解数据库事务、镜像层或容器状态。

会议室项目备份 PostgreSQL 时，应用 `pg_dump` 导出逻辑备份，再把备份文件和校验值归档；只 tar 数据库运行中的文件可能得到不一致状态。

## 本章小结

- `mkdir`、`touch`、`cp`、`mv`、`rm`、`ln` 负责创建、复制、移动、删除和链接。
- `find`、`stat`、`file` 负责查找、查看元数据和判断类型。
- `cat`、`less`、`head`、`tail` 负责读取文本。
- 删除在 Linux 通常不可撤销，`rm -ri` 比 `rm -rf` 更适合学习和排错。
- 第 58 章会在这些文件和目录上理解用户、组和权限。

## 参考链接

- [菜鸟教程：Linux 文件与目录管理](https://www.runoob.com/linux/linux-file-content-manage.html)
- [GNU Coreutils manual](https://www.gnu.org/software/coreutils/manual/coreutils.html)
- [Linux man-pages：find](https://man7.org/linux/man-pages/man1/find.1.html)
- [Linux man-pages：stat](https://man7.org/linux/man-pages/man1/stat.1.html)
- [Ubuntu Server documentation](https://documentation.ubuntu.com/server/)

---

← [第 56 章 Linux 目录、路径与文件系统](56-Linux目录路径与文件系统.md) · [返回教程目录](../README.md) · [第 58 章 Linux 用户、组和权限](58-Linux用户组与权限.md) →
