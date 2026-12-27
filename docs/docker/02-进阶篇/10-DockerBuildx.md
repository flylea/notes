# 第十章 Docker Buildx

Docker Buildx 是一个 Docker CLI 插件，使用 [Moby BuildKit](#s-10-1) 构建镜像。它沿用 `docker build` 的用法，并增加了多平台构建、批量构建和构建证明等功能。

> Buildx 自 Docker 19.03 起可用，Docker 23.0 起 BuildKit 成为 Linux 镜像的默认构建引擎。本章以 Docker Engine 29 为准。

## 本章内容

* [使用 BuildKit 构建镜像](#s-10-1)
* [使用 Buildx 构建镜像](#s-10-2)
* [构建多种系统架构支持的 Docker 镜像](#s-10-3)

> **构建证明与镜像存储**：在支持构建证明（attestation）的环境中，BuildKit 默认为镜像添加 `mode=min` 级别的来源证明（Provenance）；软件物料清单（SBOM）需通过 `--sbom=true` 显式开启。两者都以 manifest 的形式附着在 **镜像索引 (Image Index)** 上。 Docker Engine 29 起**新安装场景**默认启用的 containerd image store 可以在本地保存镜像索引，经典存储后端（Classic Store）则不支持构建证明。镜像推送到仓库后，可用 `docker buildx imagetools inspect` 查看仓库中的元数据，无需拉取完整镜像。

<a id="s-10-1"></a>

## 10.1 BuildKit

**BuildKit** 是 Docker 的镜像构建引擎，在 [moby/buildkit](https://github.com/moby/buildkit) 开源。

> **重要**：自 Docker 23.0 起，BuildKit 是 Linux 镜像的 **默认构建器**，无需手动启用。构建 Windows 容器镜像时，默认仍使用旧构建器。

### 10.1.1 使用 `RUN --mount` 挂载缓存、文件与凭据

BuildKit 允许 `RUN` 指令在单个构建步骤中挂载缓存、文件或凭据，挂载的内容不会写入镜像层。

建议在 Dockerfile 开头添加语法指令，使用 1.x 系列最新的稳定版语法：

```docker
# syntax=docker/dockerfile:1

```

#### `RUN --mount=type=cache`

`go mod`、`npm` 等依赖管理工具会从互联网下载依赖包。例如，一个前端工程在构建阶段执行下面的步骤，`package.json` 一旦变动，这一层就会重新执行，所有依赖都要重新下载：

```docker
COPY package.json /app/

RUN npm i --registry=https://registry.npmmirror.com \
        && rm -rf ~/.npm
```

使用 `RUN --mount=type=cache` 把包管理器的下载缓存（npm 为 `/root/.npm`）挂载到构建步骤中，即可避免重复下载：

```docker
# syntax=docker/dockerfile:1

FROM node:24-alpine AS builder

WORKDIR /app

COPY package.json /app/

RUN --mount=type=cache,target=/root/.npm,id=npm_cache \
        npm install --registry=https://registry.npmmirror.com

COPY src /app/src

RUN npm run build

FROM nginx:1.30-alpine

COPY --from=builder /app/dist /usr/share/nginx/html
```

第一个 `RUN` 指令执行时，`id` 为 `npm_cache` 的缓存目录挂载到 `/root/.npm`，后续构建可复用其中的下载内容。`node_modules` 则写入 builder 阶段的文件系统，第二个 `RUN` 指令不依赖缓存目录。

`type=cache` 只能用于提高性能，不能成为构建正确性的前提：缓存目录可能被并发构建改写，也可能被 GC 清理，因此不要把 `node_modules`、编译产物等必须存在的内容只放在其中。缓存目录也不随 `--cache-to` 导出，每次都新建构建器的 CI 环境无法复用。

跨阶段复制构建产物应使用 `COPY --from`；如果只是临时读取上一阶段的文件，可使用 `RUN --mount=type=bind,from=builder,source=/app/dist,target=/tmp/dist`。

`--mount=type=cache` 的常用选项如下：

| 选项              | 说明                                                                                                  |
| --------------- | --------------------------------------------------------------------------------------------------- |
| `id`            | 缓存标识，默认与 `target` 的值相同。                                                                             |
| `target`（必填项）   | 缓存的挂载目录。                                                                                            |
| `ro`,`readonly` | 只读挂载。                                                                                               |
| `sharing`       | 多个构建步骤同时使用同一 `id` 的缓存时的处理方式：`shared`（默认）允许同时读写；`private` 在已有步骤写入时另建一份缓存；`locked` 让后一个步骤等待前一个步骤释放缓存。 |
| `from`          | 缓存的初始内容来源，可以是构建阶段、命名构建上下文或镜像，默认为空目录。                                                                |
| `source`        | `from` 中要挂载的子路径，默认为根目录。                                                                             |

#### `RUN --mount=type=bind`

将构建上下文、其他构建阶段或镜像中的文件挂载到指定位置，默认只读；省略 `from` 时来源为构建上下文。

```docker
# syntax=docker/dockerfile:1

FROM alpine:3.24
RUN --mount=type=bind,from=php:8.5-alpine,source=/usr/local/bin/docker-php-entrypoint,target=/docker-php-entrypoint \
        cat /docker-php-entrypoint
```

#### `RUN --mount=type=tmpfs`

将一个 `tmpfs` 文件系统挂载到指定位置。

```docker
# syntax=docker/dockerfile:1

FROM alpine:3.24
RUN --mount=type=tmpfs,target=/temp \
        grep /temp /proc/mounts
```

#### `RUN --mount=type=secret`

将密钥等敏感文件挂载到指定位置，默认为 `/run/secrets/<id>`。

```docker
# syntax=docker/dockerfile:1

FROM alpine:3.24
RUN --mount=type=secret,id=aws,target=/root/.aws/credentials \
        test -s /root/.aws/credentials && echo "credentials mounted"
```

```bash
$ docker build -t test --secret id=aws,src=$HOME/.aws/credentials .
```

#### `RUN --mount=type=ssh`

让构建步骤通过套接字访问宿主机的 SSH agent，私钥本身不会进入构建环境。

```docker
# syntax=docker/dockerfile:1

FROM alpine:3.24
RUN apk add --no-cache openssh-client
RUN mkdir -p -m 0700 ~/.ssh && ssh-keyscan gitlab.com >> ~/.ssh/known_hosts
RUN --mount=type=ssh ssh -q -T git@gitlab.com
```

```bash
$ eval $(ssh-agent)
$ ssh-add ~/.ssh/id_rsa
(Input your passphrase here)
$ docker build -t test --ssh default=$SSH_AUTH_SOCK .
```

### 10.1.2 使用 `docker compose build` 与 BuildKit

`docker compose build` 同样使用 BuildKit。Compose v5 不再内置构建器，而是调用 `docker buildx bake` 完成构建，需要安装 0.17.0 及以上版本的 Buildx 插件。

### 10.1.3 官方文档

* [Dockerfile 参考](https://docs.docker.com/reference/dockerfile/)

<a id="s-10-2"></a>

## 10.2 使用 buildx 构建镜像

### 10.2.1 使用

`docker buildx build` 的用法与 `docker build` 基本相同。安装了 Buildx 插件后，`docker build` 就是 `docker buildx build` 的别名；区别在于，没有用 `--builder` 或 `BUILDX_BUILDER` 指定构建器时，`docker build` 使用默认构建器，`docker buildx build` 使用当前选中的构建器。

```bash
$ docker buildx build .
[+] Building 8.4s (23/32)
 => ...
```

缓存挂载、构建密钥等功能的用法见 [BuildKit](#s-10-1) 一节。

默认的 `docker` driver 会把构建结果加载到本地镜像存储；使用 `docker-container`、`kubernetes`、`remote` driver 的构建器时，如未指定 `--load`、`--push` 或 `--output`，结果只保留在构建缓存中。

#### 构建前检查

Buildx 0.15.0 起支持构建检查：常规构建默认会检查 Dockerfile 与构建参数；如果只想检查而不构建，可以使用 `--check`：

```bash
$ docker buildx build --check .
```

常规构建中的检查告警默认不会让构建失败，而 `--check` 发现问题会以非零状态退出，适合用作 CI 门禁。需要让常规构建也因告警失败时，可在 Dockerfile 顶部添加 `# check=error=true`。

#### 使用 `bake`

`docker buildx bake` 从 HCL、JSON 或 Compose 文件中读取构建目标，可用一条命令并行构建多个镜像。

```bash
## 从 Compose 文件构建所有服务

$ docker buildx bake

## 仅构建指定目标

$ docker buildx bake web
```

#### 生成 SBOM

Buildx 可以在构建时生成 SBOM (Software Bill of Materials)，列出镜像包含的软件组件。

```bash
$ docker buildx build --sbom=true -t myimage .
```

该命令把 SPDX 格式的 SBOM 作为构建证明附加到构建结果中。需要 CycloneDX 文件时，可使用 Syft、Docker Scout 等工具另行生成。来源证明则默认添加，可用 `--provenance=false` 关闭。

> **⚠️ 存储要求**：从旧版本升级的环境可能仍在使用经典镜像存储（classic image store），它不支持构建证明。此时用默认的 `docker` driver 执行上述命令会构建失败，并提示 `Attestation is not supported for the docker driver`。解决办法有两种：
>
> 1. **启用 containerd image store**：Docker Engine 29 起新安装场景默认启用，Docker Desktop 可在设置中切换。SBOM 等构建证明会随镜像保存在本地。
> 2. **改用 `docker-container` 构建器并推送到镜像仓库**：先执行 `docker buildx create --use` 创建并选中构建器，再执行 `docker buildx build --sbom=true --push -t your-username/myimage:tag .`，SBOM 会随镜像保存到仓库。

### 10.2.2 官方文档

* [Docker buildx 命令文档](https://docs.docker.com/reference/cli/docker/buildx/)

<a id="s-10-3"></a>

## 10.3 使用 buildx 构建多种系统架构支持的 Docker 镜像

一个镜像标签可以同时支持 `x86_64`、`arm64` 等多种系统架构，在不同架构的机器上使用同一个名称即可运行。这是通过 manifest list（也称 “fat manifest”，OCI 规范中称为 image index）实现的。

### 10.3.1 Manifest List 是什么？

Manifest list 是一份索引，其中的每一项指向一个架构对应的镜像 manifest。拉取多架构镜像时，Docker 会根据当前系统架构选择对应的镜像。

例如，官方的 `hello-world` 镜像就支持多种架构，可以使用 `docker manifest inspect` 命令查看：

```bash
$ docker manifest inspect hello-world:latest
{
   "schemaVersion": 2,
   "mediaType": "application/vnd.oci.image.index.v1+json",
   "manifests": [
      {
         "mediaType": "application/vnd.oci.image.manifest.v1+json",
         "size": 1023,
         "digest": "sha256:d1a8d0a4eeb63aff09f5f34d4d80505e0ba81905f36158cc3970d8e07179e59e",
         "platform": {
            "architecture": "amd64",
            "os": "linux"
         }
      },
      {
         "mediaType": "application/vnd.oci.image.manifest.v1+json",
         "size": 566,
         "digest": "sha256:8e752a1cddeafc02597e756f4a0ec96e29f63ac4bc4af87682daf3f1de843bb7",
         "platform": {
            "architecture": "unknown",
            "os": "unknown"
         }
      },
      // ... more architectures
   ]
}
```

`platform` 为 `unknown` 的条目是附着在前一个镜像上的构建证明，不是可运行的镜像。

下图以这份 manifest list 为例：两台机器拉取同一个标签，各自选择与本机架构对应的条目。

![amd64 和 arm64 机器拉取同一个标签 hello-world，分别按架构选择 manifest list 中的条目，得到对应架构的镜像；unknown 条目指向构建证明](../assets/images/manifest-list.svg)

### 10.3.2 使用 `docker buildx` 构建多架构镜像

#### 准备 `builder` 实例

Docker Desktop 和使用 containerd image store 的 Docker Engine（29 起新安装场景默认启用）可以直接构建多架构镜像。仍在使用经典镜像存储时，需要先创建一个 `docker-container` 构建器：

```bash
$ docker buildx create --name mybuilder --use
$ docker buildx inspect --bootstrap
```

执行其他架构的 `RUN` 指令需要 QEMU 模拟器。Docker Desktop 和 `docker-container` 构建器已经内置；Linux 上 Docker Engine 的默认构建器不含模拟器，会报 `exec format error`，应改用上面的 `docker-container` 构建器，或在宿主机上[安装 QEMU](https://docs.docker.com/build/building/multi-platform/#install-qemu-manually)。模拟执行可能比原生构建慢得多，编译量较大时，可改用[原生节点或交叉编译](https://docs.docker.com/build/building/multi-platform/#strategies)。

#### 构建和推送

`--platform` 参数指定要构建的架构，`--push` 参数把构建好的镜像和 manifest list 推送到镜像仓库。

```dockerfile
## Dockerfile

FROM alpine:3.24

RUN uname -a > /os.txt

CMD ["cat", "/os.txt"]
```

```bash
$ docker buildx build --platform linux/amd64,linux/arm64,linux/arm/v7 -t your-username/multi-arch-image:1.0 --push .
```

构建完成后，就可以在不同架构的机器上拉取并运行 `your-username/multi-arch-image:1.0`。

#### 架构相关的构建参数

以下预定义的构建参数可用于根据目标平台定制构建过程。`FROM` 指令可直接引用它们，在构建阶段内使用则需先用 `ARG` 声明：

* `TARGETPLATFORM`：构建镜像的目标平台，例如 `linux/amd64`。
* `TARGETOS`：目标平台的操作系统，例如 `linux`。
* `TARGETARCH`：目标平台的架构，例如 `amd64`。
* `TARGETVARIANT`：目标平台的变种，例如 `v7`。
* `BUILDPLATFORM`：构建环境的平台。
* `BUILDOS`：构建环境的操作系统。
* `BUILDARCH`：构建环境的架构。
* `BUILDVARIANT`：构建环境的变种。

例如，下面的 `Dockerfile` 复制对应架构的二进制文件：

```dockerfile
FROM scratch

ARG TARGETOS
ARG TARGETARCH

COPY bin/dist-${TARGETOS}-${TARGETARCH} /dist

ENTRYPOINT ["/dist"]
```

### 10.3.3 使用 `docker manifest`：底层工具

`docker manifest` 可以把分别构建的单架构镜像组合成 manifest list，适合各架构镜像在不同机器上构建的场景。该命令仍是实验性功能。

#### 创建 manifest list

`docker manifest create` 只接受单架构镜像的 manifest，而默认的来源证明会让 Buildx 推送一份镜像索引，因此构建时需要用 `--provenance=false` 关闭：

```bash
## 首先，为每个架构构建并推送镜像

$ docker buildx build --platform linux/amd64 --provenance=false -t your-username/my-app:1.0-amd64 --push .
$ docker buildx build --platform linux/arm64 --provenance=false -t your-username/my-app:1.0-arm64 --push .

## 然后，创建一个 manifest list，将它们组合在一起

$ docker manifest create your-username/my-app:1.0 \
    your-username/my-app:1.0-amd64 \
    your-username/my-app:1.0-arm64

## 最后，推送 manifest list

$ docker manifest push your-username/my-app:1.0
```

如需保留来源证明，可改用 `docker buildx imagetools create`，它接受镜像索引作为输入，并直接把结果写入镜像仓库：

```bash
$ docker buildx imagetools create -t your-username/my-app:1.0 \
    your-username/my-app:1.0-amd64 \
    your-username/my-app:1.0-arm64
```

<a id="s-10-4"></a>

## 本章小结

**Buildx 以 BuildKit 为引擎，在沿用 `docker build` 用法的同时，支持缓存与密钥挂载、批量构建、多架构镜像和构建证明。**

| 概念                | 要点                                          |
| ----------------- | ------------------------------------------- |
| **BuildKit**      | Docker 23.0 起 Linux 镜像的默认构建引擎               |
| **缓存挂载**          | `RUN --mount=type=cache` 复用依赖下载缓存，只能用于提高性能  |
| **Secret 挂载**     | `RUN --mount=type=secret` 传递密钥，不写入镜像层       |
| **buildx build**  | `docker build` 是它的别名；构建结果是否加载到本地取决于 driver  |
| **构建检查**          | `--check` 只检查 Dockerfile 与构建参数，不执行构建        |
| **bake**          | 从 HCL、JSON 或 Compose 文件读取目标，一次构建多个镜像        |
| **构建证明**          | 来源证明默认添加，SBOM 通过 `--sbom=true` 生成；经典镜像存储不支持 |
| **多架构构建**         | `--platform` 指定多个目标架构                       |
| **Manifest List** | 多架构镜像的索引，每一项指向一个架构的镜像                       |

### 延伸阅读

* [Dockerfile 指令详解](07-Dockerfile指令详解.md)：Dockerfile 编写基础
* [多阶段构建](07-Dockerfile指令详解.md#s-7-17)：优化镜像体积
