# 第 58 章 Linux 用户、组和权限

同一台服务器上可能同时运行 NestJS、Nginx、PostgreSQL 和备份任务。

它们都能读写磁盘，但显然不该互相改对方的配置文件：Nginx 只需要读静态文件和转发请求，NestJS 只需要读自己的 `.env` 和上传目录，普通登录用户不该随手改 `/etc` 里的系统配置。

Linux 用“用户、组、权限”三道门把这件事管起来。

这一章继续用“先看现象，再敲命令”的方式。

你先认识当前用户是谁，再看一个文件为什么能或不能被修改，最后才动手创建练习用户、修改目录权限。

所有示例都在临时目录或 `sudo` 授权的练习环境里完成，不改真实业务数据。

![用户、组与 sudo 共同决定文件访问](../assets/14-linux-users-rwx.png)

*图 1：进程带着某个用户的身份运行；文件分别记录所有者、所属组和其他人的权限。*

## 先分清用户、组和进程身份

Linux 里的用户不一定是坐在电脑前的人。

NestJS 进程、Nginx worker、数据库进程、定时任务，都会以一个系统用户的身份运行。

这个身份决定它能打开哪些文件、能绑定哪些端口、能不能向别的进程发信号。

每个用户有一个用户名和一个数字 UID，至少属于一个主组，还可以加入若干附加组。
组也有名称和 GID。

权限判断时，Linux 先看文件所有者是不是当前用户；不是，再看当前用户是否属于文件所属组；都不是，才看“其他人”的权限。

这个顺序很重要，后面解释 `chmod` 时还会反复用到。

| 名词 | 是什么 | 查看方式 |
| --- | --- | --- |
| 用户名 | 给人看的登录名 | `whoami`、`id` |
| UID | 系统内部识别用户的数字 | `id -u` |
| GID | 系统内部识别组的数字 | `id -g` |
| 主组 | 用户新建文件时默认归属的组 | `id -gn` |
| 附加组 | 额外加入的组，用来共享资源 | `groups`、`id -Gn` |
| 有效身份 | 当前进程实际用来判断权限的身份 | `id`、`sudo -l` |

在 Ubuntu 里，`root` 是 UID 为 0 的超级用户。
日常不要直接用 `root` 登录。

创建普通用户，需要特权时用 `sudo` 临时提权，是更安全的做法。

`sudo` 并不是把当前用户永久变成 root，而是按 `/etc/sudoers` 的规则，以 root 或其他用户身份执行指定的那一条命令。

## 查看我是谁、属于哪些组

### `id`：一次看清 UID、GID 和组

`id` 用来回答“当前进程以谁的身份运行”。
常见格式如下：

```text
id [选项] [用户名]
```

```bash
id
id -u
id -g
id -gn
id -Gn
```

| 选项 | 作用 | 什么时候用 |
| --- | --- | --- |
| 无选项 | 显示 UID、GID、主组和附加组 | 登录后确认身份 |
| `-u` | 只显示 UID | 脚本判断是不是 root |
| `-g` | 只显示主组 GID | 查主组数字 |
| `-gn` | 只显示主组名称 | 看默认新建文件归哪个组 |
| `-Gn` | 显示全部组名称 | 确认有没有加入 `docker`、`adm` 等组 |
| `用户名` | 查看指定用户 | 确认服务用户存在 |

执行 `id` 后，最常见的一行是 `uid=1000(deploy) gid=1000(deploy) groups=1000(deploy),27(sudo)`。

它表示当前用户是 `deploy`，主组是 `deploy`，同时加入了 `sudo` 组。

如果输出里没有 `sudo` 或 `wheel`，执行 `sudo` 可能提示“不在 sudoers 文件中”。

失败时先检查用户是否在管理员组，不要反复猜密码。

在会议室项目里，`id` 用来确认部署脚本是不是以 `deploy` 运行，容器里的 Node 进程是不是已经切到非 root 用户，以及某个运维账号有没有被误加入 `docker` 组。

### `groups` 与 `whoami`：快速确认登录身份

`groups` 是另一条更短的查看命令。
它和 `id -Gn` 回答同一个问题，只是输出更简短。

```text
groups [用户名]
whoami
```

```bash
groups
groups deploy
whoami
```

`whoami` 只显示当前用户名，适合在终端提示符不明显时快速确认。

执行后如果显示 `root`，说明你正以超级用户身份操作，后续的删除和改权限命令都要放慢速度。

若显示 `deploy`，通常说明身份正常。

失败边界是“命令能执行，但当前账号不该做这件事”。

看到用户名和预期不一致时，先退出当前 SSH 会话或切回普通用户，不要用 `sudo` 硬推。

项目部署中，`whoami` 常和 `pwd`、`hostname` 一起作为执行危险命令前的确认三件套。

## 创建、修改和删除用户

### `useradd`：创建用户

`useradd` 是底层创建用户的命令。

它只创建账户和必要文件，很多选项要根据发行版补齐，所以 Ubuntu 上交互式使用更常用的是 `adduser`。

学习时先把 `useradd` 的参数看明白，再理解 `adduser` 只是包装。

```text
useradd [选项] 用户名
```

```bash
sudo useradd -m -s /bin/bash deploy
```

| 选项 | 作用 | 不写会怎样 |
| --- | --- | --- |
| `-m` | 创建家目录 `/home/用户名` | 有些发行版不会自动创建家目录 |
| `-s /bin/bash` | 指定登录 Shell | 可能是不可交互的 `/usr/sbin/nologin` |
| `-G docker,developers` | 创建时加入附加组 | 只属于默认主组 |
| `-g developers` | 指定主组 | 系统会尝试创建同名主组 |
| `-u 1500` | 指定 UID | 系统自动分配下一个可用 UID |
| `-r` | 创建系统账户 | 普通账户使用较大 UID |

执行成功后，终端通常没有任何文字输出，这是 Unix 命令的常见习惯。

用 `id deploy` 检查，应该看到用户和对应的主组。

失败最常见的提示是“user already exists”，说明用户名已经被占用；另一个常见问题是忘记 `sudo`，提示“Permission denied”。

在会议室项目里，建议创建专门的 `deploy` 用户负责拉取代码和运行服务，应用运行用户和日常登录管理员分开。

学习时如果只是搭一个临时练习，也可以先用 `sudo adduser deploy`，按提示设置密码。

不要把生产密码写在教程文件或脚本里。

### `passwd`：设置或修改密码

`passwd` 修改指定用户的密码。
普通用户只能改自己的密码，管理员可以用 `sudo` 修改别人的密码。

```text
passwd [选项] [用户名]
```

```bash
sudo passwd deploy
sudo passwd -S deploy
sudo passwd -l deploy
sudo passwd -u deploy
```

| 选项 | 作用 |
| --- | --- |
| 无选项 | 交互输入新密码 |
| `-S` | 显示密码状态是否设置、是否锁定 |
| `-l` | 锁定账号的密码登录，不删除家目录 |
| `-u` | 解除锁定 |
| `-d` | 清空密码，通常只用于特殊场景 |

输入密码时屏幕不会回显，这是正常现象。

`passwd -S deploy` 会给出 `P`、`L` 或 `NP` 等状态字母，具体字段随发行版版本略有差异。

失败边界要记住：锁定密码不等于禁止 SSH 密钥登录，也不等于删除用户。

会议室项目使用 SSH 密钥登录后，也可以锁定不必要的密码登录入口，减少被猜密码的机会。

### `usermod`：修改用户属性

`usermod` 修改已有用户的组、Shell、家目录或登录名。
最容易出错的是把用户加入新组时忘记 `-a`。

```text
usermod [选项] 用户名
```

```bash
sudo usermod -aG developers deploy
sudo usermod -s /bin/bash deploy
sudo usermod -d /home/deploy deploy
sudo id deploy
```

| 选项 | 作用 | 常见坑 |
| --- | --- | --- |
| `-aG 组名` | 追加到附加组 | 不写 `-a` 会把用户从其他附加组移除 |
| `-G 组名` | 设置完整附加组列表 | 会覆盖原来的附加组 |
| `-s 路径` | 修改登录 Shell | 路径必须存在 |
| `-d 路径` | 修改家目录字段 | 不会自动搬文件，迁移旧目录用 `-m` |
| `-L` / `-U` | 锁定或解锁账号 | 和锁定密码不是同一层概念 |

`usermod -aG docker deploy` 执行后，`deploy` 已经在 `docker` 组里，但当前已登录的会话不会立刻刷新组身份。

退出重新登录后再执行 `id`，或者用 `newgrp docker` 进入新的组会话。

这个“命令成功但当前终端没生效”的边界，是很多人反复敲 `id` 还是看不到组的原因。

会议室项目中，把部署用户加入专用的 `meeting-deploy` 组，让它可以读写发布目录，而不是加入 `root` 或随意加入 `www-data`。

组的设计应该对应资源边界：谁能读配置，谁能写上传文件，谁能看日志，分别用不同组控制。

### `userdel`：删除用户账号

删除用户账号就是把 `/etc/passwd`、`/etc/shadow`、`/etc/group` 等系统文件里的该用户记录删掉，必要时连同家目录一起删除。

```text
userdel [选项] 用户名
```

```bash
sudo userdel deploy
sudo userdel -r deploy
id deploy
```

| 选项 | 作用 | 说明 |
| --- | --- | --- |
| 无选项 | 只删除账号记录 | 家目录、邮件等残留文件需手工清理 |
| `-r` | 连同家目录和邮箱一起删除 | 执行前确认目录里没有重要文件 |
| `-f` | 强制删除 | 不建议使用，可能影响正在运行的服务 |

执行 `userdel -r sam` 后，用户 `sam` 在系统文件中的记录会被删除，他的主目录也会一起删掉。

失败边界：如果还有进程以该用户身份运行，先 `ps -u deploy` 查清楚、停掉服务，再删账号。

系统伪用户（如 `www-data`、`sshd`）不要删除，否则对应服务会出错。

### `adduser` 与 `deluser`：Ubuntu 上更友好的包装

Ubuntu 提供 `adduser`、`deluser`，底层调用 `useradd`、`userdel` 等工具。

它们会交互式询问密码、姓名和组信息，更适合手工操作。

```bash
sudo adduser meetingbot
sudo deluser --remove-home meetingbot
```

第一条命令会依次询问密码和几项可留空的信息。

第二条会删除用户并移除家目录，执行前必须确认没有重要文件放在 `/home/meetingbot`，也没有正在运行的服务依赖这个身份。

失败边界是误删家目录，恢复只能依赖备份，所以新用户练习建议只在自己的虚拟机或临时机上进行。

## 用户信息文件：`/etc/passwd`、`/etc/group` 和 `/etc/shadow`

很多旧教程会直接把密码写进 `/etc/passwd`，或者只讲“`/etc/passwd` 保存密码”。

现代 Ubuntu 的说法必须更准确：`/etc/passwd` 保存账户基本信息，密码哈希通常在 `/etc/shadow`，只有 root 或特定权限程序能读。

```bash
getent passwd deploy
getent group developers
sudo getent shadow deploy
```

| 文件 | 内容 | 权限要点 |
| --- | --- | --- |
| `/etc/passwd` | 用户名、UID、GID、说明、家目录、Shell | 通常所有用户可读 |
| `/etc/group` | 组名、GID、成员列表 | 通常所有用户可读 |
| `/etc/shadow` | 密码哈希、过期策略 | 仅 root 或 shadow 组可读 |
| `/etc/sudoers` | sudo 授权规则 | 只通过 `visudo` 安全编辑 |

`getent passwd deploy` 输出类似 `deploy:x:1000:1000:,,,:/home/deploy:/bin/bash`。

`/etc/passwd` 的一行有 7 个字段，逐个看：

| 字段 | 例子 | 说明 |
| --- | --- | --- |
| 用户名 | `deploy` | 代表用户账号的字符串 |
| 口令 | `x` | 现代系统只放占位符 `x`，真正的密码哈希在 `/etc/shadow` |
| 用户标识号 | `1000` | 一个整数，即 UID，系统内部用它来标识用户 |
| 组标识号 | `1000` | 该用户所属主组的 GID |
| 注释性描述 | `,,,` | 记录用户的一些个人情况，如姓名、电话、房间号 |
| 主目录 | `/home/deploy` | 用户登录后的起始工作目录，也叫家目录 |
| Shell | `/bin/bash` | 用户登录后负责接收命令并交给内核的进程 |

字段依次是用户名、占位符 `x`、UID、GID、说明、家目录、Shell。

系统中还有一类账号叫伪用户（pseudo users），例如 `www-data`、`sshd`、`daemon`。

它们通常不能登录，只用来运行服务并拥有对应的文件权限。

`getent shadow` 能看到第二个字段里的哈希字符串，不要把这里的输出复制到文档或聊天里。

密码哈希使用慢哈希是安全设计，不是明文密码；即便如此，`/etc/shadow` 也不该随意外泄。

会议室项目的部署文档只需要记录账户存在、家目录和组，不要记录密码哈希。

若你要写自动化脚本检查用户是否存在，使用 `id -u deploy >/dev/null 2>&1`，根据退出码判断，而不是解析整份 `/etc/passwd`。

## 文件和目录的权限：先看 `ls -l`

### 读懂十位权限字符串

执行 `ls -l` 时，每行开头的十位字符串就是类型加权限。

第一位表示文件类型：`-` 是普通文件，`d` 是目录，`l` 是符号链接。

后九位按“所有者、所属组、其他人”三组排列，每组依次是读 `r`、写 `w`、执行 `x`。

![菜鸟教程公开的 ls -l 字段示意图](../assets/14-ls-l-annotated-runoob.jpg)

*图 2：`ls -l` 输出的权限、链接数、所有者、所属组、大小和修改时间。*
*菜鸟教程公开截图，仅用于说明字段位置。*

```bash
ls -l /etc/hosts
ls -ld /etc
ls -l "$HOME"
```

`ls -l /etc/hosts` 一般会看到 `-rw-r--r--`，表示普通文件，所有者可读写，组和其他人只读。

`ls -ld /etc` 的 `d` 表示目录，常见权限是 `drwxr-xr-x`。

第二条命令的 `-d` 很重要：不加时 `ls -l /etc` 会列出目录里的内容，而不是目录自身。

如果看到 `-rw-------`，说明只有所有者能读写，常见于 `.env`、SSH 私钥和密码文件。

如果看到 `drwxrwxrwx`，说明所有用户都能在这个目录里增删改名，生产环境通常不应把业务目录放成这种权限。

失败边界是权限位只是其中一层，SELinux、AppArmor、挂载选项、父目录的进入权限也会影响最终能否访问。

### 文件上的 `rwx` 与目录上的 `rwx` 不一样

![菜鸟教程公开的文件权限修改漫画示意](../assets/14-chown-chmod-cartoon-runoob.png)

*图 3：菜鸟教程用漫画帮助记忆 `chmod` 和 `chown` 的用途。*
*菜鸟教程公开图片，仅用于概念记忆。*

![菜鸟教程公开的 rwx 数字对照图](../assets/14-rwx-digits-runoob.png)

*图 4：读、写、执行分别对应 4、2、1，相加得到八进制权限数字。*
*菜鸟教程公开图片。*

文件和目录都有 `rwx`，含义却不同。
文件上的 `r` 是读取内容，`w` 是修改内容，`x` 是作为程序执行。

目录上的 `r` 是能列出目录项，`w` 是能在目录里新建、删除、重命名目录项，`x` 是能进入目录并访问其中已知文件。

这解释了一个常见现象：你给目录 `chmod 444`，即使文件本身是 `777`，用户也进不去；你给目录 `chmod 666`，目录没有 `x`，仍然无法访问里面的文件。

会议室项目的上传目录通常需要所有者的 `rwx`，服务账号根据是否需要写入决定 `r-x` 或 `rwx`，其他用户不应有写权限。

## 修改权限：`chmod`

### 数字写法：一次设置三类身份

`chmod` 修改权限。
数字写法把所有者、组、其他人的 `rwx` 分别转成数字，再拼成三位或四位八进制数。

```text
chmod [选项] 权限模式 文件或目录
```

```bash
touch "$HOME/meeting-perm-demo"
chmod 644 "$HOME/meeting-perm-demo"
chmod 600 "$HOME/meeting-perm-demo"
chmod 755 "$HOME/meeting-perm-demo"
ls -l "$HOME/meeting-perm-demo"
```

| 数字 | 权限 | 文件常见用途 | 目录常见用途 |
| --- | --- | --- | --- |
| `644` | `rw-r--r--` | 普通配置文件、README | 不适合目录，缺少 `x` |
| `600` | `rw-------` | `.env`、私钥、令牌文件 | 仅本人可进入的私有目录可设 `700` |
| `640` | `rw-r-----` | 同组可读的配置 | 需要组读取但不需要进入时较少用于目录 |
| `644` | `rw-r--r--` | 静态文件、JSON 样本 | 目录用 `755` 才能进入 |
| `700` | `rwx------` | 私有脚本 | 私有目录 |
| `750` | `rwxr-x---` | 服务脚本 | 同组可读、可进入，其他人不可进入 |
| `755` | `rwxr-xr-x` | 可执行脚本 | 公共静态目录、程序目录 |
| `775` | `rwxrwxr-x` | 同组共享目录 | 同组可写目录，谨慎放开 |

在会议室项目里，`.env` 可以设 `600`，上传目录设 `750` 或 `775` 并让服务组拥有它，Nginx 静态资源目录通常 `755`，备份目录设 `700`。

这些是起点，不是万能模板，最终要结合运行用户和组验证。

### 符号写法：只改某一类身份

符号写法更适合做小幅修改。

格式是“身份 + 操作符 + 权限”，身份有 `u`、`g`、`o`、`a`，操作符有 `+`、`-`、`=`。

```bash
chmod u+x "$HOME/meeting-perm-demo"
chmod go-r "$HOME/meeting-perm-demo"
chmod g=r "$HOME/meeting-perm-demo"
chmod a+r "$HOME/meeting-perm-demo"
ls -l "$HOME/meeting-perm-demo"
```

`u+x` 给所有者加执行位，`go-r` 去掉组和其他人的读权限，`g=r` 把组权限精确设成只读，`a+r` 给所有身份加读权限。

执行后逐行看 `ls -l`，注意 `=` 会覆盖该身份原来的全部权限。

失败边界是不要把 `a+rwx` 或 `777` 当成“先跑通再说”，它会让任何本地用户都能改你的代码和上传文件，留下后患。

### 递归修改：`chmod -R` 的风险

![rwx 在文件和目录上的含义及八进制转换](../assets/14-linux-chmod-umask.png)

*图 5：文件与目录的 rwx 含义不同，数字权限由 4、2、1 相加得到。*

```bash
mkdir -p "$HOME/meeting-perm-tree/logs"
touch "$HOME/meeting-perm-tree/readme.txt"
chmod -R u=rwX,go=rX "$HOME/meeting-perm-tree"
find "$HOME/meeting-perm-tree" -maxdepth 2 -printf '%M %p\n'
```

| 选项或写法 | 作用 | 边界 |
| --- | --- | --- |
| `-R` | 递归修改目录和内容 | 可能误改几千个文件 |
| 大写 `X` | 只给目录或原本可执行的文件加执行位 | 普通文本不会凭空变成可执行 |
| `--reference=文件` | 复制另一个文件的权限 | 先确认参考文件本身正确 |
| `-v` | 输出每个被修改文件 | 大目录会刷屏 |
| `-c` | 只输出发生变化的文件 | 适合排查 |

`u=rwX,go=rX` 是常见的目录树权限写法：目录会得到 `755`，普通文件得到 `644`，原本可执行的文件保留执行位。

对 `/`、`/etc`、`/var` 使用递归 `chmod` 之前必须停下来确认目标；会议室项目只对明确的项目目录执行，并且先 `find` 看清单。

## 修改所有者和所属组：`chown` 与 `chgrp`

### `chown`：把文件交给谁

`chown` 修改文件所有者和所属组。

普通用户不能把自己的文件送给别人，只有 root 或具备 `CAP_CHOWN` 权限的程序可以。

```text
chown [选项] 所有者[:所属组] 文件或目录
```

```bash
sudo chown deploy:developers "$HOME/meeting-perm-demo"
sudo chown deploy "$HOME/meeting-perm-demo"
sudo chown :developers "$HOME/meeting-perm-demo"
ls -l "$HOME/meeting-perm-demo"
```

| 写法 | 作用 |
| --- | --- |
| `用户` | 只改所有者 |
| `用户:组` | 同时改所有者和组 |
| `:组` | 只改组，等同于使用 `chgrp` |
| `-R` | 递归修改目录树 |
| `--from=旧用户:旧组` | 只改符合旧归属的文件 |

执行成功同样不会输出内容，用 `ls -l` 验证。
失败常见于忘记 `sudo`，或者组名不存在。

会议室项目在发布新版本时，可以让发布用户持有代码，让服务组只读读取，上传目录的写权限交给单独的服务用户或组。

不要用 `chown -R deploy /var/lib/docker` 这类命令“修权限”，Docker 的数据目录有自己的管理规则。

### `chgrp`：只改所属组

`chgrp` 修改文件所属组，效果和 `chown :组` 类似。
它适合把一批日志交给共享组读取，而不改变所有者。

```bash
sudo groupadd meetingops
sudo chgrp meetingops "$HOME/meeting-perm-demo"
sudo chmod 640 "$HOME/meeting-perm-demo"
ls -l "$HOME/meeting-perm-demo"
```

这里先把组设成 `meetingops`，再把权限设成 `640`，最终所有者可读写，同组可读，其他人不可读。

执行前要确认组已经存在，`groupadd` 需要 `sudo`。

失败边界是：只改组不改权限，权限位仍然限制访问；只改权限不改组，组里的成员也不会自动获得该组权限。

### 特殊权限位：先知道，不要急着用

`ls -l` 中偶尔会看到 `s`、`S`、`t` 出现在执行位上。

它们分别是 setuid、setgid 和 sticky bit。

`chmod 4755` 表示给可执行文件加 setuid，`chmod 2755` 给目录加 setgid，`chmod 1777` 给目录加 sticky，例如 `/tmp`。

```bash
ls -ld /tmp
stat -c '%a %n' /tmp
```

`/tmp` 的 sticky bit 让每个用户只能删除自己创建的文件。

普通业务目录不应随意加 setuid，也不应把整个项目设成 `777` 来模仿 `/tmp`。

会议室项目的上传目录若需要多人共享，优先用组权限和 `umask`，特殊位要在确有需要并理解后果时再使用。

## 组管理和成员切换

### `groupadd`、`groupdel` 与 `gpasswd`

```bash
sudo groupadd meetingops
sudo gpasswd -a deploy meetingops
sudo gpasswd -d deploy meetingops
sudo groupdel meetingops
```

| 命令 | 作用 | 注意事项 |
| --- | --- | --- |
| `groupadd 组名` | 新建组 | 组名不能和已有组重复 |
| `groupdel 组名` | 删除组 | 不能删除仍是某用户主组的组 |
| `gpasswd -a 用户 组` | 把用户加入组 | 可用 `id -Gn` 验证 |
| `gpasswd -d 用户 组` | 把用户移出组 | 注意别移除最后的运维账号 |
| `newgrp 组` | 当前 Shell 切换到新组身份 | 启动一个带新组上下文的新 Shell |

组管理完成后，记得重新登录再验证，因为已有进程保存的是旧组列表。

失败边界：`groupdel` 不会自动清理所有引用，删除前用 `getent group 组名` 和 `id` 确认没有业务账号依赖它。

### `groupmod`：修改组名或 GID

`groupmod` 修改一个已有用户组的属性。
例如 `groupmod -g 102 group2` 只改 GID，`groupmod -g 10000 -n group3 group2` 同时改 GID 和组名。

```text
groupmod [选项] 组名
```

```bash
sudo groupmod -g 1002 meetingops
sudo groupmod -n meeting-ops meetingops
getent group meeting-ops
```

| 选项 | 作用 |
| --- | --- |
| `-g GID` | 修改组的数字 ID |
| `-n 新组名` | 修改组名 |

改完用 `getent group` 和 `id 用户名` 验证结果。

失败边界：组名改掉后，引用旧组名的 sudoers 规则和部署脚本都要跟着改；GID 更改还会影响文件系统中以数字 GID 记录的归属，不要在线上环境随意修改 GID。

### `umask`：新文件默认权限从哪来

`umask` 是“创建文件时默认去掉哪些权限”的掩码。
它不是给已有文件改权限，只影响此后新建的文件和目录。

Ubuntu 普通用户常见 `umask` 是 `0022`，于是新目录默认 `777 & ~022 = 755`，新文件默认 `666 & ~022 = 644`。

```bash
umask
umask -S
umask 0027
touch "$HOME/umask-demo"
mkdir "$HOME/umask-dir-demo"
ls -ld "$HOME/umask-demo" "$HOME/umask-dir-demo"
umask 0022
```

| 命令或值 | 作用 | 说明 |
| --- | --- | --- |
| `umask` | 查看当前掩码 | 通常显示 `0022` 或 `0027` |
| `umask -S` | 用符号形式查看 | 例如 `u=rwx,g=rx,o=rx` |
| `umask 0027` | 新文件组内不可写、其他人不可读 | 只影响当前 Shell 和后续进程 |
| `umask 0022` | 恢复常见默认值 | 练习后恢复 |

执行 `umask 0027` 后再创建文件，`ls -ld` 能看到文件变成 `640`、目录变成 `750`。

这只是当前终端会话的设置，退出登录或打开新 Shell 可能恢复默认。

要永久修改需要编辑 Shell 启动文件或系统配置，本书不建议为了练习去改 `/etc/profile`。

失败边界：容器里的进程也有自己的 `umask`，Dockerfile 里的 `USER` 切换后要验证生成文件的权限，不能假设和宿主机一样。

## 最小操作：创建练习目录并检查权限

下面这一组命令使用当前用户和临时练习目录，不改系统文件。
先创建目录、文件和脚本，再依次改变权限，观察每一步的变化。

```bash
mkdir -p "$HOME/meeting-perm-lab/conf" "$HOME/meeting-perm-lab/bin"
touch "$HOME/meeting-perm-lab/conf/app.env"
printf '#!/bin/bash\necho meeting-ready\n' > "$HOME/meeting-perm-lab/bin/start.sh"
chmod 600 "$HOME/meeting-perm-lab/conf/app.env"
chmod 750 "$HOME/meeting-perm-lab/bin"
chmod u+x,go-rwx "$HOME/meeting-perm-lab/bin/start.sh"
ls -ld "$HOME/meeting-perm-lab" "$HOME/meeting-perm-lab/conf"
ls -l "$HOME/meeting-perm-lab/conf/app.env" "$HOME/meeting-perm-lab/bin/start.sh"
```

这组命令先把 `.env` 设成只有所有者能读写，再把可执行脚本所在目录设成 `750`，脚本自身设成只有所有者能执行、其他人不能读。

`ls -ld` 看目录本身，`ls -l` 看文件。

你可以把 `chmod` 临时改回 `644`，再观察 `start.sh` 是否还能执行；改回 `700` 后再试一次，体会执行位的作用。

练习结束后用 `rm -ri "$HOME/meeting-perm-lab"` 清理，命令会逐项询问。

## 完整示例：为会议室项目准备部署目录和运行用户

下面的示例假设你已经有一台练习服务器，并且当前用户在 `sudo` 组。

它创建一个部署组、一个部署用户、一个项目目录，设置好所有者和权限。
不要在无法回滚的真实生产机上照抄，也不要照抄成固定密码。

```bash
sudo groupadd --system meetingapp
sudo useradd --system --gid meetingapp --home-dir /opt/meeting-api --shell /usr/sbin/nologin meetingapi
sudo mkdir -p /opt/meeting-api/{config,uploads,logs}
sudo chown -R deploy:meetingapp /opt/meeting-api
sudo chmod 750 /opt/meeting-api
sudo chmod 750 /opt/meeting-api/{config,uploads,logs}
sudo touch /opt/meeting-api/config/app.env
sudo chown deploy:meetingapp /opt/meeting-api/config/app.env
sudo chmod 640 /opt/meeting-api/config/app.env
id deploy
getent passwd meetingapi
ls -ld /opt/meeting-api /opt/meeting-api/config
ls -l /opt/meeting-api/config/app.env
```

这里 `meetingapp` 是系统组，`meetingapi` 是不可交互登录的服务用户，Shell 设为 `nologin`，避免被拿来当普通登录账号。

目录所有者是 `deploy`，所属组是 `meetingapp`，部署用户可以发布代码，服务账号通过组权限读取配置。

`app.env` 设为 `640`，同组可读，其他用户不可读。

执行后检查三件事：`id deploy` 能看到用户，`getent passwd meetingapi` 能看到服务用户，`ls -ld` 看到目录权限是 `drwxr-x---` 或预期值。

若 `chown` 提示操作不允许，先确认自己是否在 `sudo` 组；若目录不存在，先检查上一条 `mkdir` 是否成功。

失败时不要直接 `chmod -R 777`，而是用 `namei -l /opt/meeting-api/config/app.env` 逐层看哪一级目录缺少进入权限。

## 边界与常见错误

### 把 `chmod 777` 当成通用修法

`777` 让所有用户都能读写和执行，短期看能让“权限不足”消失，长期会让上传目录、配置文件和脚本暴露给同机其他账号。

正确做法是先确认运行用户，再把目录所有者、组和权限逐层设好。
会议室项目的 `.env`、备份和上传目录都不应使用 `777`。

### 只改文件，不改父目录的 `x`

文件是 `644`，用户也属于文件组，但进入不了目录，仍然打不开文件。
因为路径上的每一级目录都需要 `x` 才能穿过。

遇到“明明给了读权限还是打不开”，用 `namei -l 路径` 看沿途每一级目录的权限。

### 改完组不重新登录

`usermod -aG` 或 `gpasswd -a` 修改的是账户数据库，已经运行的 Shell 和进程不会自动刷新身份。

退出 SSH 重新登录，或者新开一个会话再验证。
Docker 组权限变化后，正在运行的终端尤其容易漏掉这一步。

### 把密码写进脚本或历史

`passwd` 的交互输入不会回显，不要把密码写在命令行参数里，也不要把它保存到教程仓库。

生产环境更推荐 SSH 公钥登录和服务账号使用密钥或受控的密钥管理，不在文档中记录真实凭据。

### 把 `sudo` 当成长期 root

`sudo -i` 会进入 root Shell，之后每条命令都不再提示。

学习阶段可以临时查看系统信息，但改文件前先退出，回到普通用户再用 `sudo 单条命令`。

这能减少误操作，也让操作记录更清楚。

## 和会议室预订项目的关系

会议室项目上线后，至少有四类身份需要分清：部署管理员负责拉代码和改配置，NestJS 服务用户负责运行 API 和写日志，Nginx 用户负责读静态文件，PostgreSQL 容器里的数据库进程只访问数据卷。

每类身份只拿完成工作所需的权限，而不是全部加入一个 `root` 或共享 `777` 目录。

你在第 61 章之后运行 Docker 时会发现，绑定挂载进容器的宿主机目录仍带着 UID 和 GID。

容器里的进程如果以 `node` 用户运行，需要写入挂载目录，就必须让该 UID 对目录有权限，否则会出现“容器里没权限写上传文件”。

第 107 章处理文件上传和第 114 章编排服务时，会把这里的用户、组、目录权限和容器用户连起来。

## 本章小结

- Linux 用用户、组和权限位控制文件访问。
- `id` 看身份，`ls -l` 看权限，`chmod` 改权限。
- `chown`、`chgrp` 改归属，`umask` 决定新文件的默认权限。
- `/etc/passwd`、`/etc/group` 保存账户和组信息。
- 现代 Ubuntu 的密码哈希放在 `/etc/shadow`。
- 目录的 `x` 和 `w` 含义与文件不同，父目录权限也会影响访问。
- 生产环境坚持最小权限，不要用 `777` 或长期 root 代替排查。
- 第 59 章会把这些身份放回进程、服务和日志里。

## 参考链接

- [菜鸟教程：Linux 用户和用户组管理](https://www.runoob.com/linux/linux-user-manage.html)
- [菜鸟教程：Linux 文件基本属性](https://www.runoob.com/linux/linux-file-attr-permission.html)
- [菜鸟教程：Linux chmod 命令](https://www.runoob.com/linux/linux-comm-chmod.html)
- [菜鸟教程：Linux chown 命令](https://www.runoob.com/linux/linux-comm-chown.html)
- [Ubuntu Server documentation：Users and groups](https://documentation.ubuntu.com/server/how-to/security/user-management/)
- [Linux man-pages：useradd](https://man7.org/linux/man-pages/man8/useradd.8.html)
- [Linux man-pages：chmod](https://man7.org/linux/man-pages/man1/chmod.1.html)
- [Linux man-pages：umask](https://man7.org/linux/man-pages/man2/umask.2.html)
- [sudoers manual](https://www.sudo.ws/docs/man/sudoers.man/)

---

← [第 57 章 Linux 文件和目录操作](57-Linux文件和目录操作.md) · [返回教程目录](../README.md) · [第 59 章 Linux 软件、进程、服务和日志](59-Linux软件进程服务与日志.md) →
