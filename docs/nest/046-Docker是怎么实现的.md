# 05.05 Docker 是怎么实现的

前面我们学习了 Docker 镜像、容器的各种操作，Dockerfile 的编写、`.dockerignore` 和镜像的多阶段构建。

是不是感觉 Docker 也没多少东西？

确实，Docker 用起来还是很简单的，学习成本不高。

那它是怎么实现的呢？

Docker 容器跑起来就像一个独立的系统一样，它是怎么做到的？

如果网页上有两份 `aaa`、`bbb` 变量，我们怎么保证它们不冲突呢？

namespace 呀：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/69b105d627b446a6a56c19770fb862ee~tplv-k3u1fbpfcp-watermark.image?)

变成 `xxx.aaa`、`xxx.bbb` 和 `yyy.aaa`、`yyy.bbb` 就不冲突了。

Docker 在一个操作系统上实现多个独立的容器也是这种思路。

## Namespace：先隔离视野

Linux 操作系统提供了 namespace 机制，可以给进程、用户、网络等分配一个命名空间，这个命名空间下的资源都是独立命名的。

比如 PID namespace，也就是进程的命名空间，所有进程都是在命名空间内独立分配 id 的。

而 IPC namespace 能限制只有这个 namespace 内的进程可以相互通信，不能和 namespace 外的进程通信。

Mount namespace 会创建一个新的文件系统，namespace 内的文件访问都是在这个文件系统之上。

类似这样的 namespace 一共有 6 种：

- PID namespace：进程 id 的命名空间。
- IPC namespace：进程通信的命名空间。
- Mount namespace：文件系统挂载的命名空间。
- Network namespace：网络的命名空间。
- User namespace：用户和用户组的命名空间。
- UTS namespace：主机名和域名的命名空间。

通过这 6 种命名空间，Docker 就实现了独立的容器，在容器内运行的代码就像在一个独立的系统里跑一样。

可以进容器看一眼：

```bash
docker run --rm alpine ps
```

【预期输出】只看到容器里的 `ps` 进程，不会出现宿主机上的一长串进程。

如果看到了宿主机的进程，先确认命令确实在容器里执行，而不是在宿主机终端里执行。

## Control Group：再限制资源

但是只有命名空间的隔离还不够，还得对资源做限制。

比如一个容器占用了太多的资源，那就会导致别的容器受影响。

怎么能限制容器的资源访问呢？

这就需要 Linux 操作系统的另一种机制：Control Group。

创建一个 Control Group 可以给它指定参数，比如 CPU 用多少、内存用多少、磁盘用多少，然后加到这个组里的进程就会受到这个限制。

这样，创建容器的时候先创建一个 Control Group，指定资源的限制，然后把容器进程加到这个 Control Group 里，就不会有容器占用过多资源的问题了。

可以看一个带内存限制的容器：

```bash
docker run --rm --memory=128m alpine \
  cat /sys/fs/cgroup/memory.max
```

【预期输出】输出 `134217728`，也就是 128 MiB 的字节数。

看不到这个文件时，先确认内核启用了 cgroup v2。Docker Desktop 29 默认使用 cgroup v2。

那这样就完美了么？

其实还有一个问题：每个容器都是独立的文件系统，相互独立，而这些文件系统之间可能很大部分都是一样的。同样的内容占据了很大的磁盘空间，会导致浪费。

所以 Docker 设计了一种分层机制。

## UnionFS：最后拼出文件系统

每一层都是不可修改的，也叫做镜像。

要修改就创建个新的层：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f0f7de7542054f748e3c7e5964a82191~tplv-k3u1fbpfcp-watermark.image?)

然后通过一种叫做 UnionFS 的机制把这些层合并起来，变成一个文件系统：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/174a57adf33b4b99ab7a1ade26822ebc~tplv-k3u1fbpfcp-watermark.image?)

这样如果有多个容器内做了文件修改，只要创建不同的层即可，底层的基础镜像是一样的。

我们写的这个 Dockerfile，每一行指令都会生成一层镜像：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a5d2b2a32ded4c8da31faec710b73613~tplv-k3u1fbpfcp-watermark.image?)

点开 Docker 镜像的详情可以看到：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6a84a9935d4d4cfb958eb87809754b9b~tplv-k3u1fbpfcp-watermark.image?)

就上面这个 Dockerfile，它对应的镜像就有 20 层。

当然，很多都是一层层通过 `FROM` 继承下来的。

Docker 通过这种分层的镜像存储，极大地减少了文件系统的磁盘占用。

哪里看出来的呢？

比如 Nest 的镜像有 1G 多：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f729f92458144387a12e1abb55912446~tplv-k3u1fbpfcp-watermark.image?)

但是很多都是它继承的 Node 镜像里的，可以看到每一层用了多少存储空间：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/66f1260b48a942fa899e25eb1e181b76~tplv-k3u1fbpfcp-watermark.image?)

我本地两个 Nest 镜像，它们都继承了 Node 镜像，这两个合起来有 2G 的存储空间么？

没有，因为下面的镜像层是公用的：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/61a61cc0cd084fd59c50902b27146fcc~tplv-k3u1fbpfcp-watermark.image?)

如果有 10 个这种类似的镜像，之前需要 10G。现在呢？可能不到 2G 就够了。

这就是分层存储的魅力。

而且还可以把这些镜像 push 到 registry 镜像仓库，别人拉下来也可以直接用。

但镜像是不可修改的，那为啥我们可以在容器内写文件呢？

因为容器跑起来会给他多加一个可写层，或者叫容器层：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/689f619938dd4675a284ee57fb2e24eb~tplv-k3u1fbpfcp-watermark.image?)

这样容器就能在这里一层写文件了。

当然，再跑一个容器会创建一个新的可写层，另一个容器的可写层的数据就丢了。

所以 Docker 设计了挂载机制，可以挂载数据卷到这个可写层上去。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7b13c4403e844665b183c00ad4a9bd6c~tplv-k3u1fbpfcp-watermark.image?)

这个数据卷是可以持久化的，再跑个新容器，依然可以把这个 volume 挂上去。

这就是数据卷的作用。

可以验证一下容器删除后的差异：

```bash
docker run --name layer-demo alpine \
  sh -c 'echo hello > /hello.txt'
docker diff layer-demo
docker rm layer-demo
```

【预期输出】`docker diff` 里出现 `A /hello.txt`。删除容器后，可写层一起消失。

`docker diff` 看不到变化时，先排查容器名有没有写错。容器已经删除时，只能重新跑一遍。

回顾一下 Docker 实现原理的三大基础技术：

- Namespace：实现各种资源的隔离。
- Control Group：实现容器进程的资源访问限制。
- UnionFS：实现容器文件系统的分层存储、镜像合并。

都是缺一不可的。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8aecb63016ab45c0bc2603071b65a420~tplv-k3u1fbpfcp-watermark.image?)

## 参考链接

- [Docker overview](https://docs.docker.com/get-started/docker-overview/)
- [Linux namespaces](https://man7.org/linux/man-pages/man7/namespaces.7.html)
- [Control Group v2](https://docs.kernel.org/admin-guide/cgroup-v2.html)
- [OverlayFS](https://docs.kernel.org/filesystems/overlayfs.html)
- [NuggetsBooklet：Docker 是怎么实现的？](https://github.com/flylea/NuggetsBooklet/blob/master/Nest%20%E9%80%9A%E5%85%B3%E7%A7%98%E7%B1%8D/43.%20Docker%20%E6%98%AF%E6%80%8E%E4%B9%88%E5%AE%9E%E7%8E%B0%E7%9A%84%EF%BC%9F.md)

<!-- chapter-nav:start -->
---

← [05.04 Dockerfile 的五个优化点](./045-Dockerfile的五个优化点.md) · [返回教程目录](./README.md) · [05.06 PM2 的作用与适用场景](./047-PM2的作用与适用场景.md) →
<!-- chapter-nav:end -->
