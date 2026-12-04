# 三个服务的完整应用

真实的项目通常分几块：一个前端、一个接口、一个数据库，缓存另算，入口由 nginx 兜着。

这一章把这五块拼成一个能跑的整体。跑通之后，`docker compose up -d` 一条命令就能起全套。

## 五个服务各管什么

| 服务 | 镜像 | 作用 | 对外 |
| --- | --- | --- | --- |
| nginx | `nginx:1.27` | 入口，静态资源和接口分流 | 是，80 |
| web | 自己构建 | 前端产物 | 否 |
| app | 自己构建 | 接口，连数据库和缓存 | 否 |
| db | `postgres:17` | 数据 | 否 |
| redis | `redis:8` | 缓存 | 否 |

只有 nginx 发布端口。其余四个留在内部网络里，外面访问不到。

目录结构大致这样：

```text
[PROJECT]/
├── compose.yaml
├── .env
├── nginx.conf
├── web/
│   ├── Dockerfile
│   └── dist/
└── app/
    ├── Dockerfile
    └── src/
```

`build: ./web` 指的是 `web/` 这个目录，里面要有 Dockerfile。前端和后端各自构建成镜像，互不干扰。

## nginx 做入口

入口的职责两件：把 `/` 的请求交给前端，把 `/api/` 的请求交给接口。

`nginx.conf`：

```nginx
server {
  listen 80;

  location /api/ {
    proxy_pass http://app:3000/;
  }

  location / {
    proxy_pass http://web:80;
  }
}
```

`app` 和 `web` 是 compose 里的服务名，nginx 靠内嵌 DNS 找到它们。

## 一份 compose.yaml

```yaml
services:
  nginx:
    image: nginx:1.27
    ports:
      - "80:80"
    volumes:
      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro
    depends_on:
      - web
      - app

  web:
    build: ./web

  app:
    build: ./app
    environment:
      DB_HOST: db
      REDIS_HOST: redis
    depends_on:
      db:
        condition: service_healthy

  db:
    image: postgres:17
    environment:
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    volumes:
      - pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      timeout: 3s
      retries: 10

  redis:
    image: redis:8

volumes:
  pgdata:
```

三个地方值得停一下。

`${DB_PASSWORD}` 从 `.env` 读，文件内容一行 `DB_PASSWORD=change-me`。密码不进仓库，`.env` 写进 `.gitignore`。

`depends_on` 配 `condition: service_healthy`，等的是健康检查通过，不是容器 start。

`pgdata` 是命名卷，`down` 不删它，数据留得住。

![五个服务的连接关系](assets/11-1-fullstack.svg)

> **图 11-1** 浏览器只碰 nginx，静态资源和接口在后面分流，数据落在卷里。

## 起来之后怎么验证

```bash
docker compose up -d --build
docker compose ps
```

> **判读** `ps` 里五行，`db` 的 `STATUS` 显示 `Up (healthy)`。nginx 显示 `Up` 并且端口是 `0.0.0.0:80->80/tcp`。有服务反复重启，看 `docker compose logs 服务名`。

再验三件事：

```bash
curl -I http://127.0.0.1/
curl http://127.0.0.1/api/health
docker compose logs --tail 20 nginx
```

> **判读** 第一条返回 `200`，第二条返回接口的健康检查结果，第三条能看到转发记录。第一条 502 说明 nginx 起来了但上游没起来，去 `ps` 里看 web 和 app。

## 数据和网络

数据落在 `pgdata` 卷里。删容器不丢，`docker compose down -v` 才丢。

```bash
docker compose exec db psql -U postgres -c '\dt'
```

> **判读** 能看到建过的表。看不到，说明卷没挂上，或者连的不是那个库。

网络由 Compose 自动建，名字是 `[项目名]_default`。要加一个只在内部访问的服务，写进同一个文件即可，不用改网络配置。

整套东西像一张餐桌：nginx 是门口的服务员，web 和 app 是后厨两个档口，db 和 redis 是仓库，谁也不直接对着客人。类比的边界在于，餐厅里服务员能进仓库，容器里能不能进由网络策略定，不写端口就连不上。

第一次 `up -d --build` 要构建两个镜像，装依赖、编译前端，几分钟很正常。之后改代码再构建，命中缓存就快很多。

镜像没变时不用加 `--build`，`up -d` 直接用本地镜像。改了 Dockerfile 或者依赖，才需要重新构建。

## 数据库的初始化脚本

空库里没有表。Postgres 镜像支持在首次启动时执行初始化脚本：

```yaml
  db:
    volumes:
      - pgdata:/var/lib/postgresql/data
      - ./db/init.sql:/docker-entrypoint-initdb.d/init.sql:ro
```

`/docker-entrypoint-initdb.d/` 下的 `.sql` 和 `.sh` 会在数据目录为空时按文件名顺序执行。目录里已经有数据时跳过，所以改脚本不会自动重跑。

服务起不齐时，别五个一起查。先把依赖单独起来，确认能连，再起应用：

```bash
docker compose up -d db redis
docker compose up -d app
docker compose up -d nginx
```

哪一步失败，问题就在那一步，范围小得多。五个服务一起报错时，这条办法最省时间。

## 验收题

**1.** `ps` 里 db 一直是 `Up (healthcheck)` 而不是 `healthy`，说明什么？

<details>
<summary>答案</summary>

健康检查在跑，但一直没通过。`docker inspect db --format '{{json .State.Health}}'` 能看到最近几次检查的输出。

常见原因：`pg_isready` 用的用户名不对、数据库还在初始化、密码和环境变量不一致。`docker compose logs db` 里通常有具体报错。
</details>

**2.** 为什么 db 和 redis 不写 `ports`？

<details>
<summary>答案</summary>

它们只需要被同一网络里的 app 访问，不需要对外。写了 `ports` 就把端口暴露到公网，扫描器很快会找上来。

本机调试时临时加 `-p 127.0.0.1:5432:5432`，只绑回环地址，别用 `0.0.0.0`。
</details>
