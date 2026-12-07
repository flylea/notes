# 10.02 为什么要使用 Docker Compose

下面命令按 Docker 29、Compose v2 写。

旧版 `docker-compose` 命令不再使用。

我们已经学了 Nest、PostgreSQL 和 Redis。

PostgreSQL 和 Redis 跑在 Docker 容器里。

Nest 部署时也要打成镜像。

这样就有三个容器：Nest、PostgreSQL、Redis。

后面还会加对象存储、Nginx、消息队列。

每次启动都手敲一堆 `docker run`，太麻烦。

容器之间还有启动顺序。

数据库没起来，Nest 先起来，就会连接失败。

解决方式就是 Docker Compose。

先看不用 Compose 时怎么部署。

创建项目：

```bash
npx @nestjs/cli@12.0.15 new docker-compose-demo --package-manager pnpm --skip-tests
cd docker-compose-demo
pnpm add @nestjs/platform-node@^12.6.3
```

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第61章-1.png)

准备 PostgreSQL：

```bash
docker run -d \
  --name postgres-container \
  -e POSTGRES_DB=meeting_booking \
  -e POSTGRES_USER=meeting \
  -e POSTGRES_PASSWORD=meeting \
  -p 5432:5432 \
  -v meeting-pg-data:/var/lib/postgresql/data \
  postgres:17
```

准备 Redis：

```bash
docker run -d \
  --name redis-container \
  -p 6379:6379 \
  -v meeting-redis-data:/data \
  redis:8 \
  redis-server --appendonly yes
```

确认两个容器都活着：

```bash
docker ps
```

【预期输出】列表里能看到 `postgres-container` 和 `redis-container`，状态是 `Up`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第61章-13.png)

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第61章-14.png)

连接数据库：

```bash
docker exec -it postgres-container \
  psql -U meeting -d meeting_booking -c 'select 1;'
```

【预期输出】

```text
 ?column?
----------
        1
(1 row)
```

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第61章-2.png)

连接 Redis：

```bash
docker exec -it redis-container redis-cli ping
```

【预期输出】`PONG`。

入口改成 `NodeAdapter`，再补一个健康检查接口：

```ts
// src/main.ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, new NodeAdapter());
  app.setGlobalPrefix('api');
  await app.listen(process.env.PORT ?? 3000);
}

void bootstrap();
```

`NodeAdapter` 是 HTTP 适配器，负责把 Node 的请求交给 Nest。

`setGlobalPrefix('api')` 给所有路由加上 `/api` 前缀。

健康检查放在 `AppController`：

```ts
// src/app.controller.ts
import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('health')
  health() {
    return { status: 'ok' };
  }
}
```

`@Get('health')` 加上全局前缀后，完整路径是 `/api/health`。

现在写 Nest 的 Dockerfile。

```dockerfile
# Dockerfile
FROM node:24-alpine AS base
RUN corepack enable && corepack prepare pnpm@12.26.0 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN pnpm build

FROM base AS prod-deps
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --prod --frozen-lockfile

FROM node:24-alpine AS runner
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
EXPOSE 3000
CMD ["node", "dist/main.js"]
```

这里用多阶段构建。

构建阶段有源码和开发依赖。

`prod-deps` 只装生产依赖。

运行阶段只留 `dist`、生产依赖和 `package.json`。

镜像会小很多。

构建：

```bash
docker build -t meeting-api:1.0.0 .
```

【预期输出】最后一行是 `naming to docker.io/library/meeting-api:1.0.0`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第61章-9.png)

在 Docker Desktop 里能看到镜像：

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第61章-10.png)

启动 Nest：

```bash
docker run -d \
  --name nest-container \
  -p 3000:3000 \
  -e DATABASE_URL=postgresql://meeting:meeting@127.0.0.1:5432/meeting_booking \
  -e REDIS_URL=redis://127.0.0.1:6379 \
  meeting-api:1.0.0
```

看日志：

```bash
docker logs nest-container
```

【预期输出】`Nest application successfully started`。

当前脚手架还没有接入数据库客户端。

以后接入数据库模块时，`127.0.0.1:5432` 会指回 Nest 容器自己，日志里会出现连接失败。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第61章-18.png)

为什么？

容器里的 `127.0.0.1` 指容器自己，不是宿主机。

PostgreSQL 和 Redis 在另外两个容器里。

要把地址换成宿主机的 IP：

```bash
ipconfig getifaddr en0
```

【预期输出】类似 `192.168.1.6`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第61章-19.png)

重新构建：

```bash
docker build -t meeting-api:1.0.1 .
docker rm -f nest-container
docker run -d \
  --name nest-container \
  -p 3000:3000 \
  -e DATABASE_URL=postgresql://meeting:meeting@192.168.1.6:5432/meeting_booking \
  -e REDIS_URL=redis://192.168.1.6:6379 \
  meeting-api:1.0.1
```

【预期输出】`docker ps` 里 `nest-container` 状态为 `Up`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第61章-20.png)

访问：

```bash
curl http://localhost:3000/api/health
```

【预期输出】`{"status":"ok"}`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第61章-27.png)

这套流程能跑，但很脆弱。

每次都要按顺序启动三个容器。

IP 变了，环境变量也要改。

端口冲突、容器重名、忘记挂卷，都会重来。

Compose 把这些写进一个文件。

先把手敲的容器停掉：

```bash
docker stop nest-container postgres-container redis-container
docker rm nest-container postgres-container redis-container
```

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第61章-29.png)

项目根目录创建 `compose.yaml`：

```yaml
name: meeting-stack

services:
  postgres:
    image: postgres:17
    restart: unless-stopped
    environment:
      POSTGRES_DB: meeting_booking
      POSTGRES_USER: meeting
      POSTGRES_PASSWORD: meeting
    ports:
      - '5432:5432'
    volumes:
      - postgres-data:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U meeting -d meeting_booking']
      interval: 5s
      timeout: 5s
      retries: 20
      start_period: 10s

  redis:
    image: redis:8
    restart: unless-stopped
    command: ['redis-server', '--appendonly', 'yes']
    ports:
      - '6379:6379'
    volumes:
      - redis-data:/data
    healthcheck:
      test: ['CMD', 'redis-cli', 'ping']
      interval: 5s
      timeout: 3s
      retries: 10

  api:
    build:
      context: .
      dockerfile: Dockerfile
    restart: unless-stopped
    environment:
      NODE_ENV: production
      PORT: 3000
      DATABASE_URL: postgresql://meeting:meeting@postgres:5432/meeting_booking
      REDIS_URL: redis://redis:6379
    ports:
      - '3000:3000'
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy

volumes:
  postgres-data:
  redis-data:
```

每个 `services` 下面的名字就是一个容器。

`api` 里的 `DATABASE_URL` 用的是 `postgres`，不是 IP。

`REDIS_URL` 用的是 `redis`。

这两个名字由 Compose 的内置 DNS 解析成容器地址。

`depends_on` 只写服务名，只能保证启动顺序。

加上 `condition: service_healthy`，才会等到健康检查通过。

这两个条件来自 Compose 的 `depends_on` 长语法，见文末的 Compose 文档。

启动：

```bash
docker compose up -d --build
```

【预期输出】

```text
✔ Container meeting-stack-postgres-1  Healthy
✔ Container meeting-stack-redis-1     Healthy
✔ Container meeting-stack-api-1       Started
```

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第61章-35.png)

看状态：

```bash
docker compose ps
```

【预期输出】三个服务都是 `running`，`postgres` 和 `redis` 显示 `healthy`。

看日志：

```bash
docker compose logs -f api
```

【预期输出】`Nest application successfully started`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第61章-37.png)

访问：

```bash
curl http://localhost:3000/api/health
```

【预期输出】`{"status":"ok"}`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第61章-39.png)

一条命令启动三个容器。

一条命令看全部日志。

一条命令停掉整组。

先建一张探测表，确认卷是否保留：

```bash
docker compose exec postgres psql -U meeting -d meeting_booking \
  -c 'create table if not exists _probe(id int);'
```

【预期输出】`CREATE TABLE`。

再停掉整组容器：

```bash
docker compose down
```

容器删了，数据还在卷里。

```bash
docker compose up -d
docker compose exec postgres \
  psql -U meeting -d meeting_booking -c 'select count(*) from _probe;'
```

【预期输出】

```text
 count
-------
     0
(1 row)
```

表还在，说明 `postgres-data` 卷没有随容器删除。

只有 `docker compose down -v` 才会删卷。

生产环境不要随手加 `-v`。

常见失败：

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `port is already allocated` | 本机 PostgreSQL 占了 5432 | 停本机服务，或改成 `5433:5432` |
| `container name already in use` | 手敲的旧容器还在 | `docker rm -f <容器名>` |
| API 一直重启 | 数据库没就绪，或连接串写错 | `docker compose logs api`，先看第一条报错 |
| 数据重启后消失 | 没挂卷，或执行了 `down -v` | 保留 named volume，别删卷 |
| 改了密码不生效 | 数据目录已经初始化 | 进库改密码，或删卷重建 |
| 容器里连 `127.0.0.1` 失败 | 回环地址指向容器自己 | 改用服务名 `postgres`、`redis` |

Compose 解决“一组容器怎么一起跑”。

容器之间怎么互相找到，下一节专门看桥接网络。

## 参考链接

- [Docker Compose](https://docs.docker.com/compose/)
- [Compose 文件参考](https://docs.docker.com/reference/compose-file/)
- [PostgreSQL 官方镜像](https://hub.docker.com/_/postgres)

- [Nest 官方文档：部署](https://docs.nestjs.com/deployment)
<!-- chapter-nav:start -->
---

← [10.01 如何动态读取不同环境的配置](./104-如何动态读取不同环境的配置.md) · [返回教程目录](./README.md) · [10.03 Docker 容器通信：桥接网络](./106-Docker容器通信-桥接网络.md) →
<!-- chapter-nav:end -->
