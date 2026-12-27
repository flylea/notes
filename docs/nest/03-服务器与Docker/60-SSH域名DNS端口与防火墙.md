# 第 60 章 SSH、域名、DNS、端口和防火墙

你在本地终端敲下一条 `ssh` 命令，几秒后看到远程服务器提示符；浏览器输入一个域名，请求最终到达服务器上的 Nginx；PostgreSQL 只能被同一台机器上的应用访问，不能被陌生 IP 直连。

这三件事分别由 SSH、DNS、端口和防火墙配合完成。

本章把一条远程访问链路拆成四段：先能用 SSH 登录，再明白域名怎么解析成 IP，然后确认服务监听在哪个端口，最后用防火墙和云安全组限制谁能访问。

每一段都先给命令，再解释参数、看什么结果、失败先查哪里。

![从 SSH、DNS、端口到防火墙的访问链路](../assets/16-ssh-dns-firewall.png)

*图 1：DNS 负责把域名解析为 IP，防火墙决定哪些端口可进入，进程监听端口后才能提供服务，SSH 是另一条管理通道。*

## SSH：把本地终端连到远程主机

SSH 是 Secure Shell 的缩写，用来在不可信网络上建立加密的远程登录通道。

你在本地输入的命令通过加密连接发给远程主机的 `sshd` 服务，远程主机执行后把结果传回来。

没有 SSH，修改云服务器配置就只能依赖云厂商网页控制台，既慢又容易被复制粘贴干扰。

### 第一次连接一台主机

```text
ssh [选项] 用户名@主机地址
```

```bash
ssh deploy@<server-ip>
ssh -p 2222 deploy@<server-ip>
ssh -i ~/.ssh/meeting_ed25519 deploy@<server-ip>
```

| 参数 | 作用 | 默认值 |
| --- | --- | --- |
| `-p 端口` | 指定 SSH 服务端口 | 22 |
| `-i 私钥路径` | 使用指定私钥 | `~/.ssh/id_ed25519` 等默认密钥 |
| `-v` | 输出详细握手日志 | 关闭 |
| `-vvv` | 更详细的调试日志 | 关闭 |
| `-L` | 本地端口转发 | 关闭 |
| `-N` | 不执行远程命令，只做转发 | 关闭 |

第一次连接会出现主机指纹确认，问你 `Are you sure you want to continue connecting`。

你应通过云厂商控制台或已知渠道核对指纹，再输入 `yes`。

如果之后提示 `REMOTE HOST IDENTIFICATION HAS CHANGED`，先确认服务器是否重装或换了 IP，不要直接删掉 `known_hosts` 里的记录了事。

`Connection timed out` 通常是网络或安全组没放行；`Connection refused` 通常是主机可达但端口没有服务监听。

### 生成 SSH 密钥对

密码登录可以猜，密钥登录更适合服务器。
`ssh-keygen` 生成一对密钥：私钥留在本地，公钥放到服务器。

私钥泄露等于别人拿到了你的登录能力，不能提交到 Git，也不能贴到聊天里。

```text
ssh-keygen -t 算法 -C "备注"
```

```bash
ssh-keygen -t ed25519 -C "deploy@meeting-laptop"
ls -l ~/.ssh
```

| 参数 | 作用 | 建议 |
| --- | --- | --- |
| `-t ed25519` | 指定密钥算法 | 新项目优先选 ed25519 |
| `-C "备注"` | 给公钥加注释 | 写清用途和机器 |
| `-f 路径` | 指定保存文件名 | 多项目时区分不同密钥 |
| `-N ""` | 空口令，不推荐日常使用 | 自动化账号另行评估 |

执行后会生成 `id_ed25519` 和 `id_ed25519.pub` 两个文件。

`ls -l ~/.ssh` 应看到私钥权限是 `-rw-------`，`.ssh` 目录是 `drwx------`；如果权限太宽，新版本 OpenSSH 可能拒绝使用私钥。

可以用 `chmod 700 ~/.ssh` 和 `chmod 600 ~/.ssh/id_ed25519` 修正。

`id_ed25519.pub` 可以给别人看，私钥永远不要。

### 把公钥放到服务器

简短命令是 `ssh-copy-id`，它会通过一次密码登录把公钥追加到服务器的 `~/.ssh/authorized_keys`。

有些精简系统没有这个命令，可以手工复制。

```bash
ssh-copy-id -i ~/.ssh/id_ed25519.pub deploy@<server-ip>
ssh deploy@<server-ip>
```

执行 `ssh-copy-id` 时会要求输入服务器登录密码，最后显示公钥已添加。

如果提示 `Permission denied (publickey)`，检查服务器上 `~/.ssh` 是否为 `700`，`authorized_keys` 是否为 `600`，以及你放入的是 `.pub` 公钥而不是私钥。

服务器端还要确认 `/etc/ssh/sshd_config` 没有禁止公钥登录。

修改 sshd 配置前先用 `sudo sshd -t` 检查语法，保留一个已登录会话再重启 ssh 服务，避免把自己锁在外面。

### 用 `~/.ssh/config` 给主机起别名

`~/.ssh/config` 是本地 SSH 客户端的配置文件，不是服务器上的文件。

把主机名、用户、端口和私钥写进去，以后只需要 `ssh meeting`。

```sshconfig
Host meeting
    HostName <server-ip>
    User deploy
    Port 22
    IdentityFile ~/.ssh/meeting_ed25519
    ServerAliveInterval 60
    ServerAliveCountMax 3
```

保存后执行：

```bash
chmod 600 ~/.ssh/config
ssh -G meeting | head
ssh meeting
```

`ssh -G` 打印解析后的实际配置，用来确认别名有没有读到。

`Host` 是本地别名，`HostName` 才是真实地址，`User` 是远程登录用户，`IdentityFile` 指向私钥。

`ServerAliveInterval 60` 表示每 60 秒发一次保活探测，减少空闲连接被网络设备断开。

失败边界是缩进和大小写不要乱，配置权限太宽同样可能被忽略。

### `scp`：复制文件

`scp` 通过 SSH 通道复制文件。
本地到远程、远程到本地都可以，端口参数是大写 `-P`，和 `ssh -p` 不同。

```text
scp [选项] 源 目标
```

```bash
scp ./meeting.conf deploy@<server-ip>:/tmp/
scp -P 2222 ./meeting.conf deploy@<server-ip>:/tmp/
scp -r ./dist deploy@<server-ip>:/opt/meeting-api/
scp deploy@<server-ip>:/var/log/meeting-api.log ./meeting-api.log
```

| 参数 | 作用 | 注意 |
| --- | --- | --- |
| `-P 端口` | 指定 SSH 端口 | 大写 `P`，不是 ssh 的小写 `p` |
| `-r` | 递归复制目录 | 先确认目标路径 |
| `-i 私钥` | 指定私钥 | 和 ssh 一致 |
| `-v` | 显示调试信息 | 排查连接问题 |

执行时会出现进度条，完成后源和目标都存在。

如果目标目录没有写权限，会提示 `Permission denied`，先检查远程目录的所有者和权限，而不是给整个目录 `chmod 777`。

复制整个项目目录前，确认目标不是线上工作目录，避免覆盖正在运行的文件。

会议室项目上传备份包时，先复制到临时目录再移动，避免大文件上传中断留下半包。

## 域名与 DNS

IP 地址是网络层地址，域名是给人看的名字。
DNS 把域名解析成 IP，浏览器和程序先查 DNS，再拿解析出的 IP 发起连接。

域名不是“绑定在服务器上的一个文件”，而是 DNS 记录指向某个地址。

### 常见 DNS 记录类型

| 记录 | 回答什么问题 | 会议室项目的例子 |
| --- | --- | --- |
| `A` | 域名指向哪个 IPv4 地址 | `meeting.example.com` → `<server-ip>` |
| `AAAA` | 域名指向哪个 IPv6 地址 | 未配置时可以是空 |
| `CNAME` | 别名指向另一个域名 | `www` 指向根域名 |
| `MX` | 邮件服务器 | 发送邮件时才需要 |
| `TXT` | 文本验证记录 | 证书验证、SPF |

记录还有 TTL（生存时间），表示递归 DNS 可以缓存多久。

刚修改解析时，不同网络看到的地址可能不同，这是缓存而不是“服务器没生效”。

把 TTL 设得太长会让切换 IP 变慢，设得太短会增加查询次数，常见值是 300 秒到 3600 秒。

### `getent` 与 `dig`：本机怎么解析

`getent hosts` 按系统配置的解析顺序查询，包含 `/etc/hosts` 等来源；`dig` 直接向 DNS 服务器询问，能看到更原始的记录。

```bash
getent hosts example.com
dig example.com A
dig +short example.com A
dig @1.1.1.1 example.com A
cat /etc/hosts
```

| 命令或选项 | 作用 | 什么时候用 |
| --- | --- | --- |
| `getent hosts 域名` | 按 NSS 顺序解析 | 程序和浏览器实际可能拿到的地址 |
| `dig 域名 A` | 查 A 记录的完整回答 | 看 TTL、状态和权威段 |
| `+short` | 只显示答案 | 快速对比多个 DNS |
| `@1.1.1.1` | 指定递归 DNS | 排除本地缓存影响 |
| `cat /etc/hosts` | 查本地静态映射 | 排查“本机改了 hosts” |

执行 `dig example.com A` 后重点看 `status: NOERROR`、`ANSWER SECTION` 和末尾的 `query time`。

`NXDOMAIN` 表示域名或记录不存在，`SERVFAIL` 表示权威服务器或解析链路异常，`connection timed out` 表示到 DNS 服务器的 UDP/TCP 被阻断。

如果需要测试“域名解析到指定服务器”，可以在 `curl` 中用 `--resolve`，但不要为了临时跑通去乱改生产 DNS。

### 域名解析不正确时的排查顺序

```bash
dig +short meeting.example.com A
dig +short @1.1.1.1 meeting.example.com A
getent hosts meeting.example.com
```

先确认权威 DNS 配置是否正确，再换公共 DNS 看是否只是缓存，最后在服务器上执行 `getent` 看本机是否被 `/etc/hosts` 覆盖。

如果域名指向旧 IP，检查 DNS 服务商的记录和 TTL；如果域名正确但端口不通，转去检查防火墙和端口。

会议室项目上线把域名指向服务器之前，先用 `dig` 确认地址，避免把流量切到错误机器。

## 端口：服务在哪个门等人

一台服务器可以同时运行 SSH、Nginx、NestJS、PostgreSQL 和 Redis。

IP 地址找到主机，端口号找到主机上的具体服务。

端口范围是 0～65535，0～1023 是知名端口，普通用户绑定这些端口通常需要特权，或通过反向代理转发。

![服务器入口端口与内部服务的边界](../assets/11-server-ports.png)

*图 2：80、443 面向公网，22 是管理入口，3000、5432、6379 只应在内部网络或本机可达。*

### `ss`：谁在监听哪个端口

`ss` 是现代 Linux 查看套接字和监听端口的工具。

它和 `netstat` 类似，但 `netstat` 在很多新系统上默认不安装。

```text
ss [选项]
```

```bash
ss -tulpn
ss -ltnp
ss -tan state established
sudo ss -ltnp 'sport = :3000'
```

| 选项 | 作用 | 看什么 |
| --- | --- | --- |
| `-t` | TCP | 绝大多数 Web 服务 |
| `-u` | UDP | DNS、部分监控协议 |
| `-l` | 只显示监听 | 服务有没有起来 |
| `-n` | 不解析服务名，显示数字端口 | 避免 DNS 慢 |
| `-p` | 显示进程名和 PID | 查是谁占用端口，通常需 sudo |
| `state established` | 只看已建立连接 | 看当前请求来源 |

执行 `ss -ltnp` 后，`Local Address:Port` 是监听地址，`State LISTEN` 是监听状态，最右边是进程。

`127.0.0.1:3000` 表示只接受本机访问，`0.0.0.0:80` 表示所有 IPv4 网卡，`[::]:80` 表示 IPv6。

如果看到端口监听但外网访问不了，继续查防火墙、云安全组和反向代理；如果端口根本没监听，先查进程日志。

失败边界是 `-p` 看不到进程通常是没有 `sudo`，不是端口没人用。

### `curl`：从命令行发一个请求

`curl` 是最常用的 HTTP 客户端。

检查服务是否响应时，先请求本机回环地址，再请求公网地址，能快速把“服务没起来”和“网络进不来”分开。

```bash
curl -I http://127.0.0.1:3000
curl -v http://127.0.0.1:3000/health
curl --connect-timeout 3 -sS http://127.0.0.1:3000/health
curl -H 'Accept: application/json' http://127.0.0.1:3000/api/rooms
```

| 参数 | 作用 | 排查用途 |
| --- | --- | --- |
| `-I` | 只取响应头 | 快速看状态码 |
| `-v` | 显示连接和请求头详情 | 看 DNS、TCP、TLS |
| `-sS` | 静默但显示错误 | 脚本和接口检查 |
| `--connect-timeout 3` | 连接超时 | 防止卡住太久 |
| `-H` | 加请求头 | 模拟前端请求 |
| `-o 文件` | 保存响应体 | 下载文件 |

`curl -I` 返回 `HTTP/1.1 200 OK` 或 `HTTP/1.1 404 Not Found` 时，说明 TCP 已连上、HTTP 服务也响应了。

`Connection refused` 说明本机没有监听或端口写错；`Could not resolve host` 是 DNS 问题；超时可能是防火墙或路由丢包。

会议室 API 部署后，先用本机 `curl` 检查 `/health`，再经 Nginx 域名检查，层次清晰。

### 监听地址：`127.0.0.1` 和 `0.0.0.0` 的区别

| 写法 | 谁能访问 | 会议室项目的用途 |
| --- | --- | --- |
| `127.0.0.1` | 本机进程 | 只给本机 Nginx 转发的 API、管理端口 |
| `0.0.0.0` | 所有 IPv4 网卡 | 容器内服务常监听 `0.0.0.0`，再由发布端口控制 |
| `::` | 所有 IPv6 网卡 | 双栈监听 |
| `localhost` | 解析为本机回环，可能优先 IPv6 | 宿主机上本机访问 |

端口是否对外可达，不只取决于监听地址，还取决于防火墙和云安全组。
数据库端口即使监听在容器内，也不要发布到公网。

第 65 章会用 `-p 127.0.0.1:5432:5432` 或干脆不发布端口来控制数据库访问。

## UFW 与云安全组：两层门

Ubuntu 的 UFW（Uncomplicated Firewall）是 iptables/nftables 的命令行前端。

云厂商还有安全组或防火墙，作用于实例外侧。
两层都要放行，外部才能访问；任何一层拒绝，外部都进不来。

排查时不要只改一层。

### `ufw status`：先看当前规则

```bash
sudo ufw status verbose
sudo ufw status numbered
```

执行后如果没有启用，会显示 `Status: inactive`；启用后显示 `Status: active` 和默认策略。

`verbose` 会显示默认入站/出站策略和日志级别，`numbered` 会给每条规则编号，方便删除。

先看再改，避免在已有规则的机器上重复添加或误删 SSH 放行规则。

### `ufw allow` 与 `ufw delete`：只开需要的端口

```bash
sudo ufw allow OpenSSH
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw status numbered
sudo ufw delete 规则编号
```

| 写法 | 作用 | 适用场景 |
| --- | --- | --- |
| `allow OpenSSH` | 放行 SSH 应用配置 | Ubuntu 默认有该 profile |
| `allow 80/tcp` | 放行 HTTP | Nginx 入口 |
| `allow 443/tcp` | 放行 HTTPS | Nginx 入口 |
| `allow from IP to any port 22 proto tcp` | 只允许指定 IP 登录 | 固定办公网的跳板 |
| `deny 5432/tcp` | 显式拒绝 | 通常不需要，默认入站拒绝即可 |

执行 `allow` 后立刻用 `ufw status numbered` 看规则是否出现。

删除规则时输入 `sudo ufw delete 编号`，会再次确认。
规则顺序会影响匹配结果，修改前先看编号。

不要用 `sudo ufw allow 0:65535/tcp` 一次“全开”，那等于把数据库、Redis 和内部管理端口暴露到网络。

### `ufw enable`：启用前先保住 SSH

```bash
sudo ufw allow 22/tcp
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw enable
sudo ufw status verbose
```

`ufw enable` 会立即生效，并可能在启用后断开未放行的 SSH 连接。

执行前必须已经确认 22/tcp 或实际 SSH 端口被允许，并保留云厂商的网页控制台作为恢复入口。

恢复方式是登录云控制台执行 `sudo ufw disable` 或删除错误规则后再启用。

这个命令属于会改变远程可达性的危险操作，练习时不要在一台你无法重新进入的远程服务器上随意尝试。

### Docker 端口与 UFW 的边界

Docker 发布端口时会直接操作主机的包过滤规则，可能绕过 UFW 的入站规则。

也就是说，你在 Docker 里运行 `docker run -p 5432:5432 postgres`，即使 UFW 没放行 5432，外部仍可能通过 Docker 规则访问到它。

所以生产环境要把数据库端口绑定到 `127.0.0.1`、不发布到公网，并在云安全组做外层限制。

```bash
ss -ltnp | grep -E ':5432|:6379|:3000'
```

这条命令用来确认数据库和 Redis 没有监听在 `0.0.0.0` 的公网接口。

会议室项目里 PostgreSQL 17 和 Redis 8 只在 Docker 内部网络给 API 访问，宿主机只暴露 Nginx 的 80、443 和受限的 SSH。

第 65、66 章会继续把端口发布和容器网络串起来。

## 完整示例：上线前的网络检查顺序

假设域名已经解析到练习服务器，Nginx 监听 80，API 监听本机 3000。

下面每一步都是只读检查，按从内到外的顺序执行：

```bash
hostname
getent hosts meeting.example.com
ss -ltnp | grep -E ':80|:3000|:443'
curl -sS --connect-timeout 3 http://127.0.0.1:3000/health
curl -sS --connect-timeout 3 -H 'Host: meeting.example.com' http://127.0.0.1/health
curl -sS --connect-timeout 5 http://meeting.example.com/health
sudo ufw status numbered
```

先看服务器名字，再确认域名解析；然后看端口有没有监听，先从本机访问 API，再过 Nginx，最后从外部访问域名。

如果本机 3000 正常、域名不通，重点查 Nginx、80 端口和两层防火墙；如果本机 3000 都不通，先查 Node 进程和启动日志。

每一步只改变一个变量，比同时重启 Nginx、API、防火墙更容易定位原因。

## 边界与常见错误

### 把公钥和私钥放反

```
本地：~/.ssh/id_ed25519（私钥）      服务器：~/.ssh/authorized_keys（公钥内容）
```

私钥只留在本地，公钥复制到服务器。
把私钥贴进 `authorized_keys` 不能登录，还会泄露私钥。

权限太宽也会导致 OpenSSH 忽略密钥，先检查目录 `700`、私钥 `600`、`authorized_keys` `600`。

### 只放行云安全组，忘记主机防火墙

云安全组放行 443，主机 UFW 仍然默认拒绝，外网依然不通。
反过来 UFW 放行，云安全组没放行，也不通。

检查时把两层的规则都看一眼，并确认你访问的是正确实例。

### 修改 SSH 配置把自己锁住

改 `/etc/ssh/sshd_config` 前保留一个已登录的 SSH 会话，先用 `sudo sshd -t` 验证配置，再重启 ssh 服务并在新窗口测试登录。

不要在没有控制台权限的生产机上关闭密码登录和更改端口。

### 域名和端口混在一起排查

域名解析正确只代表拿到了 IP，不代表 443 端口可连；端口可连也不代表证书和 HTTP 路由正确。

按“DNS → IP 可达 → 端口监听 → 应用响应 → 反向代理路由”的顺序排查，每一层都有独立命令。

### 误以为 UFW 能兜住 Docker 端口

Docker 的端口发布规则可能绕过 UFW。
数据库和 Redis 不发布公网端口，能从根源上减少暴露面。

需要本地调试时绑定 `127.0.0.1`，并确认 `ss` 和 `ufw` 的实际结果。

## 和会议室预订项目的关系

会议室系统上线前，先给服务器配置 SSH 密钥登录，并保存好本地部署钥匙。

然后把域名 `meeting.example.com` 解析到服务器，让 Nginx 监听 80 和 443 并反向代理到 3000。

用 `ss` 确认 PostgreSQL 和 Redis 没有把端口暴露到公网，并在云安全组和 UFW 只放行 22、80、443。

任何一层出问题，前端看到的都是“网络错误”或“登录失败”，所以你需要按本章的顺序逐层定位。

第 61 章开始进入 Docker。

SSH 登录的仍是宿主机，但容器有自己的网络命名空间和内部端口，后面的端口发布和容器 DNS 会在这套基础上继续扩展。

## 本章小结

- SSH 用密钥对完成加密远程登录。
- `ssh` 连接，`ssh-keygen` 生成密钥，`ssh-copy-id` 放公钥。
- `~/.ssh/config` 管理主机别名，`scp` 复制文件。
- DNS 用 A、AAAA、CNAME 等记录把域名解析成 IP。
- `dig` 查原始 DNS 回答，`getent` 看本机解析结果。
- `ss -ltnp` 看谁在监听端口，`curl` 从本机到域名逐层验证 HTTP。
- UFW 和云安全组是两层防火墙，启用前先放行 SSH。
- 数据库和 Redis 不向公网发布端口，并留意 Docker 发布端口可能绕过 UFW。

## 参考链接

- [菜鸟教程：Linux 远程登录](https://www.runoob.com/linux/linux-remote-login.html)
- [OpenSSH manual：ssh](https://man.openbsd.org/ssh)
- [OpenSSH manual：ssh-keygen](https://man.openbsd.org/ssh-keygen)
- [OpenSSH manual：ssh_config](https://man.openbsd.org/ssh_config)
- [Ubuntu Server documentation：OpenSSH server](https://documentation.ubuntu.com/server/how-to/security/openssh-server/)
- [Ubuntu Server documentation：Firewall](https://documentation.ubuntu.com/server/how-to/security/firewalls/)
- [Docker Docs：Packet filtering and firewalls](https://docs.docker.com/engine/network/packet-filtering-firewalls/)
- [BIND 9 Administrator Reference Manual：dig](https://bind9.readthedocs.io/en/latest/manpages.html)

---

← [第 59 章 Linux 软件、进程、服务和日志](59-Linux软件进程服务与日志.md) · [返回教程目录](../README.md) · [第 61 章 Docker 是什么、为什么需要](61-Docker是什么与为什么需要.md) →
