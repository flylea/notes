# 05.05 Docker 是怎么实现的

在容器里敲 `ps`，只看到两个进程，1 号还是 `sleep`。回到 Mac 上 `ps -ef | grep sleep`，找不到它。

压测时容器变成 `Exited (137)`，宿主机的 `free -h` 却还有二十多 GB。容器里写入的文件，容器一删就没了。

三件事的答案相同：容器没有自己的内核。它是宿主机上的普通进程，被内核隔离、限额，根目录由联合挂载拼出来。

Linux 上有三个机制：

- namespace 管进程能看见什么。
- cgroup 管进程最多能用多少资源。
- overlayfs 管进程看到的根目录长什么样。

把这三个机制落地的是 runc。官方说明分在几处：

- [Docker overview](https://docs.docker.com/get-started/docker-overview/)：整体图景。
- [namespaces(7)](https://man7.org/linux/man-pages/man7/namespaces.7.html)：进程视图隔离。
- [cgroup v2](https://docs.kernel.org/admin-guide/cgroup-v2.html)：资源记账与限额。
- [OverlayFS](https://docs.kernel.org/filesystems/overlayfs.html)：联合文件系统。
- [opencontainers/runc](https://github.com/opencontainers/runc)：容器运行时实现。

## 一个进程，两个 PID

namespace 是内核对资源视图的隔离。PID namespace 给进程一套独立的 PID 编号空间：同一个进程在容器里是 1 号，在宿主机上是另一个号。

没有这层隔离，容器里的 `ps` 会看到宿主机上几百个进程。容器也没法拥有自己的 1 号进程，`kill 1` 还可能杀到宿主机上的关键进程。

虚拟机会模拟一台完整的电脑，有自己的内核。namespace 只给同一个内核换视图，启动快、开销小，隔离也弱一层。它隔的是视野，不是整台机器。

跑一个容器，进去看：

```bash
docker run -d --name ns-lab --memory=128m alpine sleep 600
docker exec ns-lab ps
```

容器里只启动了一个 `sleep`，所以 `ps` 只看到它和 `ps` 自己。这个 1 号进程在宿主机上是另一个 PID。

```text
PID   USER     TIME  COMMAND
    1 root      0:00 sleep 600
    8 root      0:00 ps
```

（本机无 Docker。）

换到宿主机视角：

```bash
docker top ns-lab
```

`docker top` 从宿主机视角看同一个进程，PID 变了，命令还是那条 `sleep 600`。

```text
UID   PID   PPID  C  STIME  TTY  TIME  CMD
root  42117 42099 0  15:40  ?    0:00  sleep 600
```

同一个进程，两个 PID，因为它同时活在两个 namespace 里。容器常用的 namespace 有六种：

| namespace | 隔离什么 | 容器里怎么观察 |
| --- | --- | --- |
| pid | 进程 ID、`ps` 能看到谁 | `ps` 只有容器内的进程 |
| mnt | 挂载点、根文件系统 | `mount` 看到 overlay，不是宿主机的 `/` |
| net | 网卡、端口、路由、DNS | `ip addr` 只有 `lo` 和 `eth0` |
| uts | 主机名、域名 | `hostname` 是容器 ID 前 12 位 |
| ipc | 共享内存、信号量 | `ipcs` 看不到宿主机的队列 |
| user | UID/GID 映射 | `id` 显示 root，默认仍映射到宿主 root |

```bash
docker exec ns-lab hostname
docker exec ns-lab ip addr show eth0
docker exec ns-lab readlink /proc/1/ns/pid
```

这三条命令分别验证主机名、网卡和 PID namespace 的 inode。`eth0` 是 veth pair 塞进容器的一端。

```text
b7c41d9a2f10
2: eth0@if18: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc noqueue state UP
    inet 172.18.0.2/16 brd 172.18.255.255 scope global eth0
pid:[4026532319]
```


`eth0` 是 Docker 建好 veth pair 后塞进容器的一端，另一端接在宿主机网桥上。所以容器有独立 IP，也能被 NAT 出去。`/proc/1/ns/pid` 后面的 inode 号就是 namespace 的身份，换一个容器就换一个号。

user namespace 值得单独说。Docker 默认不开 userns-remap，容器里的 root 在宿主机上也是 root。`USER node` 是基本防线；真要隔离 UID 得开 userns-remap，代价是卷的权限映射变复杂。

## 137 不一定是内存不够

namespace 让进程看不见别人，cgroup 让它用不了那么多。cgroup 是内核的资源记账和限额机制。v2 统一挂在 `/sys/fs/cgroup`，内存、CPU、进程数、IO 各有控制器。

没有 cgroup，一个容器泄漏内存会吃光整台机器，其他容器和 SSH 一起卡死。你也查不出是哪个容器用的。

```bash
docker run --rm --memory=128m --cpus=0.5 alpine \
  sh -c 'cat /sys/fs/cgroup/memory.max; cat /sys/fs/cgroup/cpu.max'
```

两个文件分别是内存上限和 CPU 配额，单位是字节和“每 100000 微秒的配额”。

```text
134217728
50000 100000
```


`memory.max` 的单位是字节，128MiB 就是 134217728。`cpu.max` 的两个数是“每 100000 微秒的配额”，50000 就是半个 CPU 核。

复现开头那个 137：

```bash
docker run --name mem-hog --memory=96m --memory-swap=96m node:24-alpine \
  node -e "const chunks=[]; setInterval(() => chunks.push(Buffer.alloc(8*1024*1024)), 20)"
docker inspect --format '{{.State.OOMKilled}} {{.State.ExitCode}}' mem-hog
```

`OOMKilled=true` 说明进程被内核杀掉，`137` 是 `128 + SIGKILL(9)`。这两个值要一起看。

```text
true 137
```


`OOMKilled=true` 说明进程不是自己退的，内核的 OOM killer 动了手。137 = 128 + SIGKILL(9)。

但 137 不等于 OOM。`docker stop` 等满 10 秒默认宽限期后也会发 SIGKILL，退出码一样是 137。区别在 `OOMKilled` 和 `docker events` 里有没有 oom 事件，排障时两个都看。

还有个反直觉的点：`memory.max` 统计的不只是应用堆，还包括这个 cgroup 里的 page cache。page cache 是内核缓存的文件内容，容器大量读写文件时也占额度。

内核会先回收缓存，回收不动才 OOM。所以“堆才用了 30MB”不代表不会被杀。

`--memory-swap` 要跟着设。只写 `--memory` 时，Docker 默认配同等大小的 swap，总上限是内存的两倍。把它设成与 `--memory` 相等，才是真正禁 swap。

同一套机制还有 `pids.max` 和 `io.max`。`--pids-limit` 挡 fork 炸弹，`--cpu-shares` 只影响争抢时的权重，不设硬上限，要硬上限用 `--cpus`。这些参数属于故障隔离，不是性能优化。

## 镜像层、可写层和一个 hello.txt

overlayfs 把多个目录叠成一个视图。只读的镜像层叫 `lowerdir`，容器的可写层叫 `upperdir`，容器看到的合并结果叫 `merged`。

![图 05.05-1 镜像层、容器层与 overlayfs 合并视图](../../assets/0505-1-overlay-constructs.webp)

> **图 05.05-1** 镜像层是 `lowerdir`，容器层是 `upperdir`，合并后是容器看到的 `merged`。图源：[Docker Docs, OverlayFS storage driver](https://docs.docker.com/engine/storage/drivers/)

读文件时，overlayfs 从 `upperdir` 往下找。写一个本来在 `lowerdir` 的文件，内核先把它复制到 `upperdir` 再写，这叫 copy-up。

删一个 `lowerdir` 的文件，`upperdir` 里写一个 whiteout，把下层文件遮住。

动手看一次：

```bash
docker run -d --name overlay-lab alpine sleep 300
docker exec overlay-lab sh -c 'echo hello > /hello.txt; echo "# note" >> /etc/passwd; rm /etc/profile'
docker diff overlay-lab
```

`docker diff` 只列出相对镜像层的变化，`A` 是新增，`C` 是修改，`D` 是删除。

```text
C /etc/passwd
D /etc/profile
A /hello.txt
```


`A` 是新增，`C` 是修改，`D` 是删除。`/etc/passwd` 本来在只读层里，写的时候被 copy-up 到可写层。`/etc/profile` 删掉后，`upperdir` 里留一个 whiteout，合并视图里就看不见了。

这些改动只属于这个容器：

```bash
docker rm -f overlay-lab
docker run --rm alpine ls /hello.txt
```

容器删掉后，可写层一起消失，新容器从同一份镜像起，自然看不到 `hello.txt`。

```text
ls: /hello.txt: No such file or directory
```


新容器从同一份镜像起，可写层是空的，`/hello.txt` 自然不在。数据库必须挂卷也是这个道理：卷在 overlay 之外，容器删了它还在。

只读层被所有容器共享，所以起容器快、占盘少。可写层每个容器一份，容器一删就没了。

## docker run 之后，谁在干活

namespace、cgroup、`pivot_root` 这些系统调用，总得有人执行。`docker run` 只是客户端，后面是一条分工明确的链。

| 组件 | 负责什么 |
| --- | --- |
| docker CLI | 把启动请求发给 dockerd，不创建进程 |
| dockerd | 管镜像、网络、卷，把启动请求翻译成 containerd 调用 |
| containerd | 管镜像拉取和容器生命周期，不直接跑应用 |
| containerd-shim | 每个容器一个，runc 退出后当父进程，收退出码、转信号 |
| runc | 建 namespace、写 cgroup、挂根文件系统，最后 `execve` 成容器进程 |

一次 `docker run` 的路径：

1. CLI 把请求发给 dockerd。
2. dockerd 准备镜像、网络和卷，调用 containerd。
3. containerd 启动 shim，把 OCI runtime spec 交给 runc。
4. runc 创建 namespace，写 cgroup，挂载根文件系统并 `pivot_root`。
5. runc `execve` 成 Node 进程，然后自己退出。
6. shim 成为容器进程的父进程，转发信号，容器退出时把退出码报给 containerd。

`docker stop` 的 SIGTERM 能送到应用，靠的是 shim。runc 建完容器就退出，不负责后续的信号和回收。

OCI 在这里有两个规范。image spec 规定镜像的层和配置长什么样，runtime spec 规定怎么把一个容器跑起来。Docker 只是这条链最上面的产品；换成 Podman、containerd 或 Kubernetes 的 CRI-O，下面的 runc 还是同一个角色。

## Desktop 的边界在哪

Mac 上有一个容易误会的地方：`ps` 看不到容器进程，`/var/lib/docker` 也不在你的 Mac 上。

Docker Desktop 在 macOS 上跑一台 Linux 虚拟机，`docker` 命令连的是虚拟机里的 dockerd。容器跑在那台 Linux 里，不在 macOS 里。

```bash
uname -s
docker run --rm alpine uname -s
docker info --format '{{.Driver}} / {{.CgroupVersion}} / {{.KernelVersion}}'
```

Mac 上报 `Darwin`，容器里报 `Linux`，说明容器跑在 Desktop 的 Linux 虚拟机里，不在 macOS 内核上。

```text
Darwin
Linux
overlay2 / 2 / 6.10.14-linuxkit
```


`6.10.14-linuxkit` 是那台虚拟机的内核。容器之间共享这个内核，所以隔离的是进程的视野和资源，不是一台独立的机器。

这个边界解释了几件事：macOS 的 `ps` 看不到容器进程；卷的数据存在虚拟机的磁盘里；`docker run -v $(pwd):/app` 的路径要能被虚拟机共享。

## 现象对回机制

一个容器从启动到退出：containerd 让 runc 造进程，namespace 切断视野，cgroup 套上限，overlayfs 拼根目录，然后 `execve` 成你的 Node 进程。

进程退出后，可写层随容器删除，镜像层和卷留下。退出码与 `OOMKilled` 由 shim、containerd 往上报。

下次遇到这几类问题，按表查：

| 现象 | 先查 |
| --- | --- |
| `Exited (137)` | `State.OOMKilled`、`HostConfig.Memory`、`docker events` |
| 容器里写的文件重启就没了 | 是否写在了可写层，该目录有没有挂卷 |
| 容器里连不上宿主机的 `localhost:5432` | network namespace，用 `host.docker.internal` 或服务名 |
| 容器里 `ps` 只有一两个进程 | 正常，PID namespace 只显示容器内进程 |
| `docker stop` 要等十秒 | 应用没处理 SIGTERM，超时后 SIGKILL |

容器之外，Node 进程本身还有一套生存问题：崩了谁拉起、发版怎么不丢请求、单进程怎么吃满多核。下一节讲 PM2。


<!-- chapter-nav:start -->
---

← [05.04 Dockerfile 的五个优化点](04-Dockerfile的五个优化点.md) · [返回教程目录](../../README.md) · [05.06 PM2 的作用与适用场景](06-PM2的作用与适用场景.md) →
<!-- chapter-nav:end -->
