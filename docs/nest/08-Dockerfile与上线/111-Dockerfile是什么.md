# 第 111 章 Dockerfile 是什么、构建上下文与常用指令

本机开发需要 Nest CLI、TypeScript 和源码，生产运行只需要 Node.js、生产依赖和编译后的 `dist/`。
把这两套环境放进同一个镜像，会让镜像变大，也会把编译器和开发依赖带到线上。
多阶段构建把构建环境和运行环境分开。

## 是什么：一份构建镜像的配方

Dockerfile 是一个文本文件，按顺序列出“从哪个基础镜像开始、复制哪些文件、执行哪些命令、容器用什么进程启动”。
`docker build` 读取 Dockerfile 和构建上下文，逐条执行指令，生成一个个只读层，最后得到一个镜像。
镜像不是正在运行的服务，它更像磁盘快照和启动配置的组合；`docker run` 或 Compose 的 `up` 才创建容器。

为什么需要 Dockerfile：本机 Node.js 版本、pnpm 版本、Prisma 8 CLI、系统库和编译参数可能与服务器不同。
把安装步骤写进 Dockerfile 后，构建环境可以在任何装有 Docker 的机器上复现同一份应用运行环境，不再靠手工登录服务器执行一堆命令。

最小 Node.js 应用的 Dockerfile 可以只有几行：

```dockerfile
FROM node:26-slim
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile
COPY . .
EXPOSE 3000
CMD ["node", "dist/main.js"]
```

它适合第一次理解指令，但不适合直接上生产：上下文会把 `node_modules`、`.git`、`.env` 和不必要的源码都带进去，开发依赖也会留在镜像里。
后面的章节会把它改造成可复现、体积更小、非 root 运行的镜像。

## 构建上下文不是 Dockerfile 所在目录

`docker build -t meeting-api:local .` 最后的 `.` 是构建上下文。
Docker 客户端会把上下文中的文件打包发送给构建器，Dockerfile 里的 `COPY` 只能使用上下文内的文件，不能复制 `../` 或宿主机任意绝对路径。
Dockerfile 默认位于上下文根目录的 `Dockerfile`，也可以用 `-f` 指定位置，但 `-f` 不改变上下文根目录。

上下文过大不仅构建慢，还会把敏感文件送给构建器。
用 `.dockerignore` 明确排除 `node_modules`、`dist`、`.git`、`.env*`、上传目录、日志和测试缓存。
被忽略的文件不能再用 `COPY` 取回；如果确实需要 `.env.example`，在忽略规则里用 `!.env.example` 放行。
不要把真实密钥当作 `ARG` 或 `ENV` 写进 Dockerfile，构建参数和镜像历史都可能被查看。

## Dockerfile 指令的最小知识集

| 指令 | 作用 | 常见边界 |
| --- | --- | --- |
| `FROM` | 指定基础镜像和阶段名 | 生产固定版本标签，避免 `latest` 漂移 |
| `WORKDIR` | 设置后续指令的工作目录 | 目录不存在会创建，路径相对于上一阶段 |
| `COPY` | 从构建上下文或前一阶段复制文件 | 只能复制存在的文件，不要把整个仓库无脑复制 |
| `RUN` | 在构建时执行命令并产生新层 | 安装、编译、生成契约放这里，服务启动不能放这里 |
| `ENV` | 设置镜像内默认环境变量 | 非敏感配置可以，密钥不应写入镜像 |
| `ARG` | 构建参数 | 仅构建期可用，不等于运行时保密 |
| `EXPOSE` | 声明容器监听的端口 | 只是文档，实际发布端口由 `-p` 或 Compose `ports` 决定 |
| `USER` | 切换运行用户 | 生产使用非 root，上传目录要有正确属主 |
| `CMD` | 容器默认启动命令 | exec 形式便于接收信号，可被 `docker run` 参数覆盖 |
| `ENTRYPOINT` | 容器固定入口 | 与 CMD 组合时明确参数传递，不要用 shell 形式吞掉信号 |

`CMD ["node", "dist/main.js"]` 与 `CMD node dist/main.js` 有区别：后者经过 `/bin/sh -c`，shell 会成为 1 号进程，Node 可能收不到 `SIGTERM`，容器停止时只能等超时强杀。
`ENTRYPOINT` 适合固定执行文件，`CMD` 适合默认参数；如果既想要默认命令又允许覆盖，使用 `ENTRYPOINT ["node"]` 加 `CMD ["dist/main.js"]`。
本项目直接把 Node 作为入口最简单，不必为了“看起来标准”写复杂脚本。

`EXPOSE 3000` 不会把端口开放到宿主机，也不能替代防火墙。
应用必须监听 `0.0.0.0`，这样容器外才能通过端口映射访问；监听 `127.0.0.1` 只接受容器内回环连接，Nginx 或宿主机都连不上。

## 一条 RUN 与缓存层

每条指令生成一层，层有缓存。
修改后面的源码不会让前面的依赖安装层失效，修改 `package.json` 或锁文件则会让依赖层及其后所有层重建。
将频繁变化的源码放在后面，将变化较少的依赖清单和安装命令放在前面，是 Dockerfile 缓存的核心。

合并 `RUN` 指令可以减少层数，但不应为了层数把调试工具和日志全部吞掉。
安装完成后清理包管理器缓存要写在同一个 `RUN` 里，否则删除发生在下一层，前一层仍然包含缓存文件。
对 Node.js 项目，优先使用 `pnpm install --frozen-lockfile`，确保锁文件与清单一致；要让构建可复现，还应固定基础镜像版本和 pnpm 版本。

构建时遇到网络失败，要区分镜像源不可达、锁文件不一致和包不存在。
镜像源可作为构建参数配置，但不要把私有 registry 的认证令牌写进镜像层；私有依赖可以在构建器中通过 secret mount 临时读取，或在 CI 里预构建缓存。
教程示例使用公开依赖，不依赖私有源。

## 构建、检查和运行的最小闭环

```bash
docker build -t meeting-api:local .
docker image inspect meeting-api:local --format '{{.Config.User}} {{json .Config.Cmd}}'
docker run --rm -p 127.0.0.1:3000:3000 meeting-api:local
```

第二条命令用于确认镜像的默认用户和启动命令，`{{...}}` 是 Go 模板语法，不会修改镜像。
运行容器前先确认应用不需要数据库也能启动健康接口，或提供临时数据库容器和 `DATABASE_URL`。
如果应用一启动就连接数据库失败退出，问题不一定是镜像，可能是没有数据库或地址写成了 `127.0.0.1`。

镜像是不可变的发布单元。
每次构建后用版本号或 Git 提交 SHA 打标签，例如 `meeting-api:2026-12-25` 或 `meeting-api:sha-<commit>`；不要只用 `latest`，否则无法知道线上跑的是哪份代码，也无法准确回滚。

## 构建阶段和运行阶段各做什么

构建阶段使用完整的 Node.js 镜像，安装 pnpm、依赖和源码，执行 Prisma 契约生成与 Nest 构建。
运行阶段只复制构建产物和生产依赖，创建非 root 用户，再启动 `node dist/main.js`。

![多阶段构建把 builder 阶段和 runtime 阶段分开](../assets/28-multistage-build.png)

*图 1：builder 阶段保留编译器、源码和开发依赖；runtime 阶段只保留 Node.js、生产依赖和 `dist/`。*
*层顺序决定依赖安装能否复用缓存。*

镜像层按 Dockerfile 指令从上到下生成。
`COPY package.json pnpm-lock.yaml` 在复制源码之前，依赖没有变化时，pnpm 安装这一层可以复用。
`COPY src` 放在后面，改业务代码只会让后续构建层失效。

## 写出可复现的 Dockerfile

示例工程根目录的 `Dockerfile` 使用 `node:26-slim`，先构建契约和代码，再裁剪开发依赖：

```dockerfile
FROM node:26-slim AS builder

RUN npm install -g pnpm@12.28.0
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm install --frozen-lockfile

COPY tsconfig.json tsconfig.build.json nest-cli.json prisma.config.ts ./
COPY prisma ./prisma
COPY src ./src

RUN pnpm db:emit && pnpm build

FROM builder AS db-init

FROM builder AS prod-deps
RUN pnpm prune --prod

FROM node:26-slim AS runtime

ENV NODE_ENV=production
WORKDIR /app

RUN mkdir -p /app/uploads && chown -R node:node /app
COPY --from=builder --chown=node:node /app/package.json ./package.json
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=prod-deps --chown=node:node /app/dist ./dist

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health/live').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/main.js"]
```

`pnpm db:emit` 必须在 `pnpm build` 前执行。
Nest 构建会复制 `contract.json`，但契约声明和生成物需要先生成，否则编译或运行阶段会找不到对应的类型和 JSON。
`prod-deps` 阶段执行 `pnpm prune --prod`，删除 `typescript`、`@nestjs/cli`、`prisma` 等开发依赖；`db-init` 阶段保留这些依赖，方便 Compose 单独执行一次练习库同步。

`USER node` 使用官方镜像自带的非 root 用户。
应用监听 `0.0.0.0:3000`，不能只监听容器内的 `127.0.0.1`。
`CMD` 使用 exec 形式，Node.js 会成为容器主进程，可以直接接收 `SIGTERM`，便于优雅退出。

## 用 .dockerignore 控制构建上下文

Docker 会把构建上下文里的文件发送给 daemon。
`node_modules/`、`dist/`、`.git/`、本地 `.env` 和上传目录都没有必要进入上下文，尤其不要把密钥打进镜像。
示例的 `.dockerignore`：

```text
node_modules
dist
.git
.env
.env.*
!.env.example
!.env.production.example
uploads
coverage
*.log
*.tsbuildinfo
```

构建并检查镜像：

```bash
docker build -t meeting-booking-api:2026-12-25 .
docker image ls meeting-booking-api
docker image inspect meeting-booking-api:2026-12-25 \
  --format '{{.Config.User}} {{json .Config.Cmd}}'
```

构建完成后，镜像信息像下面这样：

```text
[+] Building ... FINISHED
REPOSITORY             TAG          IMAGE ID       CREATED         SIZE
meeting-booking-api    2026-12-25   ...            ...             ...
node ["node","dist/main.js"]
```

镜像 ID 和大小取决于依赖与基础镜像。
`User` 是 `node`，`Cmd` 是 `["node","dist/main.js"]`，说明运行时不会再经过 shell，也不会以 root 身份启动应用。

## 构建失败和运行失败怎样恢复

`ERR_PNPM_OUTDATED_LOCKFILE` 表示 `package.json` 和锁文件不一致，在开发机执行 `pnpm install` 更新锁文件后再构建，不要在生产构建里改用 `--no-frozen-lockfile` 碰运气。
`COPY failed: file not found` 表示构建上下文缺少文件，先确认在 `apps/nest_example` 目录执行 `docker build`，并检查 `.dockerignore` 是否排除了必需文件。

`Prisma contract emit` 失败时，检查 `prisma.config.ts` 和 `prisma/contract.prisma` 是否复制进 builder 阶段，以及环境里是否能安装对应版本的 CLI。
`pnpm build` 成功但容器启动时报 `contract.json` 找不到，检查 `dist/generated/prisma8/` 是否在本地产物中，确保构建前执行过 `pnpm db:emit`，并且运行阶段复制的是整个 `dist`。

容器启动后立刻退出，用 `docker logs <容器名>` 看配置校验错误。
应用需要 `DATABASE_URL`，数据库地址不能写 `127.0.0.1` 指向另一个容器。
上传目录报权限错误时，检查容器内 `node` 用户是否有目录写权限；不要把 `/app` 整体改成 777，应该给专用卷正确设置属主。

现在镜像已经能独立运行，但一个完整后端还需要 PostgreSQL、Redis、网络和启动顺序。
下一章用 Docker Compose 把这些服务编排在一起。

## 本章小结

多阶段构建把编译环境和运行环境分开，builder 阶段执行契约生成、构建和依赖裁剪，runtime 阶段只保留 Node.js、生产依赖与 `dist/`。
依赖清单先复制以利用层缓存，`.dockerignore` 排除源码版本库、密钥和本地产物。
应用使用非 root 用户，监听 `0.0.0.0`，用 exec 形式启动以便处理信号。

## 参考链接

- [Docker Docs: Multi-stage builds](https://docs.docker.com/build/building/multi-stage/)
- [Docker Docs: Dockerfile reference](https://docs.docker.com/reference/dockerfile/)
- [Docker Docs: .dockerignore](https://docs.docker.com/build/building/context/#dockerignore-files)
- [Node.js Docker Best Practices](https://github.com/nodejs/docker-node/blob/main/docs/BestPractices.md)

---

← [第 110 章 大文件流式下载](../07-异步Redis与文件/110-大文件流式下载.md) · [返回教程目录](../README.md) · [第 112 章 多阶段构建、缓存与生产镜像](112-多阶段构建与镜像优化.md) →
