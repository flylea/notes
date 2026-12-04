# 开发时也用它

容器跑的是镜像里的文件。你改一行代码，镜像不跟着变，得重新构建。

构建一次要几十秒，开发时一天改上百次，这个循环跟不上。这一章把源码挂进容器，让改动立刻生效。

![改代码后自动重载的循环](assets/12-1-dev-loop.svg)

> **图 12-1** 源码挂进容器，改文件立刻生效，不用重新构建。

## 绑定挂载把源码送进去

`docker run` 的 `-v` 参数把宿主机目录挂到容器里的路径：

```bash
docker run --rm -it \
  -v "$PWD":/app \
  -w /app \
  -p 3000:3000 \
  node:22-slim \
  npm run dev
```

`"$PWD":/app` 把当前目录挂到容器的 `/app`。`-w /app` 让命令在这个目录执行。容器里的 `/app` 指向你的磁盘，镜像里那份文件让位。

改 `server.js` 保存，容器读到的是新内容。进程要不要重新加载，看启动命令。

`npm run dev` 一般接 `nodemon` 或 `vite`。两者都监听文件变化，改完自动重启或热替换：

```json
{
  "scripts": {
    "dev": "nodemon server.js"
  }
}
```

`vite` 还要加 `--host 0.0.0.0`。容器里的服务默认只听 `127.0.0.1`，端口映射从外面进不来。

> **判读** 保存文件后，终端出现重启提示，说明 `nodemon` 收到了文件事件。刷新页面看到新内容，说明挂载和监听都通了。

文件改了终端没动静，先停掉容器，在宿主机上跑同一条 `npm run dev`。宿主机也不重载，问题在监听路径；宿主机正常，才回头查挂载。

> **判读** 宿主机重载正常、容器里不动，`docker exec` 进容器执行 `ls -l server.js`，时间戳是旧的，说明挂载路径写错了。时间戳是新的，问题在监听没覆盖到那个目录。

## 依赖交给 compose，应用留在宿主机

第二种做法更省事。`compose` 只起数据库和缓存，应用在宿主机跑：

```yaml
services:
  db:
    image: postgres:17
    environment:
      POSTGRES_PASSWORD: dev
    ports:
      - "5432:5432"
  cache:
    image: redis:8
    ports:
      - "6379:6379"
```

`docker compose up -d` 起这两个，宿主机 `npm run dev` 连 `127.0.0.1:5432`。

好处是文件监听走宿主机原生文件系统。macOS 上把整个项目挂进容器，文件事件要跨虚拟化层，大项目保存后要等几秒才触发。只起依赖没有这个延迟。

代价是宿主机得装 Node，版本要和镜像一致。团队里 Node 版本不一致，问题会重新出现。

> **判读** `docker compose ps` 里两个服务都是 `running`，`docker compose logs db` 末尾出现 `database system is ready to accept connections`，说明依赖起来了，可以跑应用。

## 用匿名卷隔离 node_modules

挂载整个目录会带进来一个坑。宿主的 `node_modules` 会盖住容器里的。

宿主上装的是 macOS 版依赖，容器里要的是 Linux 版。带原生扩展的包换平台就失效。

解决办法是给 `node_modules` 单独挂一个匿名卷：

```yaml
services:
  app:
    image: node:22-slim
    working_dir: /app
    command: npm run dev
    volumes:
      - .:/app
      - /app/node_modules
```

第二行只有容器路径，没有冒号，Docker 建一个匿名卷。容器启动时先用镜像里的 `/app/node_modules` 填满这个卷，再挂 `.:/app`，卷重新盖回 `/app/node_modules`。宿主那份挡在外面。

前提是镜像里已经装好依赖。Dockerfile 里要有 `COPY package*.json` 和 `npm ci`。

> **判读** `docker compose exec app ls node_modules` 列出 `express` 之类的包名，说明匿名卷生效。提示目录不存在或列出来是空的，说明镜像里没装依赖，先补 Dockerfile。

顺序反了会失效。先挂匿名卷再挂 `.:/app`，后挂的赢，宿主目录照样盖上去。

## 用 exec 进容器看现场

```bash
docker compose exec app sh
docker compose exec db psql -U postgres
docker exec -it myapp sh
```

`exec` 在运行中的容器里开一个新进程，不新建容器。退出 shell，主进程照跑。`docker run` 相反，每次都新建一个容器。

进容器常看三样：进程、环境变量、网络。

```bash
ps aux
printenv | grep -i node
```

> **判读** `ps` 第一行 PID 为 1 的是你的启动命令，说明容器主进程正常。PID 为 1 的是 `sh` 或别的壳，说明启动命令写成了 shell 形式，停止信号传不到应用。

## 生产镜像不挂源码

挂载是开发手段，别带进生产。三个理由。

镜像里的文件是可复现的，挂载进来的文件来自某台机器，同一份镜像能跑出不同结果。

挂载会盖住镜像内容。宿主旧目录顶掉镜像里的新代码，回滚也跟着失效。

只读根文件系统也跟着失效。生产上通常加 `--read-only`，挂载点绕开这层限制。

做法是拆一份覆盖文件：

```yaml
# compose.override.yaml
services:
  app:
    volumes:
      - .:/app
      - /app/node_modules
```

`docker compose up` 默认读 `compose.override.yaml`。生产只带 `-f compose.yaml`，主文件里没有 `volumes`，源码就不会进来。

绑定挂载像在容器和磁盘之间接了一根管子，容器读文件就是读你的磁盘。类比的边界在于，管子只接你指定的那个目录，其余路径仍然来自镜像。

## 验收题

**1.** 挂了源码，页面还是旧内容，从哪里查？

<details>
<summary>答案</summary>

先分清是文件没进去，还是进程没重载。

进容器 `ls -l` 看文件时间戳。时间戳是旧的，挂载路径写错，或者后挂的卷盖住了它。时间戳是新的，看启动命令里有没有 `nodemon`、`vite` 这类监听器，监听目录有没有覆盖到改动的文件。

两条都排除，再看端口映射和浏览器缓存。

</details>

**2.** 生产环境为什么不能挂源码？

<details>
<summary>答案</summary>

挂载把宿主机目录盖在镜像上，镜像里那份代码就不生效了。同一份镜像在不同机器上跑出不同结果，回滚也失去意义。

挂载点还会绕开只读根文件系统，容器里的进程能改宿主文件，权限边界随之失效。

开发用的挂载写进 `compose.override.yaml`，生产只用主 compose 文件。

</details>
