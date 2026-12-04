# 一份镜像两种架构

开发机多是 arm64，云服务器多是 amd64。在 M 系列 Mac 上构建的镜像推到服务器，容器起不来，报 `exec format error`。

这一章先确认两边的架构，再用 `buildx` 一次构建两种，让同一个标签在两种机器上都能跑。

![同一标签下的两种架构](assets/14-1-multiarch.svg)

> **图 14-1** 一个标签对应多个架构的 manifest，拉取时按机器选。

## 冲突从哪来

镜像里放的是能执行的二进制。`node`、`nginx`、`postgres` 都按特定 CPU 指令集编译。amd64 的机器读不懂 arm64 的指令，反过来也一样。

`exec format error` 是内核在执行入口发现格式不对。它跟权限无关，改 `chmod` 没用；也跟文件缺失无关，补依赖没用。

当一个标签只带一种架构，构建它的那台机器就决定了架构。Mac 上 `docker build` 得到 `linux/arm64`，推到 amd64 服务器，起容器直接报错。

## 先确认两边的架构

宿主机：

```bash
uname -m
```

`x86_64` 对应 amd64，`aarch64` 对应 arm64。名字不同，指的是同一个东西。

镜像：

```bash
docker image inspect --format '{{.Architecture}}' [REGISTRY]/app:[TAG]
```

输出 `amd64` 或 `arm64`。

> **判读** 服务器上 `uname -m` 是 `x86_64`，镜像的 `Architecture` 是 `arm64`，两者不一致，报错原因就找到了。换成架构匹配的镜像，或者重新构建。

Docker Desktop 自带一个 Linux 虚拟机，架构跟随宿主。Mac 上 `docker run` 跑的都是 arm64 容器，本机测不出这个问题。

> **判读** 本机跑得好好的，服务器上起不来，先在服务器执行 `docker image inspect`。输出的架构和 `uname -m` 对不上，就不用再查日志和配置了。

## 用 buildx 构建两种架构

`buildx` 是 BuildKit 的前端，Docker 装好就带。

```bash
docker buildx create --name multi --use
docker buildx inspect --bootstrap
```

第一条建一个 builder 实例并切过去。第二条启动它，输出里列出支持的平台。

构建并推送：

```bash
docker buildx build \
  --platform linux/amd64,linux/arm64 \
  -t [REGISTRY]/app:[TAG] \
  --push .
```

`--platform` 写两个，构建器跑两遍，产出两份镜像。`--push` 把它们推进仓库。

多架构构建不能配 `--load`。`--load` 只把单架构镜像导进本地 `docker images`。带两个平台时，本地存不下一份多架构镜像，必须推到仓库，由 registry 保存 manifest。

## manifest 怎么看

```bash
docker buildx imagetools inspect [REGISTRY]/app:[TAG]
```

输出在 `Manifests` 下列出每个平台的 digest。

> **判读** `imagetools inspect` 里看到 `linux/amd64` 和 `linux/arm64` 两条，各带 digest，说明标签下确实有两个架构。服务器 `docker pull` 这个标签，registry 自动给它 `amd64` 那条。

自己验证时，可以在 amd64 机器上强拉 arm64 版本：

```bash
docker run --rm --platform linux/arm64 [REGISTRY]/app:[TAG] node --version
```

有 QEMU 时这条命令能跑，速度比原生慢。没有 QEMU 时同样报 `exec format error`，这正好说明模拟器缺席，镜像本身没问题。

## 本机没有 QEMU 怎么办

跨架构构建要在构建机上执行目标架构的 `RUN` 指令。`npm ci`、`apt-get` 这些步骤需要真的跑起 arm64 或 amd64 的二进制。

`buildx` 靠 QEMU 做这件事。Docker Desktop 自带，Linux 上要装：

```bash
docker run --privileged --rm tonistiigi/binfmt --install all
```

这条命令往内核注册 binfmt_misc 处理器，之后 arm64 二进制能在 amd64 上跑。

没装，构建会在第一条 `RUN` 报 `exec format error`。这时只能构建本机架构：

```bash
docker buildx build --platform linux/amd64 -t [REGISTRY]/app:[TAG] --push .
```

查一下有没有装：`ls /proc/sys/fs/binfmt_misc/` 里出现 `qemu-aarch64` 就说明在。目录里只有 `status` 和 `register`，就是没装。

镜像标签像书名，manifest 像目录，同一本书按语言分册，读者按自己的语言取对应那本。类比的边界在于，取哪一本由 registry 按请求方的架构决定，拉取时改不了。

## 验收题

**1.** 多架构构建为什么必须加 `--push`？

<details>
<summary>答案</summary>

多架构镜像本身是一张 manifest。它指向每个架构的独立镜像，registry 按这张表分发。本地 `docker images` 只能存单个架构的镜像，存不下这张表。

`--load` 的语义是导入本地，遇到多个平台会报错。`--push` 把各架构镜像和 manifest 一起送进仓库，registry 负责保存和分发。

所以本机要构建多架构，得先 `docker login`，再推到一个能存 manifest 的仓库。

</details>

**2.** 服务器上报 `exec format error`，三步内怎么定位？

<details>
<summary>答案</summary>

第一步，服务器 `uname -m`，记下架构。第二步，`docker image inspect --format '{{.Architecture}}'` 看镜像架构。第三步，两者对比。

不一致就到此为止，原因是架构不匹配，跟代码、配置、权限无关。换成多架构标签，或者在服务器架构上重新构建。

一致还报错，才去看入口命令是不是脚本、解释器路径在镜像里存不存在。

</details>
