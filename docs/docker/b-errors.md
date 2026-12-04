# 附录 B：常见报错速查

每条按「原文、什么时候出现、怎么处理」组织。原文照抄，方便直接搜。

## Cannot connect to the Docker daemon

```text
Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?
```

守护进程没运行，或者客户端连的不是本机。

```bash
sudo systemctl status docker
sudo journalctl -u docker -n 50 --no-pager
echo $DOCKER_HOST
```

服务停了就 `sudo systemctl start docker`。启动失败看 journal 最后几行，常见原因是磁盘满、`daemon.json` 格式错、端口冲突。

## permission denied while trying to connect to the Docker daemon socket

```text
permission denied while trying to connect to the Docker daemon socket at unix:///var/run/docker.sock
```

当前用户不在 `docker` 组，读不了 socket。

```bash
sudo usermod -aG docker [USER]
```

加完要重新登录，或者执行 `newgrp docker`。`id` 的输出里能看到 `docker` 组才算生效。

## port is already allocated

```text
docker: Error response from daemon: driver failed programming external connectivity on endpoint web: Bind for 0.0.0.0:8080 failed: port is already allocated.
```

宿主上的 8080 被别的进程占了。

```bash
ss -lntp | grep 8080
docker ps --format 'table {{.Names}}\t{{.Ports}}'
```

可能被另一个容器占着，也可能被宿主上的服务占着。换宿主端口，或者停掉占用的进程。

## container name is already in use

```text
docker: Error response from daemon: Conflict. The container name "/web" is already in use by container "3f2a...". You have to remove (or rename) that container to be able to reuse that name.
```

同名的容器还在，即使它已经停止。

```bash
docker ps -a --filter name=web
docker rm web
```

删掉旧容器，或者换一个 `--name`。用 `--rm` 启动的容器退出时自动删除，不会留下这个冲突。

## pull access denied

```text
docker: Error response from daemon: pull access denied for myapp, repository does not exist or may require 'docker login'
```

镜像名写错，或者仓库是私有的且没登录。

```bash
docker login [REGISTRY]
docker pull [REGISTRY]/[项目]:[标签]
```

私有仓库要先登录，镜像名要带完整仓库地址。官方镜像省掉了 `library/` 前缀，自己推的镜像不能省用户名。

## exec format error

```text
standard_init_linux.go:228: exec user process caused: exec format error
```

镜像的 CPU 架构和宿主机不一致。arm64 的机器上跑 amd64 镜像，或者反过来。

```bash
docker image inspect [镜像] --format '{{.Architecture}}'
uname -m
```

两个输出对不上就是这个问题。换对应架构的镜像，或者用 buildx 构建多架构镜像，或者在宿主上装 QEMU 模拟。

## No such container

```text
docker: Error response from daemon: No such container: web
```

容器名或 ID 不对，或者容器已经被删。

```bash
docker ps -a
```

用 `docker ps -a` 找到真实名字。容器名区分大小写。

## You cannot remove a running container

```text
You cannot remove a running container 3f2a... Stop the container before attempting removal or force remove
```

`docker rm` 只删已停止的容器。

```bash
docker stop web && docker rm web
```

或者 `docker rm -f web`。生产环境养成先 stop 再 rm 的习惯，给进程留清理时间。

## compose is not a docker command

```text
docker: 'compose' is not a docker command.
```

Compose 插件没装。

```bash
sudo apt install -y docker-compose-plugin
docker compose version
```

老教程里的 `docker-compose`（带横杠）是独立程序，和插件版不是一回事。

## Client.Timeout exceeded while awaiting headers

```text
Error response from daemon: Get "https://registry-1.docker.io/v2/": net/http: request canceled while waiting for connection (Client.Timeout exceeded while awaiting headers)
```

连不上 Docker Hub，国内服务器常见。

配 `registry-mirrors`，做法见第 02 章「国内服务器拉不动镜像」。配完 `docker info` 里能看到 `Registry Mirrors`。加速站本身挂了也报这句，换一个站点。

## no space left on device

```text
no space left on device
```

根分区或数据盘满了。

```bash
df -h
docker system df
docker builder prune
```

先看是镜像、日志还是构建缓存占的空间。日志占的多就配轮转，见第 18 章。数据盘没挂上的，按第 02 章的方法把 `/var/lib/docker` 挪过去。

## executable file not found in $PATH

```text
OCI runtime create failed: ... exec: "node": executable file not found in $PATH: unknown
```

镜像里的启动命令找不到，通常是指令写错或基础镜像选错。

```bash
docker run --rm -it [镜像] sh
which node
```

进临时容器看命令在哪。`CMD ["node", "src/index.js"]` 里的 `node` 要能在 PATH 里找到。

## 排错顺序

报错看不懂时，按这个顺序走：

1. `docker ps -a` 看状态和退出码。
2. `docker logs --tail 100 [容器]` 看应用自己说了什么。
3. `docker inspect [容器]` 看配置、挂载、网络、退出原因。
4. `docker events --since 10m` 看这十分钟发生了什么。
5. `sudo journalctl -u docker -n 100` 看守护进程的日志。

五步走完还定位不到，问题多半在宿主层：磁盘、内存、内核版本、防火墙。
