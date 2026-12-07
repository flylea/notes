# 10.04 Docker 支持重启策略，是否还需要 PM2

前面学了 Docker、Docker Compose，也在容器里用 `pm2-runtime` 跑过 Node。

用 PM2 主要图一件事：进程崩了，自动拉起。

这个能力 Docker 也有。

先做个会崩的程序：

```ts
// crash.js
setTimeout(() => {
  throw new Error('boom');
}, 1000);
```

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第63章-1.png)

运行后 1 秒抛错，进程退出。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第63章-2.png)

把它放进容器：

```dockerfile
# Dockerfile
FROM node:24-alpine
WORKDIR /app
COPY crash.js .
CMD ["node", "/app/crash.js"]
```

`COPY` 只把崩溃脚本放进镜像，`CMD` 用 exec 形式启动 Node。

构建：

```bash
docker build -t restart-test:first .
```

【预期输出】最后一行是 `naming to docker.io/library/restart-test:first`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第63章-3.png)

直接运行：

```bash
docker run --name restart-test-container restart-test:first
```

【预期输出】1 秒后容器退出，`docker ps` 里看不到它。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第63章-5.png)

进程退出，容器就退出。

加上重启策略：

```bash
docker run -d \
  --restart=always \
  --name=restart-test-container2 \
  restart-test:first
```

【预期输出】容器不断重启。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第63章-6.png)

日志会反复打印同一个错误：

```bash
docker logs -f restart-test-container2
```

【预期输出】

```text
Error: boom
    at Timeout._onTimeout (/app/crash.js:3:9)
```

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第63章-7.png)

手动停止后，不再重启：

```bash
docker stop restart-test-container2
```

【预期输出】容器状态变成 `Exited`。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第63章-8.png)

这就是 Docker 的自动重启。

再看 PM2：

```dockerfile
# 222.Dockerfile
FROM node:24-alpine
WORKDIR /app
COPY crash.js .
RUN npm install -g pm2@7.1.2
CMD ["pm2-runtime", "/app/crash.js"]
```

`RUN` 固定 PM2 版本，`pm2-runtime` 让 PM2 成为容器的前台进程。

构建并运行：

```bash
docker build -t restart-test:second -f 222.Dockerfile .
docker run -d --name=restart-test-container3 restart-test:second
```

【预期输出】`docker ps` 里容器一直是 `Up`。

但里面的 Node 进程一直在重启。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第63章-10.png)

看日志：

```bash
docker logs -f restart-test-container3
```

【预期输出】能看到 PM2 反复拉起 `crash.js`，错误日志一条接一条。

问题很明显。

Docker 看的是 PID 1。

PM2 活着，Docker 就认为容器正常。

里面的 worker 崩多少次，Docker 都不知道。

PM2 诞生时，Node 多数直接跑在机器上。

那时需要它做进程重启、多核分发、日志管理。

有了 Docker，拉起和隔离交给容器。

有了 Kubernetes，调度和重启交给编排层。

多数场景不需要再套 PM2。

只有在单容器部署、又希望进程重启比容器重启更快时，才考虑 `pm2-runtime`。

不要同时让 Docker 和 PM2 管同一件事。

Docker 有四种重启策略：

| 策略 | 容器退出后 | 手动 `docker stop` 后 | 说明 |
| --- | --- | --- | --- |
| `no` | 不重启 | 不重启 | 默认值 |
| `always` | 总是重启 | 不重启 | 最激进 |
| `on-failure` | 非 0 退出码才重启 | 不重启 | 可限制次数 |
| `unless-stopped` | 总是重启 | 不重启 | 生产常用 |

`on-failure` 可以限制次数：

```bash
docker run -d \
  --restart=on-failure:2 \
  --name=restart-test-container4 \
  restart-test:first
```

【预期输出】容器重启 2 次，一共打印 3 次错误，然后停下。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第63章-13.png)

再试 `unless-stopped`：

```bash
docker run -d \
  --restart=unless-stopped \
  --name=restart-test-container5 \
  restart-test:first
```

【预期输出】容器持续重启。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第63章-15.png)

它和 `always` 看起来一样。

区别在 Docker 守护进程重启时。

先停掉两个容器：

```bash
docker stop restart-test-container2 restart-test-container5
```

这里先手动停止两个容器，再观察 Docker 守护进程重启后的行为。

然后重启 Docker Desktop 或 Docker Engine。

【预期输出】`always` 的容器自己回来，`unless-stopped` 的容器保持停止。

![](https://liushuaiyang.oss-cn-shanghai.aliyuncs.com/nest-docs/image/第63章-20.png)

生产里通常选 `unless-stopped`。

运维手动停掉的服务，不应该在重启机器后自己又起来。

Compose 写法：

```yaml
services:
  api:
    build: .
    restart: unless-stopped
```

`restart` 的取值来自 Docker 的重启策略，见文末链接。

重启策略只处理“容器退出”。

进程活着但卡死，它管不了。

健康检查可以补这一层：

```yaml
services:
  api:
    build: .
    restart: unless-stopped
    healthcheck:
      test:
        [
          'CMD',
          'node',
          '-e',
          "fetch('http://127.0.0.1:3000/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))",
        ]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 20s
```

`healthcheck` 只把容器标成 `unhealthy`，不会自动重启容器。

`healthcheck` 只改容器状态，不会自动重启。

Compose 里要根据健康状态重启，需要外部脚本或编排工具。

真实项目还要注意 PID 1。

```dockerfile
CMD ["node", "dist/main.js"]
```

exec 形式让 Node 直接成为 PID 1，才能收到 `SIGTERM`。

这种 exec 形式会让 Node 直接接信号。

如果写成 `CMD node dist/main.js`，PID 1 可能是 shell，`SIGTERM` 传不到 Node，`docker stop` 只能等超时。

Node 应用要监听退出信号：

```ts
// 片段：src/main.ts（节选）
app.enableShutdownHooks();
```

`enableShutdownHooks` 让 Nest 在收到退出信号时执行清理钩子。

连接池、队列消费者在退出前关闭。

不要用 `process.exit(0)` 抢在清理之前结束进程。

常见失败：

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 容器一直 Restarting | 启动即崩 | `docker logs` 看第一条错误 |
| `docker stop` 等 10 秒 | PID 1 没处理 `SIGTERM` | 用 exec 形式启动 Node |
| 容器活着，接口不通 | 进程死锁或健康检查没配 | 加 `healthcheck` 和外部告警 |
| 手动停止后又起来 | 用了 `always` | 改成 `unless-stopped` |
| 重启风暴 | 配置错误反复崩溃 | 启动时校验配置，快速失败并告警 |
| 日志占满磁盘 | 没限制日志大小 | 配置 `logging.options.max-size` |

容器里的重启交给 Docker。

进程内的优雅退出交给应用。

多副本和流量切换交给编排层。

PM2 不再承担容器编排的职责。

## 参考链接

- [Docker restart policies](https://docs.docker.com/engine/containers/start-containers-automatically/)
- [Compose restart](https://docs.docker.com/reference/compose-file/services/#restart)
- [PM2 runtime in Docker](https://pm2.keymetrics.io/docs/usage/docker-pm2-nodejs/)
- [Nest 官方文档：部署](https://docs.nestjs.com/deployment)：进程管理、容器化和多实例。

<!-- chapter-nav:start -->
---

← [10.03 Docker 容器通信：桥接网络](./106-Docker容器通信-桥接网络.md) · [返回教程目录](./README.md) · [10.05 搭建私有 Docker 镜像仓库](./108-搭建私有Docker镜像仓库.md) →
<!-- chapter-nav:end -->
