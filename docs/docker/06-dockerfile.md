# 写第一个 Dockerfile

第三章你在容器里改过页面，容器一删，改动就没了。改镜像不能靠进容器动手，要写一张清单，让 Docker 照着做。

这张清单叫 Dockerfile。这一章写一个能跑的最小版本，再补到生产能用的程度。

![Dockerfile、镜像、容器三者的关系](assets/06-1-file-image-container.png)

> **图 06-1** 写 Dockerfile，构建出镜像，镜像跑起来才是容器。

## 三行就能跑

先准备一个最小的 Node 服务，一个文件：

```text
[PROJECT]/
├── server.js
└── Dockerfile
```

`server.js` 只用内置模块，不装依赖，方便先跑通：

```javascript
const http = require('node:http');

http.createServer((req, res) => {
  res.end('hello from my image\n');
}).listen(3000, '0.0.0.0');
```

同目录下的 Dockerfile：

```dockerfile
FROM node:22-slim
COPY server.js /app/server.js
CMD ["node", "/app/server.js"]
```

三行，三个意思。`FROM` 指定底子用哪个镜像，它决定了镜像体积的下限。`COPY` 把文件放进镜像。`CMD` 是容器启动时执行的命令。

`CMD` 用方括号包起来，叫 exec 形式。程序直接成为 1 号进程，能收到停止信号，`docker stop` 时才来得及收尾。写成 `CMD node /app/server.js` 也能跑，但中间多了一层 shell，信号传不到程序。

## 构建与运行

```bash
docker build -t myapp:0.1 .
docker run -d --name myapp -p 3000:3000 myapp:0.1
curl http://127.0.0.1:3000
```

`-t` 给镜像起名字和标签。最后的 `.` 是构建上下文，后面单独讲。

![docker build 的输出](assets/06-2-dockerfile-build.png)

> **图 06-2** 构建过程中逐条执行指令，最后一行给出镜像名字和标签。截图里用的是 nginx 示例，换成你的 `myapp` 输出结构一样。

> **判读** `docker build` 结尾出现 `naming to docker.io/library/myapp:0.1`，说明构建成功。`curl` 返回 `hello from my image`，说明容器里的服务确实在跑。

改了 `server.js` 之后，要重新 `docker build` 才会生效。容器跑的是镜像里的那份文件，不是你磁盘上的。

> **判读** 改完代码直接 `docker run` 新容器，页面还是旧内容，说明忘了构建。`docker image ls` 里 `myapp` 的 `CREATED` 时间没变，也能看出来。

## 补两条常用指令

上面的版本把文件拷到了 `/app`，但没进这个目录。程序如果读相对路径，会找错地方。加一条 `WORKDIR`：

```dockerfile
FROM node:22-slim
WORKDIR /app
COPY server.js .
CMD ["node", "server.js"]
```

![构建完成的输出与镜像列表](assets/06-3-build-output.png)

> **图 06-3** 看到 `Successfully tagged`，`docker image ls` 里就能找到这个镜像。镜像名以你实际构建的为准。

`WORKDIR` 之后，`COPY` 和 `CMD` 里的相对路径都以 `/app` 为基准。

有依赖的项目还要装依赖：

```dockerfile
FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
CMD ["node", "server.js"]
```

`RUN` 在构建时执行，`CMD` 在启动时执行。这是最容易混的一对：装依赖属于构建，启动服务属于运行。

`--omit=dev` 只装生产依赖，测试框架、构建工具不进镜像，体积能小一截。

## 构建上下文是什么

`docker build` 最后那个 `.` 不是“当前目录”这么简单，它是构建上下文。Docker 会把这个目录里的文件打包发给构建器，构建器只能看见这些文件。

![构建上下文与构建过程](assets/06-4-build-context.svg)

> **图 06-4** 上下文里的文件才会进构建器，`COPY` 只能引用其中的内容。

所以 `COPY ../config.json` 这种写法会失败，`..` 已经超出上下文。

上下文越大，发出去越慢，构建越久。`node_modules`、`.git`、日志都别送进去。在项目根目录建一个 `.dockerignore`：

```text
node_modules
.git
*.log
.env
```

写法类似 `.gitignore`，一行一条，`!` 开头表示例外。

`.env` 必须排除。里面有密码，打进镜像等于公开。配置项用 `docker run -e` 在启动时传进去。

Dockerfile 像一份装配说明：先放底座，再装零件，最后接通电源。类比的边界在于，装配说明写错要返工重来，Dockerfile 写错改一行重建就行，代价只是等几分钟。

## 三处容易写错

1. 改了代码没重新构建。容器跑的是镜像里的文件，改完要 `docker build` 再 `docker run`。
2. `CMD` 写成了 shell 形式。`CMD node server.js` 会让程序变成 shell 的子进程，`docker stop` 时信号到不了，只能等 10 秒后被强杀。用方括号形式。
3. `EXPOSE` 当成发布端口。`EXPOSE 3000` 只声明这个镜像用 3000，不会真的开端口。对外要靠 `docker run -p 3000:3000`。

## 验收题

**1.** `RUN npm ci` 和 `CMD ["node","server.js"]` 分别在什么时候执行？

<details>
<summary>答案</summary>

`RUN` 在构建镜像时执行一次，结果写进镜像层。`CMD` 不执行，它只是记下“启动这个镜像时跑什么”，每次 `docker run` 才执行。

所以装依赖用 `RUN`，启动服务用 `CMD`。把启动命令写成 `RUN`，构建时就会真的启动一次服务，然后卡住或退出。
</details>

**2.** 为什么 `COPY ../config.json /app/` 会失败？

<details>
<summary>答案</summary>

构建上下文是 `docker build` 最后那个目录，默认就是当前目录，构建器只能看到这个目录里的文件。`..` 指向上下文外面，拿不到。

把配置文件放进项目目录，或者在构建命令里把上下文换成更大的目录，再用 `-f` 指定 Dockerfile 位置。
</details>
