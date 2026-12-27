# 第七章 Dockerfile 指令详解

## 什么是 Dockerfile

Dockerfile 是一个文本文件，其内包含了一条条的 **指令 (Instruction)**。其中，会修改文件系统的指令（如 `RUN`、`COPY`、`ADD`）通常会创建新层，而只修改镜像元数据的指令（如 `ENV`、`CMD`）不会新增文件系统层。每一条指令的内容，都是在描述该镜像应当如何构建。

在[第四章](../01-入门篇/04-使用镜像.md)中，我们通过 `docker commit` 学习了镜像的构成。但是，手动 `commit` 只能作为临时修补，并不适合作为生产环境镜像的构建方式。

使用 Dockerfile 构建镜像有以下优势：

* **自动化**：可以通过 `docker build` 命令自动构建镜像。
* **可重复性**：构建步骤以文本形式保存，任何人都可以重复同样的过程。若要每次得到相同的内容，还需固定基础镜像和软件包的版本。
* **版本控制**：Dockerfile 可以纳入版本控制系统（如 Git），便于追踪变更。
* **透明性**：任何人都可以通过阅读 Dockerfile 了解镜像的构建过程。

## 按层设计镜像

Dockerfile 除了规定命令的执行顺序，还决定哪些改动落在同一层。编写时应注意三点：

* **合并相关命令**：`apt-get update` 与 `apt-get install` 写在同一条 `RUN` 中，避免安装时用到缓存里过期的软件包索引。
* **选择合适的指令**：复制文件时区分 `COPY` 与 `ADD`，启动应用时区分 `CMD` 与 `ENTRYPOINT`。
* **控制镜像大小**：缓存和临时文件要在产生它们的那一层里删除，留到后面的层再删，镜像不会变小。

## Dockerfile 基本结构

Dockerfile 一般分为四部分：基础镜像信息、元数据、镜像操作指令和容器启动时执行的指令。指定基础镜像的 `FROM` 已在 [4.5 节](../01-入门篇/04-使用镜像.md#s-4-5)介绍。

注释以 `#` 开头，必须单独成行。写在指令后面的 `#` 会被当作参数，例如 `COPY . . # 复制源码` 会使构建失败；`RUN`、`CMD` 和 `ENTRYPOINT` 的 shell 格式例外，行尾的 `#` 由 Shell 按注释处理。

可运行 `docker buildx build --check` 校验的[完整 Dockerfile 示例](https://github.com/yeasy/docker_practice/blob/master/examples/validated/dockerfile/Dockerfile)与配套 `index.html` 保存在仓库中。它使用 `scratch`，因此结构检查不会解析远程基础镜像元数据。下面的围栏与该文件由测试强制保持一致。

```dockerfile
FROM scratch

COPY index.html /index.html
```

### 指令详解

本章将详细讲解 Dockerfile 中的各个指令：

* [RUN 执行命令](#s-7-1)
* [COPY 复制文件](#s-7-2)
* [ADD 更高级的复制文件](#s-7-3)
* [CMD 容器启动命令](#s-7-4)
* [ENTRYPOINT 入口点](#s-7-5)
* [ENV 设置环境变量](#s-7-6)
* [ARG 构建参数](#s-7-7)
* [VOLUME 定义匿名卷](#s-7-8)
* [EXPOSE 暴露端口](#s-7-9)
* [WORKDIR 指定工作目录](#s-7-10)
* [USER 指定当前用户](#s-7-11)
* [HEALTHCHECK 健康检查](#s-7-12)
* [ONBUILD 为他人作嫁衣裳](#s-7-13)
* [LABEL 为镜像添加元数据](#s-7-14)
* [SHELL 指令](#s-7-15)

### 高级特性

本章还将介绍 Dockerfile 的高级特性：

* [多阶段构建](#s-7-17)
* [多阶段构建实战：Laravel 应用](#s-7-18)

### 参考与最佳实践

* [参考文档](#s-7-16)

## 使用 Dockerfile 构建镜像

构建镜像的基本命令格式为：

```bash
docker build [选项] <上下文路径/URL/->
```

例如，在 Dockerfile 所在目录执行：

```bash
docker build -t my-image:1.0 .
```

### 基础镜像的标签

* **本章示例**使用主版本或次版本标签，如 `ubuntu:24.04`、`node:24-alpine`、`nginx:1.30-alpine`。用 `docker build --pull` 重新构建时，会取得该版本系列的最新补丁。
* **不使用 `latest`，也不省略标签**（省略即为 `latest`）。它可能跨主版本变化，使构建突然失败或行为改变。
* **生产环境**固定到具体版本并附上摘要，如 `nginx:1.30.9@sha256:<摘要>`，使每次构建使用同一个基础镜像。固定后不会自动获得安全更新，需要定期修改版本并重新构建，可以借助 Dependabot、Renovate 等工具。

部署服务镜像时的标签选择见[第五章](../01-入门篇/05-操作容器.md)。

<a id="s-7-1"></a>

## 7.1 RUN 执行命令

### 何时使用 RUN

`RUN` 在构建镜像时执行命令，常见用途有：

* **安装依赖**：`RUN apt-get update && apt-get install -y nginx`
* **编译程序**：`RUN gcc -o app main.c`
* **下载文件**：`RUN curl -fsSLO https://example.com/file.tar.gz`
* **配置系统**：`RUN mkdir -p /app/data`

每条 `RUN` 都会在当前层之上创建新的一层，并提交命令对文件系统的改动。后面的层只能遮盖、不能删除前面层里的文件，因此哪些命令写在同一条 `RUN` 中会直接影响镜像大小。

### 7.1.1 基本语法

```docker
RUN <command>
RUN ["executable", "param1", "param2"]
```

***

### 7.1.2 两种格式对比

#### 1. Shell 格式

```docker
RUN apt-get update
```

* **特点**：默认通过 `/bin/sh -c` 执行。
* **优势**：可以使用环境变量、管道、重定向等 Shell 特性。
* **示例**：

  ```docker
  RUN echo "Hello" > /test.txt
  ```

#### 2. Exec 格式

```docker
RUN ["apt-get", "update"]
```

* **特点**：直接调用可执行文件，不经过 Shell。
* **优势**：避免 Shell 字符串解析问题，适用于参数中包含特殊字符的情况。
* **注意**：不会替换 `$VAR` 环境变量（除非显式调用 Shell）。

***

### 7.1.3 常见最佳实践

#### 1. 组合相关命令

安装软件包时，用 `&&` 把更新索引、安装和清理连接成一条 `RUN`。

**❌ 糟糕的写法**：

```docker
RUN apt-get update
RUN apt-get install -y nginx
RUN rm -rf /var/lib/apt/lists/*
```

**✅ 推荐写法**：

```docker
RUN apt-get update && \
    apt-get install -y nginx && \
    rm -rf /var/lib/apt/lists/*
```

第一种写法有两个问题：索引文件已保存在第一层，第三条 `RUN` 删除它们也不会减小镜像；以后修改安装列表时，`apt-get update` 仍使用构建缓存，可能装到旧版本，或者因旧版本已从软件源删除而失败。

#### 2. 清理缓存

* **Debian/Ubuntu**：在同一条 `RUN` 中删除软件包索引

  ```docker
  RUN apt-get update && apt-get install -y package-bar \
      && rm -rf /var/lib/apt/lists/*
  ```
* **Alpine**：不保存索引

  ```docker
  RUN apk add --no-cache package-bar
  ```

#### 3. 使用 `set -e` 和 `pipefail`

`RUN` 只检查整条命令最后的退出状态，有两种失败会被掩盖：

* **用分号或换行分隔的命令**：前面的命令失败后，后面的仍会执行。用 `&&` 连接，或先执行 `set -e`。
* **管道**：`cmd1 | cmd2` 的退出状态由 `cmd2` 决定，`cmd1` 失败不影响结果。需要启用 `pipefail`。

**❌ 下载失败时构建仍然成功**：`wc` 正常处理了空输入，`/number` 的内容为 0。

```docker
RUN wget -O - https://example.com/data.txt | wc -l > /number
```

**✅ 推荐写法**：

```docker
RUN set -o pipefail && wget -O - https://example.com/data.txt | wc -l > /number
```

`set -o pipefail` 需要 Shell 支持：Bash、Alpine 的 BusyBox ash 和 Debian 13 的 dash 都可以使用，Ubuntu 24.04 的 dash 不支持。遇到不支持的 Shell，可以改用镜像中的 Bash，写法见 [7.15 节](#s-7-15)。

下载并解压压缩包时，建议先保存为文件，校验后再解压，示例见 [7.3.4 节](#s-7-3)。

***

### 7.1.4 常见问题

#### Q：为什么 `RUN cd /app` 不生效？

```docker
RUN cd /app
RUN touch hello.txt
```

`hello.txt` 会出现在根目录 `/`，而不是 `/app`。每条 `RUN` 都启动新的 Shell，`cd` 只影响当前这一条。应使用 `WORKDIR`，详见 [7.10 节](#s-7-10)。

```docker
WORKDIR /app
RUN touch hello.txt
```

#### Q：环境变量不生效？

```docker
RUN export MY_VAR=hello
RUN echo $MY_VAR
```

输出为空，原因与上例相同。应使用 `ENV` 指令，或在使用变量的同一条 `RUN` 中导出。

```docker
ENV MY_VAR=hello
RUN echo $MY_VAR
```

***

### 7.1.5 高级技巧

以下功能由 BuildKit 提供，Docker Engine 23.0 起在 Linux 上默认使用 BuildKit。挂载选项的完整说明见 [10.1 节](10-DockerBuildx.md#s-10-1)。

#### 1. 挂载缓存

`--mount=type=cache` 让软件包缓存在多次构建之间复用，且不写入镜像。

```docker
## 缓存 apt 包：先关闭官方镜像“安装后删除软件包”的设置

RUN rm -f /etc/apt/apt.conf.d/docker-clean && \
    echo 'Binary::apt::APT::Keep-Downloaded-Packages "true";' > /etc/apt/apt.conf.d/keep-cache

RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y gcc
```

```docker
## 缓存 Go 模块

RUN --mount=type=cache,target=/go/pkg/mod \
    go build -o app
```

#### 2. 挂载密钥

`--mount=type=secret` 把 Token 等文件临时挂载到构建步骤中，不写入镜像。克隆私有仓库所用的 SSH 密钥则通过 `--mount=type=ssh` 转发。

```docker
RUN --mount=type=secret,id=mysecret \
    my-private-tool --token-file /run/secrets/mysecret
```

构建时用 `--secret` 指定密钥的来源：

```bash
$ docker build --secret id=mysecret,src=$HOME/token.txt .
```

密钥文件应放在构建上下文之外，以免被 `COPY . .` 带入镜像。不要在构建命令中用 `cat`、`echo` 等方式打印密钥内容，应把 `/run/secrets/<id>` 路径交给使用密钥的工具。

#### 3. Heredoc 语法

heredoc 可以编写多行脚本，无需用行末的反斜杠 `\` 连接，也无需转义引号：

```docker
RUN <<EOF
set -e
apt-get update
apt-get install -y \
  build-essential \
  curl \
  git
rm -rf /var/lib/apt/lists/*
EOF
```

脚本开头的 `set -e` 不能省略：否则 `apt-get install` 失败后，最后的 `rm` 仍然成功，构建不会报错。

脚本首行可以用 `#!` 指定其他 Shell：

```docker
RUN <<'EOF'
#!/bin/bash
set -euo pipefail
wget -O - https://example.com/data.txt | wc -l > /number
EOF
```

> heredoc 需要 Dockerfile 语法 1.4 或更高版本。Docker Engine 23.0 及以后的版本已内置；旧版本需要在 Dockerfile 首行声明 `# syntax=docker/dockerfile:1`。

***

<a id="s-7-2"></a>

## 7.2 COPY 复制文件

### 何时使用 COPY

`COPY` 把构建上下文中的文件或目录复制到镜像内。构建上下文是执行 `docker build` 时指定的目录，不一定是 Dockerfile 所在的目录，参见 [4.5 节](../01-入门篇/04-使用镜像.md#s-4-5)。

典型场景：

* 复制应用源码：`COPY . /app`
* 复制配置文件：`COPY nginx.conf /etc/nginx/nginx.conf`
* 复制静态资源：`COPY public /app/public`

`ADD` 也能复制文件，还会自动解压 tar 包、下载 URL。普通复制应使用 `COPY`，两者的比较见 [7.3 ADD 指令](#s-7-3)。

### 7.2.1 基本语法

```docker
COPY [选项] <源路径>... <目标路径>
COPY [选项] ["<源路径1>", "<源路径2>", ... "<目标路径>"]
```

路径中含有空格时，使用第二种格式。

***

### 7.2.2 基本用法

#### 复制单个文件

```docker
## 复制文件到指定目录

COPY package.json /app/

## 复制文件并重命名

COPY config.json /app/settings.json
```

#### 复制多个文件

```docker
## 复制多个指定文件

COPY package.json package-lock.json /app/

## 使用通配符

COPY *.json /app/
COPY src/*.js /app/src/
```

#### 复制目录

```docker
## 复制整个目录的内容（不是目录本身）

COPY src/ /app/src/
```

> ⚠️ **注意**：复制目录时，复制的是目录的 **内容**，不包含目录本身。

```
构建上下文：              镜像内：
src/                     /app/src/
├── index.js      →      ├── index.js
└── utils.js             └── utils.js
```

***

### 7.2.3 通配符规则

COPY 支持 Go 的 `filepath.Match` 通配符规则：

| 通配符     | 说明        | 示例              |
| ------- | --------- | --------------- |
| `*`     | 匹配任意字符序列  | `*.json`        |
| `?`     | 匹配单个字符    | `config?.json`  |
| `[abc]` | 匹配括号内任一字符 | `[abc].txt`     |
| `[a-z]` | 匹配范围内字符   | `file[0-9].txt` |

```docker
## 匹配 home.txt、homework.md 等

COPY hom* /mydir/

## 匹配 home.txt、homy.txt 等

COPY hom?.txt /mydir/

## 匹配 app0.js 到 app9.js

COPY app[0-9].js /app/
```

***

### 7.2.4 目标路径

#### 绝对路径

```docker
COPY app.js /usr/src/app/
```

#### 相对路径：基于 WORKDIR

```docker
WORKDIR /app

## 复制到 /app/package.json

COPY package.json ./

## 复制到 /app/src/

COPY src/ ./src/
```

#### 自动创建目录

如果目标目录不存在，Docker 会自动创建：

```docker
## /app/config/ 不存在也会自动创建

COPY settings.json /app/config/
```

***

### 7.2.5 修改文件所有者

复制后的文件默认属于 root（UID 和 GID 均为 0），与源文件的所有者无关。使用 `--chown` 指定其他用户和组：

```docker
## 使用用户名和组名

COPY --chown=node:node package.json /app/

## 使用 UID 和 GID

COPY --chown=1000:1000 . /app/

## 只指定用户名，使用该用户的主组；只写数字 UID 时，GID 取相同的数字

COPY --chown=node . /app/
```

> 💡 应用以非 root 用户运行，又需要写入这些文件时，应设置 `--chown`。它比复制后再执行 `RUN chown -R` 节省空间，后者会把文件在新的一层里再存一份。用户名和组名必须已存在于镜像中。

***

### 7.2.6 保留文件元数据

COPY 会保留源文件的读、写、执行权限和修改时间：

```docker
## start.sh 的可执行权限会被保留

COPY start.sh /app/

## 源文件没有执行权限时，用 --chmod 设置

COPY --chmod=755 start.sh /app/
```

***

### 7.2.7 COPY vs ADD

`COPY` 只复制文件，行为明确；`ADD` 遇到本地 tar 包会自动解压，遇到 URL 会下载。只有需要这些功能时才使用 `ADD`，完整的对比表见 [7.3.2 节](#s-7-3)。

***

### 7.2.8 多阶段构建中的 COPY

#### 从其他构建阶段复制

```docker
## 构建阶段

FROM node:24-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

## 生产阶段

FROM nginx:1.30-alpine
COPY --from=builder /app/dist /usr/share/nginx/html
```

#### 使用 --link 优化缓存

```docker
## 使用 --link 后，文件以独立层添加，不依赖前序指令

COPY --link --from=builder /app/dist /usr/share/nginx/html
```

只要复制的文件没有变化，即使前面的层改变，`--link` 产生的层也可以直接复用。例如基础镜像更新后，这一层不必重新构建。

> ⚠️ **注意**：
>
> * 需要 BuildKit 和 Dockerfile 语法 1.4 或更高版本，Docker Engine 23.0 起默认满足。
> * 目标路径中的符号链接不会被跟随。如果 `/app` 是指向其他目录的链接，`--link` 会用一个真实目录覆盖它。
> * `--chown` 只能使用数字 UID 和 GID，因为构建这一层时读不到镜像中的 `/etc/passwd`。

***

### 7.2.9 dockerignore

使用 `.dockerignore` 排除不需要复制的文件：

```
## .dockerignore

node_modules
.git
.env
*.log
Dockerfile
.dockerignore
```

这样可以减小构建上下文、加快构建，并避免把敏感文件复制到镜像中。

***

### 7.2.10 最佳实践

#### 1. 利用缓存，先复制依赖文件

```docker
## ✅ 好：先复制依赖定义，再安装，最后复制代码

COPY package.json package-lock.json ./
RUN npm ci
COPY . .
```

```docker
## ❌ 差：一次性复制所有文件，代码变更会导致重新安装依赖

COPY . .
RUN npm ci
```

#### 2. 只复制需要的文件

目录结构简单时，可以逐项列出，新增的无关文件就不会进入镜像：

```docker
COPY src/ /app/src/
COPY package.json /app/
```

***

> **🔥 踩坑实录**
>
> 某公司的 Node.js 镜像超过 2GB。排查发现，Dockerfile 使用了 `COPY . .`，项目中却没有 `.dockerignore`，`node_modules/`、`.git/` 和大量测试数据都被复制进镜像。排除这些目录后，镜像缩小到约 200MB。`.dockerignore` 应与 `.gitignore` 一样，在项目初始化时创建。

<a id="s-7-3"></a>

## 7.3 ADD 更高级的复制文件

### 何时使用 ADD？何时用 COPY？

**复制普通文件时使用 COPY。** `ADD` 比 `COPY` 多三项功能，需要用到它们时才选择 `ADD`：

1. 自动解压本地 tar 包
2. 从 URL 下载文件，并可用 `--checksum` 校验
3. 获取远程 Git 仓库的内容

### 7.3.1 基本语法

```docker
ADD [选项] <源路径>... <目标路径>
ADD [选项] ["<源路径>", ... "<目标路径>"]
```

***

### 7.3.2 ADD vs COPY 详细对比

| 特性           | COPY        | ADD                   |
| ------------ | ----------- | --------------------- |
| 复制本地文件       | ✅           | ✅                     |
| 自动解压本地 tar   | ❌           | ✅                     |
| 下载 URL       | ❌           | ✅                     |
| 获取 Git 仓库    | ❌           | ✅                     |
| 从其他构建阶段或镜像复制 | ✅（`--from`） | ❌                     |
| 适用场景         | **普通复制**    | 解压本地 tar、获取公开的远程文件或仓库 |

***

### 7.3.3 自动解压功能

#### 基本用法：自动解压本地 tar

```docker
## 自动解压 tar.gz 到目标目录

ADD app.tar.gz /app/
```

ADD 可以解压未压缩的 tar 包，以及用 gzip、bzip2、xz、zstd 压缩的 tar 包。它根据文件内容判断格式，与扩展名无关；zip 文件不会解压。

#### 实际应用

Alpine 官方镜像用 ADD 解压根文件系统，其 Dockerfile 只有三行：

```docker
FROM scratch
ADD alpine-minirootfs-3.24.4-aarch64.tar.gz /
CMD ["/bin/sh"]
```

#### 解压过程

```
ADD app.tar.gz /app/
        │
        ├─ 根据内容识别 tar 包
        ├─ 自动解压
        └─ 内容放入 /app/

app.tar.gz 包含：        /app/ 目录结果：
├── src/                 ├── src/
│   └── main.py          │   └── main.py
└── config.json          └── config.json
```

***

### 7.3.4 URL 下载功能：谨慎使用

#### 基本用法

```docker
## 从 URL 下载文件

ADD https://example.com/app.zip /app/app.zip
```

下载得到的文件权限为 600，非 root 用户需要读取时应加上 `--chmod`。远程 tar 包默认只下载，不解压。

#### 使用边界

| 场景               | 建议                                      |
| ---------------- | --------------------------------------- |
| 公开、版本固定的远程文件     | 使用 `ADD --checksum=sha256:... URL dest` |
| 需要自定义请求头、重试或复杂处理 | 使用 `RUN` 执行 `curl` 或 `wget`             |
| URL 内容可变且无法校验    | 不建议直接写入 Dockerfile                      |

#### 推荐写法

```docker
## ✅ 公开的 tar 包：校验后直接解压到 /app

ADD --checksum=sha256:<校验值> --unpack=true https://example.com/app-1.2.0.tar.gz /app/
```

`--unpack` 需要 Dockerfile 语法 1.17 或更高版本，Docker Engine 28.3 起内置；旧版本可在首行声明 `# syntax=docker/dockerfile:1`。不要先用 `ADD` 下载 tar 包，再用 `RUN` 解压并删除：tar 包已保存在 `ADD` 那一层，删除不会减小镜像。

```docker
## ✅ 需要重试或自定义处理：下载、校验、解压、清理写在同一条 RUN 中

RUN set -eux; \
    mkdir -p /app; \
    curl -fsSL --retry 3 -o /tmp/app.tar.gz https://example.com/app-1.2.0.tar.gz; \
    echo "<校验值>  /tmp/app.tar.gz" | sha256sum -c -; \
    tar -xzf /tmp/app.tar.gz -C /app; \
    rm /tmp/app.tar.gz
```

不建议写成 `curl … | tar -xz`：下载的内容在校验之前就已解压，`curl` 的失败原因也会被 `tar` 的退出状态掩盖。

需要认证的下载，不要把凭据写在 URL 或请求头参数中。`ADD` 可以使用名为 `HTTP_AUTH_TOKEN_<主机名>` 的[构建密钥](https://docs.docker.com/build/building/secrets/#http-authentication-for-copy-and-add)，`RUN` 则使用 [7.1.5 节](#s-7-1)介绍的 `--mount=type=secret`。

***

### 7.3.5 修改文件所有者

解压后的文件默认保留 tar 包中记录的 UID 和 GID，它们未必对应镜像中的用户。使用 `--chown` 可以在解压时统一设置：

```docker
ADD --chown=node:node app.tar.gz /app/
```

解压时使用 `--chown` 同样需要 Dockerfile 语法 1.17。复制普通文件时，使用 `COPY --chown`，见 [7.2.5 节](#s-7-2)。

***

### 7.3.6 何时使用 ADD

#### ✅ 适合使用 ADD

```docker
## 解压本地 tar 包

ADD dist.tar.gz /app/

## 下载公开文件并校验

ADD --checksum=sha256:<校验值> --chmod=755 https://example.com/tool-1.2.0 /usr/local/bin/tool

## 获取 Git 仓库中指定标签的内容

ADD https://github.com/user/repo.git#v1.0.0 /src/
```

#### ❌ 不适合使用 ADD

```docker
## 复制普通文件

COPY package.json /app/

## 保留 tar 包，不解压

COPY archive.tar.gz /archives/
```

***

### 7.3.7 缓存行为

`ADD` 的源文件内容变化时，该层及其后的各层都要重建。因此不常变化的步骤应放在前面：

```docker
## ❌ app.tar.gz 每次变化，都要重新安装依赖

WORKDIR /app
ADD app.tar.gz ./
RUN npm ci
```

```docker
## ✅ 先复制依赖文件并安装，再添加应用代码

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
ADD app.tar.gz ./
```

***

### 7.3.8 最佳实践

1. 默认使用 `COPY`，只有解压本地 tar 包或获取远程内容时使用 `ADD`。
2. 从 URL 下载时固定版本，并用 `--checksum` 校验。
3. 只需要解压 tar 包中的部分文件，或要自定义解压参数时，用绑定挂载代替 `COPY`，tar 包不会留在镜像中：

```docker
RUN --mount=type=bind,source=app.tar.gz,target=/tmp/app.tar.gz \
    mkdir -p /app && tar -xzf /tmp/app.tar.gz -C /app --strip-components=1
```

***

<a id="s-7-4"></a>

## 7.4 CMD 容器启动命令

### 何时使用 CMD，何时使用 ENTRYPOINT？

* **CMD**：设置默认的命令或参数。`docker run` 中镜像名之后的内容会替换它。
* **ENTRYPOINT**：指定可执行程序或启动脚本。使用 exec 格式时，它接收 `CMD` 或 `docker run` 提供的参数。

按需求选择：

1. 用户经常需要换用其他命令：使用 `CMD`。
2. 程序固定、参数可变：`ENTRYPOINT` 指定程序，`CMD` 提供默认参数。
3. 启动应用前必须先做初始化：用 `ENTRYPOINT` 运行初始化脚本。

更多细节见 [7.5 ENTRYPOINT 指令](#s-7-5)。

### 7.4.1 什么是 CMD

`CMD` 指令用于指定容器启动时默认执行的命令。镜像设置了 `ENTRYPOINT` 时，`CMD` 作为它的默认参数。

> **核心概念**：主进程退出，容器就停止。启动哪个主进程，由 `ENTRYPOINT`、`CMD` 和 `docker run` 的参数共同决定。

***

### 7.4.2 语法格式

CMD 有三种格式：

| 格式           | 语法                            | 推荐程度          |
| ------------ | ----------------------------- | ------------- |
| **exec 格式**  | `CMD ["可执行文件", "参数1", "参数2"]` | ✅**推荐**       |
| **shell 格式** | `CMD 命令 参数1 参数2`              | ⚠️ 简单场景       |
| **参数格式**     | `CMD ["参数1", "参数2"]`          | 配合 ENTRYPOINT |

#### exec 格式：推荐

```docker
CMD ["nginx", "-g", "daemon off;"]
CMD ["python", "app.py"]
CMD ["node", "server.js"]
```

**优点**：指定的程序直接成为容器的 PID 1，能够收到 `docker stop` 发出的 SIGTERM，参数也不经过 shell 解析。

#### shell 格式

```docker
CMD echo "Hello World"
CMD nginx -g "daemon off;"
```

**实际执行**：会被包装为 `/bin/sh -c`

```docker
## 你写的

CMD echo $HOME

## 实际执行的

CMD ["/bin/sh", "-c", "echo $HOME"]
```

**优点**：可以使用变量展开、管道等 shell 特性。

**缺点**：主进程通常是 sh，它不会把信号转发给应用。

***

### 7.4.3 exec 格式 vs shell 格式

| 特性              | exec 格式            | shell 格式      |
| --------------- | ------------------ | ------------- |
| 主进程             | 指定的程序              | 通常是 `/bin/sh` |
| 信号传递            | ✅ 直接送达应用           | ❌ sh 不转发      |
| `$VAR` shell 展开 | ❌ 不自动展开；环境变量仍会传入进程 | ✅ 自动展开        |
| 推荐使用            | ✅ 大多数场景            | 需要 shell 特性时  |

#### 信号传递问题示例

```docker
## ❌ shell 格式：SIGTERM 发给 sh，node 收不到

CMD node server.js
```

```docker
## ✅ exec 格式：SIGTERM 直接发给 node

CMD ["node", "server.js"]
```

使用 shell 格式时，`docker stop` 会等到超时（默认 10 秒）后强制终止容器，应用来不及清理。以上是 Debian、Ubuntu 镜像中的行为；Bash 和 Alpine 的 sh 在只有一条简单命令时会用该命令替换自己，但不应依赖这一点。

exec 格式只保证信号送达。应用作为 PID 1 运行时，如果没有处理 SIGTERM，内核会忽略该信号，`docker stop` 同样会超时。此时应在应用中处理信号，或在启动时加上 `--init`，由 Docker 提供的 init 进程作为 PID 1 转发信号。

***

### 7.4.4 运行时覆盖 CMD

`docker run` 后的命令会覆盖 Dockerfile 中的 CMD：

```bash
## ubuntu 默认 CMD 是 /bin/bash

$ docker run -it ubuntu:24.04        # 进入 bash
$ docker run ubuntu:24.04 cat /etc/os-release  # 覆盖为 cat 命令
```

下图以上面的第二条命令为例。`docker run` 中镜像名之后的内容整体替换 CMD，而不是追加在它后面：

![docker run 指定的 cat /etc/os-release 整体替换镜像的 CMD /bin/bash，成为容器的主进程](../assets/images/cmd-override.svg)

***

### 7.4.5 经典错误：容器立即退出

#### 错误示例

```docker
## ❌ 容器启动后立即退出

CMD service nginx start
```

#### 原因分析

```
1. CMD service nginx start
   ↓ 被转换为
2. CMD ["/bin/sh", "-c", "service nginx start"]
   ↓
3. sh 启动，执行 service 命令
   ↓
4. service 命令将 nginx 放到后台
   ↓
5. service 命令结束，sh 退出
   ↓
6. 容器主进程（sh）退出 → 容器停止
```

#### 正确做法

```docker
## ✅ 让 nginx 在前台运行

CMD ["nginx", "-g", "daemon off;"]
```

***

### 7.4.6 CMD vs ENTRYPOINT

`docker run` 的参数会 **替换** `CMD`，但会 **追加** 到 exec 格式的 `ENTRYPOINT` 之后。各种组合的实际效果见 [7.5.3 节](#s-7-5)。

***

### 7.4.7 最佳实践

#### 1. 优先使用 exec 格式

```docker
## ✅ 推荐

CMD ["python", "app.py"]

## ⚠️ 需要展开变量时，用 exec 让应用替换 sh，成为 PID 1

CMD ["sh", "-c", "exec python app.py --port $PORT"]
```

#### 2. 确保应用在前台运行

```docker
## ✅ 前台运行

CMD ["nginx", "-g", "daemon off;"]
CMD ["apache2ctl", "-D", "FOREGROUND"]
CMD ["java", "-jar", "app.jar"]

## ❌ 不要使用后台服务命令

CMD service nginx start
CMD systemctl start nginx
```

#### 3. 使用双引号

```docker
## ✅ 正确：双引号

CMD ["node", "server.js"]

## ❌ 错误：单引号不是合法的 JSON

CMD ['node', 'server.js']
```

单引号写法不会在构建时报错，而是退回 shell 格式，到启动容器时才因找不到命令 `[node,` 而失败。

#### 4. 配合 ENTRYPOINT 使用

```docker
## 用于可配置参数的场景

ENTRYPOINT ["python", "app.py"]
CMD ["--port", "8080"]
```

```bash
## 运行时可以覆盖端口

$ docker run myapp --port 9000
```

***

### 7.4.8 常见问题

#### Q：CMD 可以写多个吗？

可以，但只有最后一个生效，因此应只写一个。需要启动多个程序时，应拆成多个容器。

#### Q：为什么我的容器不响应 Ctrl+C？

常见原因有两个：

* 没有使用 `-it`，且 `CMD` 为 shell 格式：Ctrl+C 产生的 SIGINT 只发给 PID 1，也就是 sh，应用收不到。应改用 exec 格式。
* 应用作为 PID 1 运行，但没有处理 SIGINT：应在应用中处理该信号，或启动容器时加上 `--init`。

***

<a id="s-7-5"></a>

## 7.5 ENTRYPOINT 入口点

### 何时使用 ENTRYPOINT：从“容器”到“命令”

希望把镜像当作一个命令来运行时，使用 `ENTRYPOINT`。典型场景有：

1. **命令行工具**：让镜像像 `curl` 或 `wget` 一样使用

   ```dockerfile
   ENTRYPOINT ["curl"]
   # docker run myimage http://example.com → curl http://example.com
   ```
2. **应用启动脚本**：初始化脚本需要接收命令行参数

   ```dockerfile
   ENTRYPOINT ["/app/entrypoint.sh"]
   # docker run myimage --debug → /app/entrypoint.sh --debug
   ```
3. **与 CMD 结合**：ENTRYPOINT 定义入口，CMD 定义默认参数

   ```dockerfile
   ENTRYPOINT ["python", "app.py"]
   CMD ["--port", "8000"]
   # docker run myimage → python app.py --port 8000
   # docker run myimage --port 9000 → python app.py --port 9000
   ```

没有这类需求时，通常使用 `CMD` 就足够了。

### 7.5.1 什么是 ENTRYPOINT

`ENTRYPOINT` 指定容器启动时运行的入口程序。使用 exec 格式时，`docker run` 中镜像名之后的参数不会替换它，而是 **传给它**。要更换入口程序，需要使用 `--entrypoint`。

***

### 7.5.2 语法格式

| 格式           | 语法                            | 推荐程度    |
| ------------ | ----------------------------- | ------- |
| **exec 格式**  | `ENTRYPOINT ["可执行文件", "参数1"]` | ✅**推荐** |
| **shell 格式** | `ENTRYPOINT 命令 参数`            | ⚠️ 不推荐  |

```docker
## exec 格式（推荐）

ENTRYPOINT ["nginx", "-g", "daemon off;"]

## shell 格式（不推荐）

ENTRYPOINT nginx -g "daemon off;"
```

***

### 7.5.3 ENTRYPOINT vs CMD

#### 核心区别

| 特性                | ENTRYPOINT     | CMD       |
| ----------------- | -------------- | --------- |
| **定位**            | 固定的入口程序        | 默认命令或默认参数 |
| **docker run 参数** | 追加为参数          | 完全覆盖      |
| **覆盖方式**          | `--entrypoint` | 直接指定命令    |
| **适用场景**          | 把镜像当命令用        | 提供默认行为    |

#### 行为对比

```docker
## 只用 CMD

CMD ["curl", "-s", "http://example.com"]
```

```bash
$ docker run myimage              # curl -s http://example.com
$ docker run myimage -v           # 执行 -v（错误！）
$ docker run myimage curl -v ...  # curl -v ...（完全替换）
```

```docker
## 只用 ENTRYPOINT

ENTRYPOINT ["curl", "-s"]
```

```bash
$ docker run myimage                      # curl -s（缺参数）
$ docker run myimage http://example.com   # curl -s http://example.com ✓
```

```docker
## ENTRYPOINT + CMD 组合（推荐）

ENTRYPOINT ["curl", "-s"]
CMD ["http://example.com"]
```

```bash
$ docker run myimage                      # curl -s http://example.com（默认）
$ docker run myimage http://other.com     # curl -s http://other.com ✓
$ docker run myimage -v http://other.com  # curl -s -v http://other.com ✓
```

***

### 7.5.4 场景一：让镜像像命令一样使用

#### 需求

创建一个查询公网 IP 的 “命令” 镜像，命名为 `myip`。

#### 使用 CMD 的问题

```docker
FROM ubuntu:24.04
RUN apt-get update && apt-get install -y curl && rm -rf /var/lib/apt/lists/*
CMD ["curl", "-s", "http://myip.ipip.net"]
```

```bash
$ docker run myip           # ✓ 正常工作
当前 IP：203.0.113.10

$ docker run myip -i        # ✗ 错误：-i 替换了整个 CMD，被当作可执行文件
... exec: "-i": executable file not found in $PATH ...
```

#### 使用 ENTRYPOINT 解决

```docker
FROM ubuntu:24.04
RUN apt-get update && apt-get install -y curl && rm -rf /var/lib/apt/lists/*
ENTRYPOINT ["curl", "-s", "http://myip.ipip.net"]
```

```bash
$ docker run myip           # ✓ 正常工作
当前 IP：203.0.113.10

$ docker run myip -i        # ✓ -i 传给 curl，输出响应头
HTTP/1.1 200 OK
...
当前 IP：203.0.113.10
```

#### 交互图示

ENTRYPOINT 保持不变，`docker run` 中镜像名之后的参数追加在它的末尾：

![docker run myip -i 中的 -i 追加到 ENTRYPOINT curl -s http://myip.ipip.net 之后，合成容器的主进程命令](../assets/images/entrypoint-args.svg)

***

### 7.5.5 场景二：启动前的准备工作

#### 需求

在启动主服务前执行初始化脚本（如数据库迁移、权限设置）。下面以 Redis 为例，先修正数据目录的所有者，再切换到 `redis` 用户运行服务。Redis 官方镜像已内置类似的脚本，这里自行编写以说明做法。

#### 实现方式

```docker
FROM redis:8-alpine
COPY --chmod=755 docker-entrypoint.sh /usr/local/bin/
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["redis-server"]
```

设置 `ENTRYPOINT` 会清空从基础镜像继承的 `CMD`，因此需要重新写出 `CMD`。

**docker-entrypoint.sh**：

```bash
#!/bin/sh
set -e

## 准备工作

echo "Initializing..."

## 如果第一个参数是 redis-server，以 redis 用户运行

if [ "$1" = 'redis-server' ]; then
    chown -R redis:redis /data
    exec setpriv --reuid=redis --regid=redis --clear-groups "$@"
fi

## 其他命令直接执行

exec "$@"
```

#### 工作流程

传给脚本的第一个参数决定后续步骤，两条路径都以 `exec` 结束：

![入口脚本初始化后检查第一个参数：是 redis-server 时修正属主并以 redis 用户执行，否则以 root 直接执行传入的命令](../assets/images/entrypoint-script.svg)

#### 关键点

1. **`exec "$@"`**：用传入的命令替换当前 Shell，使应用成为 PID 1，直接接收信号。
2. **条件判断**：根据传入的命令执行不同逻辑。
3. **用户切换**：使用 `setpriv` 或 `gosu`，不要用 `su`，原因见 [7.11.5 节](#s-7-11)。

***

### 7.5.6 场景三：带参数的应用

```docker
FROM python:3.14-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .

ENTRYPOINT ["python", "app.py"]
CMD ["--host", "0.0.0.0", "--port", "8080"]
```

```bash
## 使用默认参数

$ docker run myapp

## 执行: python app.py --host 0.0.0.0 --port 8080

## 覆盖参数

$ docker run myapp --host 0.0.0.0 --port 9000

## 执行: python app.py --host 0.0.0.0 --port 9000

## 完全不同的参数

$ docker run myapp --help

## 执行: python app.py --help
```

***

### 7.5.7 覆盖 ENTRYPOINT

使用 `--entrypoint` 参数覆盖：

```bash
## 正常运行

$ docker run myimage

## 覆盖 ENTRYPOINT 进入 shell 调试

$ docker run -it --entrypoint /bin/sh myimage

## 覆盖 ENTRYPOINT 并传入参数

$ docker run --entrypoint /bin/cat myimage /etc/os-release
```

***

### 7.5.8 ENTRYPOINT 与 CMD 组合表

| ENTRYPOINT      | CMD             | 最终执行命令                            |
| --------------- | --------------- | --------------------------------- |
| 无               | 无               | 无（创建容器时报错 `no command specified`） |
| 无               | `["cmd", "p1"]` | `cmd p1`                          |
| `["ep", "p1"]`  | 无               | `ep p1`                           |
| `["ep", "p1"]`  | `["cmd", "p2"]` | `ep p1 cmd p2`                    |
| `ep p1` (shell) | `["cmd", "p2"]` | `/bin/sh -c "ep p1"`（CMD 被忽略）     |

> ⚠️ **注意**：shell 格式的 ENTRYPOINT 会忽略 CMD！

***

### 7.5.9 最佳实践

#### 1. 使用 exec 格式

```docker
## ✅ 推荐

ENTRYPOINT ["python", "app.py"]

## ❌ 避免 shell 格式

ENTRYPOINT python app.py
```

#### 2. 提供有意义的默认参数

```docker
ENTRYPOINT ["nginx"]
CMD ["-g", "daemon off;"]
```

#### 3. 正确处理信号

脚本用 `exec` 启动应用后，信号直接发给应用。应用作为 PID 1 运行时，仍须处理停止信号。如果脚本要在应用退出后清理临时文件，就要保留脚本进程，由它向应用转发信号。

```bash
#!/bin/bash
trap 'kill -TERM "$PID"' TERM INT

## 启动应用

app "$@" &
PID=$!

## 第一次 wait 会被信号打断，第二次才等到应用真正退出

wait "$PID"
trap - TERM INT
wait "$PID"
status=$?

## 清理工作...

exit "$status"
```

***

<a id="s-7-6"></a>

## 7.6 ENV 设置环境变量

### 7.6.1 基本语法

```docker
## 格式一：单个变量

ENV <key>=<value>

## 格式二：多个变量

ENV <key1>=<value1> <key2>=<value2> ...
```

> ⚠️ 用空格分隔的旧写法 `ENV <key> <value>`（`ARG` 同理）虽然仍能构建，但已被官方弃用。BuildKit 的 [LegacyKeyValueFormat](https://docs.docker.com/reference/build-checks/legacy-key-value-format/) 构建检查会报 `"ENV key=value" should be used instead of legacy "ENV key value" format`，`docker buildx build --check`（见 [10.2](10-DockerBuildx.md#s-10-2)）会直接把它标出来。一律用等号。

***

### 7.6.2 基本用法

#### 设置单个变量

```docker
ENV APP_ENV=production
```

#### 设置多个变量

```docker
ENV APP_ENV=production \
    APP_PORT=8080 \
    APP_NAME="My Application"
```

> 💡 包含空格的值用双引号括起来。

***

### 7.6.3 环境变量的作用

#### 1. 后续指令中使用

```docker
ENV APP_HOME=/app

## 在 RUN 中使用

RUN mkdir -p $APP_HOME/logs

## 在 WORKDIR 中使用

WORKDIR $APP_HOME

## 在 COPY 中使用

COPY . $APP_HOME
```

#### 2. 容器运行时使用

```docker
ENV DATABASE_URL=postgres://localhost/mydb
```

应用代码中可以读取：

```python
import os
db_url = os.environ.get('DATABASE_URL')
```

```javascript
const dbUrl = process.env.DATABASE_URL;
```

***

### 7.6.4 支持环境变量的指令

变量的引用格式为 `$变量名` 或 `${变量名}`，由谁展开取决于指令。

**由构建器展开**，写入镜像的是展开后的结果：

| 指令           | 示例                             |
| ------------ | ------------------------------ |
| `COPY`       | `COPY . $APP_HOME`             |
| `ADD`        | `ADD app.tar.gz $APP_HOME`     |
| `WORKDIR`    | `WORKDIR $APP_HOME`            |
| `EXPOSE`     | `EXPOSE $PORT`                 |
| `VOLUME`     | `VOLUME $DATA_DIR`             |
| `USER`       | `USER $USERNAME`               |
| `LABEL`      | `LABEL version=$VERSION`       |
| `ENV`        | `ENV PATH=$APP_HOME/bin:$PATH` |
| `STOPSIGNAL` | `STOPSIGNAL $STOP_SIGNAL`      |
| `FROM`       | `FROM node:$NODE_TAG`          |

> **注意**：`FROM` 只能引用在第一条 `FROM` 之前用 `ARG` 声明的变量，以及 `BUILDPLATFORM` 等预定义的平台参数（见 [10.3 节](10-DockerBuildx.md#s-10-3)），**无法**使用 `ENV` 定义的环境变量，因为 `ENV` 进入构建阶段后才生效。

**由 Shell 展开**：`RUN`、`CMD`、`ENTRYPOINT`。shell 格式可以直接使用变量，exec 格式需要显式调用 Shell，如 `CMD ["sh", "-c", "echo $HOME"]`。`RUN` 在构建时展开；`CMD` 和 `ENTRYPOINT` 在容器启动时展开，因此会用到 `docker run -e` 传入的值。

***

### 7.6.5 运行时覆盖

使用 `-e` 或 `--env` 覆盖 Dockerfile 中定义的环境变量：

```bash
## 覆盖单个变量

$ docker run -e APP_ENV=development myimage

## 覆盖多个变量

$ docker run -e APP_ENV=development -e DEBUG=true myimage

## 从环境变量文件读取

$ docker run --env-file .env myimage
```

#### .env 文件格式

```bash
## .env

APP_ENV=development
DEBUG=true
DATABASE_URL=postgres://localhost/mydb
```

`docker run --env-file` 不处理引号，`A="x"` 的值会包含两个引号字符，这一点与 Compose 的 `.env` 文件不同。

***

### 7.6.6 ENV vs ARG

`ENV` 写入镜像，在构建时和运行时都有效，用于应用配置；`ARG` 只在构建时有效，用于版本号等构建参数。完整的比较，以及如何把 `ARG` 的值传给 `ENV`，见 [7.7 节](#s-7-7)。

***

### 7.6.7 最佳实践

#### 1. 只在构建时用到的值使用 ARG

软件的下载版本、编译选项等只影响构建，应使用 `ARG`。写成 `ENV` 会留在镜像中，容器内的程序也会读到它。

#### 2. 不要存储敏感信息

```docker
## ❌ 错误：密码写入镜像

ENV DB_PASSWORD=secret123
```

运行时传入密码的方式，安全性也不同：

* `docker run -e DB_PASSWORD=...`：密码会留在 Shell 历史和进程参数中，同一主机的其他用户可能通过 `ps` 看到，也会出现在 `docker inspect` 的输出里。
* `docker run --env-file ./db.env`：密码不经过命令行，但 `docker inspect` 仍能看到。
* **推荐**：以文件形式挂载，应用从文件读取。官方数据库镜像支持 `MYSQL_ROOT_PASSWORD_FILE` 这类变量，Compose 的 `secrets` 用法见 [11.8 节](11-DockerCompose.md#s-11-8)。

#### 3. 为应用提供合理默认值

```docker
ENV APP_ENV=production \
    APP_PORT=8080 \
    LOG_LEVEL=info
```

#### 4. 使用有意义的变量名

```docker
## ✅ 好：清晰的命名

ENV REDIS_HOST=localhost \
    REDIS_PORT=6379

## ❌ 差：模糊的命名

ENV HOST=localhost \
    PORT=6379
```

***

### 7.6.8 常见问题

#### Q：环境变量在 CMD 中不展开

exec 格式不经过 Shell，命令参数里的 `$PORT` 会原样传给进程。环境变量仍在进程环境中，应用也可以自行读取。

```docker
## ❌ 不会展开 $PORT

CMD ["python", "app.py", "--port", "$PORT"]

## ✅ 显式调用 sh，并用 exec 使应用成为 PID 1

CMD ["sh", "-c", "exec python app.py --port $PORT"]
```

#### Q：如何查看容器的环境变量

```bash
$ docker inspect mycontainer --format '{{json .Config.Env}}'
$ docker exec mycontainer env
```

#### Q：多行 ENV 还是多个 ENV

两种写法都可以。`ENV` 只修改元数据，不增加文件系统层，区别仅在于多条 `ENV` 会多出几条构建历史记录。相关的变量写在一起更便于阅读。需要引用另一个变量时，应分成两条，因为同一条 `ENV` 中的引用取的是该指令执行之前的值。

***

<a id="s-7-7"></a>

## 7.7 ARG 构建参数

### 7.7.1 基本语法

```docker
ARG <参数名>[=<默认值>]
```

`ARG` 指令定义构建时的变量，可以在 `docker build` 时通过 `--build-arg` 传入。

***

### 7.7.2 ARG vs ENV

| 特性       | ARG                        | ENV                 |
| -------- | -------------------------- | ------------------- |
| **生效时间** | 仅构建时                       | 构建时 + 运行时           |
| **持久性**  | 构建后消失                      | 写入镜像                |
| **覆盖方式** | `docker build --build-arg` | `docker run -e`     |
| **适用场景** | 构建参数（版本号等）                 | 应用配置                |
| **可见性**  | `docker history` 可见        | `docker inspect` 可见 |

两者的有效范围如下图所示：

![ARG VERSION 只在构建镜像时有效；ENV APP\_ENV 写入镜像，在构建和运行容器时都有效](../assets/images/arg-env-scope.svg)

> ⚠️ **安全提示**：不要用 ARG 传递密码等敏感信息，`docker history` 可以看到构建时传入的值。

***

### 7.7.3 基本用法

#### 定义和使用

```docker
## 定义有默认值的 ARG

ARG NODE_TAG=24-alpine

## 使用 ARG

FROM node:${NODE_TAG}
```

#### 构建时覆盖

```bash
## 使用默认值

$ docker build -t myapp .

## 覆盖默认值

$ docker build --build-arg NODE_TAG=22-alpine -t myapp .
```

***

### 7.7.4 ARG 的作用域

#### FROM 之前的 ARG

```docker
## FROM 之前的 ARG 只能用于 FROM 指令

ARG REGISTRY=docker.io
ARG NODE_TAG=24-alpine

FROM ${REGISTRY}/library/node:${NODE_TAG}

## ❌ 这里无法使用上面的 ARG，输出为空

RUN echo $NODE_TAG
```

#### FROM 之后重新声明

```docker
ARG NODE_TAG=24-alpine

FROM node:${NODE_TAG}

## 再次声明后，取得 FROM 之前定义的值

ARG NODE_TAG
RUN echo "Base image: node:$NODE_TAG"
```

> ⚠️ 不要使用与基础镜像环境变量相同的名称。例如 `node` 镜像自带环境变量 `NODE_VERSION`，忘记重新声明同名的 `ARG` 时，`RUN` 会读到镜像中的值，而且不会报错。

#### 多阶段构建中的 ARG

```docker
ARG APP_VERSION=1.0.0

FROM node:24-alpine AS builder

## 每个阶段都需要重新声明

ARG APP_VERSION
RUN echo "Building $APP_VERSION"

FROM node:24-alpine
ARG APP_VERSION
RUN echo "Packaging $APP_VERSION"
```

***

### 7.7.5 常见使用场景

#### 1. 控制基础镜像版本

```docker
ARG ALPINE_VERSION=3.24
FROM alpine:${ALPINE_VERSION}
```

```bash
$ docker build --build-arg ALPINE_VERSION=3.23 .
```

#### 2. 设置软件版本

```docker
ARG NGINX_VERSION=1.30.9
ARG NGINX_SHA256=<校验值>

RUN set -eux; \
    curl -fsSLO https://nginx.org/download/nginx-${NGINX_VERSION}.tar.gz; \
    echo "${NGINX_SHA256}  nginx-${NGINX_VERSION}.tar.gz" | sha256sum -c -; \
    tar -xzf nginx-${NGINX_VERSION}.tar.gz; \
    rm nginx-${NGINX_VERSION}.tar.gz
```

源码包的文件名包含完整版本号，不能像镜像标签那样只写 `1.30`。

#### 3. 配置构建环境

```docker
ARG ENABLE_DEBUG=false

RUN if [ "$ENABLE_DEBUG" = "true" ]; then \
        npm ci --include=dev; \
    else \
        npm ci --omit=dev; \
    fi
```

#### 4. 配置私有仓库

不要用 `ARG` 或 `ENV` 传递仓库 token，它们会进入镜像历史记录或元数据，Docker 的 [SecretsUsedInArgOrEnv](https://docs.docker.com/reference/build-checks/secrets-used-in-arg-or-env/) 构建检查也会对此发出警告。应使用 BuildKit 的密钥挂载，把含有 token 的 `.npmrc` 只提供给需要它的 `RUN`：

```docker
RUN --mount=type=secret,id=npmrc,target=/root/.npmrc \
    npm ci
```

```bash
## 构建时传入配置文件

$ docker build --secret id=npmrc,src=$HOME/.npmrc .
```

***

### 7.7.6 将 ARG 传递给 ENV

如果需要在运行时使用 ARG 的值：

```docker
ARG VERSION=1.0.0

## 将 ARG 传递给 ENV

ENV APP_VERSION=$VERSION

## 运行时可用

CMD echo "App version: $APP_VERSION"
```

***

### 7.7.7 预定义 ARG

Docker 提供了一些预定义的 ARG，无需声明即可使用：

| ARG           | 说明       |
| ------------- | -------- |
| `HTTP_PROXY`  | HTTP 代理  |
| `HTTPS_PROXY` | HTTPS 代理 |
| `FTP_PROXY`   | FTP 代理   |
| `ALL_PROXY`   | 所有协议的代理  |
| `NO_PROXY`    | 不使用代理的地址 |

它们的小写形式同样有效，默认不会出现在 `docker history` 中。

```bash
## 构建时使用代理

$ docker build --build-arg HTTP_PROXY=http://proxy.example.com:8080 .
```

BuildKit 还提供 `TARGETPLATFORM`、`TARGETARCH` 等平台参数，在构建阶段内使用时仍需先用 `ARG` 声明，见 [10.3 节](10-DockerBuildx.md#s-10-3)。

***

### 7.7.8 最佳实践

#### 1. 为 ARG 提供合理默认值

```docker
## ✅ 好：有默认值

ARG NODE_TAG=24-alpine
```

```docker
## ⚠️ 需要每次传入

ARG NODE_TAG
```

#### 2. 不要用 ARG 存储敏感信息

```docker
## ❌ 错误：密码会写入镜像文件，并记录在镜像历史中

ARG DB_PASSWORD
RUN echo "password=$DB_PASSWORD" > /app/.env
```

构建时需要的密钥使用 `RUN --mount=type=secret`，运行时需要的密钥在启动容器时传入，见 [7.6.7 节](#s-7-6)。

#### 3. 使用 ARG 提高构建灵活性

```docker
ARG BASE_IMAGE=python:3.14-slim
FROM ${BASE_IMAGE}
```

```bash
## 换用其他基础镜像构建

$ docker build --build-arg BASE_IMAGE=python:3.13-slim .
```

***

<a id="s-7-8"></a>

## 7.8 VOLUME 定义匿名卷

### 7.8.1 基本语法

```docker
VOLUME ["/路径1", "/路径2"]
VOLUME /路径
```

`VOLUME` 声明容器内的某个路径用于挂载数据卷。启动容器时如果没有为该路径指定挂载，Docker 会自动创建一个匿名卷。

***

### 7.8.2 为什么使用 VOLUME

> **核心原则**：需要持久保存的数据应写入卷，不要留在容器的可写层中。

下图比较启动容器时没有指定挂载的两种情况：

![没有声明 VOLUME 时，数据写入可写层，随容器删除；声明 VOLUME 时，数据写入自动创建的匿名卷，删除容器后仍然保留，使用 --rm 时除外](../assets/images/volume-vs-layer.svg)

***

### 7.8.3 基本用法

#### 定义单个卷

```docker
## MySQL 官方镜像的 Dockerfile 中即有这一行

VOLUME /var/lib/mysql
```

#### 定义多个卷

```docker
VOLUME ["/data", "/logs", "/config"]
```

***

### 7.8.4 VOLUME 的行为

各示例使用独立的测试容器。MySQL 首次初始化时会随机生成 root 密码并写入容器日志，注意保护日志。复用数据卷前先停止上一个容器。

#### 1. 自动创建匿名卷

如果运行时未指定挂载，Docker 会自动创建匿名卷：

```bash
$ docker run -d -e MYSQL_RANDOM_ROOT_PASSWORD=yes mysql:8.4
$ docker volume ls
DRIVER    VOLUME NAME
local     a1b2c3d4e5f6...  # 自动创建的匿名卷
```

#### 2. 可被命名卷覆盖

```bash
## 使用命名卷替代匿名卷

$ docker run -d -e MYSQL_RANDOM_ROOT_PASSWORD=yes -v mysql_data:/var/lib/mysql mysql:8.4
```

#### 3. 可被 Bind Mount 覆盖

```bash
## 使用宿主机目录替代

$ docker run -d -e MYSQL_RANDOM_ROOT_PASSWORD=yes -v /my/data:/var/lib/mysql mysql:8.4
```

***

### 7.8.5 VOLUME 在构建时的特殊行为

> ⚠️ **重要**：应先向目录写入初始文件，再声明 `VOLUME`。写在 `VOLUME` 之后的修改，BuildKit 会保留，已弃用的旧版构建器会丢弃。

```docker
FROM ubuntu:24.04
VOLUME /data

## ⚠️ 旧版构建器写入的是构建时的临时卷，这个文件不会进入镜像

RUN mkdir -p /data && echo "hello" > /data/test.txt
```

#### 正确做法

```docker
FROM ubuntu:24.04

## ✅ 先写入文件

RUN mkdir -p /data && echo "hello" > /data/test.txt

## 再声明 VOLUME

VOLUME /data
```

#### 初始文件何时可见

启动容器时，镜像中该目录的内容是否可见，取决于挂载的类型：

| 挂载             | 镜像中的内容            |
| -------------- | ----------------- |
| 新建的匿名卷或命名卷（空卷） | 首次挂载时复制到卷中，可见     |
| 已有数据的卷         | 被遮住，更新镜像后也不会同步到卷中 |
| 绑定挂载           | 被遮住，即使宿主机目录为空     |

***

### 7.8.6 常见使用场景

#### 数据库持久化

PostgreSQL 官方镜像从 18 版起把卷声明在上一级目录，挂载时要使用对应的路径：

| 镜像版本              | 声明的卷                       |
| ----------------- | -------------------------- |
| `postgres:18` 及以后 | `/var/lib/postgresql`      |
| `postgres:17` 及以前 | `/var/lib/postgresql/data` |

#### 上传文件目录

```docker
FROM python:3.14-slim
RUN mkdir -p /app/uploads
VOLUME /app/uploads
```

日志通常不需要声明卷。容器中的应用应把日志写到标准输出和标准错误，由 Docker 收集。

***

### 7.8.7 查看 VOLUME 定义

```bash
## 查看镜像定义的 VOLUME

$ docker inspect mysql:8.4 --format '{{json .Config.Volumes}}' | jq
{
  "/var/lib/mysql": {}
}

## 查看容器挂载的卷

$ docker inspect mycontainer --format '{{json .Mounts}}' | jq
```

***

### 7.8.8 VOLUME vs docker run -v

| 特性       | Dockerfile VOLUME | docker run -v |
| -------- | ----------------- | ------------- |
| **定义时机** | 镜像构建时             | 容器运行时         |
| **默认行为** | 创建匿名卷             | 可指定命名卷或路径     |
| **灵活性**  | 低（固定路径）           | 高（可任意指定）      |
| **适用场景** | 定义必须持久化的路径        | 灵活的数据管理       |

***

### 7.8.9 在 Compose 中

在 Compose 中配置如下：

```yaml
services:
  db:
    image: postgres:18-alpine
    environment:
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD}
    volumes:
      # 命名卷（推荐）

      - postgres_data:/var/lib/postgresql

      # 绑定挂载

      - ./init.sql:/docker-entrypoint-initdb.d/init.sql:ro

volumes:
  postgres_data:  # 声明命名卷
```

***

### 7.8.10 安全注意事项

#### 匿名卷可能导致数据丢失

```bash
## 使用 --rm 运行的容器，停止后匿名卷会一起删除

$ docker run -d -e MYSQL_RANDOM_ROOT_PASSWORD=yes --rm mysql:8.4
```

即使不加 `--rm`，重新创建容器时也会得到一个新的匿名卷，旧数据留在原来的卷中，不会自动带过来。

**解决**：始终使用命名卷

```bash
$ docker run -d -e MYSQL_RANDOM_ROOT_PASSWORD=yes -v mysql_data:/var/lib/mysql mysql:8.4
```

***

### 7.8.11 最佳实践

1. 在 Dockerfile 中只为必须持久化的路径声明 `VOLUME`，并用注释说明用途。
2. 先写入初始文件，再声明 `VOLUME`。
3. 运行时用命名卷挂载这些路径，不依赖自动创建的匿名卷。

***

<a id="s-7-9"></a>

## 7.9 EXPOSE 暴露端口

### 7.9.1 基本语法

```docker
EXPOSE <端口> [<端口>/<协议>...]
```

`EXPOSE` 声明容器运行时提供服务的端口。这是一个 **文档性质的声明**，告诉使用者容器会监听哪些端口。

***

### 7.9.2 基本用法

```docker
## 声明单个端口

EXPOSE 80

## 声明多个端口

EXPOSE 80 443

## 声明 TCP 和 UDP 端口

EXPOSE 80/tcp
EXPOSE 53/udp
```

***

### 7.9.3 EXPOSE 的作用

#### 1. 文档说明

告诉镜像使用者，容器将在哪些端口提供服务：

```docker
## 使用者一看就知道这是 web 应用

EXPOSE 80 443
```

```bash
## 查看镜像暴露的端口

$ docker inspect nginx:1.30-alpine --format '{{.Config.ExposedPorts}}'
map[80/tcp:{}]
```

#### 2. 配合 -P 使用

使用 `docker run -P` 时，Docker 会把 `EXPOSE` 声明的端口映射到宿主机的随机端口：

```bash
$ docker run -d -P --name web nginx:1.30-alpine
$ docker port web
80/tcp -> 0.0.0.0:32768
80/tcp -> [::]:32768
```

***

### 7.9.4 EXPOSE vs -p

| 特性        | EXPOSE     | -p            |
| --------- | ---------- | ------------- |
| **位置**    | Dockerfile | docker run 命令 |
| **作用**    | 声明/文档      | 实际端口映射        |
| **是否必需**  | 否          | 是（外部访问时）      |
| **映射发生时** | 不发生        | 运行时发生         |

以声明了 `EXPOSE 80` 的镜像为例，只有加上 `-P` 或 `-p`，外部客户端才能访问容器：

![只有 EXPOSE 时没有宿主机端口映射，外部无法访问；-P 映射到随机端口 32768；-p 8080:80 映射到 8080 端口](../assets/images/expose-vs-publish.svg)

#### 没有 EXPOSE 也能 -p

`python` 镜像没有声明任何端口，仍然可以映射：

```bash
$ docker run -p 8080:8000 python:3.14-slim python -m http.server 8000
```

***

### 7.9.5 常见误解

#### 误解：EXPOSE 会打开端口

```docker
## ❌ 错误理解：这不会让容器可从外部访问

EXPOSE 80
```

EXPOSE 不会：

* 自动进行端口映射
* 让服务可从外部访问
* 在容器启动时开启端口监听

EXPOSE 只是元数据声明。容器是否实际监听该端口，取决于容器内的应用。

***

### 7.9.6 最佳实践

#### 1. 总是声明应用使用的端口

子镜像会继承基础镜像声明的端口，例如基于 `nginx`、`postgres`、`redis` 官方镜像构建时，不必重复声明 80、5432 和 6379。自己的应用则应写明：

```docker
FROM node:24-alpine
WORKDIR /app
COPY . .
EXPOSE 3000
CMD ["node", "server.js"]
```

#### 2. 使用明确的协议

```docker
## 默认是 TCP

EXPOSE 80

## 明确指定 UDP

EXPOSE 53/udp

## 同时支持 TCP 和 UDP

EXPOSE 53/tcp 53/udp
```

#### 3. 与应用实际端口保持一致

```docker
## ✅ 好：EXPOSE 与应用端口一致

ENV PORT=3000
EXPOSE 3000
CMD ["node", "server.js"]
```

```docker
## ❌ 差：应用实际监听 3000，声明会误导使用者

EXPOSE 80
CMD ["node", "server.js"]
```

***

### 7.9.7 使用环境变量

```docker
ENV PORT=8080
EXPOSE $PORT
```

`EXPOSE` 在构建时展开。启动容器时用 `-e PORT=9000` 修改变量，只会影响应用，不会改变已声明的端口。

***

### 7.9.8 在 Compose 中

在 Compose 中配置如下：

```yaml
services:
  web:
    build: .
    ports:
      - "8080:80"    # 映射端口（类似 -p）
    expose:
      - "80"         # 仅声明（类似 EXPOSE）
```

`expose` 在 Compose 中仅用于容器间通信的文档说明，不进行端口映射。

***

<a id="s-7-10"></a>

## 7.10 WORKDIR 指定工作目录

### 7.10.1 基本语法

```docker
WORKDIR <工作目录路径>
```

`WORKDIR` 指定后续指令的工作目录。如果目录不存在，Docker 会自动创建。

***

### 7.10.2 基本用法

```docker
WORKDIR /app

## 创建 /app/world.txt

RUN echo "hello" > world.txt

## 复制到 /app/

COPY . .
```

***

### 7.10.3 为什么需要 WORKDIR

#### 常见错误

```docker
## ❌ 错误：cd 在下一个 RUN 中无效

RUN cd /app
RUN echo "hello" > world.txt    # 文件在根目录！
```

#### 原因分析

下图列出两条 `RUN` 各自启动的 Shell 进程和提交的镜像层：

![第一条 RUN 的 Shell 切换到 /app 后结束，镜像层没有文件变化；第二条 RUN 启动新的 Shell，工作目录仍为 /，文件写到 /world.txt](../assets/images/run-cd-workdir.svg)

每条 `RUN` 都启动新的进程，镜像层只保存文件系统的变化，**前一条 `RUN` 的进程状态（包括工作目录）不会保留**。

#### 正确做法

```docker
## ✅ 正确：使用 WORKDIR

WORKDIR /app
RUN echo "hello" > world.txt    # 创建 /app/world.txt
```

***

### 7.10.4 相对路径

WORKDIR 支持相对路径，基于上一个 WORKDIR：

```docker
WORKDIR /a
WORKDIR b
WORKDIR c

RUN pwd    # 输出 /a/b/c
```

***

### 7.10.5 使用环境变量

```docker
ENV APP_HOME=/app
WORKDIR $APP_HOME

RUN pwd    # 输出 /app
```

***

### 7.10.6 多阶段构建中的 WORKDIR

```docker
## 构建阶段

FROM node:24-alpine AS builder
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

## 生产阶段

FROM nginx:1.30-alpine
WORKDIR /usr/share/nginx/html
COPY --from=builder /build/dist .
```

每个阶段的工作目录相互独立，新阶段从其基础镜像的设置开始。

***

### 7.10.7 最佳实践

#### 1. 尽早设置 WORKDIR

```docker
FROM node:24-alpine
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci
COPY . .
CMD ["node", "server.js"]
```

#### 2. 使用绝对路径

```docker
## ✅ 推荐：绝对路径，意图明确

WORKDIR /app

## ⚠️ 避免：相对路径可能造成混淆

WORKDIR app
```

#### 3. 适时重置 WORKDIR

```docker
WORKDIR /app

## ... 应用相关操作 ...

WORKDIR /data

## ... 数据相关操作 ...
```

最后一条 `WORKDIR` 也是容器启动时的工作目录。

***

### 7.10.8 与其他指令的关系

| 指令           | WORKDIR 的影响      |
| ------------ | ---------------- |
| `RUN`        | 在 WORKDIR 中执行命令  |
| `CMD`        | 在 WORKDIR 中启动    |
| `ENTRYPOINT` | 在 WORKDIR 中启动    |
| `COPY`       | 相对目标路径基于 WORKDIR |
| `ADD`        | 相对目标路径基于 WORKDIR |

```docker
WORKDIR /app

## 复制到 /app

COPY . .

## 执行 /app/start.sh

CMD ["./start.sh"]
```

***

### 7.10.9 运行时覆盖

使用 `-w` 参数覆盖工作目录：

```bash
$ docker run -w /tmp myimage pwd
/tmp
```

***

<a id="s-7-11"></a>

## 7.11 USER 指定当前用户

### 7.11.1 基本语法

```docker
USER <用户名>[:<用户组>]
USER <UID>[:<GID>]
```

`USER` 指令切换后续指令 (RUN、CMD、ENTRYPOINT) 的执行用户。它不影响 `COPY` 和 `ADD`，复制的文件默认仍属于 root。

***

### 7.11.2 为什么要使用 USER

> 笔者强调：以非 root 用户运行容器是最重要的安全实践之一。

没有启用用户命名空间映射时，进程逃逸到宿主机后仍保持容器内的 UID：

![容器内的 root 逃逸后可以完全控制宿主机；容器内的普通用户逃逸后权限受限，难以控制宿主机](../assets/images/user-root-risk.svg)

***

### 7.11.3 基本用法

#### 创建并切换用户

```docker
FROM python:3.14-slim

## 1. 创建用户和组

RUN groupadd -g 1001 appgroup && \
    useradd -u 1001 -g appgroup appuser

## 2. 复制应用

WORKDIR /app
COPY . .

## 3. 切换用户

USER appuser

## 4. 后续命令以 appuser 身份运行

CMD ["python", "app.py"]
```

部分官方镜像已带有普通用户，可以直接使用。例如 `node` 镜像中有 UID 为 1000 的 `node` 用户，写 `USER node` 即可。

#### 使用 UID/GID

```docker
## 也可以使用数字

USER 1001:1001
```

***

### 7.11.4 用户必须已存在

使用用户名时，该用户必须已在镜像中创建：

```docker
## ❌ 错误：用户不存在

USER nonexistent
```

`USER` 这一行本身不会报错，到执行后面的 `RUN` 或启动容器时才会失败：

```
unable to find user nonexistent: no matching entries in passwd file
```

使用数字 UID 时则不要求用户存在，但 `whoami` 等需要查询用户名的程序可能出错。

#### 创建用户的方式

**Debian/Ubuntu**：

```docker
RUN groupadd -r appgroup && \
    useradd -r -g appgroup appuser
```

**Alpine**：

```docker
RUN addgroup -g 1001 -S appgroup && \
    adduser -u 1001 -S -G appgroup appuser
```

两者的选项含义不同，注意 `-g` 和 `-G`：

| 用途         | Debian/Ubuntu              | Alpine                     |
| ---------- | -------------------------- | -------------------------- |
| 创建系统用户、系统组 | `useradd -r`、`groupadd -r` | `adduser -S`、`addgroup -S` |
| 指定 UID     | `useradd -u`               | `adduser -u`               |
| 指定 GID     | `groupadd -g`              | `addgroup -g`              |
| 指定主组       | `useradd -g`               | `adduser -G`               |
| 加入附加组      | `useradd -G`               | `addgroup 用户名 组名`          |
| 创建主目录      | 默认不创建，用 `useradd -m`       | 默认创建，不需要时用 `adduser -H`    |

***

### 7.11.5 运行时切换用户

容器有时需要先以 root 完成初始化，例如修正挂载卷的所有者，再以普通用户运行应用。这时不要在 Dockerfile 中写 `USER`，而应在 ENTRYPOINT 脚本中切换。完整的脚本见 [7.5.5 节](#s-7-5)。

#### 使用 setpriv 或 gosu

| 工具                                     | 来源                                               | 脚本中的写法                                                              |
| -------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------- |
| `setpriv`                              | Debian、Ubuntu 镜像自带；Alpine 用 `apk add setpriv` 安装 | `exec setpriv --reuid=appuser --regid=appgroup --clear-groups "$@"` |
| [gosu](https://github.com/tianon/gosu) | Debian、Ubuntu 用 `apt-get install gosu` 安装        | `exec gosu appuser "$@"`                                            |

#### 为什么不用 su/sudo

`su` 和 `sudo` 对 TTY 和信号的处理比较复杂，通常还会作为父进程留在应用之前，影响应用接收信号。`setpriv` 和 `gosu` 切换用户后，会用应用替换自身，应用直接成为 PID 1。

***

### 7.11.6 运行时覆盖用户

使用 `-u` 或 `--user` 参数：

```bash
## 以指定用户运行

$ docker run -u 1001:1001 myimage

## 以 root 运行（调试时）

$ docker run -u root myimage
```

***

### 7.11.7 文件权限处理

应用只需读取的文件可以保持 root 所有（源文件应对其他用户可读），这样即使应用被攻破，代码也不会被改写。只把需要写入的目录交给应用用户：

```docker
FROM node:24-alpine
WORKDIR /app
COPY . .

## 只有 data 目录可写

RUN mkdir -p data && chown node:node data

USER node
CMD ["node", "server.js"]
```

如果应用需要写入复制进来的文件，使用 `COPY --chown`，不要复制后再执行 `RUN chown -R`，原因见 [7.2.5 节](#s-7-2)。

***

### 7.11.8 最佳实践

#### 1. 始终使用非 root 用户

没有 `USER` 指令，且基础镜像也未设置时，应用以 root 身份运行。

#### 2. 使用固定 UID/GID

固定的数字便于在宿主机和容器间共享文件：

```docker
RUN addgroup -g 1000 -S appgroup && \
    adduser -u 1000 -S -G appgroup appuser
USER 1000:1000
```

在 Kubernetes 中设置 `runAsNonRoot: true` 时，也应在 `USER` 中使用数字：镜像中只有用户名时，kubelet 无法确认它不是 root，会拒绝启动容器。

#### 3. 多阶段构建中的 USER

```docker
## 构建阶段可以用 root

FROM node:24-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

## 生产阶段用非 root

FROM node:24-alpine
WORKDIR /app
COPY --from=builder /app/dist .
USER node
CMD ["node", "server.js"]
```

***

### 7.11.9 常见问题

#### Q：权限被拒绝

```
permission denied: '/app/data/app.log'
```

**解决**：确保应用用户对目录有写权限

```docker
RUN mkdir -p /app/data && chown appuser:appgroup /app/data
```

#### Q：无法绑定低于 1024 的端口

从 Docker Engine 20.10 起，容器中的非 root 用户默认可以绑定 80、443 等端口。使用 `--network host`，或者在采用其他设置的容器平台上运行时，仍可能遇到权限错误。

**解决**：让应用监听较高的端口（如 8080），再通过端口映射对外提供服务：`docker run -p 80:8080`。

***

<a id="s-7-12"></a>

## 7.12 HEALTHCHECK 健康检查

### 7.12.1 基本语法

```docker
HEALTHCHECK [选项] CMD <命令>
HEALTHCHECK NONE
```

`HEALTHCHECK` 指令告诉 Docker 如何检查容器中的服务是否正常。

***

### 7.12.2 为什么需要 HEALTHCHECK

没有 HEALTHCHECK 时，Docker 只知道 **主进程是否在运行**，无法发现以下情况：

* Web 服务死锁，无法响应请求，但进程仍在运行
* 数据库正在启动中，尚未准备好接受连接
* 应用陷入死循环，CPU 占满但进程存活

设置 HEALTHCHECK 后，Docker 定期执行指定的检查命令，根据返回值判断容器是否 “健康”。

容器的健康状态有三种，按检查结果转换：

![容器启动后为 starting，检查成功变为 healthy，连续失败 N 次变为 unhealthy；unhealthy 检查成功后恢复为 healthy](../assets/images/healthcheck-states.svg)

单独使用 `docker run` 时，Docker 只标记状态，**不会重启不健康的容器**；重启策略 `--restart` 只在主进程退出时生效。会对不健康状态作出反应的平台见 7.12.8 节。

***

### 7.12.3 基本用法

#### Web 服务检查

```docker
FROM nginx:1.30-alpine

HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -q --spider http://127.0.0.1/ || exit 1
```

检查命令在容器内执行，所用的工具必须存在于镜像中。这里使用 Alpine 自带的 `wget`，无需另外安装软件。

#### 命令返回值

* `0`：成功 (healthy)
* `1`：失败 (unhealthy)
* `2`：保留值（不使用）

#### 常用选项

| 选项                 | 说明                                      | 默认值 |
| ------------------ | --------------------------------------- | --- |
| `--interval`       | 两次检查的间隔                                 | 30s |
| `--timeout`        | 检查命令的超时时间                               | 30s |
| `--start-period`   | 启动缓冲期（期间失败不计入次数）                        | 0s  |
| `--start-interval` | 启动缓冲期内的检查间隔，需要 Docker Engine 25.0 或更高版本 | 5s  |
| `--retries`        | 连续失败多少次标记为 unhealthy                    | 3   |

***

### 7.12.4 屏蔽健康检查

如果基础镜像定义了 HEALTHCHECK，但你不想使用它：

```docker
FROM my-base-image:1.0
HEALTHCHECK NONE
```

***

### 7.12.5 常见检查脚本

#### HTTP 服务

镜像中只有 `curl` 时，把 7.12.3 节的检查命令换成：

```docker
HEALTHCHECK CMD curl -fsS -o /dev/null http://127.0.0.1/ || exit 1
```

#### 数据库

```docker
## MySQL

HEALTHCHECK CMD mysqladmin ping -h 127.0.0.1 || exit 1
```

```docker
## Redis

HEALTHCHECK CMD redis-cli ping | grep -q PONG || exit 1
```

MySQL 官方镜像首次初始化时，会先启动一个只能通过套接字访问的临时服务器。`-h localhost` 使用套接字，会在初始化完成之前误报成功；`-h 127.0.0.1` 使用 TCP，只有正式的服务器启动后才会成功。

#### 自定义脚本

```docker
COPY --chmod=755 healthcheck.sh /usr/local/bin/
HEALTHCHECK CMD ["healthcheck.sh"]
```

***

### 7.12.6 在 Compose 中使用

可以在 `compose.yaml`（或 `docker-compose.yml`）中覆盖或定义健康检查：

```yaml
services:
  web:
    image: nginx:1.30-alpine
    healthcheck:
      test: ["CMD", "wget", "-q", "--spider", "http://127.0.0.1/"]
      interval: 1m30s
      timeout: 10s
      retries: 3
      start_period: 40s
```

带健康检查的依赖启动：

```yaml
services:
  web:
    image: nginx:1.30-alpine
    depends_on:
      db:
        condition: service_healthy  # 等待 db 变健康才启动 web
  db:
    image: mysql:8.4
    environment:
      MYSQL_RANDOM_ROOT_PASSWORD: "yes"
    healthcheck:
      test: ["CMD", "mysqladmin", "ping", "-h", "127.0.0.1"]
      start_period: 60s
```

***

### 7.12.7 查看健康状态

```bash
## 查看容器状态（包含健康信息）

$ docker ps --format 'table {{.Names}}\t{{.Status}}'
NAMES     STATUS
web       Up 1 minute (healthy)
api       Up 2 minutes (unhealthy)

## 查看详细健康日志

$ docker inspect --format '{{json .State.Health}}' mycontainer | jq
{
  "Status": "healthy",
  "FailingStreak": 0,
  "Log": [
    {
      "Start": "...",
      "End": "...",
      "ExitCode": 0,
      "Output": "..."
    }
  ]
}
```

***

### 7.12.8 最佳实践

#### 1. 避免副作用

健康检查会被频繁执行，不要在检查脚本中进行写操作或消耗大量资源的操作。

#### 2. 使用轻量级工具

优先使用镜像中已有的工具，不要只为健康检查安装 `curl` 等软件，它们会增加镜像体积和需要修补漏洞的软件包。镜像中没有合适的工具时，可以用应用自身的语言编写检查脚本。

#### 3. 设置合理的 Start Period

应用启动可能需要时间（如 Java 应用）。设置 `--start-period` 可以防止在启动阶段因检查失败而误判。

```docker
## 给应用 1 分钟启动时间

HEALTHCHECK --start-period=60s \
  CMD wget -q --spider http://127.0.0.1:8080/health || exit 1
```

#### 4. 只检查服务自身

健康检查只关注 **当前服务** 是否可用，不检查数据库等下游依赖。否则数据库短暂故障时，所有依赖它的容器都会被标记为不健康。

#### 5. 与容器编排平台的关系

不同平台对 HEALTHCHECK 的支持有所不同：

* **Docker Compose**：直接使用 Dockerfile 中定义的 HEALTHCHECK，也可在 `compose.yaml` 中覆盖
* **Docker Swarm**：根据 HEALTHCHECK 替换不健康的任务，并判断滚动更新是否成功
* **Kubernetes**：**忽略** Dockerfile 中的 HEALTHCHECK，使用自己的 `startupProbe`、`livenessProbe` 和 `readinessProbe`

如果应用同时部署在 Docker Compose 和 Kubernetes 环境中，建议在 Dockerfile 中保留 HEALTHCHECK（供 Compose 使用），同时在 Kubernetes 的 Pod 配置中定义对应的探针。

***

<a id="s-7-13"></a>

## 7.13 ONBUILD 为他人作嫁衣裳

### 7.13.1 基本语法

```docker
ONBUILD <其他指令>
```

`ONBUILD` 后面跟其他指令（如 `RUN`、`COPY`）。这些指令 **在构建当前镜像时不会执行**，以当前镜像为基础镜像构建下一级镜像时才会执行。

***

### 7.13.2 为什么需要 ONBUILD

`ONBUILD` 主要用于制作 **语言栈基础镜像** 或 **框架基础镜像**。

#### 场景：维护 Node.js 项目

假设你有多个 Node.js 项目，它们的构建流程都一样：

1. 创建目录
2. 复制 `package.json`
3. 执行 `npm install`
4. 复制源码
5. 启动应用

构建基础镜像时，还没有各项目的源码，因此复制和安装依赖的步骤不能直接写进基础镜像。不使用 `ONBUILD`，每个项目的 Dockerfile 就要重复这些步骤。

#### 使用 ONBUILD 的解决方案

**基础镜像 (my-node-base:24-onbuild)**：

```docker
FROM node:24-alpine
WORKDIR /app

## 这些指令将在子镜像构建时执行

ONBUILD COPY package*.json ./
ONBUILD RUN npm install
ONBUILD COPY . .

CMD ["npm", "start"]
```

**子项目 Dockerfile**：

```docker
## 只需要一行，构建时会自动执行上面的 COPY 和 RUN

FROM my-node-base:24-onbuild
```

***

### 7.13.3 执行机制

下图中镜像 B 基于镜像 A，镜像 C 基于镜像 B。触发器只在构建镜像 B 时执行一次：

![构建镜像 A 时登记三条 ONBUILD 触发器；构建镜像 B 时先执行触发器，再执行自己的指令；构建镜像 C 时不再触发](../assets/images/onbuild-trigger.svg)

***

### 7.13.4 常见使用场景

#### 1. 自动处理依赖安装

```docker
## Python 基础镜像

ONBUILD COPY requirements.txt ./
ONBUILD RUN pip install -r requirements.txt
```

#### 2. 自动编译代码

```docker
## Go 基础镜像

ONBUILD COPY . .
ONBUILD RUN go build -o app main.go
```

#### 3. 处理静态资源

```docker
## Nginx 静态网站基础镜像

ONBUILD COPY dist/ /usr/share/nginx/html/
```

***

### 7.13.5 注意事项

#### 1. 继承性限制

`ONBUILD` 指令 **只会继承一次**。

* 镜像 A（含 ONBUILD）
* 镜像 B (FROM A) -> 触发 ONBUILD
* 镜像 C (FROM B) -> **不会** 再次触发 ONBUILD

#### 2. 构建上下文

子镜像构建时，`ONBUILD COPY . .` 中的 `.` 指的是 **子项目** 的构建上下文，而不是基础镜像的上下文。

#### 3. 不能触发的指令

`ONBUILD` 后面不能是 `ONBUILD`、`FROM` 或 `MAINTAINER`。

#### 4. 可能会导致构建失败

如果子项目的上下文不满足要求（例如缺少 `package.json`），子镜像会构建失败。报错的指令不在子项目的 Dockerfile 中，排查时要查看基础镜像的触发器：

```bash
$ docker image inspect my-node-base:24-onbuild --format '{{json .Config.OnBuild}}'
```

***

### 7.13.6 最佳实践

#### 1. 命名规范

在镜像标签中添加 `-onbuild` 后缀，如 `my-node-base:24-onbuild`，明确告知使用者该镜像包含触发器。

#### 2. 避免执行耗时操作

尽量不要在 `ONBUILD` 中执行过于耗时或不确定的操作（如更新系统软件），这会让子镜像构建变得缓慢且不可控。

#### 3. 清理工作

如果 `ONBUILD RUN` 产生了临时文件，应在同一条 `RUN` 中清理，子镜像在后面的层中删除不会减小体积。

***

<a id="s-7-14"></a>

## 7.14 LABEL 为镜像添加元数据

### 7.14.1 基本语法

```docker
LABEL <key>=<value> <key>=<value> ...
```

`LABEL` 指令以键值对的形式给镜像添加元数据。这些数据不会影响镜像的功能，但可以帮助用户理解镜像，或被自动化工具使用。

***

### 7.14.2 为什么需要 LABEL

1. **版本管理**：记录版本号、构建时间、Git Commit ID
2. **联系信息**：维护者邮箱、文档地址、支持渠道
3. **自动化工具**：CI/CD 工具可以读取标签触发操作
4. **许可证信息**：声明开源协议

***

### 7.14.3 基本用法

#### 定义单个标签

```docker
LABEL version="1.0"
LABEL description="这是一个 Web 应用服务器"
```

#### 定义多个标签：推荐

```docker
LABEL maintainer="user@example.com" \
      version="1.2.0" \
      description="My App Description" \
      org.opencontainers.image.authors="Yeasy"
```

> 💡 包含空格的值需要用引号括起来。

***

### 7.14.4 常用标签规范

为了标准和互操作性，推荐使用 [OCI Image Format Specification](https://github.com/opencontainers/image-spec/blob/main/annotations.md#pre-defined-annotation-keys) 定义的标准标签：

| 标签 Key                                   | 说明                    | 示例                             |
| ---------------------------------------- | --------------------- | ------------------------------ |
| `org.opencontainers.image.created`       | 构建时间 (RFC 3339)       | `2026-01-01T00:00:00Z`         |
| `org.opencontainers.image.authors`       | 作者/维护者                | `support@example.com`          |
| `org.opencontainers.image.url`           | 项目主页                  | `https://example.com`          |
| `org.opencontainers.image.documentation` | 文档地址                  | `https://example.com/docs`     |
| `org.opencontainers.image.source`        | 源码仓库                  | `https://github.com/user/repo` |
| `org.opencontainers.image.version`       | 版本号                   | `1.0.0`                        |
| `org.opencontainers.image.revision`      | 源码版本（如 Git Commit ID） | `3f2a9c1`                      |
| `org.opencontainers.image.licenses`      | 许可证                   | `MIT`                          |
| `org.opencontainers.image.title`         | 镜像标题                  | `My App`                       |
| `org.opencontainers.image.description`   | 描述                    | `Production ready web server`  |

#### 示例

```docker
LABEL org.opencontainers.image.authors="yeasy" \
      org.opencontainers.image.documentation="https://yeasy.gitbook.io/docker_practice/" \
      org.opencontainers.image.source="https://github.com/yeasy/docker_practice" \
      org.opencontainers.image.licenses="CC-BY-NC-SA-4.0"
```

***

### 7.14.5 MAINTAINER 指令：已废弃

旧版本的 Dockerfile 中常看到 `MAINTAINER` 指令：

```docker
## ❌ 已弃用

MAINTAINER user@example.com
```

现在推荐使用 `LABEL`：

```docker
## ✅ 推荐

LABEL maintainer="user@example.com"

## 或

LABEL org.opencontainers.image.authors="user@example.com"
```

***

### 7.14.6 动态标签

配合 `ARG` 使用，可以在构建时动态注入标签：

```docker
ARG BUILD_DATE
ARG VCS_REF

LABEL org.opencontainers.image.created=$BUILD_DATE \
      org.opencontainers.image.revision=$VCS_REF
```

构建命令：

```bash
$ docker build \
  --build-arg BUILD_DATE=$(date -u +'%Y-%m-%dT%H:%M:%SZ') \
  --build-arg VCS_REF=$(git rev-parse --short HEAD) \
  .
```

`BUILD_DATE` 每次构建都不同，会使其后的构建缓存失效，因此这几行应放在 Dockerfile 末尾。

***

### 7.14.7 查看标签

#### docker inspect

查看镜像的标签信息：

```bash
$ docker inspect nginx:1.30-alpine --format '{{json .Config.Labels}}' | jq
{
  "maintainer": "NGINX Docker Maintainers <docker-maint@nginx.com>"
}
```

#### 过滤器

可以使用标签过滤镜像：

```bash
## 列出作者是 yeasy 的所有镜像

$ docker image ls --filter "label=org.opencontainers.image.authors=yeasy"

## 删除所有带有特定标签的镜像

$ docker rmi $(docker image ls -q --filter "label=stage=builder")
```

***

<a id="s-7-15"></a>

## 7.15 SHELL 指令

### 7.15.1 基本语法

```docker
SHELL ["executable", "parameters"]
```

`SHELL` 指令用于更换 shell 格式的指令所使用的默认 shell。

* **Linux 默认**：`["/bin/sh", "-c"]`
* **Windows 默认**：`["cmd", "/S", "/C"]`

指定的 shell 必须已在镜像中，例如 Alpine 镜像默认不带 bash。

***

### 7.15.2 为什么要用 SHELL 指令

#### 1. 使用 bash 特性

默认的 `/bin/sh`（Debian、Ubuntu 中为 dash，Alpine 中为 BusyBox ash）功能较少。需要使用数组、`{}` 扩展等 bash 特有功能时，可以切换 shell。

```docker
FROM ubuntu:24.04

## 切换到 bash

SHELL ["/bin/bash", "-c"]

## 现在可以使用 bash 特性了

RUN echo {a..z}
```

#### 2. 增强错误处理

管道命令的退出状态默认由最后一个命令决定，前面的失败会被掩盖，参见 [7.1.3 节](#s-7-1)。用 `SHELL` 可以为后续所有 `RUN` 启用 `pipefail`，不必逐条书写：

```docker
SHELL ["/bin/bash", "-o", "pipefail", "-c"]

## 如果 wget 失败，整个 RUN 就会失败

RUN wget -O - https://example.com/data.txt | wc -l > /number
```

#### 3. Windows 环境

在 Windows 容器中，经常需要在 `cmd` 和 `powershell` 之间切换。

```docker
FROM mcr.microsoft.com/windows/servercore:ltsc2025

## 默认是 cmd

RUN echo Default shell is cmd

## 切换到 powershell

SHELL ["powershell", "-command"]
RUN Write-Host "Hello from PowerShell"

## 切回 cmd

SHELL ["cmd", "/S", "/C"]
```

***

### 7.15.3 作用范围

`SHELL` 指令可以出现多次，每次只影响其后的指令：

```docker
FROM ubuntu:24.04

## 使用默认 sh

RUN echo "Using sh"

SHELL ["/bin/bash", "-c"]

## 使用 bash

RUN echo "Using bash"

SHELL ["/bin/sh", "-c"]

## 回到 sh

RUN echo "Using sh again"
```

***

### 7.15.4 对其他指令的影响

`SHELL` 影响使用 **shell 格式** 的 `RUN`、`CMD` 和 `ENTRYPOINT`，例如 `RUN command`。exec 格式（如 `RUN ["exec", "param"]`）不经过 shell，不受影响。

***

### 7.15.5 最佳实践

1. 镜像中有 bash，且 `RUN` 用到管道时，开启 `pipefail`。
2. 在 `FROM` 之后设置一次，避免频繁切换。多阶段构建中，每个阶段都要单独设置。
3. `SHELL` 会写入镜像，shell 格式的 `CMD` 和 `ENTRYPOINT` 也会改用它。服务的启动命令仍应使用 exec 格式。

***

<a id="s-7-16"></a>

## 7.16 参考文档

### 官方文档

* [Dockerfile 参考手册](https://docs.docker.com/reference/dockerfile/)：每条指令的完整语法和选项
* [Dockerfile 最佳实践指南](https://docs.docker.com/build/building/best-practices/)
* [构建检查](https://docs.docker.com/reference/build-checks/)：`docker build --check` 使用的各项规则
* [Docker 官方镜像清单](https://github.com/docker-library/official-images)：`library/` 目录列出了每个官方镜像的 Dockerfile 所在仓库和提交

### 常用指令总结

各指令的作用和要点见[本章小结](#s-7-19)中的速查表。

本章没有单独介绍 `STOPSIGNAL`。它指定 `docker stop` 向主进程发送的信号，默认为 `SIGTERM`。

### 最佳实践建议

发布前的检查清单见[本章小结](#s-7-19)。

<a id="s-7-17"></a>

## 7.17 多阶段构建

多阶段构建在一个 `Dockerfile` 中完成编译和打包，最终镜像只包含运行所需的文件。为说明它解决了什么问题，先看 Docker 17.05 之前的两种做法。本节的示例文件保存在 [multistage-builds](https://github.com/yeasy/docker_practice/tree/master/04_image/demo/multistage-builds) 目录中。

### 7.17.1 全部放入一个 Dockerfile

第一种做法是把编译、测试、打包等流程都写在一个 `Dockerfile` 中。它有两个问题：

* 编译工具留在最终镜像中，镜像体积大，部署时间长
* 源代码也留在镜像中，存在泄露的风险

例如，编写 `app.go` 文件，该程序输出 `Hello World!`

```go
package main

import "fmt"

func main() {
	fmt.Println("Hello World!")
}
```

编写 `Dockerfile.one` 文件

```docker
FROM golang:1.27-alpine

WORKDIR /go/src/github.com/go/helloworld/

COPY app.go .

RUN go mod init helloworld \
  && CGO_ENABLED=0 GOOS=linux go build -o app . \
  && cp /go/src/github.com/go/helloworld/app /root

WORKDIR /root/

CMD ["./app"]
```

构建镜像

```bash
$ docker build -t go/helloworld:1 -f Dockerfile.one .
```

### 7.17.2 分散到多个 Dockerfile

第二种做法是先用一个 `Dockerfile` 编译程序，再把编译结果复制到另一个只用于运行的镜像中。它避免了上述问题，但需要维护两个 `Dockerfile` 和一个脚本，构建过程较复杂。

例如，编写 `Dockerfile.build` 文件

```docker
FROM golang:1.27-alpine

WORKDIR /go/src/github.com/go/helloworld

COPY app.go .

RUN go mod init helloworld \
  && CGO_ENABLED=0 GOOS=linux go build -o app .
```

编写 `Dockerfile.copy` 文件

```docker
FROM alpine:3.24

WORKDIR /root/

COPY app .

CMD ["./app"]
```

新建 `build.sh`。将二进制文件导出到单独的临时目录，用作第二次构建的上下文，避免覆盖项目中已有的 `app`。

```bash
#!/bin/sh
set -eu

docker build -t go/helloworld:build -f Dockerfile.build .
context=$(mktemp -d)
container=
cleanup() {
    if [ -n "$container" ]; then
        docker rm "$container" >/dev/null || echo "Check container $container" >&2
    fi
    rm -f "$context/app"
    rmdir "$context"
}
trap cleanup EXIT

container=$(docker create go/helloworld:build)
docker cp "$container:/go/src/github.com/go/helloworld/app" "$context/app"
docker build --no-cache -t go/helloworld:2 -f Dockerfile.copy "$context"
```

现在运行脚本即可构建镜像

```bash
$ chmod +x build.sh

$ ./build.sh
```

### 7.17.3 使用多阶段构建

Docker 17.05 开始支持多阶段构建 (multi-stage builds)，只需编写一个 `Dockerfile` 就能解决以上问题。每条 `FROM` 开始一个新的阶段，后面的阶段可以用 `COPY --from` 从前面的阶段复制文件，默认只有最后一个阶段成为最终镜像。

例如，编写 `Dockerfile` 文件

```docker
FROM golang:1.27-alpine AS builder

WORKDIR /go/src/github.com/go/helloworld/

COPY app.go .

RUN go mod init helloworld \
  && CGO_ENABLED=0 GOOS=linux go build -o app .

FROM alpine:3.24 AS prod

WORKDIR /root/

COPY --from=builder /go/src/github.com/go/helloworld/app .

CMD ["./app"]
```

构建镜像

```bash
$ docker build -t go/helloworld:3 .
```

对比三个镜像的大小

```bash
$ docker image ls go/helloworld
```

镜像 `2` 和 `3` 的内容相同，都以 `alpine:3.24` 为基础，比包含 Go 工具链的镜像 `1` 小得多。仅基础镜像的内容大小，`golang:1.27-alpine` 约为 75 MB，`alpine:3.24` 约为 4 MB。

> **Go Modules 最佳实践**：上述示例为简化演示，在构建时执行 `go mod init`。实际项目通常已有 `go.mod` 和 `go.sum` 文件，应先复制这两个文件并执行 `go mod download`，再复制源码并构建，这样修改源码后不必重新下载依赖：
>
> ```docker
> COPY go.mod go.sum ./
> RUN go mod download
> COPY . .
> RUN go build -o app .
> ```

### 7.17.4 只构建某一阶段的镜像

使用 `AS` 为阶段命名，大小写应与 `FROM` 一致，否则会触发 [FromAsCasing](https://docs.docker.com/reference/build-checks/from-as-casing/) 构建检查的警告。例如

```docker
FROM golang:1.27-alpine AS builder
```

只构建 `builder` 阶段时，加上 `--target` 参数

```bash
$ docker build --target builder -t username/imagename:tag .
```

### 7.17.5 构建时从其他镜像复制文件

上面的例子用阶段名称 `--from=builder` 指定来源。也可以写成从 0 开始的序号，如 `--from=0`，但调整阶段顺序后容易出错。除了前面的阶段，`--from` 还可以指定任意镜像。

```docker
COPY --from=nginx:1.30-alpine /etc/nginx/nginx.conf /nginx.conf
```

<a id="s-7-18"></a>

## 7.18 实战多阶段构建 Laravel 镜像

> 本节用保留 Laravel Mix 构建配置的 Laravel 8 项目演示多阶段构建，供本地复现旧应用。Laravel 8 的安全支持已于 2023 年 1 月结束；它最高支持 PHP 8.1，该版本也已于 2025 年底停止维护，对应的官方镜像不再更新。因此示例不能用于生产环境，新项目应按 [Laravel 支持策略](https://laravel.com/docs/releases#support-policy) 选择框架和 PHP 版本。

### 7.18.1 准备

在上述旧项目的根目录下新建 `Dockerfile`、`.dockerignore` 和 `laravel.conf` 文件。

在 `.dockerignore` 文件中写入以下内容。

```
.idea/
.git/

vendor/

node_modules/

public/js/
public/css/
public/mix-manifest.json

yarn-error.log

bootstrap/cache/*
storage/

# 含有密钥和密码，不能打包进镜像
.env
.env.*
```

在 `laravel.conf` 文件中写入 nginx 配置。

```nginx
server {
  listen 80 default_server;
  root /app/laravel/public;
  index index.php index.html;

  location / {
      try_files $uri $uri/ /index.php?$query_string;
  }

  location ~ ^/index\.php(/|$) {
    fastcgi_pass   laravel:9000;
    include        fastcgi.conf;

    # fastcgi_connect_timeout 300;
    # fastcgi_send_timeout 300;
    # fastcgi_read_timeout 300;
  }
}
```

### 7.18.2 前端构建

第一阶段进行前端构建。`webpack.config*.js` 和 `tailwind.config*.js` 使用通配符，项目中没有这两个文件时也不会报错。

```docker
FROM node:22-alpine AS frontend

COPY package.json /app/

RUN set -x ; cd /app \
      && npm install --registry=https://registry.npmmirror.com

COPY webpack.mix.js webpack.config*.js tailwind.config*.js /app/
COPY resources/ /app/resources/

RUN set -x ; cd /app \
      && touch artisan \
      && mkdir -p public \
      && npm run production
```

### 7.18.3 安装 Composer 依赖

第二阶段安装 Composer 依赖。

```docker
FROM composer:2 AS composer

COPY database/ /app/database/
COPY composer.json composer.lock /app/

RUN set -x ; cd /app \
      && composer config -g repo.packagist composer https://mirrors.aliyun.com/composer/ \
      && composer install \
           --ignore-platform-reqs \
           --no-interaction \
           --no-plugins \
           --no-scripts \
           --prefer-dist
```

### 7.18.4 整合以上阶段所生成的文件

第三阶段对以上阶段生成的文件进行整合。

```docker
FROM php:8.1-fpm-alpine AS laravel

ARG LARAVEL_PATH=/app/laravel

COPY --from=composer /app/vendor/ ${LARAVEL_PATH}/vendor/
COPY . ${LARAVEL_PATH}
COPY --from=frontend /app/public/js/ ${LARAVEL_PATH}/public/js/
COPY --from=frontend /app/public/css/ ${LARAVEL_PATH}/public/css/
COPY --from=frontend /app/public/mix-manifest.json ${LARAVEL_PATH}/public/mix-manifest.json

RUN set -x ; cd ${LARAVEL_PATH} \
      && mkdir -p storage \
      && mkdir -p storage/framework/cache \
      && mkdir -p storage/framework/sessions \
      && mkdir -p storage/framework/testing \
      && mkdir -p storage/framework/views \
      && mkdir -p storage/logs \
      && chown -R www-data:www-data storage \
      && chmod -R 775 storage \
      && php artisan package:discover
```

### 7.18.5 最后一个阶段构建 NGINX 镜像

```docker
FROM nginx:1.30-alpine AS nginx

ARG LARAVEL_PATH=/app/laravel

COPY laravel.conf /etc/nginx/conf.d/
COPY --from=laravel ${LARAVEL_PATH}/public ${LARAVEL_PATH}/public
```

### 7.18.6 构建 Laravel 及 Nginx 镜像

使用 `docker build` 命令构建镜像。

```bash
$ docker build -t my/laravel --target=laravel .

$ docker build -t my/nginx --target=nginx .
```

### 7.18.7 启动容器并测试

新建 Docker 网络

```bash
$ docker network create laravel
```

启动 laravel 容器，`--name=laravel` 参数设定的名字必须与 `nginx` 配置文件中的 `fastcgi_pass laravel:9000;` 一致。项目的 `.env` 含有 `APP_KEY`，以只读方式挂载，且应允许容器中的 `www-data` 用户读取

```bash
$ docker run -d --rm --name=laravel --network=laravel \
    --mount type=bind,source="$(pwd)/.env",target=/app/laravel/.env,readonly \
    my/laravel
```

启动 nginx 容器

```bash
$ docker run -d --rm --network=laravel -p 127.0.0.1:8080:80 my/nginx
```

浏览器访问 `127.0.0.1:8080` 可以看到 Laravel 项目首页。

> 如果项目依赖 Redis、MySQL 等外部服务，应先启动这些服务。

### 7.18.8 生产环境优化

示例为方便测试，把 nginx 配置直接放进镜像，并安装了全部 Composer 依赖。用于生产环境时还应：

* 执行 `composer install` 时加上 `--no-dev`，不安装开发依赖。
* 将配置与镜像分离。在 Kubernetes 中，普通配置使用 ConfigMap，密码等敏感数据使用 Secret。

更多内容可以参考 [khs1994-docker/laravel-demo](https://github.com/khs1994-docker/laravel-demo) 项目。

### 7.18.9 附录

完整的 `Dockerfile`、`laravel.conf` 和 `.dockerignore` 见[示例目录](https://github.com/yeasy/docker_practice/tree/master/07_dockerfile/multistage_example/laravel)。

<a id="s-7-19"></a>

## 本章小结

**Dockerfile 的每条指令都要考虑两件事：它改变了哪一层，以及它在构建时还是运行时生效。** 前者决定镜像大小和缓存能否复用，后者决定变量、端口和启动命令的行为。各指令的要点如下，其中 `FROM` 在 [4.5 节](../01-入门篇/04-使用镜像.md#s-4-5)介绍。

| 指令              | 作用         | 关键要点                                   |
| --------------- | ---------- | -------------------------------------- |
| **FROM**        | 指定基础镜像     | 必须是第一条构建指令；只有全局 `ARG` 能写在它之前           |
| **RUN**         | 在新层执行命令    | 相关命令写在同一条中，并在同一层清理缓存；管道启用 `pipefail`   |
| **COPY**        | 复制文件       | 普通复制优先使用；`--from` 可从其他阶段或镜像复制          |
| **ADD**         | 更高级的复制     | 自动解压本地 tar；下载 URL 时用 `--checksum` 校验   |
| **CMD**         | 默认命令或参数    | 使用 exec 格式；会被 `docker run` 的参数替换       |
| **ENTRYPOINT**  | 容器入口点      | 固定启动程序，CMD 作为默认参数；入口脚本用 `exec` 启动应用    |
| **ENV**         | 设置环境变量     | 构建时 + 运行时均生效                           |
| **ARG**         | 构建参数       | 仅构建时生效，FROM 后需重新声明                     |
| **VOLUME**      | 定义匿名卷      | 先写入初始文件再声明；空卷会复制镜像内容，绑定挂载会遮住它          |
| **EXPOSE**      | 声明端口       | 仅文档作用，不自动映射                            |
| **WORKDIR**     | 指定工作目录     | 替代 `RUN cd`，目录不存在会自动创建                 |
| **USER**        | 指定运行用户     | 用户名必须已存在；在脚本中切换用户时用 `setpriv` 或 `gosu` |
| **HEALTHCHECK** | 健康检查       | Docker 只标记状态，不会重启不健康的容器                |
| **ONBUILD**     | 延迟执行指令     | 只继承一次，不可级联                             |
| **LABEL**       | 添加元数据      | 推荐 OCI 标准标签，替代 MAINTAINER              |
| **SHELL**       | 更改默认 shell | 只影响 shell 格式的指令；所选 shell 必须在镜像中        |

[多阶段构建](#s-7-17)把编译环境和运行环境分开，最终镜像只包含运行所需的文件；[Laravel 实战](#s-7-18)用四个阶段构建了应用和 nginx 两个镜像。

### 生产镜像快速检查清单

发布生产镜像之前，逐条检查：

* [ ] 基础镜像固定到具体版本和摘要，并有定期更新的安排
* [ ] 使用了多阶段构建，最终镜像不含编译工具链
* [ ] 以非 root 用户运行（`USER` 指令）
* [ ] `COPY` 优先于 `ADD`，且仅复制必要文件
* [ ] `apt-get update`、`apt-get install` 和清理索引写在同一条 `RUN` 中
* [ ] 密码、token 没有出现在 `ENV`、`ARG` 和复制的文件中
* [ ] 设置了 `HEALTHCHECK`（部署到 Kubernetes 时改用探针）
* [ ] 使用了 `.dockerignore` 排除 `.git`、`node_modules` 等无关文件
* [ ] 构建出的镜像使用具体版本号或 commit hash 作为标签，而非 `latest`

### 延伸阅读

* [使用 Dockerfile 定制镜像](../01-入门篇/04-使用镜像.md#s-4-5)：Dockerfile 入门
* [多阶段构建](#s-7-17)：优化镜像大小
* [安全](../04-实战篇/18-安全.md)：容器安全实践
* [Compose 模板文件](11-DockerCompose.md#s-11-5)：Compose 中的配置
