# 出问题怎么查

报错通常只给一个结果：容器退了、页面 502、端口起不来。原因在上一层。按固定顺序走一遍，比凭印象猜快。

顺序是：状态、日志、配置、时间线、资源。每一层能定性，就不用往下走。

![排障五步的顺序](assets/20-1-debug-flow.svg)

> **图 20-1** 从状态到日志到配置到时间线到资源，逐层缩小范围。

## 五步的顺序

五条命令，按顺序执行：

```bash
docker ps -a --filter name=app
docker logs --tail 200 app
docker inspect -f '{{.State.ExitCode}} {{.State.OOMKilled}} {{.Config.Image}}' app
docker events --since 30m --filter container=app
docker stats --no-stream app
```

第一步看容器在不在、退出码是多少。第二步读应用自己说的话。第三步看 Docker 给它的配置和挂载。第四步排时间线，对上“几点开始不对”。第五步看资源，卡在 CPU 还是内存。

退出码先定性，常见的几个：

| 退出码 | 含义 | 下一步 |
| --- | --- | --- |
| 0 | 进程正常结束 | 查是不是一次性的命令 |
| 1 | 应用自己报错 | 读 `logs` |
| 125 | `docker run` 参数有问题 | 看命令本身 |
| 126 | 命令没有执行权限 | 查文件权限 |
| 127 | 命令找不到 | 查 `PATH` 和镜像里装了什么 |
| 137 | 收到 SIGKILL | 查 `OOMKilled` |
| 143 | 收到 SIGTERM | 查是谁发的停止 |

> **判读** 看到状态列写着 `Exited (1) 2 minutes ago`，就说明应用自己退的，直接读日志。如果看到 `Exited (137)`，则先用 `OOMKilled` 分辨是内存还是别的原因。

这五步像查一件丢掉的快递：先看物流状态，再看网点的扫描记录，最后才去翻仓库的录像。类比的边界在于，快递的扫描记录留在系统里，重启抹不掉；容器的现场会被一次 `docker restart` 覆盖，先取证据，再动手。

## 五类高频故障

### 端口被占

启动时报 `Bind for 0.0.0.0:3000 failed: port is already allocated`，容器根本起不来，退出码 125。

```bash
docker ps --filter publish=3000
ss -lntp | grep 3000
```

第一条找占用端口的容器，第二条找宿主上监听同一端口的进程。占的是旧容器，停掉它；占的是宿主服务，换一个宿主端口映射，比如 `-p 8081:3000`。

### 依赖没起来

日志里出现 `ECONNREFUSED` 或 `getaddrinfo ENOTFOUND db`。前者是端口通了但没人接，后者是名字没解析。

`depends_on` 只管启动顺序，不管对方能不能接受连接。数据库进程起来了，初始化还要几秒。加健康条件：

```yaml
services:
  app:
    depends_on:
      db:
        condition: service_healthy
  db:
    image: postgres:17
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      retries: 10
```

`service_healthy` 要对方先定义健康检查，两边都写才生效。名字解析失败是另一个问题，先确认两个容器在同一个网络里。

### 权限拒绝

日志里是 `EACCES: permission denied, open '/app/data/x'`，或者容器里的进程写不进挂载目录。

```bash
docker exec app id
ls -ln ./data
```

两边对 UID。容器里是 `uid=1000`，宿主目录属于 `0`，写不进去。改宿主目录属主，或者在 compose 里指定 `user: "1000:1000"`，让两边的 UID 一样。

绑定挂载用的是宿主目录的属主和权限，容器里的进程对不上就写不进去。卷不同，卷里的文件由容器进程创建，属主跟着那个进程走。

### 内存超限

退出码 137，`OOMKilled` 为 `true`，`docker stats` 的用量贴着上限。定位办法在上一章，这里只记一条：`docker inspect -f '{{.State.OOMKilled}}' app` 的输出是 `true`，就别再查代码，先加上限。

### 架构不匹配

启动即退出，日志第一行是 `exec format error`。镜像在 arm64 机器上构建，拉到 amd64 服务器上跑，就是这个结果。

```bash
docker image inspect -f '{{.Architecture}}' [REGISTRY]/app:[TAG]
uname -m
```

两个输出对不上，就是架构错了。用 `docker buildx build --platform linux/amd64` 重推一份，或者拉对应架构的镜像。

## 日志断流的排查

`docker logs` 没有输出，分三种情况查。

第一种，日志驱动不存文件。`docker inspect -f '{{.HostConfig.LogConfig.Type}}' app` 显示 `journald`，去 `journalctl -u docker` 里找；显示 `none`，这个容器就没有日志可查。

第二种，应用在缓冲。Python 的输出默认块缓冲，攒满一块才吐，看着像断流。启动加 `-u`，或者设 `PYTHONUNBUFFERED=1`。

第三种，进程已经退了，1 号进程还活着。`CMD npm start` 让 shell 当 1 号进程，应用崩了，容器不退出，日志停在最后一行。

```bash
docker exec app ps -eo pid,ppid,cmd
```

> **判读** 看到 1 号是 `sh -c`，就说明 shell 占着 1 号进程，业务进程已经不在。如果看到 1 号是业务进程、日志却停住，则说明问题在日志驱动或缓冲，不在进程。

还有一种容易忽略：应用把日志写进容器里的文件。Docker 只收标准输出和标准错误，写进 `/var/log/app.log` 的内容，`docker logs` 一条都看不到。改日志目标，或者用 `docker cp` 把文件取出来看。

## 进不去容器时

`docker exec -it app sh` 报 `exec: "sh": executable file not found`，说明镜像里没有 shell。distroless 和 scratch 做的镜像都这样，不是权限问题。

取文件用 `docker cp`：

```bash
docker cp app:/app/logs/error.log ./error.log
docker cp ./fix.js app:/app/fix.js
```

要读写它的卷，起一个临时容器，把同一个卷挂进来：

```bash
docker run --rm -it -v appdata:/data alpine sh
```

`--volumes-from app` 是另一种写法，把 app 的所有挂载原样带过来。用完 `--rm` 自动删，不留垃圾。

> **判读** 看到 `no such container`，就说明容器已经被删了，文件在卷里，先用 `docker volume ls` 找到卷名。如果看到 `no such file`，则说明路径写错，先确认容器里的绝对路径。

容器停了也能改，只是 `docker exec` 用不了。文件系统还在，`docker cp` 照样能传，改完 `docker start` 再看。

## 验收题

**1.** 容器状态是 `Exited (0)`，nginx 那边一直 502，怎么定位？

<details>
<summary>答案</summary>

退出码 0 表示进程自己正常结束了，Docker 没杀它。常见原因是 `CMD` 写成了构建命令，比如 `npm run build`，跑完就退。

按五步走：`docker ps -a` 确认是 `Exited (0)`，`docker inspect -f '{{.Config.Cmd}}'` 看启动命令，`docker logs` 看最后几行有没有报错。命令不对就改 Dockerfile 的 `CMD`，重新构建。

如果应用本来就该常驻，加 `restart: unless-stopped`，进程意外退出时自动拉起。退出码 0 也会重建，这一点和 `on-failure` 不同。

</details>

**2.** `docker logs` 有输出，`docker exec -it app sh` 却提示找不到 `sh`，怎么进容器改配置？

<details>
<summary>答案</summary>

镜像里没有 shell，`exec` 直接执行二进制也进不去。用 `docker cp` 把配置拷出来改，再拷回去，改完 `docker restart app`。

要看目录结构，用同镜像起一个临时容器，把入口换成 `ls` 一类的命令，或者挂上它的卷再看。容器只读挂载的情况下，拷回去之后重建容器更稳。

常改的配置别放在镜像里。挂成文件或卷，改完重启就生效，不用和镜像里的文件系统较劲。

</details>
