# 05.04 Dockerfile 的五个优化点

05.03 的镜像能启动，但通常还不好用：镜像 1GB 以上，CI 每次重装依赖，扫描报告一屏 HIGH。

功能没改，成本都花在 Dockerfile 上。三笔账可以分开算：

- 体积：影响拉取、存储和扫描的时间。
- 构建时间：取决于层缓存命中率。
- 攻击面：镜像里每个包都算，编译器、shell、包管理器都在内。

下面五个改动按收益从高到低排。每个先说躲什么坑，再给做法。

## 先量，别猜

改之前先看钱花在哪。按层拆体积：

```bash
docker image ls meeting-booking
docker history --format '{{.Size}}\t{{.CreatedBy}}' meeting-booking:1.0.0 | head -20
```

`history` 按层列出体积和创建命令，最大的那层通常就是依赖安装或构建。先看这行，再决定优化哪里。

```text
1.1GB  meeting-booking:1.0.0
480MB  RUN /bin/sh -c corepack enable && pnpm install --frozen-lockfile
...
```

（本机无 Docker，数字只表示量级。）

`pnpm install` 那层最大，因为里面除了生产依赖，还有 devDependencies 和 pnpm store。`pnpm build` 那层装着 `dist` 和编译中间产物。先看清哪层最大，再决定动哪里。

构建时间也能量。`--progress=plain` 会打印每一步的 `DONE 3.8s`。把最慢的几步对回 Dockerfile，就知道该改哪一行。

## 五个改动

### 一、多阶段构建：运行镜像只留运行需要的东西

多阶段构建是在一个 Dockerfile 里写多个 `FROM`。每个 `FROM` 开一个阶段，最后一个阶段只复制前面阶段的产物。

单阶段写法通常是这样：

```dockerfile
FROM node:24-alpine
WORKDIR /app
COPY . .
RUN corepack enable && pnpm install --frozen-lockfile && pnpm build
CMD ["node", "dist/main.js"]
```

它能跑，但最终镜像里同时有 TypeScript、Nest CLI、测试框架和 `.git`。这些文件运行时用不到，却会增加体积、拉长扫描时间，还多出一批 CVE。

拆成多阶段后，runner 只拿三样东西：

```dockerfile
FROM node:24-alpine AS runner
WORKDIR /app
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
USER node
CMD ["node", "dist/main.js"]
```

`COPY --from=阶段名` 表示从那个阶段复制。没被点名的目录不会进最终镜像。它们没有被删掉，只是从来没进去。

05.03 的完整 Dockerfile 把 deps、build、prod-deps、runner 分成了四段。改业务代码只重跑 build，改依赖才重跑 deps 和 prod-deps。

判断有没有真的分离，看运行镜像里有什么：

```bash
docker run --rm --entrypoint sh meeting-booking:1.0.0 -c 'ls -1 /app'
```

运行镜像里应该只有 `dist`、`node_modules` 和 `package.json`。多出 `src` 或 `tsconfig.json`，说明复制多了。

```text
dist
node_modules
package.json
```


看到 `src`、`tsconfig.json`、`prisma/`，说明复制多了。体积只告诉你结果，`ls /app` 能告诉你原因。

调试构建阶段不用改 Dockerfile：

```bash
docker build --target build -t meeting-booking:debug .
```

这条命令停在 build 阶段，可以进去看 `dist` 和 Prisma 产物有没有生成。

![图 05.04-1 运行时不需要的 ssh、vim 不要装进镜像](../../assets/0504-2-remove-deps.png)

> **图 05.04-1** Docker 官方示例：运行时用不到的 `ssh`、`vim` 直接删掉，安装依赖时加 `--no-install-recommends`。图源：[Docker Blog, “Intro Guide to Dockerfile Best Practices”](https://www.docker.com/blog/intro-guide-to-dockerfile-best-practices/)

### 二、把变化慢的层放前面，再给依赖仓库挂缓存

Docker 的层有顺序。前面一层变了，后面所有层都失效；前面没变，后面可以直接用缓存。

所以规则只有一句：输入变化慢的层放前面，变化快的放后面。

```dockerfile
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build
```

改一个 `.ts` 文件，`COPY . .` 和 `pnpm build` 重跑，`pnpm install` 仍然命中缓存。反过来写，每次改代码都要重装依赖。

`pnpm-workspace.yaml` 不能漏。pnpm 12 的 `minimumReleaseAge`、`allowBuilds` 都写在这里。少复制一个文件，依赖层可能显示“命中缓存”，装出来的树却和本地不同。这种问题比直接报错更难查。

pnpm 还有一层可以省。包已经下载过，但每次构建的容器都是新的，全局 store 不在。BuildKit 的 cache mount 能把 store 挂进来：

```dockerfile
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir=/pnpm/store
```

`--mount=type=cache` 的目录只在构建期可见，不写进镜像层。依赖下载一次，后面的构建直接复用，镜像体积不变。Docker Engine 23.0 起，Linux 上默认使用 BuildKit；旧 builder 可以用 `DOCKER_BUILDKIT=0` 显式退回。

验证缓存有没有命中，看 `CACHED`：

```bash
docker build --progress=plain -t meeting-booking:1.0.0 .
```

第二次构建时，`pnpm install` 那层如果显示 `CACHED`，说明依赖缓存命中；显示 `DONE` 才是重新执行。

```text
#9  [deps 3/3] RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install ...
#9  CACHED
#13 [build 5/5] RUN pnpm build
#13 DONE 3.8s
```


第二次构建时 `pnpm install` 显示 `CACHED`，说明 store 命中。如果仍然完整跑一遍，先确认两次构建用的是同一个 builder，`id=pnpm-store` 也没改过。

cache mount 只在本地有效。CI 的 runner 每次都是新机器，要显式导出和导入缓存：

```bash
docker buildx build \
  --cache-from type=registry,ref=registry.example.com/meeting-booking:buildcache \
  --cache-to type=registry,ref=registry.example.com/meeting-booking:buildcache,mode=max \
  -t meeting-booking:1.0.0 .
```

没有这一步，本地命中的缓存在 CI 里用不上。registry cache 要设读写权限，别让不受信任的构建往里写。构建参数里带 token 时，即使不落盘，也可能留在构建记录里。

### 三、选基础镜像：先看能不能跑，再看大小

“越小越好”不成立。alpine 体积小，但用的是 musl libc。项目里有原生模块时，换过去可能报 `Error relocating` 或 `invalid ELF header`。

libc 是程序调用 Linux 内核的接口。glibc 和 musl 是两套实现。原生模块按其中一套编译，换到另一套就跑不起来。

先查依赖里有没有原生模块：

```bash
find node_modules -name '*.node' -print | head
```

有输出就说明有原生扩展。先在 musl 镜像里跑一次 `node -e "require('那个包')"`。报错就换回 glibc 的 `slim`。`bcryptjs` 是纯 JS，不受影响；`sharp` 和带 C++ 扩展的数据库驱动要实测。

常见基础镜像的差别：

| 镜像 | 体积（约） | libc | 有 shell | 适合 |
| --- | --- | --- | --- | --- |
| `node:24` | 1.1GB | glibc | 有 | 本地排障、需要编译工具 |
| `node:24-slim` | 200MB | glibc | 有 | 有原生模块的生产镜像 |
| `node:24-alpine` | 130MB | musl | 有 | 纯 JS 依赖 |
| distroless Node 镜像 | 80–130MB | glibc | 无 | 安全要求高、排障靠日志 |

体积是近似值，会随镜像版本浮动。要精确比较，自己跑一次 `docker image ls`。

Prisma 8 的运行时以 JS 为主，但 CLI 和迁移工具可能带原生依赖。迁移不该放进运行镜像，这也是原因之一。

distroless 的代价要提前算。它没有 `wget`，`HEALTHCHECK` 得用 Node 的 `fetch` 写，或者交给 Kubernetes 探针。它也没有 shell，出问题只能看日志和指标。省下的几十 MB 值不值，取决于你的排障流程。

### 四、锁 digest：tag 会变，digest 不会

`node:24-alpine` 比 `node:24` 具体，但 tag 仍然可以被重新推送。同一个 tag，今天和下周可能指向不同的 manifest。昨天能构建，今天重新构建就换了一批底层文件。

digest 是镜像内容的哈希，指向具体的一份内容。tag 留给人看，digest 负责锁内容。

先拿 digest：

```bash
docker image inspect node:24-alpine --format '{{index .RepoDigests 0}}'
```

输出是 `node@sha256:...` 的完整摘要。把它接在 tag 后面，`FROM` 才会锁到同一份内容。

```text
node@sha256:9f2a6c1e...（64 位十六进制，示例）
```


把它接在 tag 后面：

```dockerfile
FROM node:24-alpine@sha256:<64位摘要>
```

不要手抄半截，也别写省略号。少一位就报 `invalid reference format`。

多架构镜像的 digest 是 manifest list 的哈希。`FROM` 会按当前平台选具体镜像，所以同一个 Dockerfile 在 arm64 和 amd64 上都能构建。

![图 05.04-2 latest 是滚动标签，应改用具体版本](../../assets/0504-1-specific-tags.png)

> **图 05.04-2** Docker 官方示例：`latest` 是滚动标签，`FROM` 应写到具体版本。图源：[Docker Blog, “Intro Guide to Dockerfile Best Practices”](https://www.docker.com/blog/intro-guide-to-dockerfile-best-practices/)

digest 和 lockfile 管的是两件事。`pnpm-lock.yaml` 锁 npm 包的版本，digest 只锁基础镜像。两个都要。

锁完 digest，升级变成一个明确的动作：Renovate 或 Dependabot 提 PR，CI 重新构建、扫描、合并。tag 自动漂移的问题没了，代价是定期处理升级 PR。

digest 也锁不住所有东西。`apk add` 装的系统包、`pnpm install` 按 lockfile 拉的包、`apt-get update` 的结果，都不在 digest 里。要可复现，还得提交 lockfile，并把 `apt-get update && apt-get install` 写进同一层。

### 五、收权限：非 root、只读根文件系统、持续扫描

默认 `docker run` 给容器 root 用户、一组 capability 和一个可写的根文件系统。应用只需要监听 3000 和读文件，其他权限都是多余的。

`USER node` 管“以谁的身份跑”。capability 管“这个身份还能做什么”。两个都要收。

Dockerfile 里先切用户，05.03 已经做过。运行参数再收一轮：

```bash
docker run -d --name meeting-booking \
  --read-only --tmpfs /tmp \
  --cap-drop=ALL \
  --security-opt no-new-privileges \
  --init \
  -p 3000:3000 \
  meeting-booking:1.0.0
```

- `--read-only` 把根文件系统挂成只读，应用只能写显式挂载的 `/tmp`。Nest 往 stdout 打日志，所以能跑；代码往 `./logs` 写文件时会报 `EROFS`。
- `--cap-drop=ALL` 去掉所有 Linux capability。监听 1024 以上端口不需要 `NET_BIND_SERVICE`。真要监听 80，在前面放反向代理。
- `--security-opt no-new-privileges` 阻止程序通过 setuid 提权。
- `--init` 注入一个小型 init 作为 PID 1，负责回收孤儿进程和转发信号。

再补两个稳定性参数。`--memory=512m` 让超限的容器被内核 OOM killer 干掉，不拖垮宿主机。`--pids-limit=256` 挡住 fork 炸弹。Node 24 会读 cgroup 的内存上限来定堆大小，cgroup 在 05.05 讲；一个容器跑多个进程时，显式 `--max-old-space-size` 更可控。

验证参数真的生效：

```bash
docker inspect --format '{{.HostConfig.ReadonlyRootfs}} {{.HostConfig.CapDrop}}' meeting-booking
docker exec meeting-booking id -u
```

`inspect` 确认根文件系统只读、capability 已清空，`id -u` 确认进程不是 root。三项都通过，权限才算收紧。

```text
true [ALL]
1000
```


最后把扫描放进 CI：

```bash
trivy image --severity HIGH,CRITICAL --exit-code 1 meeting-booking:1.0.0
```

`--exit-code 1` 让有高危漏洞的构建直接失败。没有 Trivy 就用 Desktop 自带的 `docker scout cves meeting-booking:1.0.0`。规则要提前定：哪些级别必须修、哪些可以接受、谁来决定。没有规则，扫描报告没人看。

## 五个改动怎么排

多阶段和层缓存立刻改善构建体验，几乎不用权衡。基础镜像要在体积、兼容性和排障能力之间选。digest 用维护成本换可复现。只读根文件和 capability 裁剪可能暴露应用里原本被掩盖的写文件行为，得先改代码再上线。

先做什么，看一次 `--progress=plain` 的构建日志和扫描报告。最慢的两层、CVE 最多的两个包，就是答案。

顺序上，先做多阶段和缓存，再看体积和扫描结果，最后加权限限制。反过来先上 `--read-only`，很可能被临时文件写到满屏报错，然后整个安全方案被回滚。

镜像是怎么一层层叠出来的，内核又是怎么隔离容器的，下一节往下挖。


<!-- chapter-nav:start -->
---

← [05.03 Nest 项目如何编写 Dockerfile](03-Nest项目如何编写Dockerfile.md) · [返回教程目录](../../README.md) · [05.05 Docker 是怎么实现的](05-Docker是怎么实现的.md) →
<!-- chapter-nav:end -->
