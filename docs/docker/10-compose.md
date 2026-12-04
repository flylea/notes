# 把命令写进文件

第九章起了两个容器，两条 `docker run`，还得记住先起数据库再起接口。再加一个缓存，就是三条命令，顺序错一步就连不上。

这一章把这几条命令写进一个文件，之后一条命令全起。

## 三条命令的麻烦

```bash
docker network create appnet
docker run -d --name db --network appnet -e POSTGRES_PASSWORD=example postgres:17
docker run -d --name app --network appnet -p 3000:3000 -e DB_HOST=db myapp:1.0
docker run -d --name redis --network appnet redis:8
```

四个问题：命令越来越长；顺序不能错；换台机器要重新敲；参数改了容易漏。

Docker Compose 解决这件事。它读一个 YAML 文件，按文件把容器起起来。

## 把命令写进文件

项目根目录建 `compose.yaml`：

```yaml
services:
  app:
    image: myapp:1.0
    ports:
      - "3000:3000"
    environment:
      DB_HOST: db
      REDIS_HOST: redis
  db:
    image: postgres:17
    environment:
      POSTGRES_PASSWORD: example
  redis:
    image: redis:8
```

三个服务，每个对应原来的一条 `docker run`。网络不用写了，Compose 会自动建一个，把所有服务接进去。

起起来：

```bash
docker compose up -d
```

> **判读** 输出里三行 `Started`，`docker compose ps` 列出三行，`STATE` 都是 `running`。有一条 `Exited`，就用 `docker compose logs 服务名` 看原因。

停掉并删容器：

```bash
docker compose down
```

`down` 删容器和网络，不删卷。加 `-v` 才连卷一起删，数据会没。

![三个服务的拓扑](assets/10-1-compose-topology.svg)

> **图 10-1** 服务名就是主机名，db 和 redis 不对外发布端口。

配置写错时，先看 Compose 展开后的样子。它会把默认值补齐：

```bash
docker compose config
```

> **判读** 输出是补全默认值之后的完整配置，能看出变量替换成了什么、端口写成了哪一对。`${DB_PASSWORD}` 显示成空值，说明 `.env` 没被读到。

还有一个常用字段，`restart: unless-stopped`。加上之后，容器异常退出或服务器重启，Docker 会把它拉起来；手动 `stop` 的不再拉起。生产环境建议加，开发环境不用。

## 服务名就是主机名

文件里的 `app`、`db`、`redis` 三个名字，同时是网络里的主机名。

接口连数据库，写 `DB_HOST: db`，不用查 IP。Compose 建的网络带内嵌 DNS，第九章讲过这个机制。

这也是 Compose 比手敲命令省事的地方：名字固定，重建容器后 IP 变了也不影响。

## 四个常用命令

```bash
docker compose up -d          # 起，后台
docker compose ps             # 看状态
docker compose logs -f app    # 跟日志，可按服务过滤
docker compose down           # 停并删容器
```

改完 `compose.yaml` 再执行 `up -d`，Compose 只重建有变化的服务。

改代码不在这套流程里。镜像是打包好的，代码改了要重新 `build`，或者用第十二章的开发方式。

## depends_on 不保证能用

数据库容器起来了，不代表能接受连接。Postgres 启动后还要初始化，几秒内连上去会报错。

`depends_on` 默认只保证启动顺序，容器 start 了它就放行，不等服务可用。

```yaml
services:
  app:
    depends_on:
      - db
```

这段写法在实际项目里不够用。正确做法是给 db 配健康检查，让 app 等它真的能连。

健康检查的写法放在第十一章，和五件套一起讲。

## 一次性的任务

迁移、初始化数据、跑测试，这类任务不需要常驻。用 `run` 起一个临时容器，跑完就删：

```bash
docker compose run --rm app npm run migrate
```

它复用同一份配置和网络，跑完就消失，不留在 `ps` 列表里。定时任务和一次性脚本都适合这么跑。

多个环境的配置不要堆在一个文件里。第十一章之后会讲 `compose.override.yaml`，基础配置放一份，环境差异放另一份，用 `-f` 叠起来。

## 验收题

**1.** `docker compose up -d` 之后 `docker compose ps` 只有两个服务，第三个不见了，先看什么？

<details>
<summary>答案</summary>

先看 `docker compose ps -a`，把已退出的也列出来。再看 `docker compose logs 服务名` 的最后几十行。

常见原因：镜像名写错拉不下来、环境变量缺失导致启动失败、端口冲突。日志里通常有一行明确的报错。
</details>

**2.** 为什么 `compose.yaml` 里可以不写 `networks`，容器之间照样能按名字互访？

<details>
<summary>答案</summary>

Compose 默认给这个项目建一个网络，名字是项目名加 `_default`，所有服务自动接进去。

同一个网络里的容器靠内嵌 DNS 按服务名互访。要接外部已有网络，才需要显式写 `networks`。
</details>
