# 在服务器上装好 Docker

上一章说容器是个包。这一章把造包和开包的工具装上，装完你要看到一行欢迎语。

用一台能 `ssh` 登录的 Linux 服务器，Ubuntu 24.04 或 Debian 12 都行。本机不用装任何东西。

## 先看三件事

装之前先确认三件事，能省掉后面一半的报错。

```bash
cat /etc/os-release | head -2
df -h /
ss -lntp | grep -E ':80|:8080'
```

> **判读** 第一段看到系统名和版本号。第二段看根分区还剩多少，剩不到 10 GB 就先清一清，镜像很占地方。第三条没有输出，说明 80 和 8080 都空着，后面起网页不会撞端口。

## 装：四步

Docker 不在系统自带的软件源里，要先把官方源加进来。四步，每步一个目的。

第一步，装两个小工具。`curl` 用来下载，`ca-certificates` 用来验证下载的东西没被改过。

```bash
sudo apt update
sudo apt install -y ca-certificates curl
```

第二步，把官方的签名密钥放进来。系统靠它确认“这个软件包确实是 Docker 出的”。

```bash
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
```

第三步，告诉系统去哪里找 Docker 的软件包。

```bash
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt update
```

> **判读** 最后一行出现 `download.docker.com` 字样，说明源加好了。报 `NO_PUBKEY` 是密钥没放对，回到第二步检查文件是否存在。

第四步，装四个包。`docker-ce` 是后台服务，`docker-ce-cli` 是你敲的命令，`containerd.io` 是真正管容器的底层程序，后两个是构建和编排插件。

```bash
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
```

> **判读** `systemctl status docker` 里出现 `Active: active (running)`，说明后台服务起来了。显示 `failed` 就敲 `sudo journalctl -u docker -n 30`，看最后几行。

Debian 12 上，把上面网址里的 `ubuntu` 换成 `debian`，其余不动。

## 让自己不用每次 sudo

默认只有 root 能指挥 Docker。把当前用户加进 `docker` 组：

```bash
sudo usermod -aG docker [USER]
```

加完退出登录再进来，`ssh` 断开重连一次。之后敲 `docker ps` 不再报 `permission denied`。

这一步有个代价：`docker` 组等于 root。组里的人能起一个挂载整台机器文件系统的容器，改任何文件。多人共用的服务器别随手加，后面的安全章会讲怎么收窄。

## 看到欢迎语

```bash
docker run --rm hello-world
```

> **判读** 屏幕出现 `Hello from Docker!` 开头的一段话，说明下载、解包、运行三件事都通了。报 `Cannot connect to the Docker daemon` 是后台服务没起；报 `permission denied` 是用户组没生效，重新登录一次。

这条命令干了三件事：从网上拉一个小镜像，用它起一个容器，容器打印这段话后退出。`--rm` 表示退出后顺手删掉容器。

![你敲的命令和真正干活的守护进程](assets/02-1-architecture.webp)

> **图 02-1** 命令只是客户端，容器由后台服务创建。

可以把 Docker 想成点外卖：你敲的 `docker` 命令是下单的小程序，真正做饭的是后台服务（守护进程）。小程序本身不会做饭，后厨停了，它只能报错。类比的边界在于，后厨和服务在同一台机器上，中间走的是一个叫 socket 的文件，不经过网络。

## 拉不动镜像怎么办

国内服务器常见卡在 `Pulling from library/hello-world` 不动。给 Docker 配一个镜像加速站：

```bash
sudo tee /etc/docker/daemon.json > /dev/null <<'JSON'
{
  "registry-mirrors": ["https://[MIRROR_HOST]"]
}
JSON
sudo systemctl restart docker
```

配完 `docker info` 里能看到 `Registry Mirrors` 一行。

加速站的可用性经常变，旧文章里的地址多半已经停了。填之前先确认站点还在服务。

## 装错了怎么退

卸掉四个包：`sudo apt remove docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin`。镜像和容器还在 `/var/lib/docker`，要彻底清空，再删这个目录。

## 验收题

**1.** `docker version` 只显示 Client，没有 Server，说明什么？

<details>
<summary>答案</summary>

说明命令装好了，后台服务没起来。客户端和守护进程是两个程序，前者只是发指令。

先 `sudo systemctl status docker`，再看 `sudo journalctl -u docker -n 30` 的最后几行。常见原因是磁盘满，或者 `/etc/docker/daemon.json` 写错了格式。
</details>

**2.** 为什么加进 `docker` 组就等于拿到 root 权限？

<details>
<summary>答案</summary>

组里的人能读写 `/var/run/docker.sock`，也就是能指挥后台服务起任意容器。

起一个带 `-v /:/host` 的容器，就能读写宿主机根目录。所以官方文档把 docker 组当成高危组，多人环境要慎用。
</details>
