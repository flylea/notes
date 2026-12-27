## 补充：Dockerfile 是什么、构建上下文与常用指令

本机开发需要 Nest CLI、TypeScript 和源码，生产运行只需要 Node.js、生产依赖和编译后的 `dist/`。
把这两套环境放进同一个镜像，会让镜像变大，也会把编译器和开发依赖带到线上。
多阶段构建把构建环境和运行环境分开。

#### 是什么：一份构建镜像的配方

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

#### 构建上下文不是 Dockerfile 所在目录

`docker build -t meeting-api:local .` 最后的 `.` 是构建上下文。
Docker 客户端会把上下文中的文件打包发送给构建器，Dockerfile 里的 `COPY` 只能使用上下文内的文件，不能复制 `../` 或宿主机任意绝对路径。
Dockerfile 默认位于上下文根目录的 `Dockerfile`，也可以用 `-f` 指定位置，但 `-f` 不改变上下文根目录。

上下文过大不仅构建慢，还会把敏感文件送给构建器。
用 `.dockerignore` 明确排除 `node_modules`、`dist`、`.git`、`.env*`、上传目录、日志和测试缓存。
被忽略的文件不能再用 `COPY` 取回；如果确实需要 `.env.example`，在忽略规则里用 `!.env.example` 放行。
不要把真实密钥当作 `ARG` 或 `ENV` 写进 Dockerfile，构建参数和镜像历史都可能被查看。

#### Dockerfile 指令的最小知识集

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

#### 一条 RUN 与缓存层

每条指令生成一层，层有缓存。
修改后面的源码不会让前面的依赖安装层失效，修改 `package.json` 或锁文件则会让依赖层及其后所有层重建。
将频繁变化的源码放在后面，将变化较少的依赖清单和安装命令放在前面，是 Dockerfile 缓存的核心。

合并 `RUN` 指令可以减少层数，但不应为了层数把调试工具和日志全部吞掉。
安装完成后清理包管理器缓存要写在同一个 `RUN` 里，否则删除发生在下一层，前一层仍然包含缓存文件。
对 Node.js 项目，优先使用 `pnpm install --frozen-lockfile`，确保锁文件与清单一致；要让构建可复现，还应固定基础镜像版本和 pnpm 版本。

构建时遇到网络失败，要区分镜像源不可达、锁文件不一致和包不存在。
镜像源可作为构建参数配置，但不要把私有 registry 的认证令牌写进镜像层；私有依赖可以在构建器中通过 secret mount 临时读取，或在 CI 里预构建缓存。
教程示例使用公开依赖，不依赖私有源。

#### 构建、检查和运行的最小闭环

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

#### 构建阶段和运行阶段各做什么

构建阶段使用完整的 Node.js 镜像，安装 pnpm、依赖和源码，执行 Prisma 契约生成与 Nest 构建。
运行阶段只复制构建产物和生产依赖，创建非 root 用户，再启动 `node dist/main.js`。

![多阶段构建把 builder 阶段和 runtime 阶段分开](../../assets/28-multistage-build.png)

*图 1：builder 阶段保留编译器、源码和开发依赖；runtime 阶段只保留 Node.js、生产依赖和 `dist/`。*
*层顺序决定依赖安装能否复用缓存。*

镜像层按 Dockerfile 指令从上到下生成。
`COPY package.json pnpm-lock.yaml` 在复制源码之前，依赖没有变化时，pnpm 安装这一层可以复用。
`COPY src` 放在后面，改业务代码只会让后续构建层失效。

#### 写出可复现的 Dockerfile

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

#### 用 .dockerignore 控制构建上下文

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

#### 构建失败和运行失败怎样恢复

`ERR_PNPM_OUTDATED_LOCKFILE` 表示 `package.json` 和锁文件不一致，在开发机执行 `pnpm install` 更新锁文件后再构建，不要在生产构建里改用 `--no-frozen-lockfile` 碰运气。
`COPY failed: file not found` 表示构建上下文缺少文件，先确认在 `apps/nest_example` 目录执行 `docker build`，并检查 `.dockerignore` 是否排除了必需文件。

`Prisma contract emit` 失败时，检查 `prisma.config.ts` 和 `prisma/contract.prisma` 是否复制进 builder 阶段，以及环境里是否能安装对应版本的 CLI。
`pnpm build` 成功但容器启动时报 `contract.json` 找不到，检查 `dist/generated/prisma8/` 是否在本地产物中，确保构建前执行过 `pnpm db:emit`，并且运行阶段复制的是整个 `dist`。

容器启动后立刻退出，用 `docker logs <容器名>` 看配置校验错误。
应用需要 `DATABASE_URL`，数据库地址不能写 `127.0.0.1` 指向另一个容器。
上传目录报权限错误时，检查容器内 `node` 用户是否有目录写权限；不要把 `/app` 整体改成 777，应该给专用卷正确设置属主。

现在镜像已经能独立运行，但一个完整后端还需要 PostgreSQL、Redis、网络和启动顺序。
下一章用 Docker Compose 把这些服务编排在一起。

# Nest生产镜像与多阶段构建

开发镜像可以包含源码、TypeScript 编译器和开发依赖，生产镜像只需要 Node.js、生产依赖和编译后的 `dist/`。
多阶段构建让构建环境和运行环境分开，既减小镜像体积，也减少攻击面。

![多阶段构建把 builder 与 runtime 分开](../../assets/28-multistage-build.png)

*图 1：builder 阶段安装依赖、生成契约并编译，runtime 阶段只复制生产所需文件。*

## 一个可复现的 Dockerfile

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
CMD ["node", "dist/main.js"]
```

`pnpm db:emit` 必须在 `pnpm build` 前执行，因为 Nest 构建会复制 `contract.json`，而契约类型和运行时元数据需要先生成。
`prod-deps` 执行 `pnpm prune --prod` 删除 TypeScript、Nest CLI 和 Prisma CLI 等开发依赖。
`runtime` 只复制 `package.json`、`node_modules` 和 `dist/`，不再包含源码和构建缓存。

## 层顺序和缓存

Docker 每一层有输入哈希，`COPY package.json pnpm-lock.yaml` 未改变时，`pnpm install` 层可以复用。
先复制依赖清单再复制源码，修改业务代码不会导致每次重新下载所有依赖。

`.dockerignore` 排除构建上下文里不需要的文件：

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

不要把 `.env`、私钥、证书和本地数据库文件放进镜像。

## 进程、信号和健康检查

`CMD ["node", "dist/main.js"]` 使用 exec 形式，Node.js 成为容器 1 号进程，可以直接接收 `SIGTERM`。
不要在入口写 `sh -c "node ..."`，否则信号可能停在 shell，应用无法优雅退出。

```dockerfile
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health/live').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
```

`USER node` 使用官方镜像自带非 root 用户，应用监听 `0.0.0.0:3000`。
不要把 `/app` 改成 777，应该给上传目录或卷设置正确属主。
镜像标签使用不可变版本号，不要只依赖 `latest`。

## 为什么用多阶段：把构建工具留在构建阶段

单阶段镜像执行 `pnpm install` 会安装 Nest CLI、TypeScript、类型定义、Prisma 8 契约生成器和测试工具，这些依赖只在编译时需要，运行时用不到。
把 `node_modules` 整体复制进运行镜像，镜像会变大、启动扫描更慢，也增加依赖漏洞面。
多阶段构建用同一个 Dockerfile 定义 builder、prod-deps 和 runtime，阶段之间只通过 `COPY --from=<stage>` 传递明确产物。

`builder` 阶段的职责是安装全部依赖、复制源码与契约、生成 Prisma 客户端或元数据、编译 `dist/`。
`prod-deps` 在 builder 基础上执行 `pnpm prune --prod`，保留生产依赖。
`runtime` 从干净的基础镜像开始，只复制 `package.json`、裁剪后的 `node_modules` 和 `dist/`。
这样即使 builder 中安装了编译器、保留了源码和缓存，最终镜像也不包含它们。

阶段名只是 Dockerfile 内部名称，不会自动出现在镜像里。
`docker build --target builder .` 可以调试构建阶段，`--target runtime` 只构建运行时阶段。
Compose 中 `target: db-init` 则复用保留开发依赖的阶段执行一次性初始化任务，这意味着同一个 Dockerfile 可以服务多种运行角色，而不必维护多份安装脚本。

## 减少体积，不牺牲可诊断性

体积优化不是把镜像压到越小越好。
删除构建工具之前先确认运行需要哪些文件：Prisma 8 运行时是否需要生成物、时区数据、证书包、字体或本地化资源；NestJS 的 `dist/` 是否包含 `contract.json` 和模板文件；图片处理或 PDF 库是否需要系统动态库。
`node:26-slim` 已经去掉了编译工具链，若应用依赖原生模块，需要检查模块是否有对应平台的预编译包或系统库。

基础镜像选择要在体积、稳定性和维护成本之间权衡。
`alpine` 镜像更小，但 musl 与 glibc 的差异可能让原生模块无法运行；`slim` 基于 Debian，兼容性通常更稳。
不要把整个 `/app` 的所有文件复制到 runtime，也不要直接 `COPY --from=builder /app/node_modules` 后再手工删除几个目录，锁文件与裁剪规则容易失配。

查看体积的合理方式是构建后进行分层检查：

```bash
docker build --target runtime -t meeting-api:check .
docker images meeting-api:check
docker history meeting-api:check
```

`docker history` 只显示层大小和创建命令，不会告诉你某层里每个文件的用途。
需要更细分析时使用 `docker scout`、`dive` 等工具，或解压导出镜像检查路径。
不要把生产镜像改成 scratch 空镜像再塞一个 Node 二进制，调试、时区、证书和信号处理都需要额外维护；对初学者和中小项目，基于官方 Node 镜像的 slim 运行时更可靠。

## 构建缓存与可复现性

Dockerfile 指令顺序决定缓存命中。
`COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./` 后立刻 `pnpm install --frozen-lockfile`，只有依赖清单变化时才重新安装；把 `COPY src ./src` 放到安装之后，业务代码改动不会使依赖层失效。
`COPY . .` 放在最前面会把所有源码变化都带入依赖层，构建会很慢。

构建缓存也受构建参数影响。
`ARG NODE_ENV` 改变会使后续层失效；`--no-cache` 会忽略缓存从零构建。
CI 中可以使用 BuildKit 缓存导出或 registry cache，把依赖层缓存保存下来，但缓存只优化速度，不改变镜像内容。
验证可复现性时用同一锁文件在两个干净构建器上构建，比对包版本和生成物，而不是只比较镜像 ID，因为时间戳和构建元数据可能不同。

`pnpm-lock.yaml` 必须提交，`pnpm install` 不能在 CI 中自动改写锁文件。
更新依赖时在开发分支执行安装、提交锁文件并让构建通过，生产构建使用 `--frozen-lockfile` 遇到不一致直接失败，避免线上悄悄使用与测试不同的版本。
同样的原则适用于 Prisma 8 契约生成物：构建前生成，构建产物随镜像发布，不能启动时猜版本。

## 运行时安全基线

运行时只保留必要的生产依赖和非 root 用户。
`USER node` 后，应用不能写 `/usr`、`/app` 中 root 属主的目录，只能写明确授权的 `/app/uploads` 或挂载卷。
容器内不放 SSH 密钥、云凭据、`.env` 文件和源代码；配置从运行时环境变量或 secret 文件注入。
不要为了“方便进入容器改配置”在运行时镜像里安装 curl、vim、git 等工具，它们增加攻击面，排障可以使用只读调试容器或宿主机的 `docker exec`。

能力最小化还包括文件系统权限、Linux capabilities 和只读根文件系统。
Compose 可以设置 `read_only: true`，再为需要写的缓存和上传目录挂 tmpfs 或卷；不过 NestJS 的某些库可能在 `/tmp` 写临时文件，启用前要逐个路径验证。
不要在教程里盲目加一堆安全参数导致应用无法启动，先从非 root、无密钥、最小依赖、明确卷权限四条做起。

镜像扫描可以发现基础镜像和生产依赖中的已知漏洞，但扫描结果需要结合版本和可达性判断。
发现高危漏洞时优先升级基础镜像或依赖并重建，不要只打一个“忽略漏洞”的标签。
Prisma 8 与 Node.js 版本有兼容要求，升级一个包时同时检查引擎、原生依赖和构建阶段，避免构建成功而运行时失败。

## 从构建到发布的检查思路

构建成功后，镜像应当有可追溯的标签、明确的启动命令和健康检查。
发布前在本地或测试环境用与生产相同的环境变量运行它，确认 `GET /api/health/live` 可访问、`/api/health/ready` 能反映数据库状态、应用监听 `0.0.0.0`、上传目录可写且权限正确。
容器日志写到 stdout/stderr，便于 `docker logs` 和集中采集。

不要在镜像内运行多个进程管理器来同时启动 API、Worker 和 cron；每个角色一个容器，使用 Compose 的不同服务或平台的任务调度。
这样某个角色崩了不会拖垮整个容器，CPU 和内存也能分别限制。
单实例练习可以接受彼此较近的组件共处一个 Compose，但不要把 PM2 当作多进程高可用的替代品，更不要把数据库打进 API 容器。

发布后观察启动时间、内存、CPU、健康状态和错误日志。
镜像优化最终体现在更快的构建与拉取、更小的磁盘占用、更少的漏洞和更清晰的故障边界，而不是单纯追求一个很小的镜像数字。

## 本章小结

多阶段构建把编译依赖和运行时分开，先复制依赖清单利用缓存，`.dockerignore` 排除源码版本库、密钥和本地产物。
运行时只保留生产依赖和 `dist/`，使用非 root 用户、`0.0.0.0` 监听和 exec 形式启动，以便处理信号和健康检查。

## 参考链接

- [Docker Docs: Multi-stage builds](https://docs.docker.com/build/building/multi-stage/)
- [Docker Docs: Dockerfile reference](https://docs.docker.com/reference/dockerfile/)
- [Node.js Docker Best Practices](https://github.com/nodejs/docker-node/blob/main/docs/BestPractices.md)
- [菜鸟教程：Dockerfile](https://www.runoob.com/docker/docker-dockerfile.html)

---

← [第 111 章 Dockerfile 是什么、构建上下文与常用指令](./09-Nest生产镜像与多阶段构建.md) · [返回教程目录](../../README.md) · [第 113 章 Docker Compose 是什么与基础用法](./10-Compose编排API、PostgreSQL与Redis.md) →
