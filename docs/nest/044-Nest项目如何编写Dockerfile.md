# 05.03 Nest 项目如何编写 Dockerfile

首先思考一个问题：

Dockerfile 是在哪里 build 的，在命令行工具里，还是在 Docker 守护进程呢？

答案是在守护进程 Docker daemon。

我没启动 Docker daemon 的时候是不能 build 的，启动之后才可以：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f773825af9c04a6c92c9a19cf50abc7e~tplv-k3u1fbpfcp-watermark.image?)

命令行工具会和 Docker daemon 交互来实现各种功能。

比如 `docker build` 的时候，会把 Dockerfile 和它的构建上下文，也就是所在目录，打包发送给 Docker daemon 来构建镜像。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/95d05e0df6a147818d3523030da497a9~tplv-k3u1fbpfcp-watermark.image?)

比如我们会执行这样的命令：

```bash
docker build -t name:tag -f filename .
```

这段命令里的 `.` 是构建上下文。

这个 `.` 就是构建上下文的目录，你也可以指定别的路径。

而镜像自然是越小性能越好，所以 Docker 支持你通过 `.dockerignore` 声明哪些不需要发送给 Docker daemon。

`.dockerignore` 是这样写的：

`.dockerignore`

```text
*.md
!README.md
node_modules/
[a-c].txt
.git/
.DS_Store
.vscode/
.dockerignore
.eslintignore
.eslintrc
.prettierrc
.prettierignore
```

`*.md` 就是忽略所有 `.md` 结尾的文件，然后 `!README.md` 就是其中不包括 `README.md`。

`node_modules/` 就是忽略 `node_modules` 下的所有文件。

`[a-c].txt` 是忽略 `a.txt`、`b.txt`、`c.txt` 这三个文件。

`.DS_Store` 是 macOS 用于指定目录的图标、背景、字体大小的配置文件，这个一般都要忽略。

ESLint、Prettier 的配置文件在构建镜像的时候也用不到。

此外，`.dockerignore` 还有注释的语法：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6785ea39c73d43318b84f89433d44223~tplv-k3u1fbpfcp-watermark.image?)

这就是 Dockerfile 的全部语法，没多少东西。

`docker build` 时，会先解析 `.dockerignore`，把该忽略的文件忽略掉，然后把剩余文件打包发送给 Docker daemon 作为上下文来构建镜像。

这就像你在 `git add` 的时候，`.gitignore` 下配置的文件也会被忽略一样。

忽略这些用不到的文件，是为了让构建更快、镜像体积更小。

此外，还有一种减小镜像体积的手段：多阶段构建。

我们会先把源码目录发送到 Docker daemon 中执行 `pnpm build` 来构建产物，之后再 `node ./dist/main.js` 把服务跑起来。

也就是这样：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/75e15787ea384e26a1ea1c19eb7cd2b7~tplv-k3u1fbpfcp-watermark.image?)

新建个项目：

```bash
pnpm dlx @nestjs/cli@12 new dockerfile-demo --package-manager pnpm --strict
```

【预期输出】CLI 创建项目目录，最后提示 `Successfully created project dockerfile-demo`。网络超时就换镜像源，或者先确认 `node -v` 和 `pnpm -v` 都能执行。

项目固定用 Nest 12.6.x，入口适配器使用 `NodeAdapter`。这里只改 Dockerfile，应用代码保持生成后的结构。

编写 `.dockerignore`：

`dockerfile-demo/.dockerignore`

```text
*.md
node_modules/
dist/
.git/
.DS_Store
.vscode/
.dockerignore
```

编写 Dockerfile：

`dockerfile-demo/Dockerfile`

```dockerfile
FROM node:24

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

WORKDIR /app

COPY package.json pnpm-lock.yaml ./

RUN corepack enable \
  && corepack prepare pnpm@12.26.0 --activate \
  && pnpm install --frozen-lockfile

COPY . .

RUN pnpm build

EXPOSE 3000

CMD ["node", "./dist/main.js"]
```

这段 Dockerfile 先把依赖装好，再编译 Nest 项目。

基于 Node 24 的镜像。

指定当前目录为容器内的 `/app`。

把 `package.json` 和 `pnpm-lock.yaml` 复制到容器里，启用 pnpm，执行 `pnpm install --frozen-lockfile`。

之后把其余的文件复制过去，执行 `pnpm build`。

指定暴露的端口为 3000，容器跑起来以后执行 `node ./dist/main.js` 命令。

然后执行 `docker build`：

```bash
docker build -t nest:first .
```

这段命令使用当前目录作为上下文。

镜像名为 `nest`、标签为 `first`，构建上下文是当前目录。

【预期输出】日志最后出现 `naming to docker.io/library/nest:first`。如果 `pnpm install` 卡住，先检查 lockfile 和 registry。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/41fdc3a13cef43299ecff52842df0c3a~tplv-k3u1fbpfcp-watermark.image?)

然后就可以在 Docker Desktop 里看到你构建出来的镜像了：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9eff013188ba492bbbc6c150eaa96bd6~tplv-k3u1fbpfcp-watermark.image?)

如果你在旧版 Docker Desktop 上 build 的时候报这个错误：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5e976e14995544199ad21a300a1e833c~tplv-k3u1fbpfcp-watermark.image?)

那需要加一行：

```dockerfile
RUN ln -s /sbin/runc /usr/bin/runc
```

这段命令把 runc 的路径补到旧版 Desktop 期望的位置。

原因如下：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1183b1a92605424eabb781e52c0b28e1~tplv-k3u1fbpfcp-watermark.image?)

Docker Engine 29 上没出现这个报错，就不要加。只有确实看到同一个报错时再加。

点击 Run 把它跑起来：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dbcc91f51a7b4c1ea59acc180612a48e~tplv-k3u1fbpfcp-watermark.image?)

容器跑成功了：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6c874381b5db464f9f8ede830622bf8b~tplv-k3u1fbpfcp-watermark.image?)

浏览器访问下也没啥问题：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/de236086bf0c453d81d4310277c4730d~tplv-k3u1fbpfcp-watermark.image?)

这样我们就用 Docker 把 Nest 应用跑起来了。

但现在 Docker 镜像还是不完美的。

这样构建出来的镜像有什么问题呢？

明显，`src` 等目录就不再需要了。构建的时候需要这些，但运行的时候只需要 `dist` 目录就可以了。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/433c253702a942ceac37a1a635720d0d~tplv-k3u1fbpfcp-watermark.image?)

把这些文件包含在内，会让镜像体积变大。

那怎么办呢？

构建两次么？第一次构建出 `dist` 目录，第二次再构建出跑 `dist/main.js` 的镜像。那不是要两个 Dockerfile？

确实需要构建两次，但只需要一个 Dockerfile 就可以搞定。

这需要用到 Dockerfile 的多阶段构建语法。

`dockerfile-demo/Dockerfile`

```dockerfile
# build stage
FROM node:24-alpine AS build-stage

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

WORKDIR /app

COPY package.json pnpm-lock.yaml ./

RUN corepack enable \
  && corepack prepare pnpm@12.26.0 --activate \
  && pnpm install --frozen-lockfile

COPY . .

RUN pnpm build

# production stage
FROM node:24-alpine AS production-stage

COPY --from=build-stage /app/dist /app
COPY --from=build-stage /app/package.json /app/package.json
COPY --from=build-stage /app/pnpm-lock.yaml /app/pnpm-lock.yaml

WORKDIR /app

RUN corepack enable \
  && corepack prepare pnpm@12.26.0 --activate \
  && pnpm install --prod --frozen-lockfile

EXPOSE 3000

CMD ["node", "/app/main.js"]
```

通过 `FROM` 继承镜像的时候，给当前镜像指定一个名字，比如 `build-stage`。

然后第一个镜像执行 build。

之后再通过 `FROM` 继承 Node 镜像创建一个新镜像。

通过 `COPY --from=build-stage` 从那个镜像内复制 `/app/dist` 的文件到当前镜像的 `/app` 下。

还要把 `package.json` 和 `pnpm-lock.yaml` 也复制过来，然后切到 `/app` 目录执行 `pnpm install --prod --frozen-lockfile`，只安装 dependencies 依赖。

这个生产阶段的镜像就指定容器跑起来执行 `node /app/main.js` 就好了。

执行 `docker build`，打上 second 标签：

```bash
docker build -t nest:second .
```

【预期输出】最终镜像只包含最后一个阶段的内容，构建日志里能看到 `COPY --from=build-stage`。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/20e72d75bbbe4c25a92550af8754ea08~tplv-k3u1fbpfcp-watermark.image?)

把之前的容器停掉，把这个跑起来：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/154f9b89aba247f5bdf4fc53189e3b69~tplv-k3u1fbpfcp-watermark.image?)

这次用 3003 端口来跑：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/219ddae5f2f74fc89eead1f94dae381c~tplv-k3u1fbpfcp-watermark.image?)

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2edb14b6b5a14db0a853e1d3fa1779a5~tplv-k3u1fbpfcp-watermark.image?)

浏览器访问下：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/485940af45b1484283a04d1e4067cc21~tplv-k3u1fbpfcp-watermark.image?)

Nest 服务跑成功了。

这时候 `/app` 下就是有 `dist` 的文件、生产阶段的 `node_modules`、`package.json` 这些文件：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cdbedb6e21ce4f22a5f2797890f81bae~tplv-k3u1fbpfcp-watermark.image?)

对比下镜像体积，明显看出有减小，少的就是 `src`、构建阶段的 `node_modules` 这些文件：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a92e698c2ad547febb914e84d86640de~tplv-k3u1fbpfcp-watermark.image?)

这就是多阶段构建的魅力。

有人会问，但现在镜像依然很大呀。那是因为我们用的基础 Linux 镜像比较大，可以换成 Alpine。这是一个 Linux 发行版，主打的就是体积小。

`dockerfile-demo/Dockerfile`

```dockerfile
FROM node:24-alpine AS build-stage

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

WORKDIR /app

COPY package.json pnpm-lock.yaml ./

RUN corepack enable \
  && corepack prepare pnpm@12.26.0 --activate \
  && pnpm install --frozen-lockfile

COPY . .

RUN pnpm build

# production stage
FROM node:24-alpine AS production-stage

COPY --from=build-stage /app/dist /app
COPY --from=build-stage /app/package.json /app/package.json
COPY --from=build-stage /app/pnpm-lock.yaml /app/pnpm-lock.yaml

WORKDIR /app

RUN corepack enable \
  && corepack prepare pnpm@12.26.0 --activate \
  && pnpm install --prod --frozen-lockfile

EXPOSE 3000

CMD ["node", "/app/main.js"]
```

`node:24-alpine` 就是使用 Alpine Linux 的 Node 24 镜像。

然后再 `docker build` 一下。

```bash
docker build -t nest:ccc .
```

【预期输出】构建完成，`docker images` 里能看到 `nest:ccc`。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/730cb68366fe4a72a8a87b3ee4aa5bab~tplv-k3u1fbpfcp-watermark.image?)

可以看到现在的镜像体积明显小了：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/31c423df1b5148f08f6c3653991280b9~tplv-k3u1fbpfcp-watermark.image?)

一般情况下，我们都会用多阶段构建加 Alpine 基础镜像。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/786525d5a5fa49e492bb70a6fc22af5d~tplv-k3u1fbpfcp-watermark.image?)

Alpine 是一种高山植物，很少的养分就能存活，很贴合体积小的含义。

如果容器启动后浏览器返回 502，先看日志：

```bash
docker logs <container-name>
```

这段命令只看容器标准输出里的启动错误。

`<container-name>` 换成你启动时写的容器名。

【预期输出】日志里能看到 Nest 的启动信息。报 `Cannot find module '/app/main.js'` 时，先确认 `dist` 里确实有 `main.js`，再检查 `CMD` 的路径。

## 参考链接

- [Docker build context](https://docs.docker.com/build/building/context/)
- [.dockerignore reference](https://docs.docker.com/reference/dockerfile/#dockerignore-file)
- [Multi-stage builds](https://docs.docker.com/build/building/multi-stage/)
- [NestJS deployment](https://docs.nestjs.com/deployment)
- [NuggetsBooklet：Nest 项目如何编写 Dockerfile](https://github.com/flylea/NuggetsBooklet/blob/master/Nest%20%E9%80%9A%E5%85%B3%E7%A7%98%E7%B1%8D/41.%20Nest%20%E9%A1%B9%E7%9B%AE%E5%A6%82%E4%BD%95%E7%BC%96%E5%86%99%20Dockerfile.md)

<!-- chapter-nav:start -->
---

← [05.02 编写第一个 Dockerfile](./043-编写第一个Dockerfile.md) · [返回教程目录](./README.md) · [05.04 Dockerfile 的五个优化点](./045-Dockerfile的五个优化点.md) →
<!-- chapter-nav:end -->
