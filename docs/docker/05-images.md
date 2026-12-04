# 镜像从哪来

第三章你用了 `nginx:1.27`，这一章回答一个问题：这个镜像从哪来，本机存了多少，怎么删。

先看本地有什么。装完 Docker 之后，你可能已经攒了几个镜像。

## 先看本地有哪些镜像

```bash
docker image ls
```

输出五列，各有用处。

- `REPOSITORY` 是镜像名，`nginx`。
- `TAG` 是版本标签，`1.27`。
- `IMAGE ID` 是本地编号，前 12 位。
- `CREATED` 是构建时间。
- `SIZE` 是占用空间，不含共享层。

> **判读** 同一行的 REPOSITORY 和 TAG 合起来才是完整的镜像名。看到 `docker.io/library/nginx` 说明是官方镜像；看到 `xxx/nginx` 说明是某个人或某个公司做的。

镜像占的空间比列出来的小，因为多个镜像共用底层。这一点稍后讲。

## 从仓库拉一个

```bash
docker pull nginx:1.27
docker pull postgres:17
```

`pull` 只下载，不运行。下载完 `docker image ls` 里能看到两个新镜像。

拉取过程会打印很多行，每行是一层在下载。看到 `Already exists` 的行，说明这一层本机已经有了，跳过不下载。第一次拉某个基础镜像时，这里会是 `Pull complete`。

> **判读** 结尾一行写 `Status: Downloaded newer image for nginx:1.27`，说明拉取完成。写 `Status: Image is up to date`，说明本地已经是最新，没有下载任何东西。

## 镜像名怎么读

`nginx:1.27` 是简写。写全了是 `docker.io/library/nginx:1.27`，三段。

| 段 | 全名里的部分 | 省略时 |
| --- | --- | --- |
| 仓库服务 | `docker.io` | 默认 Docker Hub |
| 仓库 | `library/nginx` | 不能省 |
| 标签 | `1.27` | 默认 `latest` |

`library` 是官方镜像专用的位置，可以省略。你自己推到 Docker Hub 的镜像会带用户名，比如 `yourname/app:1.0`，那里不能省。

标签可以移动。`nginx:1.27` 今天指向的镜像，和三个月后可能不同，因为维护者会给这个标签打新补丁。要固定，用摘要（digest）：

```bash
docker pull nginx@sha256:[DIGEST]
```

摘要是一串内容的哈希，内容不变，摘要不变。第十五章讲发布时用它。

## 镜像是一层层叠起来的

镜像由若干层叠成，看上去是一个完整文件系统。每层记录一组文件变化：加了哪些文件，改了哪些文件。

![镜像的分层与共享](assets/05-1-image-layers.svg)

> **图 05-1** 两个标签共用下面几层，只有最上面一层不同。

好处是共享。你拉十个基于 `node:22-slim` 的镜像，Debian 基础层和 Node 运行时那几层只存一份，也只下载一次。

看一个镜像由哪些层组成：

```bash
docker history nginx:1.27
```

输出从下往上看。最下面是最早的基础层，最上面是最后一次改动。`CREATED BY` 列写着这一层是哪个命令产生的。

层只读。容器启动时在最上面加一层可写的，程序写文件写进那一层。删掉容器，可写层一起没，镜像不受影响。

把镜像想成一本书的多个印次：正文（底层）不变，只换封面（顶层），书店里两本书共用同一批正文。类比的边界在于，书是实物，各印各的；镜像的层按内容去重，多个镜像真的只存一份。

## 删掉镜像

```bash
docker image rm nginx:1.27
```

![删除镜像时的提示](assets/05-2-rmi-image.png)

> **图 05-2** 删除镜像分两步：先 `Untagged` 去掉标签，再逐层 `Deleted` 删掉内容。截图里删的是 hello-world，换成 nginx 输出一样。

镜像正在被容器使用时，删不掉，会提示 `image is being used by running container`。先删容器，再删镜像。

构建过程中会产生一些没有名字的中间层，列表里显示成 `<none>`，叫悬空镜像。清它们用：

```bash
docker image prune
```

这条只清悬空的，不碰有名字的镜像。`docker image prune -a` 会删掉所有没在用的镜像，包括你明天要用的基础镜像，不要随手执行。

## 验收题

**1.** `docker image ls` 里两个镜像的 SIZE 加起来 800 MB，磁盘实际占用可能只有 500 MB，为什么？

<details>
<summary>答案</summary>

因为层是共享的。两个镜像如果有共同的基础层，这一层在磁盘上只存一份，但 `SIZE` 列会把每一层的体积都算进各自的行里。

想看真实占用，用 `docker system df`，它按去重后的实际空间算。
</details>

**2.** 为什么不建议在生产环境用 `latest` 标签？

<details>
<summary>答案</summary>

`latest` 是一个会移动的标签。维护者推了新版本，`latest` 就指过去，你下次拉取拿到的镜像和上次不同。

线上要可追溯、可回滚，就得用固定版本号或摘要。回滚时把标签换回上一个，或者直接用摘要拉取。
</details>
