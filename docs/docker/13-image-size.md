# 把镜像变小

同样的服务，两份 Dockerfile 构建出来的镜像可能差十倍。体积不是审美问题，它决定推送要多久、服务器磁盘够不够、漏洞扫描报多少条。

这一章先看体积花在哪，再用多阶段构建把它切掉。

![单阶段与多阶段的体积对比](assets/13-1-multi-stage.svg)

> **图 13-1** 构建工具留在构建阶段，运行阶段只带产物。

## 大镜像的三个代价

推送和拉取按层传输。镜像从 1 GB 降到 200 MB，一台机器拉取的时间跟着降，部署十台就是十倍。

磁盘也吃紧。服务器上留三五个版本备回滚，每个都带全量依赖，很快见底。

第三个代价不直观。镜像里的包越多，扫描命中的漏洞越多。编译工具链、测试框架、构建缓存都算攻击面，运行时根本用不到。

## 单阶段为什么大

一个常见的单阶段 Dockerfile：

```dockerfile
FROM node:22
WORKDIR /app
COPY . .
RUN npm install
RUN npm run build
CMD ["node", "dist/server.js"]
```

`node:22` 是完整版，带编译器、`git`、`python` 一整套。`COPY . .` 把源码、测试、`.git` 都带进来。`npm install` 装全部依赖，含 `devDependencies`。`npm run build` 产出的 `dist` 只是其中一小块。

四样东西都留在最终镜像里：完整底子、全部依赖、源码、构建缓存。运行时只需要最后一样。

从 `node:22` 换到 `node:22-slim`，主要省的是底子。这是一行 `FROM` 就能拿到的收益。

## 多阶段构建

多阶段在一个 Dockerfile 里写两段。前一段装依赖、编译，后一段只拿产物：

```dockerfile
FROM node:22-slim AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
CMD ["node", "dist/server.js"]
```

`AS builder` 给第一阶段起名。`COPY --from=builder` 从那一阶段拿文件，这里只拿 `dist`。

第二阶段的 `npm ci --omit=dev` 只装生产依赖。`typescript`、`eslint`、测试框架都留在第一阶段，不进最终镜像。

> **判读** 构建日志里出现 `[builder 4/6]` 和 `[stage-1 2/4]` 两组编号，说明两个阶段各自执行。构建完成后 `docker image ls` 里体积接近 `node:22-slim` 加生产依赖，说明 `dist` 以外的东西没跟过来。

阶段可以多于两个。前端和后端共用一份基础镜像时，先在同一个阶段里装公共依赖，再各写一个构建阶段，最后用一个运行阶段收两份产物。

## 挑一个更小的底子

三个选择：

- `node:22`：基于 Debian 完整版，工具齐全，体积最大。
- `node:22-slim`：Debian 裁剪版，去掉编译器和文档，保留 glibc。
- `node:22-alpine`：基于 Alpine，用 musl 代替 glibc，体积最小。

glibc 和 musl 的差别会咬人。带原生扩展的包，例如 `sharp`、`bcrypt`、`better-sqlite3`，发布时按 glibc 编译好二进制。换到 Alpine，这些二进制加载失败，要现场重编。

```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
CMD ["node", "dist/server.js"]
```

用之前先翻 `package.json`，看依赖里有没有原生模块。有，就留在 `slim`。没有，`alpine` 能再省一截。

再往下是 `distroless` 和 `scratch`。`distroless` 只有运行时和应用，没有 shell、没有包管理器：

```dockerfile
FROM gcr.io/distroless/nodejs22-debian12
COPY --from=builder /app/dist /app/dist
CMD ["/app/dist/server.js"]
```

这种镜像进不去 shell，调试要靠另一份带 shell 的镜像，或者把日志打全。`scratch` 是空镜像，只能放静态编译的二进制，Go 程序常用。

## 层数和清理

每条 `RUN`、`COPY`、`ADD` 生成一层。层只增不减，后面删掉的文件仍留在前面那层里。

错法：

```dockerfile
RUN apt-get update
RUN apt-get install -y curl
RUN rm -rf /var/lib/apt/lists/*
```

三步三层。第三层删了列表，前两层里的列表还在，镜像一点没小。

对法：

```dockerfile
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*
```

一条 `RUN` 里用 `&&` 串起来，清理和安装落在同一层。`--no-install-recommends` 少装推荐包，也能省一截。

同一个道理适用于 `npm cache clean --force`、`pip cache purge`、删掉源码目录。

> **判读** `docker history` 里改造前后对比，原来三条 `RUN` 变成一条，总的 `SIZE` 减少，说明清理落在了同一层。改造后体积没变，说明清理文件和生成文件仍在不同层。

## 量体积

三个命令够用：

```bash
docker image ls
docker history [REGISTRY]/app:[TAG]
docker image inspect --format '{{.Size}}' [REGISTRY]/app:[TAG]
```

`docker image ls` 给总量，按体积排序一眼看出谁大。`docker history` 列出每层大小，找出哪条指令占了最多。`inspect` 的 `.Size` 是字节数，写进脚本方便比较两版。

自己的数字自己记。同一个项目、同一台构建机，改一次量一次，比记别人的结论管用。

> **判读** `docker history` 里某条 `RUN npm install` 占了总量的大半，说明依赖没做分离。改成多阶段后同一位置降到几十 MB，省下的就是 `devDependencies` 和构建缓存。

多阶段构建像车间装配：零件在车间里加工，出厂只带成品。类比的边界在于，构建阶段不留在最终镜像里，它的缓存仍占着构建机的磁盘，`docker builder prune` 才清得掉。

## 验收题

**1.** 分两条 `RUN` 安装再删除，为什么镜像没变小？

<details>
<summary>答案</summary>

镜像按层存储，每层只增不减。`RUN apt-get install` 生成的那层记下了安装出来的文件，后面一条 `RUN rm -rf` 只在新的一层记一个删除标记。前面那层的文件还在，拉取时照样要传。

把安装和清理写进同一条 `RUN`，用 `&&` 连接，文件在同一层里创建又删除，这一层不留痕迹。

</details>

**2.** 什么时候不该把底子换成 `alpine`？

<details>
<summary>答案</summary>

依赖里有原生扩展时不要换。`sharp`、`bcrypt`、`better-sqlite3` 这类包带编译好的 `.node` 二进制，按 glibc 链接。Alpine 用 musl，加载时报找不到共享库。

这时要么留在 `node:22-slim`，要么在 Alpine 里装编译工具重新编译，镜像反而变大，构建也变慢。

换之前先看 `package.json`，再跑一次完整启动验证。

</details>
