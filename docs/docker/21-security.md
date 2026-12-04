# 把权限收到最小

容器里的 1 号进程默认以 root 运行。`docker run --rm node:22-slim id` 打印出来的 uid 是 0。

Docker 用 namespaces 隔开进程、网络和挂载点，用 capabilities 削掉一部分 root 特权。剩下的缝隙足够出事：写挂进来的目录、借镜像里的 setuid 程序提权、通过 docker socket 指挥宿主机。这一章逐层收窄。

![四层权限收窄：用户、能力、文件系统、内核](assets/21-1-permissions.svg)

> **图 21-1** 每收一层，出事后能造成的破坏就小一层。

## 默认的 root 有多大权限

先看现状：

```bash
docker run --rm node:22-slim id
```

> **判读** 看到 `uid=0(root) gid=0(root)`，说明容器里的进程是 root；如果看到 `uid=1000(node)`，则说明镜像或启动参数已经换过用户。

容器里的 root 和宿主上的 root 差别没有想象中大。默认没开 user namespace，容器内的 uid 0 对应宿主上的 uid 0。挂载和 capabilities 挡住了大部分操作，没挡住的那部分正好常用：

- 挂进来的目录，容器 root 能改属主和权限。
- 挂进来的 docker socket，等于把宿主 root 交出去。
- 镜像里带 setuid 的程序，能把普通用户抬回 root。

## 在镜像里换成普通用户

官方 `node:22-slim` 自带 node 用户，uid 是 1000。用它启动：

```dockerfile
FROM node:22-slim
WORKDIR /app
COPY --chown=node:node package*.json ./
RUN npm ci --omit=dev
COPY --chown=node:node . .
USER node
CMD ["node", "server.js"]
```

`USER` 之后的指令和启动的进程都用这个身份。`COPY --chown` 让文件属主跟着变，不然程序读不了自己的文件。装依赖放在 `USER` 前面，`npm` 需要写 `node_modules` 和缓存目录。

> **判读** 看到 `docker run --rm myapp id` 输出 `uid=1000(node)`，说明 `USER` 生效。输出还是 uid 0，说明 `USER` 写在 `CMD` 后面，或者启动时用 `--user` 覆盖了它。

基础镜像没有普通用户时，自己建一个：

```dockerfile
RUN groupadd -r app && useradd -r -g app app
```

启动时也能改：

```bash
docker run --rm --user 1000:1000 myapp:0.1 id
```

`--user` 覆盖镜像里的 `USER`，排查问题时好用。长期方案还是写进 Dockerfile，省得每次启动都要记得加。换掉 uid 之后，`/tmp` 和缓存目录可能写不进去，日志里会出现 `Permission denied`。

## 能力：默认那一份也要削

Docker 默认给容器 14 个 capability，比如 CHOWN、SETUID、NET_BIND_SERVICE。这是 root 权限切细之后剩下的部分，多数服务用不到。先全删，再按需加回：

```bash
docker run --rm --cap-drop ALL alpine sh -c 'chown nobody /etc/hostname'
docker run --rm --cap-drop ALL --cap-add CHOWN alpine sh -c 'chown nobody /etc/hostname'
```

> **判读** 第一条如果返回 `Operation not permitted`，说明改属主需要 CHOWN 能力。加上 `--cap-add CHOWN` 后命令没有输出、退出码是 0，说明能力补回来了。两条都成功，说明 `--cap-drop` 没生效，回头检查参数位置。

常用的只有两个：`NET_BIND_SERVICE` 绑 1024 以下端口，`CHOWN` 改文件属主。默认集合里的 `NET_RAW` 多数服务用不上，删掉能挡掉一部分探测行为。Compose 里这样写：

```yaml
services:
  app:
    image: [REGISTRY]/app:[TAG]
    cap_drop: [ALL]
    cap_add: [NET_BIND_SERVICE]
```

## 文件系统和内核再收紧

### 根文件系统只读

`--read-only` 把容器根目录挂成只读，程序只能写显式开出来的目录。

```bash
docker run --rm --read-only --tmpfs /tmp -p 3000:3000 myapp:0.1
```

要写的位置逐个开：临时文件用 `--tmpfs /tmp`，运行时的 pid 和 socket 用 `--tmpfs /run`，日志和数据用卷挂进来。数据库这类持续写盘的服务，挂上数据目录就够，别放开整个根。

> **判读** 日志里出现 `EROFS: read-only file system`，说明程序想写的位置没开。服务正常响应，说明要写的路径都覆盖到了。

### 关掉提权通道

`--security-opt no-new-privileges` 禁止进程通过 setuid 或 setcap 拿到新权限。容器里的 `sudo`、`ping` 这类程序会直接失效。不需要提权的服务，默认打开它。

把前面几层合到一份 compose 里：

```yaml
services:
  app:
    image: [REGISTRY]/app:[TAG]
    user: "1000:1000"
    read_only: true
    tmpfs: [/tmp]
    cap_drop: [ALL]
    security_opt: ["no-new-privileges:true"]
```

这几行让容器的权限比默认小一截。上线前从 `read_only: true` 开始试，报 `EROFS` 就补 `tmpfs`，补到服务跑稳为止。

### 别把 docker socket 交给容器

`-v /var/run/docker.sock:/var/run/docker.sock` 让容器能指挥宿主机上的 Docker。拿到它等于拿到宿主 root：起一个挂载 `/` 的容器，就能改宿主机上任何文件。自动化工具确实要调 Docker API 时，换成只读的 socket 代理，或者把这个容器放到单独一台机器上。

## 扫描、签名与基础镜像

扫描放进发布流程，先看结果，再决定发不发：

```bash
docker scout cves [REGISTRY]/app:[TAG]
```

扫描结果按严重程度排。基础镜像的漏洞占大头，升级基础镜像比逐个修依赖快。签名用 `docker trust` 或 cosign，部署前校验签名，防止仓库里的镜像被人换掉。

### 基础镜像决定下限

`node:22-slim` 比 `node:22` 小一截，预装的工具少，攻击面也小。distroless 连 shell 都没有，进不去容器排查，团队要接受这个代价。

固定 tag 的镜像不会自己变，安全补丁要主动跟。每月重建一次，把基础镜像的更新带进来。CI 里加一条定时构建，比人记着靠谱。

给房间装分闸，总闸不动，每个房间单独一路，短路只跳一路。类比的边界在于，分闸跳了推上去就行，权限删过头，程序连启动都做不到。

## 验收题

**1.** 容器里的进程是 root，为什么还要当成风险？

<details>
<summary>答案</summary>

容器内的 uid 0 默认对应宿主上的 uid 0。capabilities 挡掉一部分操作，挂进来的目录、docker socket 和 setuid 程序都能绕过去。

换成普通用户之后，绕过去的代价立刻变高。攻击者要先找到提权漏洞，才能碰到宿主机上的文件。
</details>

**2.** 加了 `--read-only` 之后程序报 `EROFS`，怎么处理？

<details>
<summary>答案</summary>

先看报错里的路径，那是程序真正要写的地方。用 `--tmpfs` 开临时目录，用卷挂数据目录，一次补一个，补到日志干净。

别为了省事去掉 `--read-only`。去掉等于把这一层让回去，前面的用户和 capabilities 也白收了。
</details>
