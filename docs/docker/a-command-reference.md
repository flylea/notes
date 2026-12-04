# 附录 A：命令速查

按场景分组。每条命令后面一句话说明用途，完整的语义和判读在正文对应章节。

## 容器状态

```bash
docker ps                        # 运行中的容器
docker ps -a                     # 全部容器，含已退出
docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
docker inspect [容器] --format '{{.State.Status}} {{.State.ExitCode}}'
docker stats --no-stream         # 一次性看资源占用
docker top [容器]                # 容器内进程
docker port [容器]               # 端口映射
```

相关章节：第 03、04 章、第 19、20 章。

## 生命周期

```bash
docker run -d --name [名字] -p 8080:80 [镜像]:[标签]
docker stop [容器]               # SIGTERM，10 秒后 SIGKILL
docker stop -t 3 [容器]          # 把等待改成 3 秒
docker start [容器]
docker restart [容器]
docker rm [容器]                 # 只能删已停止的
docker rm -f [容器]              # 强制删除
```

相关章节：第 03、04 章。

## 日志与进入

```bash
docker logs --tail 100 [容器]
docker logs -f --since 10m [容器]
docker exec -it [容器] sh
docker exec [容器] env           # 看环境变量
docker attach [容器]             # 接管 PID 1，退出可能带走容器
```

`attach` 和 `exec` 的区别：`exec` 新起进程，退出不影响容器；`attach` 连到主进程，按 `Ctrl+C` 可能把容器停掉。

相关章节：第 03、04 章。

## 镜像

```bash
docker pull [镜像]:[标签]
docker pull [镜像]@sha256:[摘要]
docker image ls
docker image ls --filter dangling=true
docker image inspect [镜像] --format '{{.RepoDigests}}'
docker history [镜像]
docker tag [镜像] [REGISTRY]/[项目]:[标签]
docker push [REGISTRY]/[项目]:[标签]
docker image rm [镜像]
docker image prune               # 只清悬空镜像
```

相关章节：第 05 章、第 15、22 章。

## 构建

```bash
docker build -t [项目]:[标签] .
docker build -t [项目]:[标签] -f Dockerfile.prod .
docker build --no-cache -t [项目]:[标签] .
docker build --target builder -t [项目]:debug .
docker build --secret id=npmrc,src=.npmrc -t [项目]:[标签] .
docker buildx build --platform linux/amd64,linux/arm64 -t [REGISTRY]/[项目]:[标签] --push .
```

相关章节：第 06 章、第 07 章。

## 数据

```bash
docker volume create [卷名]
docker volume ls
docker volume inspect [卷名] --format '{{.Mountpoint}}'
docker run -v [卷名]:/data [镜像]
docker run -v /宿主/路径:/容器/路径:ro [镜像]
docker run --mount type=bind,src=/宿主/路径,dst=/容器/路径 [镜像]
docker run --tmpfs /tmp [镜像]
docker volume rm [卷名]          # 先删用它的容器
```

相关章节：第 08 章。

## 网络

```bash
docker network ls
docker network create [网络名]
docker network inspect [网络名]
docker run --network [网络名] --name app [镜像]
docker exec app getent hosts db  # 验证服务名解析
docker network connect [网络名] [容器]
docker network disconnect [网络名] [容器]
```

相关章节：第 09 章。

## Compose

```bash
docker compose up -d
docker compose up -d --build
docker compose ps
docker compose logs -f [服务]
docker compose exec [服务] sh
docker compose restart [服务]
docker compose down              # 保留卷
docker compose down -v           # 连卷一起删
docker compose config            # 展开变量后的最终配置
```

相关章节：第 10 章。

## 系统与清理

```bash
docker system df
docker system df -v
docker info
docker version
docker events --since 10m
docker builder prune             # 清构建缓存
docker container prune           # 清所有已停止容器
```

`docker system prune -a` 会删掉所有未使用的镜像，包括你还要用的基础镜像。除非确定，不要执行。

相关章节：第 02 章、第 19、20 章。

## 守护进程

```bash
sudo systemctl status docker
sudo systemctl restart docker
sudo journalctl -u docker -n 100 --no-pager
sudo dockerd --debug             # 前台起守护进程，看详细日志
```

相关章节：第 02 章、第 19、20 章。
