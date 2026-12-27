# 第 3 章 云服务器与 SSH 远程登录

## 3.1 云服务器

云服务器（Elastic Compute Service，ECS）是一种按需租用的计算服务。服务商负责机房、供电、网络和底层硬件，你可以通过控制台创建、启动、重装或释放实例。

云服务器管理方式比物理服务器更简单，无需提前购买昂贵的硬件。费用通常按配置和使用时长计算，从几十元到几百元不等；实际价格取决于 CPU、内存、磁盘、带宽、地域和续费方式，购买前以控制台报价为准。

常见云服务器厂商包括阿里云、腾讯云、华为云，以及提供轻量服务器的服务商。它们的控制台名称和按钮位置不同，但登录流程大致相同：选择地域和镜像、配置网络和安全组、设置登录方式，然后远程连接。

## 3.2 创建并登录云服务器

本章以通用云服务器控制台为例，具体按钮名称请以你使用的厂商页面为准。

### 3.2.1 创建实例前的准备

创建实例时需要确认以下几项：

1. **地域与可用区**：尽量选择离你或用户较近的地域。如果后续还要部署数据库、对象存储，最好放在同一地域，减少跨地域流量费用。
2. **镜像**：新手建议选择 Ubuntu LTS 或 Debian 稳定版。镜像决定默认用户名和包管理器，例如 Ubuntu 常用 `ubuntu`，Debian 常用 `debian`，RHEL/Rocky/AlmaLinux 常用 `rocky`、`almalinux` 或 `ec2-user`，具体以厂商说明为准。
3. **公网 IP 与带宽**：如果要从公网 SSH 登录，需要分配公网 IP 并选择带宽或按流量计费。
4. **安全组**：安全组相当于云平台外层的防火墙。默认通常只允许 SSH（22 端口）和必要业务端口，不要为了方便直接放行全部端口。
5. **登录方式**：优先使用 SSH 密钥。密码登录容易遭遇暴力破解，只适合临时测试。

### 3.2.2 创建 SSH 密钥对

1. 在云控制台找到“SSH 密钥”或“密钥对”页面。
2. 输入密钥名称，选择“创建密钥对”。如果控制台支持导入公钥，也可以先在本地执行 `ssh-keygen`，再把公钥内容粘贴进去。
3. 创建新密钥时，浏览器通常会让下载一次私钥文件。私钥只在创建时提供下载，请放在安全位置并设置严格权限。
4. 在创建实例或绑定实例时，把这个密钥对绑定到目标服务器。

不同厂商生成的私钥格式可能不同：有的提供 OpenSSH 私钥，有的提供 `.pem`。它们在多数情况下可以直接用于 `ssh -i`；如果私钥来自 PuTTYgen，则是 `.ppk` 格式，需要用 PuTTY 打开，或先转换成 OpenSSH 格式。

### 3.2.3 登录前检查

登录前先在云控制台确认三件事：

- 实例已经处于“运行中”。
- 公网 IP 已经分配。云控制台显示的“公网 IP”才是你从外部连接时使用的地址；`ip addr show` 看到的通常是内网 IP。
- 安全组允许你的来源 IP 访问 TCP 22 端口。临时调试可以放行自己的公网 IP，长期使用不要对所有来源开放。

## 3.3 Linux 远程登录

Linux 服务器一般在机房或云上，通过 SSH（Secure Shell）远程登录和管理。SSH 默认监听 TCP 22 端口，登录后获得一个加密的命令行会话。

Windows 10/11 的 PowerShell 和 Windows Terminal 已经内置 OpenSSH 客户端；macOS 和大多数 Linux 桌面也自带 `ssh`。因此不一定还需要额外安装 PuTTY 或 SecureCRT。

### 3.3.1 使用 ssh 命令登录

基本语法：

```bash
ssh 用户名@服务器地址
```

例如：

```bash
ssh ubuntu@203.0.113.10
```

其中 `203.0.113.10` 是示例地址，请替换成云控制台里的公网 IP 或已经解析到服务器的域名。第一次连接时，终端会显示服务器指纹并询问是否信任，确认是自己刚创建的服务器后再输入 `yes`。

如果使用私钥文件登录：

```bash
ssh -i ~/.ssh/my-server-key ubuntu@203.0.113.10
```

私钥文件权限过宽时，OpenSSH 会拒绝使用。Linux/macOS 上通常需要：

```bash
chmod 600 ~/.ssh/my-server-key
```

如果服务器 SSH 端口不是 22，可以指定端口：

```bash
ssh -p 2222 ubuntu@203.0.113.10
```

### 3.3.2 检查服务器上的 SSH 服务

登录服务器后，可以检查 SSH 服务是否运行：

```bash
sudo systemctl status ssh
# Debian/Ubuntu 常见服务名是 ssh

sudo systemctl status sshd
# RHEL/Rocky/AlmaLinux/Fedora 常见服务名是 sshd
```

两个命令按发行版选择，不需要同时执行。查看当前监听端口：

```bash
sudo ss -tlnp | grep -E 'ssh|:22'
```

如果需要查本机网卡地址，应使用现代 `ip` 命令，而不是已经不再默认安装的 `ifconfig`：

```bash
ip addr show
```

### 3.3.3 使用 PuTTY 登录（可选）

如果使用 PuTTY，在 Session 页面填写服务器的 Host Name（IP 或域名）和 Port（默认 22），Connection type 选择 SSH，然后点击 Open。第一次连接也会提示确认主机密钥。

使用密钥登录时，在 Connection → SSH → Auth → Credentials 里选择私钥文件。PuTTY 需要 `.ppk` 格式；如果手头是 OpenSSH 私钥，可以用 PuTTYgen 的 Conversions → Import key 导入后再 Save private key。

PuTTYgen 中不要再选择 SSH-1 或 DSA。SSH-1 早已被淘汰，DSA 在新版 OpenSSH 中也已默认禁用。新建密钥统一选择 Ed25519；只有连接非常老的设备时，才考虑 RSA，并至少使用 3072 位以上。

## 3.4 使用密钥认证机制远程登录

SSH 的全称是 Secure Shell，由 IETF 制定。它建立在应用层和传输层之上，为远程登录、文件传输和端口转发提供加密通道。

密钥认证由一对密钥完成：私钥留在本地，公钥放到服务器的 `~/.ssh/authorized_keys`。登录时服务器用公钥验证你持有的私钥，私钥本身不会通过网络发送。

### 3.4.1 在本地生成 Ed25519 密钥

在本地机器上执行：

```bash
ssh-keygen -t ed25519 -C "your_email@example.com"
```

命令会询问保存路径。默认生成 `~/.ssh/id_ed25519` 和 `~/.ssh/id_ed25519.pub`，建议直接回车使用默认路径；如果一台电脑要管理多台服务器，可以给不同用途起不同文件名。

接着会询问 passphrase（私钥口令）。建议设置一个口令，这样即使私钥文件被复制，对方也不能直接拿来登录。口令可以为空，但安全性会下降。

查看公钥：

```bash
cat ~/.ssh/id_ed25519.pub
```

输出是一整行，以 `ssh-ed25519` 开头，后面是公钥和注释。把这整行复制到服务器即可。

### 3.4.2 把公钥放到服务器

最简单的方法是 `ssh-copy-id`：

```bash
ssh-copy-id -i ~/.ssh/id_ed25519.pub ubuntu@203.0.113.10
```

这条命令会通过密码登录一次，然后在服务器上创建 `~/.ssh`、写入 `authorized_keys` 并设置权限。执行前要确认服务器已经允许密码登录，或者你能通过云控制台的 VNC 登录。

如果服务器没有 `ssh-copy-id`，可以手动操作：

```bash
# 在服务器上执行
mkdir -p ~/.ssh
chmod 700 ~/.ssh
vim ~/.ssh/authorized_keys
```

把本地公钥那一整行粘贴进去，保存退出，然后设置文件权限：

```bash
chmod 600 ~/.ssh/authorized_keys
```

注意：

- `~/.ssh` 的所有者必须是登录用户，不能是 root 代建后忘记改回。
- 公钥必须保持一行，不要把 `-----BEGIN ...-----` 之类的私钥内容贴进去。
- 不要把私钥上传到服务器，也不要把私钥提交到 Git 仓库。

### 3.4.3 验证并关闭密码登录

先在新的终端窗口测试密钥登录：

```bash
ssh -i ~/.ssh/id_ed25519 ubuntu@203.0.113.10
```

确认能登录后，再考虑关闭密码认证。在服务器上编辑 SSH 配置：

```bash
sudo vim /etc/ssh/sshd_config
```

找到并使用以下配置：

```text
PubkeyAuthentication yes
PasswordAuthentication no
```

如果使用云厂商的密钥登录，或者你不确定配置，先不要关闭密码登录，以免把自己锁在服务器外面。

修改后先检查配置语法，再重启服务：

```bash
sudo sshd -t

# Debian/Ubuntu
sudo systemctl restart ssh

# RHEL/Rocky/AlmaLinux/Fedora
sudo systemctl restart sshd
```

重启后保留当前登录窗口，另外打开一个新窗口验证密钥登录仍然成功，再关闭旧窗口。

### 3.4.4 使用 SSH 配置文件简化连接

每次输入长命令很麻烦，可以在本地 `~/.ssh/config` 中定义别名：

```text
Host myserver
    HostName 203.0.113.10
    User ubuntu
    Port 22
    IdentityFile ~/.ssh/id_ed25519
    IdentitiesOnly yes
```

保存后执行：

```bash
ssh myserver
```

`IdentitiesOnly yes` 可以避免 SSH 尝试太多无关密钥，减少认证失败的提示。

### 3.4.5 常见登录问题

| 现象 | 常见原因 | 排查方向 |
| --- | --- | --- |
| `Connection timed out` | 公网 IP 不通、安全组未放行、实例未运行 | 检查实例状态、公网 IP、安全组和本机网络 |
| `Connection refused` | SSH 服务未启动或端口不对 | 通过控制台 VNC 登录，检查 `systemctl status ssh/sshd` 和 `ss -tlnp` |
| `Permission denied (publickey)` | 公钥未写入、用户名不对、私钥权限过宽 | 检查 `~/.ssh/authorized_keys`、登录用户名和 `chmod 600` |
| 提示 `UNPROTECTED PRIVATE KEY FILE` | 私钥权限太开放 | 执行 `chmod 600 私钥文件` |
| 登录后很快断开 | 服务器配置、云平台会话限制或资源不足 | 查看 `/var/log/auth.log` 或 `journalctl -u ssh/sshd` |

排查时优先使用云控制台提供的 VNC/远程登录作为备用入口。确认备用入口可用后，再修改 SSH 配置。

---

[下一章：Windows WSL 安装 Linux](04-Windows-WSL安装Linux.md)
