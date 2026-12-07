# 10.03 Docker 容器通信：桥接网络

上一节用 Docker Compose 跑 Nest、PostgreSQL、Redis。

容器之间通过服务名访问。

不写服务名时，也可以把端口映射到宿主机。

Nest 容器再通过宿主机 IP 访问数据库。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第62章-1.png)

这条路能通，但有三个问题。

IP 会变。

端口会暴露到宿主机。

换一台机器，环境变量就要重写。

更简单的做法是让容器直接互通。

Docker 用 Network Namespace 隔离网络。

每个容器默认有自己的网络空间。

把多个容器放进同一个网络，它们就能用容器名互访。

这个网络叫桥接网络。

创建：

```bash
docker network create common-network
```

【预期输出】命令返回一串网络 ID。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第62章-2.png)

把上一节的容器停掉、删掉：

```bash
docker stop meeting-stack-api-1 meeting-stack-postgres-1 meeting-stack-redis-1
docker rm meeting-stack-api-1 meeting-stack-postgres-1 meeting-stack-redis-1
```

如果容器名不一样，先执行 `docker compose ps` 查一下。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第62章-3.png)

重新启动 PostgreSQL，指定 `--network`：

```bash
docker run -d \
  --name postgres-container \
  --network common-network \
  -e POSTGRES_DB=meeting_booking \
  -e POSTGRES_USER=meeting \
  -e POSTGRES_PASSWORD=meeting \
  -v meeting-pg-data:/var/lib/postgresql/data \
  postgres:17
```

这次没有 `-p 5432:5432`。

容器之间通信不需要端口映射。

`-p` 只负责让宿主机访问容器。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第62章-4.png)

启动 Redis：

```bash
docker run -d \
  --name redis-container \
  --network common-network \
  -v meeting-redis-data:/data \
  redis:8 \
  redis-server --appendonly yes
```

同样不映射端口。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第62章-5.png)

Nest 的连接地址改成容器名：

```dotenv
# .env.docker
DATABASE_URL=postgresql://meeting:meeting@postgres-container:5432/meeting_booking
REDIS_URL=redis://redis-container:6379
```

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第62章-6.png)

重新构建：

```bash
docker build -t meeting-api:bridge .
```

【预期输出】最后一行是 `naming to docker.io/library/meeting-api:bridge`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第62章-7.png)

启动 Nest，也加入同一张网络：

```bash
docker run -d \
  --name nest-container \
  --network common-network \
  -p 3000:3000 \
  --env-file .env.docker \
  meeting-api:bridge
```

这里要保留 `-p 3000:3000`。

浏览器在宿主机上，必须通过端口映射进来。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第62章-8.png)

看日志：

```bash
docker logs nest-container
```

【预期输出】`Nest application successfully started`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第62章-9.png)

验证解析：

```bash
docker exec nest-container node -e "console.log(require('node:dns').lookupSync('postgres-container', { all: true }))"
docker exec nest-container node -e "console.log(require('node:dns').lookupSync('redis-container', { all: true }))"
```

【预期输出】

```text
[ { address: '172.x.x.x', family: 4 } ]
[ { address: '172.x.x.x', family: 4 } ]
```

两个 IP 都在 Docker 的内部网段。

访问接口：

```bash
curl http://localhost:3000/api/health
```

【预期输出】`{"status":"ok"}`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第62章-10.png)

再确认 Redis：

```bash
docker exec redis-container redis-cli set demo ok
docker exec redis-container redis-cli get demo
```

【预期输出】`OK` 和 `ok`。

之前通过宿主机 IP 访问，链路长：

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第62章-11.png)

现在直接走容器名：

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第62章-12.png)

原理还是 Network Namespace。

先是三个独立的网络空间：

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第62章-13.png)

加入同一张桥接网络后，它们能通过内置 DNS 找到对方：

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第62章-14.png)

这就是桥接网络。

在 Compose 里怎么用？

上一节的写法是宿主机端口加 IP：

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第62章-15.png)

现在把数据库和 Redis 的端口映射去掉：

```yaml
name: meeting-stack

services:
  api:
    build: .
    restart: unless-stopped
    environment:
      DATABASE_URL: postgresql://meeting:meeting@postgres:5432/meeting_booking
      REDIS_URL: redis://redis:6379
    ports:
      - '3000:3000'
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
    networks:
      - app-net

  postgres:
    image: postgres:17
    environment:
      POSTGRES_DB: meeting_booking
      POSTGRES_USER: meeting
      POSTGRES_PASSWORD: meeting
    volumes:
      - postgres-data:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U meeting -d meeting_booking']
      interval: 5s
      timeout: 5s
      retries: 20
    networks:
      - app-net

  redis:
    image: redis:8
    command: ['redis-server', '--appendonly', 'yes']
    volumes:
      - redis-data:/data
    healthcheck:
      test: ['CMD', 'redis-cli', 'ping']
      interval: 5s
      timeout: 3s
      retries: 10
    networks:
      - app-net

volumes:
  postgres-data:
  redis-data:

networks:
  app-net:
    driver: bridge
```

`postgres` 和 `redis` 不再暴露 5432、6379。

只有 `api` 暴露 3000。

`networks` 把三个服务放进 `app-net`。

`driver: bridge` 是默认网络驱动。

驱动名和 `networks` 配置来自 Compose 文件参考，见文末链接。

重建：

```bash
docker compose down
docker compose up -d --build
```

【预期输出】三个容器都启动，只有 API 的 3000 端口映射到宿主机。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第62章-16.png)

看网络：

```bash
docker network ls
docker network inspect meeting-stack_app-net
```

【预期输出】`meeting-stack_app-net` 的 `Driver` 是 `bridge`，`Containers` 里能看到三个服务。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第62章-17.png)

其实不写 `networks` 也可以。

Compose 会自动给项目建一张默认网络。

```yaml
services:
  api:
    build: .
  postgres:
    image: postgres:17
  redis:
    image: redis:8
```

【预期输出】`docker network ls` 里出现 `<项目名>_default`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第62章-18.png)

默认网络和显式网络都能用服务名互访。

显式网络的好处是名字固定，排查时一眼能认出来。

两种方式都能工作：

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第62章-20.png)

常见失败：

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `getent hosts postgres` 没结果 | 容器不在同一网络 | 检查 `docker network inspect` |
| API 连 `127.0.0.1:5432` 失败 | 回环地址指向容器自己 | 改成服务名 |
| 服务名能 ping 通，端口不通 | 应用没监听 `0.0.0.0` | 监听地址改成 `0.0.0.0` |
| 重启后网络名变了 | Compose 项目名变了 | 在文件里写 `name:` |
| 用 `--link` 没效果 | 已废弃 | 改用自定义网络 |

桥接网络解决容器互访。

下一节处理另一个问题：容器退出后谁来拉起，PM2 还有没有必要。

## 参考链接

- [Docker bridge networks](https://docs.docker.com/engine/network/drivers/bridge/)
- [Compose networks](https://docs.docker.com/reference/compose-file/networks/)

<!-- chapter-nav:start -->
---

← [10.02 为什么要使用 Docker Compose](./105-为什么要使用DockerCompose.md) · [返回教程目录](./README.md) · [10.04 Docker 支持重启策略，是否还需要 PM2](./107-Docker支持重启策略，是否还需要PM2.md) →
<!-- chapter-nav:end -->
