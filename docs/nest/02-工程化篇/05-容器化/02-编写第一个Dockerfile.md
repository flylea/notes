# 05.02 编写第一个 Dockerfile

只把 `server.js` 和 `package.json` 打成 `tar.gz`，换一台机器就可能报 `SyntaxError: Unexpected token 'with'`。开发机是 Node 22，目标机器是 Node 18，代码里用了 ESM 的 JSON 导入属性。

代码没变，变的是运行环境。Dockerfile 把源码、运行环境和启动方式写进一份可重复执行的文本，`docker build` 出来的镜像在谁的机器上都一样。完整指令表见 [Dockerfile reference](https://docs.docker.com/reference/dockerfile/)。

这一节从一个小服务开始，写完第一份 Dockerfile。宿主机部分在 `apps/docker_first` 里跑过，HTTP 响应和退出日志标为【实测】；本机没有 Docker，构建和容器相关结果标为【预期输出】。

## 先写服务，先在宿主机跑通

把依赖拿掉，只留 Node 标准库，这样出问题时范围最小。目录长这样：

```text
docker-first/
├── .dockerignore
├── Dockerfile
├── package.json
└── server.js
```

`package.json` 里最关键的是 `"type": "module"`，Node 靠它把 `.js` 当 ESM 解析；`engines` 只是给人看的约束，Docker 构建时不会检查。

```json
{
  "name": "docker-first",
  "private": true,
  "type": "module",
  "scripts": { "start": "node server.js" },
  "engines": { "node": ">=22.12.0" }
}
```

`server.js` 提供一个 `/health`，其余路径 404，并且显式监听 `0.0.0.0`：

```js
import { createServer } from 'node:http';

const port = Number(process.env.PORT ?? 3000);
const startedAt = Date.now();

const server = createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', uptime: Math.round((Date.now() - startedAt) / 1000) }));
    return;
  }
  res.writeHead(404, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error: 'not found' }));
});

server.listen(port, '0.0.0.0', () => console.log(`listening on 0.0.0.0:${port}`));

const shutdown = (signal) => {
  console.log(`${signal} received, closing`);
  server.close((error) => {
    if (error) {
      console.error(error);
      process.exit(1);
    }
    process.exit(0);
  });
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
```

`0.0.0.0` 这行在容器里很关键。只监听 `127.0.0.1`，端口映射从容器外进来也连不上；监听 `0.0.0.0` 才会接受所有网卡的连接。先在宿主机验证：

```bash
PORT=3100 node server.js
```

```text
listening on 0.0.0.0:3100
```

```bash
curl -s http://localhost:3100/health
# {"status":"ok","uptime":1}
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3100/nope
# 404
kill -TERM $(lsof -ti:3100)
# 进程输出 SIGTERM received, closing
```

跳过这一步，容器起不来时，你分不清是代码、镜像还是端口的问题。

练习项目在 `apps/docker_first`，`package.json` 里只留一个 `start` 脚本，构建过程更短。服务只实现 `/health` 和默认 404，排查端口、信号和文件复制时不会被业务代码干扰。真实项目还要处理日志、配置和优雅关闭，这里先保留最小可用版本：能启动、能访问、能收到退出信号。

## 第一份 Dockerfile

先分清三个词，后面会一直出现。

基础镜像（`FROM`）是起点。它已经包含一套能跑 Node 的用户空间，你只需要在它上面加自己的文件。层（layer）是每条指令的产出。Docker 会缓存没变化的层，所以指令顺序决定一次构建是几秒还是几分钟。构建上下文（`docker build` 最后那个 `.`）是传给构建器的目录，`COPY` 只能从里面取文件。上下文越大，传输越慢，也越容易把 `.env`、`.git` 带进镜像。

`docker build` 只产出镜像，`docker run` 才把镜像跑成容器。Dockerfile 不管镜像推到哪里，也不管多机编排，这些在 05.03、05.06 和后面的部署章节讲。

在项目根目录建 `Dockerfile`：

```dockerfile
FROM node:24-alpine

RUN apk add --no-cache tini

WORKDIR /app

COPY --chown=node:node package.json ./
COPY --chown=node:node server.js ./

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

USER node

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "server.js"]
```

逐条看：

- `FROM node:24-alpine`：基础镜像决定起点，它已经包含 Node 24、npm 和一套 Alpine 用户空间。选 alpine 是因为体积小；代价是 musl libc，装原生模块时可能和 glibc 不兼容。
- `RUN apk add --no-cache tini`：在构建时执行，结果写进镜像层。`tini` 是几十 KB 的 init 进程，用来当 PID 1，后面单独讲。
- `WORKDIR /app`：创建并切换目录，之后的 `COPY`、`RUN`、`CMD` 都相对它。注意 `RUN cd /app` 只影响当前指令，不会留给下一层，所以必须用 `WORKDIR`。
- `COPY --chown=node:node`：从构建上下文复制文件，同时改好属主。不写 `--chown`，后面要用 `chown -R` 再压一层。
- `ENV NODE_ENV=production`：运行期环境变量。很多库靠它切换行为（比如是否输出调试信息、是否启用缓存），生产镜像别漏。
- `EXPOSE 3000`：只是元数据和文档，告诉读的人“默认听 3000”，不发布端口。真正的发布在 `docker run -p`。
- `USER node`：切到基础镜像自带的非 root 用户（UID 1000）。容器被攻破时，攻击者拿到的不是 root。
- `ENTRYPOINT` 固定入口，`CMD` 默认参数。都用 exec 数组形式，进程才能直接收到信号。

构建并运行：

```bash
docker build -t docker-first:0.1.0 .
```

构建成功时，最后会看到镜像标签 `docker-first:0.1.0`。【预期输出】

```bash
docker run -d --name docker-first -p 3000:3000 docker-first:0.1.0
curl -s http://localhost:3000/health
```

容器启动后，健康检查应返回 `{"status":"ok","uptime":2}` 这样的 JSON，其中 `uptime` 会随启动时长变化。【预期输出】

`-d` 后台运行，`--name` 给容器起名方便后面 `exec`/`logs`，`-p 3000:3000` 把宿主机 3000 映射到容器 3000。调试时常用 `--rm` 让容器退出后自动删除，免得堆一堆 `Exited` 的记录。

构建完可以看看镜像里每一层占多少：

```bash
docker image ls docker-first
docker history docker-first:0.1.0
```

`docker history` 里真正占空间的是 `FROM` 带进来的基础镜像和 `RUN apk add`。`ENV`、`CMD`、`EXPOSE` 只改元数据，几乎不增加体积。加一行 `ENV` 镜像没变大，因为它改的是配置，不是文件系统。

再确认两件事：1 号进程是谁、当前用户是谁。

```bash
docker exec docker-first cat /proc/1/comm
docker exec docker-first id -un
```

第一条命令应输出 `tini`，第二条应输出 `node`，说明 PID 1 是 `tini`，Node 是它的子进程。【预期输出】

## 为什么要有 tini 这一层

`/proc/1` 是容器里的 1 号进程。这里它是 `tini`，Node 是它的子进程。

Linux 的 1 号进程负责两件事：把信号转给该收的进程，回收死掉的孤儿进程。容器里没有完整的 init 系统，`CMD` 写的那条命令就直接成了 1 号进程。

去掉 `tini`，直接写 `CMD ["node", "server.js"]` 也能跑。Node 自己注册了 SIGTERM 处理函数，`docker stop` 同样能优雅退出。

但只要你写成 shell 形式：

```dockerfile
CMD npm start
```

PID 1 就变成了 `/bin/sh -c "npm start"`。`docker stop` 发的 SIGTERM 打到 shell 上，shell 不会转发给 node，等满 10 秒后 Docker 发 SIGKILL，退出码 137。日志里看不到你写的 `SIGTERM received, closing`，数据库连接、在途请求全部断开。

`tini` 负责转发信号和回收孤儿进程，代价是一个很小的二进制。判断标准：启动命令不是 exec 数组形式，或者进程本身不处理信号，就加上它。

构建期按 Dockerfile 顺序执行，运行期由 `tini` 拉起 `node`。这两条链路不要混：`RUN` 只在构建时跑，`CMD` 只在启动容器时跑。

## 改一行代码，看哪几层还在缓存

层缓存直接影响日常构建速度。规则只有一句：Docker 按指令顺序逐层构建。某条指令的输入变了，它和它之后的所有层都要重算；前面的层没变就复用。

改一下 `server.js` 里的日志文案，带 `--progress=plain` 重新构建：

```bash
docker build --progress=plain -t docker-first:0.1.0 .
```

构建日志里，`RUN apk add` 和 `COPY package.json` 会显示 `CACHED`，只有 `server.js` 那一层重跑。【预期输出】

后面的层依赖前面的结果。`server.js` 变了，它之后的层不可信；`package.json` 没变，前面的层就不用重来。

这也解释了为什么“装依赖”必须单独占一层，并且放在复制源码之前。换成有依赖的项目，错误的顺序是这样：

```dockerfile
COPY . .
RUN pnpm install --frozen-lockfile
```

你改任何一个 `.ts` 文件，`COPY . .` 的缓存就失效，`pnpm install` 跟着重跑。依赖没变却每次等几分钟，这是最常见的 Dockerfile 写法问题。

缓存也不是永久有效：换基础镜像、改构建参数、加 `--no-cache` 都会让它失效。CI 里想跨机器复用，还得配 cache backend，05.03 会讲。想只让某一层重跑，较新的 Docker 支持 `--no-cache-filter=<stage>`，调试构建阶段时比整个 `--no-cache` 省时间。

![图 05.02-1 把变化慢的指令放在前面](../../assets/0502-1-cache-order.png)

> **图 05.02-1** Docker 官方示例：`COPY . /app` 放在安装依赖之前，改一次源码就会让安装层失效。图源：[Docker Blog, “Intro Guide to Dockerfile Best Practices”](https://www.docker.com/blog/intro-guide-to-dockerfile-best-practices/)

换成 pnpm 项目，顺序要倒过来：

```dockerfile
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
```

这样改 `.ts` 文件只会让最后的 `COPY . .` 和 `RUN pnpm build` 失效，`pnpm install` 仍然命中缓存。

## 构建上下文和 .dockerignore

`docker build -t docker-first:0.1.0 .` 最后那个 `.` 是构建上下文。Docker 会把这个目录（减去 `.dockerignore` 排除的）打包送给构建器，`COPY` 只能看见上下文里的文件，看不见外面的路径。

所以上下文里如果有 `node_modules`、`.git`、`.env`，每次构建都要传一遍；`COPY . .` 还会把密钥和历史一起打进镜像。写一个 `.dockerignore`：

```text
node_modules
dist
coverage
.git
.gitignore
.env
.env.*
*.log
.DS_Store
```

改完再构建，开头 `transferring context` 的大小会明显下降。`.dockerignore` 语法和 `.gitignore` 类似，但服务对象不同：一个给构建器，一个给 Git，两个都要维护。

还有一个常见误会：`COPY . .` 之后补一句 `RUN chown -R node:node /app`。这一条会把所有文件复制进新层，镜像直接翻倍；能在 `COPY` 上写 `--chown` 就别事后改属主。

还有个反直觉的点：Dockerfile 本身在上下文里，但 `COPY` 不会自动把它弄进镜像。有人为了“镜像里留一份 Dockerfile”写 `COPY . .`，结果把 `.git`、测试数据、`.env` 全带进去，本末倒置。

顺带分清 `ARG` 和 `ENV`：`ARG` 只在构建期存在，`docker build --build-arg` 传入，适合指定版本号、镜像源；`ENV` 会保留到运行期，容器里 `printenv` 能看到。两者都不安全，都会留在镜像元数据里，密码放哪一份都会被 `docker history` 翻出来。

## 几个会咬人的边界

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 宿主机访问 `localhost:3000` 不通 | 只写了 `EXPOSE`，没发布端口 | `docker run -p 3000:3000` |
| 容器里连 `localhost:5432` 失败 | 容器内的 `localhost` 是它自己 | 用服务名或 `host.docker.internal` |
| 改了代码镜像里还是旧的 | 缓存复用了旧层 | 检查 `COPY` 顺序，必要时 `--no-cache` |
| 启动报 `permission denied` | 非 root 用户，但目录属主是 root | `COPY --chown` 或提前 `chown` |
| `docker stop` 等 10 秒后退出 137 | 信号没到 Node，超时被 SIGKILL | exec 形式，别用 `npm start` 包一层 |

再补几条：

- `EXPOSE` 只是元数据，不发布端口、也不改运行时行为；端口靠 `-p` 映射。同理 `STOPSIGNAL` 只换信号，进程不处理 `SIGTERM` 的话，`docker stop` 照样等满 10 秒再 137。
- 别在 `RUN`/`ENV`/`ARG` 里写密钥。镜像层会保留历史，`docker history` 能看到；`ARG` 也会进镜像元数据。运行时用 `-e`、secret mount 或编排平台的 Secret。
- alpine 不是所有依赖都能装。带原生扩展的包要针对 musl 编译，`sharp`、`bcrypt` 这类先确认有没有预编译版本，再决定换不换 `slim`。05.03 会具体算这笔账。
- tag 别只用 `latest`。`docker-first:0.1.0` 至少能让你知道线上跑的是哪次构建，回滚有坐标。

一个小服务能跑起来之后，Nest 项目会多出四件事：TypeScript 要先编译，pnpm 依赖要分层，Prisma 8 的契约产物要带上，非 root 用户要能写日志目录。05.03 一次理顺。


<!-- chapter-nav:start -->
---

← [05.01 镜像、容器、卷与网络的区别](01-镜像容器卷与网络的区别.md) · [返回教程目录](../../README.md) · [05.03 Nest 项目如何编写 Dockerfile](03-Nest项目如何编写Dockerfile.md) →
<!-- chapter-nav:end -->
