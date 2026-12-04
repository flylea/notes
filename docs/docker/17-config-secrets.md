# 配置与密钥

同一个镜像要跑在开发机、测试机和服务器上。三处的数据库地址、端口、日志级别都不同。

为此构建三个镜像，等于把配置当成了代码。镜像只装程序，配置在启动时注入。

![同一镜像在不同环境用不同配置](assets/17-1-environments.svg)

> **图 17-1** 镜像不变，配置从环境注入。

## 配置分三层

三层从内往外：镜像里的默认值、compose 里的环境变量、命令行临时传的值。外层盖住内层。

第一层写在 Dockerfile 里：

```dockerfile
ENV NODE_ENV=production
ENV PORT=3000
```

这两行进镜像层，`docker history` 看得到。所以只放非敏感项，让人不传也能跑起来。

第二层写在 `compose.yaml`：

```yaml
services:
  app:
    image: [REGISTRY]/[项目]:1.4.0
    environment:
      NODE_ENV: production
      DATABASE_URL: postgres://app@postgres:5432/app
```

第三层是命令行，临时覆盖一个变量：`docker compose run --rm -e LOG_LEVEL=debug app`。

排查时用第三层，改一条命令就行，文件不动。

> **判读** `docker exec 容器名 env` 里看到的值和你刚改的 `compose.yaml` 不一致，说明有更外层的值盖住了它，先查 `.env` 和 `compose.override.yaml`；如果值就是文件里写的那个，说明改动已经生效，容器不用重建。

## compose.override.yaml

`docker compose` 默认读 `compose.yaml`，再自动叠加 `compose.override.yaml`。后者优先级高，只写要改的部分。

```yaml
services:
  app:
    environment:
      LOG_LEVEL: debug
    volumes:
      - .:/app
    ports:
      - "3000:3000"
```

开发机上留这份，开热更新和调试端口。服务器上不放这个文件，或者用 `-f` 指明读哪几个：

```bash
docker compose -f compose.yaml -f compose.prod.yaml up -d
```

`-f` 出现两次时按顺序合并，后面的覆盖前面的。生产差异写进 `compose.prod.yaml`，主文件不改。

> **判读** `docker compose config` 打印出的合并结果里有 `LOG_LEVEL`，说明叠加生效；如果打印的配置里没有这一项，说明 override 没被读到，检查文件名、大小写和当前目录。

## .env 与 env_file

两个名字很像，作用不同。

`.env` 是给 compose 自己读的，只用来做变量替换，不注入容器：

```text
TAG=1.4.0
POSTGRES_PASSWORD=change-me
```

```yaml
services:
  app:
    image: [REGISTRY]/[项目]:${TAG}
```

`${TAG}` 在解析 compose 文件时替换成 `1.4.0`。容器里没有 `TAG` 这个变量。

`env_file` 把文件里的键值注入容器：

```yaml
services:
  app:
    env_file:
      - .env.app
```

这份文件的内容进容器环境，程序用 `process.env` 读得到。

两者都要进 `.gitignore`。仓库里放一份 `.env.example`，只写键名，不写值。

## 构建期密钥

私有 npm 源、私有 apt 源要凭据。写进 `ARG` 会留在镜像层里，`docker history` 一眼看到原文。

用 BuildKit 的 secret 挂载：

```dockerfile
# syntax=docker/dockerfile:1
FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN --mount=type=secret,id=npmrc,target=/root/.npmrc \
    npm ci --omit=dev
COPY . .
CMD ["node", "server.js"]
```

```bash
docker build --secret id=npmrc,src=$HOME/.npmrc \
  -t [REGISTRY]/[项目]:[TAG] .
```

挂载的文件只在 `RUN` 执行期间存在，不写进任何一层。构建结束，镜像是干净的。

> **判读** 构建日志里 `RUN --mount=type=secret` 这一步通过，且 `docker history` 里搜不到 `.npmrc`，说明密钥没进层；如果报 `secret npmrc not found`，说明 `--secret` 的 id 和 Dockerfile 里写的不一致。

## 运行期密钥

运行期的密码不参与构建。两个做法：环境变量，或者挂载文件。

环境变量简单，十几项以内的配置够用：

```yaml
services:
  app:
    environment:
      DATABASE_URL: ${DATABASE_URL}
```

值从 `.env` 或者服务器自己的环境里来，compose 文件不含密码原文。

敏感程度高的用文件挂载：

```yaml
services:
  app:
    secrets:
      - db_password
secrets:
  db_password:
    file: ./secrets/db_password.txt
```

文件挂在容器里的 `/run/secrets/db_password`，权限 0444，只有容器内进程读得到。源文件放服务器上，权限设成 600。

## 查镜像里有没有密钥

三条命令能看出大部分问题：

```bash
docker history --no-trunc [REGISTRY]/[项目]:[TAG] | grep -iE "pass|secret|token"
docker image inspect [REGISTRY]/[项目]:[TAG] --format '{{json .Config.Env}}'
docker run --rm --entrypoint sh [REGISTRY]/[项目]:[TAG] -c 'env | grep -i pass'
```

第一条查构建历史里的命令行。`ENV`、`ARG` 只要写过，这里就有原文。

第二条查镜像自带的默认环境变量。空数组，或者只有 `PATH` 这类，才算正常。

第三条查运行时实际拿到的变量，启动时注入的也在里面。

> **判读** 三条命令都没有匹配到密码，说明镜像本身干净；如果 `docker history` 里出现 `ARG NPM_TOKEN=...`，说明令牌写进了层，要改 Dockerfile 重构建，旧镜像作废并删掉。

密钥像挂在门口的一串钥匙：谁走进这个容器，谁就拿到。类比的边界在于，门口的钥匙只给这一间屋子的人，环境变量却是所有能执行 `docker inspect` 的人都看得到。

## 验收题

**1.** `.env` 里写了 `PORT=8080`，容器里的程序为什么读不到？

<details>
<summary>答案</summary>

`.env` 是 compose 自己的变量文件，用来替换 compose 文件里的 `${PORT}`。它不进容器环境。

要让程序读到，把变量写进服务的 `environment`，或者用 `env_file` 指定一个文件，再在程序里读环境变量。
</details>

**2.** 构建期为什么不能把令牌写进 `ARG`？

<details>
<summary>答案</summary>

`ARG` 的值会出现在 `docker history` 的命令行里，等于明文。镜像推到仓库后，任何能拉取的人都能看到。

改用 `RUN --mount=type=secret`，挂载的内容只在这一次 `RUN` 期间存在，不落层。构建完检查一遍 `docker history`，确认没有残留。
</details>
