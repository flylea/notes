# 第 65 章 Docker 端口、卷和持久化

容器默认只有镜像里的文件系统，进程退出后写进容器可写层的数据会随容器删除而消失。

同时，容器里的 80 端口默认只有容器自己能访问，宿主机和浏览器看不到。

要让会议室 API 被 Nginx 访问、让 PostgreSQL 数据在容器重建后还在，就必须理解端口发布和持久化存储。

本章分成两半：先讲宿主机端口怎样转到容器端口，再讲命名卷、绑定挂载和 tmpfs 三种存储方式。

每个命令都按操作顺序展开，并说明卷的生命周期和权限边界。

演示使用 `nginx:stable`、`redis:8` 和临时目录，不删除真实数据。

![端口发布与三种挂载方式的整体关系](../assets/14-container-network.png)

*图 1：端口发布决定外部如何到达容器，卷和绑定挂载决定数据放在哪里。*

## 为什么需要端口发布

每个容器有自己的 network namespace，容器里的 Nginx 监听 80，只代表这个容器内部的 80 端口。

宿主机是另一个 network namespace，默认不能直接访问容器的 80。

`-p 8080:80` 会在宿主机监听 8080，把进入的流量转发到容器网络的 80。

```text
浏览器 → 宿主机:8080 → Docker 转发 → 容器:80 → Nginx 进程
```

容器端口和宿主机端口是两列不同的端口。

写反了，例如 `-p 80:8080`，宿主机会监听 80，转发到容器 8080，而 Nginx 实际监听 80，就会得到连接失败。

## `docker run -p`：发布端口

### 基本语法和最小例子

```text
docker run -p [宿主机IP:]宿主机端口:容器端口[/协议] 镜像
```

```bash
docker run -d --name demo-port -p 8080:80 nginx:stable
docker ps --filter name=demo-port
curl -I http://127.0.0.1:8080
```

执行后 `docker ps` 的 `PORTS` 列显示 `0.0.0.0:8080->80/tcp`，`curl -I` 返回 HTTP 响应头。

此时浏览器访问 `http://<服务器IP>:8080` 也能看到 Nginx 欢迎页，前提是云安全组和主机防火墙放行 8080。

练习结束执行 `docker stop demo-port && docker rm demo-port`。

![菜鸟教程公开的 Nginx 端口映射演示](../assets/21-docker-run-nginx-port-runoob.png)

*图 2：运行 Nginx 并映射端口。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

![菜鸟教程公开的浏览器访问 Nginx 页面](../assets/21-docker-nginx-browser-runoob.png)

*图 3：浏览器通过宿主机端口访问容器内 Nginx。*
*菜鸟教程公开截图，旧版环境，仅用于看访问关系。*

![菜鸟教程公开的 Web 应用浏览器访问演示](../assets/21-docker-webapp-browser-runoob.png)

*图 4：容器发布端口后可在浏览器访问 Web 应用。*
*菜鸟教程公开截图，旧版环境，仅用于看端口与访问的关系。*

### 端口参数的几种写法

| 写法 | 宿主机监听 | 用途 | 注意事项 |
| --- | --- | --- | --- |
| `-p 8080:80` | 所有 IPv4 网卡 8080 | 快速演示 | 公网可能直接可达 |
| `-p 127.0.0.1:8080:80` | 仅回环 8080 | 本地调试、只给本机 Nginx 转发 | 外网不能直接访问 |
| `-p 8080:80/tcp` | 指定 TCP | 默认就是 TCP | 可省略 `/tcp` |
| `-p 5353:53/udp` | 发布 UDP | DNS 等 UDP 服务 | 协议不能写错 |
| `-p 8080` | 随机宿主机端口到容器 80 | 避免端口冲突 | 用 `docker port` 查实际端口 |
| `-P` | 随机发布镜像 EXPOSE 的端口 | 临时测试 | 端口不固定 |
| `--publish-all` | 同 `-P` | 同上 | 生产不推荐随机端口 |

![菜鸟教程公开的随机端口发布示例](../assets/21-docker-run-publish-random-runoob.png)

*图 5：使用 `-P` 随机发布端口。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

执行 `docker ps` 后如果看到 `0.0.0.0:8080->80/tcp`，说明所有网卡都监听；看到 `127.0.0.1:8080->80/tcp`，说明只允许本机访问。

失败边界：`port is already allocated` 表示宿主机端口已被占用，先执行 `ss -ltnp | grep :8080` 找占用进程，不要暴力删除 Docker 网络规则。

### `docker port`：查看实际发布的端口

```text
docker port 容器 [容器端口]
```

```bash
docker port demo-port
docker port demo-port 80
docker ps --format '{{.Names}} {{.Ports}}'
```

![菜鸟教程公开的 docker ps 端口列](../assets/21-docker-ps-ports-runoob.png)

*图 6：`docker ps` 的 PORTS 列显示宿主机和容器端口对应关系。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

`docker port demo-port` 输出类似 `80/tcp -> 0.0.0.0:8080`。

用随机端口或 `-P` 时必须用它查实际端口。
执行后如果输出为空，说明容器没有发布端口，或者容器不存在。

失败边界：容器重启后端口映射不变；重新 `docker run` 生成新容器会使用新参数，旧容器不会自动更新。

### `EXPOSE` 和 `-p` 的区别

`EXPOSE 80` 写在 Dockerfile 里，只是声明“这个镜像里的程序打算在 80 端口提供服务”，不会自动发布到宿主机。

`-p` 或 Compose 的 `ports` 才会在宿主机监听端口。

`-P` 会尝试发布所有 EXPOSE 的端口，但端口随机，生产要显式写 `-p`。

```bash
docker image inspect --format '{{json .Config.ExposedPorts}}' nginx:stable
```

输出可能为 `{"80/tcp":{}}`。
它只是元数据，不代表现在有容器在运行，也不代表宿主机 80 被监听。

检查实际监听始终以 `docker ps`、`docker port` 和 `ss -ltnp` 为准。

### 容器内服务为什么必须监听 `0.0.0.0`

容器里访问 `127.0.0.1` 是容器自己的回环地址。

如果 Node 或 Nginx 只监听 `127.0.0.1:3000`，宿主机通过端口转发进入容器时也连不上，因为流量到达的是容器的网络接口，不是容器回环。

容器内服务通常要监听 `0.0.0.0:3000`，再由 `-p 127.0.0.1:3000:3000` 限制宿主机侧只允许本机访问。

## 运行 Redis 容器练习端口

```bash
docker pull redis:8
docker run -d --name demo-redis -p 6379:6379 redis:8
docker ps --filter name=demo-redis
docker port demo-redis
docker exec -it demo-redis redis-cli ping
```

![菜鸟教程公开的 Redis 端口映射示例](../assets/21-docker-run-redis-port-runoob.png)

*图 7：运行 Redis 并映射 6379 端口。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

`redis-cli ping` 应返回 `PONG`，说明容器内 Redis 正常。

这里 `-p 6379:6379` 把 Redis 暴露到宿主机所有网卡，只适合本地练习；生产环境不要把 Redis 端口发布到公网。

更安全的写法是 `-p 127.0.0.1:6379:6379`，或者 API 与 Redis 在同一 Docker 自定义网络里通信，宿主机不发布端口。

第 66 章会继续讲容器网络中的服务名访问。

## 为什么容器删除后数据会丢

镜像层是只读的，容器启动后在顶部加一层可写层，进程写文件实际写在这层。

`docker rm` 删除容器时，可写层也一起删除；`docker run` 重新创建容器会从镜像重新生成干净的层。

因此把 PostgreSQL 数据、上传文件、生成的报告放在容器可写层里，升级或重建容器就会丢。

![Docker 官方文档中的共享存储示意](../assets/21-shared-storage-docker-docs.png)

*图 8：多个容器可通过共享存储访问持久数据。*
*来源：Docker Docs，用于理解存储卷。*

Docker 提供三种主要方式把数据放到容器生命周期之外：

| 方式 | 数据在哪 | 谁管理 | 适合 |
| --- | --- | --- | --- |
| 命名卷 volume | `/var/lib/docker/volumes/...` | Docker | 数据库数据、Redis 持久化、共享缓存 |
| 绑定挂载 bind mount | 宿主机任意目录 | 你自己 | 开发时挂源码、挂配置文件、挂上传目录 |
| tmpfs | 内存 | 内核 | 临时敏感文件、缓存，重启即丢 |

![端口发布与卷生命周期边界](../assets/21-port-volume-lifecycle.png)

*图 9：端口发布控制访问入口，卷、绑定挂载和 tmpfs 控制数据持久性。*

## 命名卷：由 Docker 管理的持久目录

### 创建和查看卷

Docker 卷由 Docker 管理，独立于某个容器的可写层，可以挂进一个或多个容器。

```text
docker volume create [选项] [卷名]
docker volume ls [选项]
docker volume inspect [选项] 卷名 [卷名...]
```

#### `docker volume create`

`docker volume create` 创建一个命名卷，返回卷名；同名卷已经存在时直接返回它。

| 选项 | 作用 | 什么时候用 |
| --- | --- | --- |
| `卷名` | 指定卷名 | 不写时 Docker 生成随机名字 |
| `-d 驱动` / `--driver 驱动` | 指定卷插件 | 默认是 `local` |
| `--label KEY=VALUE` | 给卷加标签 | 记录项目、环境或负责人 |
| `-o KEY=VALUE` / `--opt KEY=VALUE` | 传给卷驱动的选项 | 只有使用特殊驱动或挂载选项时 |

```bash
docker volume create meeting-demo-data
docker volume create --label project=meeting meeting-demo-labels
docker volume ls --filter label=project=meeting
```

执行 `docker volume create` 成功后会打印卷名，不会启动任何容器；`docker volume ls` 应能看到新卷。

失败边界：卷名只能使用字母、数字及 `_`、`.`、`-` 等合法字符，建议只用小写字母、数字和短横线；同名已存在不是错误，但可能不是你预期的空卷，使用前先 `inspect`。

#### `docker volume ls`

`docker volume ls` 列出当前 daemon 管理的全部卷。

| 选项 | 作用 | 常用写法 |
| --- | --- | --- |
| `-q` | 只输出卷名 | 脚本循环 |
| `--filter` / `-f` | 按名称、标签、驱动或悬空状态过滤 | `--filter name=meeting-demo`、`--filter dangling=true` |
| `--format` | 自定义表格列 | `table {{.Name}}\t{{.Driver}}` |

```bash
docker volume ls
docker volume ls --filter name=meeting-demo
docker volume ls --format 'table {{.Name}}\t{{.Driver}}\t{{.Labels}}'
docker volume ls -q
```

默认输出有 `DRIVER` 和 `VOLUME NAME` 两列；`local` 表示 Docker 本机驱动。

`-q` 输出一行一个卷名，适合传给 `docker volume inspect`，不适合直接交给删除命令。

失败边界：`docker volume ls` 需要连上 daemon；`Cannot connect to the Docker daemon` 先检查 Docker 服务，`permission denied` 先检查用户组。

#### `docker volume inspect`

`docker volume inspect` 以 JSON 显示卷的创建时间、驱动、标签、挂载点和选项。

```bash
docker volume inspect meeting-demo-data
docker volume inspect --format '{{.Name}} {{.Driver}} {{.Mountpoint}}' meeting-demo-data
```

| 字段 | 含义 | 用来判断什么 |
| --- | --- | --- |
| `Name` | 卷名 | 是否挂载了正确的卷 |
| `Driver` | `local` 或第三方驱动 | 数据实际由哪种插件管理 |
| `Mountpoint` | 宿主机内部挂载点 | 磁盘占用位置，不建议手工改内部文件 |
| `CreatedAt` | 创建时间 | 确认是不是旧数据卷 |
| `Labels` | 标签 | 项目归属和审计 |
| `Options` | 驱动选项 | 有特殊挂载行为时检查 |

执行后若返回 `Error: No such volume`，先 `docker volume ls` 核对名字；只读检查不会改动卷里数据。

失败边界：`Mountpoint` 指向 Docker 管理区域，直接进去改文件容易绕过应用和数据库的写入流程；备份要通过容器或数据库工具进行。

### 挂载命名卷

```bash
docker run -d --name demo-volume -v meeting-demo-data:/usr/share/nginx/html:ro -p 8082:80 nginx:stable
docker inspect --format '{{json .Mounts}}' demo-volume
docker ps --filter name=demo-volume
```

`-v 卷名:容器路径:ro` 把命名卷挂到容器 `/usr/share/nginx/html`，`:ro` 表示容器里只读。

如果卷是空的，Docker 会把镜像该路径的初始内容复制进卷（具体取决于挂载类型和驱动行为）；向已填充的卷挂载只读目录时可能覆盖原页面。

执行后 `inspect` 的 `Mounts` 能看到 `Type` 为 `volume`、`Name` 为卷名、`Destination` 为容器路径。

失败边界：挂载到错误的容器路径会让应用找不到文件；`:ro` 下应用写日志会报只读文件系统；不要直接改 `/var/lib/docker/volumes` 下的内部文件，使用容器或备份流程。

### 用容器读写卷并验证持久化

```bash
docker run --rm -v meeting-demo-data:/data ubuntu:24.04 sh -c 'echo meeting-data > /data/note.txt && cat /data/note.txt'
docker run --rm -v meeting-demo-data:/data ubuntu:24.04 sh -c 'cat /data/note.txt'
docker stop demo-volume
docker rm demo-volume
docker run --rm -v meeting-demo-data:/data ubuntu:24.04 sh -c 'cat /data/note.txt'
```

第三个命令在旧容器删除后重新挂载同一个卷，仍能读到 `meeting-data`，证明数据不依赖容器可写层。

注意 `docker run --rm -v volume:/data` 里没有指定 `:ro`，容器可以写卷。

执行后如果报找不到卷，先用 `docker volume ls` 查名字。

### 备份和恢复命名卷

```bash
docker run --rm -v meeting-demo-data:/data:ro -v "$PWD":/backup ubuntu:24.04 tar czf /backup/meeting-demo-data.tar.gz -C /data .
docker run --rm -v meeting-demo-data:/data ubuntu:24.04 sh -c 'rm -rf /data/*'
docker run --rm -v meeting-demo-data:/data -v "$PWD":/backup ubuntu:24.04 tar xzf /backup/meeting-demo-data.tar.gz -C /data
```

第一条把卷打包到当前目录，第二条清空卷（只用于演示），第三条恢复。
执行前必须确认当前目录正确、备份文件已生成且大小合理。

真实数据库卷不应在运行中直接 tar，PostgreSQL 要用 `pg_dump`/`pg_restore` 或停库后的卷快照，否则可能得到不一致数据。

### `docker volume rm` 和 `prune`

`docker volume rm` 删除指定的未使用卷，`docker volume prune` 按筛选条件批量清理未使用卷。

```text
docker volume rm [选项] 卷名 [卷名...]
docker volume prune [选项]
```

```bash
docker volume ls
docker volume rm meeting-demo-data
docker volume prune
docker volume prune --filter label!=keep=true
```

| 命令与选项 | 删除什么 | 风险 |
| --- | --- | --- |
| `volume rm 名字` | 指定且未被容器使用的卷 | 卷里有数据就永久丢失 |
| `volume rm --force 名字` | 强制指定卷 | 不解决数据误删，生产不要依赖 |
| `volume prune` | 默认只清理未被使用的匿名卷 | 匿名卷可能保存了数据库数据 |
| `volume prune -a` / `--all` | 包括未被使用的命名卷 | 风险更高，可能删掉停止容器的业务数据 |
| `volume prune -f` / `--force` | 跳过确认直接清理 | 生产脚本中更容易误删，不建议使用 |
| `volume prune --filter KEY=VALUE` | 只清理符合过滤条件的卷 | 过滤写错会扩大或缩小范围，先看清单 |

`docker volume prune` 会先列出候选卷并询问确认；确认前用 `docker volume ls` 逐个核对。

默认 `volume prune` 只清理匿名卷，不代表命名卷一定安全；带 `-a` 时命名卷也会进入候选，而匿名卷仍可能是数据库数据。

生产环境必须避免无脑 prune。

命名卷除非显式 `docker rm -v` 删除匿名卷（命名卷不会被 `-v` 删除），否则容器删除后仍在，直到你手工 `volume rm` 或 prune。

## 绑定挂载：直接使用宿主机目录

### 基本语法和最小例子

```text
docker run -v 宿主机绝对路径:容器路径[:ro|rw] ...
docker run --mount type=bind,source=宿主机路径,target=容器路径,readonly ...
```

```bash
mkdir -p "$HOME/meeting-bind/html"
printf 'meeting bind demo\n' > "$HOME/meeting-bind/html/index.html"
docker run -d --name demo-bind -p 8083:80 \
  -v "$HOME/meeting-bind/html:/usr/share/nginx/html:ro" nginx:stable
curl -sS http://127.0.0.1:8083
```

执行后 `curl` 应返回 `meeting bind demo`。

宿主机改 `index.html`，浏览器刷新即可看到变化，不必重建镜像。

`--mount` 写法更明确，推荐在脚本和 Compose 中使用：

```bash
docker run --rm \
  --mount type=bind,source="$HOME/meeting-bind/html",target=/usr/share/nginx/html,readonly \
  nginx:stable cat /usr/share/nginx/html/index.html
```

| 方式 | 特点 | 适合 |
| --- | --- | --- |
| `-v 路径:路径` | 简短，路径不存在会自动创建目录 | 快速练习 |
| `--mount type=bind,...` | 参数显式，路径不存在会报错 | 脚本、Compose |
| `:ro` / `readonly` | 容器内只读 | 配置文件、静态页面 |
| 不写 `:ro` | 容器可写宿主机目录 | 上传目录、需要写回 |

失败边界：绑定挂载的宿主机路径写错时，`-v` 可能悄悄创建空目录，导致容器里看不到预期文件；优先用绝对路径和 `--mount`。

宿主机目录所有者与容器内进程 UID 不一致时会报权限不足，先看容器进程用户和目录权限，不要盲目 `chmod 777`。

### 绑定挂载在会议室项目中的位置

开发环境可以把源码或 Nginx 配置挂进容器，改完立即生效；生产环境应把应用代码打进镜像，只把需要持久化的上传目录、备份目录挂出来。

数据库数据优先用命名卷，不把 `/var/lib/postgresql/data` 指向随手创建的宿主机目录，避免 UID、权限和备份流程失控。

```bash
docker stop demo-bind
docker rm demo-bind
```

停止并删除演示容器不会删除 `$HOME/meeting-bind/html`，因为绑定挂载的目录属于宿主机。

清理它需要你自己执行 `rm -ri "$HOME/meeting-bind"`，先确认路径再删。

## tmpfs：只在内存里的目录

```bash
docker run --rm --tmpfs /tmp:size=16m,mode=1777 ubuntu:24.04 sh -c 'df -h /tmp; touch /tmp/demo'
```

`--tmpfs /tmp:size=16m,mode=1777` 在容器内挂一块内存文件系统，`size` 限制大小，`mode` 设权限。

容器停止后内容消失，也不写入宿主机磁盘。
适合同步临时令牌、构建中间缓存或敏感临时文件。

失败边界：写入超出 size 会报 `No space left on device`；内存紧张时 tmpfs 会占主机内存；不适合数据库持久化。

## `docker volume` 子命令速查

| 命令 | 作用 | 看什么 |
| --- | --- | --- |
| `docker volume create 名字` | 创建卷 | 返回卷名 |
| `docker volume ls` | 列出卷 | `DRIVER`、`VOLUME NAME` |
| `docker volume inspect 名字` | 看挂载点和选项 | `Mountpoint`、`Labels` |
| `docker volume rm 名字` | 删除未使用卷 | 有数据会永久删除 |
| `docker volume prune` | 批量清未用卷 | 先确认清单 |

```bash
docker volume ls --format 'table {{.Name}}\t{{.Driver}}'
docker volume inspect --format '{{.Mountpoint}}' meeting-demo-data
```

执行 `volume ls` 看到很多随机长哈希名字，通常是匿名卷或 `VOLUME` 指令创建的卷，先不要批量删。

用 `docker ps -a --filter volume=卷名` 查哪些容器曾经引用它，再决定。

## 完整示例：容器重建，数据还在

下面演示一个最小持久化流程，用命名卷保存一段文本，删除容器后换一个新容器读回。
所有名字以 `demo-` 开头，只动演示卷。

```bash
docker volume create demo-persist
docker run --name demo-writer -v demo-persist:/data ubuntu:24.04 \
  sh -c 'echo "booking-001" > /data/booking.txt'
docker ps -a --filter name=demo-writer
docker rm demo-writer
docker run --rm -v demo-persist:/data ubuntu:24.04 \
  sh -c 'cat /data/booking.txt'
docker volume inspect --format '{{.Name}} {{.Mountpoint}}' demo-persist
docker volume rm demo-persist
```

第一个容器退出后没有自动删除，`docker ps -a` 可见 `Exited (0)`。

`docker rm` 删除容器和可写层，但卷 `demo-persist` 保留；第三个容器只读回 `booking.txt`，说明数据确实在卷里。

最后 `volume rm` 删除卷，会永久删除其中数据，只在演示环境执行。

如果 `docker rm` 报错，先看容器是否还在运行；如果 `cat` 报文件不存在，检查是不是挂载到了 `/data` 且在写的时候没有拼错路径。

## 常见失败先查哪里

### 端口映射了但访问被拒绝

```bash
docker ps --filter name=容器名
docker port 容器名
ss -ltnp | grep :宿主机端口
curl -v http://127.0.0.1:宿主机端口
docker logs --tail 50 容器名
```

先确认 `PORTS` 列有映射，再看容器内服务是否监听正确端口和 `0.0.0.0`。

如果 `ss` 显示 `127.0.0.1:端口`，外网本来就访问不了；如果本机 `curl` 正常、外网不通，检查防火墙和云安全组。

Redis、PostgreSQL 等内部服务不要为了“访问不了”就发布到公网。

### 容器里写文件报 `Permission denied`

绑定挂载目录的宿主机所有者与容器内用户 UID 不一致。

先 `docker exec 容器 id` 看容器进程身份，再 `ls -ld 宿主机目录` 看权限。

用组权限、合适的 UID 或调整挂载所有者解决，不要直接 `chmod -R 777`。

### 容器删除后数据没了

数据写在了容器可写层，没有挂卷或挂载路径写错。

检查 `docker inspect 容器` 的 `Mounts`，确认目标路径与程序实际写入路径一致，再用命名卷迁移。

已删除容器的可写层默认无法找回，只能从备份恢复。

### 卷删不掉

```bash
docker ps -a --filter volume=卷名
```

有容器引用该卷时 `docker volume rm` 会拒绝。

先确认该容器是否还需要数据，不要直接 `docker volume rm -f` 或 `prune -a`。

## 和会议室预订项目的关系

会议室项目用端口发布把 Nginx 的 80、443 暴露到宿主机，NestJS API 只在内部网络被 Nginx 转发，PostgreSQL 17 和 Redis 8 不发布公网端口。

数据方面，PostgreSQL 数据放命名卷，Redis 的 RDB/AOF 放命名卷，上传文件和生产备份放明确的宿主机目录或受控卷；代码和 Nginx 配置打进镜像，开发时才用绑定挂载即时改。

第 66 章会讲容器之间如何通过自定义网络和容器名互相访问，第 114 章会把这些挂载和端口写进 Compose。

第 122 章会讲备份恢复和验证，不能只看到“卷存在”就认为数据安全。

## 再补 `--mount` 细节、UID 和端口冲突排查

`-p`、`-v` 和容器互联是容器连接常见的三条主线。

实际项目里常遇到挂载路径不存在、容器里没权限写、端口被别的进程占用。
把这几类问题拆开，可以少走很多弯路。

### `--mount` 参数逐项说明

```bash
docker run --rm --name demo-mount \
  --mount type=volume,source=meeting-demo-data,target=/data,readonly \
  ubuntu:24.04 ls -la /data
```

| `--mount` 键值 | 作用 | 是否必填 |
| --- | --- | --- |
| `type=volume` | 使用命名卷 | 必填，还可为 `bind`、`tmpfs` |
| `source=卷名` | 卷名或宿主机路径 | bind/volume 需要 |
| `target=路径` | 容器内挂载点 | 必填 |
| `readonly` | 只读挂载 | 可选 |
| `volume-driver=local` | 卷驱动 | 可选 |
| `volume-opt=o,size=1g` | 驱动选项 | 取决于驱动 |

`--mount` 比 `-v` 冗长，但路径拼错会直接报错，不会静默创建一个空目录，所以生产脚本更推荐它。

执行上面的命令后，`ls` 看到卷内容或空目录；如果卷不存在，Docker 会按默认驱动创建，`--mount type=volume` 不会把空卷自动填满镜像初始文件，和 `-v` 的填充行为可能不同，挂载前先确认。

### 绑定挂载的读写和 UID 实验

```bash
mkdir -p "$HOME/meeting-bind-uid"
docker run --rm --mount type=bind,source="$HOME/meeting-bind-uid",target=/data ubuntu:24.04 \
  sh -c 'id; touch /data/written-by-root; ls -ln /data'
ls -ln "$HOME/meeting-bind-uid"
```

容器默认以 root（UID 0）运行，写入的文件在宿主机上属于当前用户的 UID 和 GID，具体显示取决于用户映射。

`ls -ln` 用数字显示所有者，能避免用户名解析混淆。

若容器以非 root 用户运行，比如 Node 镜像里的 `node` 用户，需要让宿主机目录的 UID 与容器用户匹配，或使用同组权限。

失败边界：`chmod 777` 会让本机任何用户都能改上传文件；优先用 `chown` 和 `chmod 750/775` 控制范围。

### 端口冲突怎么查

```bash
ss -ltnp | grep ':8080' || true
docker ps --format 'table {{.Names}}\t{{.Ports}}'
docker run --rm -p 8080:80 nginx:stable
```

前两条只读，第三条如果 8080 已被占用，会报 `Bind for 0.0.0.0:8080 failed: port is already allocated`。

错误文本里的端口就是宿主机端口，不是容器端口。

先停掉旧容器或换一个宿主机端口；如果占用者不是 Docker 进程，`ss` 能看到 PID 和程序名。

不要为了抢端口直接杀未知进程，先确认它是不是另一个项目或系统服务。

### 容器端口没监听时的层次

```bash
docker exec demo-port ss -ltnp || docker exec demo-port netstat -ltnp || true
docker logs --tail 50 demo-port
docker inspect --format '{{json .NetworkSettings.Ports}}' demo-port
```

第一条看容器内部的监听端口，精简镜像可能没有 `ss`，所以准备 `netstat` 备选；第二条看应用日志；第三条看 Docker 记录的端口映射。

三层依次是应用有没有监听、Docker 有没有转发、宿主机防火墙有没有放行。

数据库和 Redis 的端口只在内部网络使用时，不需要也不应该发布到公网。

### 卷的生命周期再强调一次

```bash
docker volume ls
docker ps -a --filter volume=meeting-demo-data
docker volume inspect meeting-demo-data
```

`docker ps -a --filter volume=卷名` 可以找哪些容器引用了该卷，`inspect` 看挂载点。

删除卷前先确认数据库备份、上传文件和回滚需求；容器可以用 Compose 重建，数据卷删了没有回收站。

第 122 章会把备份、恢复演练和保留周期放到上线运行里。

## 再补挂载校验和匿名卷的识别

容器启动后，不要只看命令有没有报错，还要用 `docker inspect` 确认挂载真的落在预期位置。

尤其是路径拼写错误、卷名写错和只读标记，都会在运行一段时间后才以“文件丢了”或“写入失败”的形式暴露。

```bash
docker run -d --name demo-check -v meeting-demo-data:/data:ro nginx:stable
docker inspect --format '{{range .Mounts}}{{.Type}} {{.Name}} {{.Source}} -> {{.Destination}} rw={{.RW}}{{"\n"}}{{end}}' demo-check
docker exec demo-check sh -c 'touch /data/should-fail' || true
docker rm -f demo-check
```

`docker inspect` 的 `Mounts` 列表会显示类型、卷名、源路径、目标路径和是否可写。

绑定挂载的 `Source` 是宿主机绝对路径，命名卷的 `Source` 通常在 `/var/lib/docker/volumes/卷名/_data`。

`RW=false` 时容器内写入会报只读文件系统，执行 `touch` 的失败正好验证只读边界。

示例最后删除演示容器，不删除卷。

### 匿名卷和命名卷

```bash
docker run -d --name demo-anon -v /var/lib/meeting-demo redis:8
docker inspect --format '{{range .Mounts}}{{.Type}} {{.Name}} {{.Destination}}{{"\n"}}{{end}}' demo-anon
docker volume ls -f dangling=true
docker rm -f demo-anon
docker volume prune
```

`-v /容器路径` 没有写宿主机路径或卷名时，Docker 会创建一个长哈希命名的匿名卷。

`docker inspect` 能看到它的 Name 是一串 ID，而不是你起的名字。

匿名卷不容易识别，`docker rm -v` 会删除匿名卷，`docker volume prune` 也会清掉未被使用的匿名卷。

生产数据应使用明确命名的卷，便于备份、迁移和审计；执行 `volume prune` 前先看清单，确认没有数据库卷被停用容器引用。

## 本章小结

- `-p 宿主机端口:容器端口` 发布端口。
- `127.0.0.1:` 前缀限制只给本机访问。
- `docker port` 和 `docker ps` 查看实际映射。
- `EXPOSE` 只是镜像声明，不会自动发布端口。
- 容器可写层随容器删除而消失。
- 命名卷由 Docker 管理，适合数据库和共享数据。
- 绑定挂载直接映射宿主机目录，适合开发配置和上传目录。
- tmpfs 只放内存，重启即丢。
- `docker volume create/ls/inspect/rm/prune` 管理卷。
- 删除容器前先确认数据在卷或备份里。

## 参考链接

- [菜鸟教程：Docker 容器连接](https://www.runoob.com/docker/docker-container-connection.html)
- [菜鸟教程：Docker 安装 Nginx](https://www.runoob.com/docker/docker-install-nginx.html)
- [菜鸟教程：Docker 安装 Redis](https://www.runoob.com/docker/docker-install-redis.html)
- [菜鸟教程：docker volume 命令](https://www.runoob.com/docker/docker-volume-command.html)
- [菜鸟教程：docker port 命令](https://www.runoob.com/docker/docker-port-command.html)
- [Docker Docs：Port publishing and mapping](https://docs.docker.com/engine/network/port-publishing/)
- [Docker Docs：Volumes](https://docs.docker.com/engine/storage/volumes/)
- [Docker Docs：Bind mounts](https://docs.docker.com/engine/storage/bind-mounts/)
- [Docker Docs：tmpfs mounts](https://docs.docker.com/engine/storage/tmpfs/)
- [Docker Docs：docker volume](https://docs.docker.com/reference/cli/docker/volume/)
- [Docker Docs：docker port](https://docs.docker.com/reference/cli/docker/container/port/)

---

← [第 64 章 Docker 容器完整操作](64-Docker容器完整操作.md) · [返回教程目录](../README.md) · [第 66 章 Docker 网络与容器互联](66-Docker网络与容器互联.md) →
