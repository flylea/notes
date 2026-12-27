# 第 64 章 Docker 容器完整操作

第 61 章只跑了 hello-world 和一个后台 Nginx，本章把容器常用操作完整走一遍：创建、启动、后台运行、查看列表、看日志、进入容器、复制文件、停止、重启、删除和检查状态。

每个命令都按“先一句话说做什么，再给命令，再解释参数，再看结果”的顺序展开，并结合 Docker Engine 29 的实际行为补充边界。

学习时准备一个练习机，所有容器名统一加 `demo-` 前缀。

每做完一步用 `docker ps -a` 对照状态，确认自己知道容器是“已创建”“运行中”“已暂停”“已退出”还是“已删除”。

这五种状态不同，对应命令也不同。

![容器生命周期与常用命令](../assets/20-container-state.png)

*图 1：镜像经 create、start 变成运行中容器，stop、restart、rm 改变状态或删除记录。*

![镜像到容器的生命周期操作](../assets/13-docker-lifecycle.png)

*图 2：从镜像到容器的常见生命周期操作总览。*

## 先分清 `docker create`、`docker start` 和 `docker run`

这三个命令经常被混用：

| 命令 | 做什么 | 是否启动进程 |
| --- | --- | --- |
| `docker pull 镜像` | 下载镜像到本地 | 否 |
| `docker create 镜像` | 按镜像和参数创建容器记录 | 否 |
| `docker start 容器` | 启动一个已创建的容器 | 是 |
| `docker run 镜像` | 等价于 create 加 start | 是 |
| `docker rm 容器` | 删除容器记录和可写层 | 必须是停止状态，或用 `-f` |

`docker run` 每次都会创建一个新容器，除非容器名冲突报错。
它不是“进入已有容器”。

要进入已有容器，用 `docker exec` 或 `docker attach`，后面会区分。

`docker create` 的语法和 `docker run` 相同，只是创建后不启动：

```text
docker create [选项] 镜像[:标签] [命令] [参数...]
```

| 选项 | 作用 | 常见值 |
| --- | --- | --- |
| `--name 名字` | 指定容器名 | 同一个 daemon 内必须唯一 |
| `-p 宿主机:容器` | 记录端口映射 | `8080:80` |
| `-v 卷或路径:容器路径` | 记录挂载 | 第 65 章展开 |
| `-e KEY=VALUE` | 写入环境变量 | 不要放明文密码 |
| `--network 网络` | 指定网络 | 第 66 章展开 |
| `--restart 策略` | 退出后的重启策略 | `no`、`on-failure`、`unless-stopped` |
| `-u 用户` | 指定运行用户 | 非 root 时使用 |
| `--entrypoint 命令` | 覆盖镜像入口点 | 调试镜像时使用 |

```bash
docker create --name demo-created ubuntu:24.04 echo created-ok
docker ps -a --filter name=demo-created
docker start -a demo-created
docker rm demo-created
```

第一条只创建，不运行，`STATUS` 显示 `Created`；第二条看到容器已存在；第三条 `-a` 附着输出，执行 `echo created-ok` 后退出，状态变成 `Exited (0)`；第四条删除。

你可以看到“创建”和“运行”确实是两步。

## `docker run` 的常用参数

### 基本语法

```text
docker run [选项] 镜像[:标签] [命令] [参数...]
```

```bash
docker run --rm ubuntu:24.04 echo "meeting container ready"
```

![菜鸟教程公开的 docker run echo 演示截图](../assets/17-docker-run-echo-runoob.png)

*图 3：运行一次性命令并退出。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

`ubuntu:24.04` 是镜像，`echo "meeting container ready"` 覆盖镜像默认命令。

命令结束后容器退出，带 `--rm` 会自动删除记录。

若去掉 `--rm`，可以用 `docker ps -a` 看到 `Exited (0)`，确认后再 `docker rm`。

### `-d`、`-it`、`--name`、`--rm`

| 参数 | 全称或作用 | 什么时候用 | 常见坑 |
| --- | --- | --- | --- |
| `-d` | detached，后台运行 | Web 服务、数据库 | 主进程退出后容器也会退出 |
| `-i` | 保持标准输入打开 | 交互命令 | 单独使用可能看不到提示符 |
| `-t` | 分配伪终端 | 交互 Bash | 脚本非交互场景不要用 |
| `-it` | 交互终端组合 | 临时进入 Bash | 退出会停掉主进程 |
| `--name 名字` | 给容器固定名字 | 日常管理和脚本引用 | 名字不能重复 |
| `--rm` | 退出后自动删除容器 | 一次性命令、临时练习 | 容器退出后日志也随之消失 |

```bash
docker run --rm --name demo-echo ubuntu:24.04 echo hello
docker run --rm -it ubuntu:24.04 bash
```

第一条运行结束自动删除。

第二条进入交互 Bash，提示符会变成类似 `root@容器ID:/#`，执行 `cat /etc/os-release` 看容器内部系统，执行 `exit` 退出，容器自动删除。

失败边界：不加 `-it` 直接运行 `bash` 可能因没有输入立即退出；把 `bash` 放在 `-d` 后没有常驻前台进程也会退出。

### `-p`、`-P`、`--network`、`--env`、`-v`

| 参数 | 作用 | 示例 |
| --- | --- | --- |
| `-p 宿主机端口:容器端口` | 端口映射 | `-p 8080:80` |
| `-p 127.0.0.1:8080:80` | 只绑定本机回环 | 本地调试数据库 |
| `-P` | 随机映射镜像 EXPOSE 的端口 | 快速测试 |
| `--env KEY=VALUE` | 传环境变量 | `-e NODE_ENV=production` |
| `--env-file 文件` | 从文件读环境变量 | 避免命令行泄露秘密 |
| `-v 卷或路径:容器路径` | 挂载卷或绑定目录 | 第 65 章详讲 |
| `--network 网络` | 指定容器网络 | 第 66 章详讲 |
| `--restart 策略` | 退出后的重启策略 | `no`、`on-failure`、`always` |
| `--user 用户` | 指定容器内运行用户 | 非 root 运行 |
| `-w 目录` | 指定工作目录 | 进入后默认位置 |
| `--entrypoint 命令` | 覆盖镜像入口点 | 调试镜像 |

```bash
docker run -d --name demo-web -p 8080:80 nginx:stable
docker run --rm -e DEMO_MODE=study ubuntu:24.04 env | grep DEMO_MODE
```

第一条在后台运行 Nginx 并把宿主机 8080 转发到容器 80；第二条只打印环境变量后退出。

参数写成 `--env KEY=VALUE` 或 `-e KEY=VALUE` 都可以。

不要把数据库密码直接写在命令行里，历史记录和 `docker inspect` 都能看到；用 `--env-file` 并限制文件权限。

### 前台和后台运行

```bash
docker run -it --name demo-foreground ubuntu:24.04 bash
docker run -d --name demo-background nginx:stable
docker ps
```

前台容器会占用当前终端，关闭终端或按 Ctrl+C 可能让主进程退出。
后台容器启动后立刻返回容器 ID，适合服务型进程。

`docker ps` 默认只列运行中的容器，`Created`、`Exited` 的容器看不到，要加 `-a`。

失败边界：后台容器启动后马上退出时，先看 `docker logs`，不要因为 `docker ps` 里没有就认为镜像坏了。

### 一次性命令、后台服务和交互容器的区别

```bash
docker run --rm ubuntu:24.04 uname -r
docker run -d --name demo-nginx nginx:stable
docker run --rm -it ubuntu:24.04 bash
```

- 一次性命令适合 `echo`、`ls`、健康检查、临时脚本，执行完就退出。
- 后台服务必须有长期运行的前台进程，例如 Nginx、Node、PostgreSQL。
- 交互容器适合临时排查，但生产服务不要靠手工进入容器维持运行。

## `docker ps`：查看容器列表

### 基本语法

```text
docker ps [选项]
docker container ls [选项]
```

```bash
docker ps
docker ps -a
docker ps -a --filter name=demo-
docker ps -a --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'
docker ps -q
```

| 选项 | 作用 | 看什么 |
| --- | --- | --- |
| `-a` / `--all` | 包含停止、已创建容器 | 查退出原因 |
| `-q` | 只输出 ID | 脚本输入 |
| `-n N` / `--last N` | 最近创建的 N 个 | 快速找刚才的容器 |
| `-f 条件` | 过滤 | `name=`、`status=`、`ancestor=` |
| `--format` | 自定义表格 | 生成清单 |
| `--no-trunc` | 不截断命令和端口 | 完整查看 |
| `-s` | 显示容器大小 | 看可写层占用 |

![菜鸟教程公开的 docker ps -a 输出](../assets/17-docker-ps-a-runoob.png)

*图 4：列出全部容器。*
*菜鸟教程公开截图，旧版环境，仅用于看列和状态，不代表 Docker 29 当前结果。*

执行后重点看 `STATUS`：`Up 5 minutes` 是运行中，`Exited (0)` 是正常退出，`Exited (1)` 是错误退出，`Created` 是只创建未启动，`Restarting` 是重启策略正在拉起。

`PORTS` 列显示端口映射，例如 `0.0.0.0:8080->80/tcp`。

`NAMES` 可以用固定名字，也可以用随机名字。

若 `docker ps` 为空但 `docker ps -a` 有记录，说明它们都停止了，不是被删除了。

![菜鸟教程公开的 docker ps 运行中容器截图](../assets/20-docker-ps-up-runoob.png)

*图 4 补充：运行中的容器状态为 Up。*
*菜鸟教程公开截图，旧版环境，仅用于看状态列，不代表 Docker 29 当前结果。*

### 过滤和格式化

```bash
docker ps -a --filter status=exited
docker ps --filter ancestor=nginx:stable
docker ps -a --filter name=demo -q
docker ps --format '{{.ID}} {{.Names}} {{.Status}}'
```

`--filter` 可以多次出现，多个条件通常按“同时满足”过滤。

`-q` 只返回 ID，适合配合 `docker logs`、`docker inspect`、`docker rm`，但要先确认列表不为空。

例如 `docker rm $(docker ps -a -q)` 会删除所有已停止容器，可能删掉你还要看的记录，不要在生产上随手使用。

## `docker logs`：查看主进程输出

### 基本语法

```text
docker logs [选项] 容器
```

```bash
docker logs demo-nginx
docker logs -f demo-nginx
docker logs --tail 50 demo-nginx
docker logs --since 10m demo-nginx
docker logs --timestamps demo-nginx
```

![菜鸟教程公开的按容器 ID 查看日志](../assets/20-docker-logs-id-runoob.png)

*图 5：用容器 ID 查看日志。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

![菜鸟教程公开的按容器名查看日志](../assets/20-docker-logs-name-runoob.png)

*图 6：用容器名查看日志。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

| 选项 | 作用 | 使用场景 |
| --- | --- | --- |
| 无选项 | 输出全部历史日志 | 日志短时使用 |
| `-f` | 跟随新日志 | 边请求边观察 |
| `--tail N` | 只看最后 N 行 | 避免刷屏 |
| `--since` / `--until` | 按时间过滤 | 定位某次发布后 |
| `-t` / `--timestamps` | 每行加时间戳 | 和外部事件对齐 |
| `--details` | 附加日志元数据 | 排查日志驱动 |

`docker logs` 只读取容器主进程写到 stdout/stderr 的内容。

若应用把日志写进容器内部文件而不是标准输出，`docker logs` 看不到，需要用 `docker exec` 进入读取或修改日志配置。

失败边界：带 `-f` 会阻塞终端，用 Ctrl+C 只退出日志跟随，不会停止容器；容器已删除后日志通常无法再查，重要日志要外送或挂载。

## 进入容器：`docker exec` 和 `docker attach`

### `docker exec`：在运行中的容器里开新进程

`docker exec` 在已经运行的容器里执行一条新命令，不会替换容器主进程。

它用于查文件、看环境变量、连数据库客户端、临时调试。

```text
docker exec [选项] 容器 命令 [参数...]
```

```bash
docker exec demo-nginx ls /usr/share/nginx/html
docker exec -it demo-nginx sh
docker exec -u root demo-nginx id
docker exec -w /etc/nginx demo-nginx pwd
docker exec demo-nginx env
```

![菜鸟教程公开的 docker exec 演示截图](../assets/20-docker-exec-runoob.png)

*图 7：进入运行中的容器执行命令。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

| 选项 | 作用 | 说明 |
| --- | --- | --- |
| `-it` | 交互终端 | 进入 shell 时常用 |
| `-d` | 后台执行 | 不等待命令输出 |
| `-u 用户` | 指定用户 | 例如 `-u root` 或 `-u node` |
| `-w 目录` | 指定工作目录 | 不用先 `cd` |
| `-e KEY=VALUE` | 追加环境变量 | 只对这条执行生效 |

执行 `docker exec -it demo-nginx sh` 后会在容器里看到新的 shell 提示符，输入 `exit` 只退出这个 shell，容器主进程仍在运行，`docker ps` 还能看到它。

失败边界：容器已停止时 `exec` 报 `container ... is not running`，先 `docker start`；精简镜像没有 bash 时用 `sh`；不要在容器里装大量调试工具，生产镜像应尽量小。

![菜鸟教程公开的 docker exec 运行 redis-cli 示例](../assets/20-docker-exec-redis-cli-runoob.png)

*图 8：在运行中的 Redis 容器里执行 `redis-cli`。*
*菜鸟教程公开截图，旧版环境，仅用于看命令关系。*

### `docker attach`：附着到主进程标准输入输出

`docker attach` 连接容器的 PID 1 主进程的标准输入输出，不是新开进程。

你在 attach 里按 Ctrl+C，可能直接把主进程停掉。

```text
docker attach [选项] 容器
```

| 选项 | 作用 | 说明 |
| --- | --- | --- |
| `--detach-keys 键序` | 自定义脱离组合键 | 默认是 `Ctrl+P`、`Ctrl+Q` |
| `--sig-proxy=true` / `--sig-proxy=false` | 是否把终端信号转发给容器主进程 | 默认转发，Ctrl+C 会影响主进程 |
| `--no-stdin` | 不连接标准输入 | 只观察输出 |

```bash
docker run -d --name demo-attach ubuntu:24.04 sleep 300
docker attach demo-attach
```

![菜鸟教程公开的 docker attach 演示截图](../assets/20-docker-attach-runoob.png)

*图 9：使用 attach 连接容器主进程。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

![菜鸟教程公开的 docker run -itd 输出](../assets/20-docker-run-itd-runoob.png)

*图 10：`-itd` 组合可让交互式容器在后台运行。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

连接后想退出而不停止容器，按顺序输入 `Ctrl+P` 再按 `Ctrl+Q`，看到 `read escape sequence` 并回到宿主机。

失败边界：新手更容易在 attach 里按 Ctrl+C 停掉容器；日常调试优先 `docker exec -it 容器 sh`，不要用 attach 改配置。

## `docker cp`：宿主机和容器之间复制文件

### 基本语法

```text
docker cp [选项] 源路径 目标路径
```

```bash
docker cp ./meeting.conf demo-nginx:/tmp/meeting.conf
docker cp demo-nginx:/etc/nginx/nginx.conf ./nginx.conf
docker cp demo-nginx:/usr/share/nginx/html ./html-backup
```

宿主机路径正常写，容器路径前缀是 `容器名:`。
命令不要求容器正在运行，已停止容器也能复制。

复制目录时源和目标语义和 `cp` 类似，目录内容位置会随末尾斜杠和目标目录变化，复制前先用 `docker exec ls` 看目标。

| 选项 | 作用 | 什么时候用 |
| --- | --- | --- |
| `-a` / `--archive` | 尽可能保留所有者、权限等属性 | 备份配置目录 |
| `-L` / `--follow-link` | 跟随源路径中的符号链接 | 源是链接时 |
| `-q` / `--quiet` | 不显示进度条 | 脚本中 |

执行成功后终端不会打印“复制完成”，要用 `ls`、`stat` 或 `docker exec ls` 验证目标文件确实存在且大小合理。

失败边界：容器内路径不存在会报错；复制进 `/etc` 等目录需要容器内权限；把文件复制到错误目录或复制正在写入的文件时，命令可能显示成功但内容不完整；不要用它复制正在运行的 PostgreSQL 数据目录，数据库文件必须用一致性备份。

## 停止、启动、重启和删除

### `docker stop`

`docker stop` 向容器 PID 1 发送 `SIGTERM`，等待超时后发送 `SIGKILL`。

默认等待 10 秒，可用 `-t` 指定秒数。

```text
docker stop [选项] 容器...
```

```bash
docker stop demo-nginx
docker stop -t 30 demo-nginx
docker ps -a --filter name=demo-nginx
```

![菜鸟教程公开的停止容器截图](../assets/20-docker-stop-container-runoob.png)

*图 11：停止运行中的容器。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

| 选项 | 作用 | 说明 |
| --- | --- | --- |
| `-t 秒数` | 等待退出时间 | 默认 10 秒 |
| 多个容器 | 一次停止多个 | 先确认列表 |

执行后终端输出容器名，`docker ps -a` 看到 `Exited (0)` 通常是正常。

若等了 30 秒仍停不下来，说明应用没有正确处理 `SIGTERM`，查日志和应用信号处理；不要长期依赖 `docker kill`。

### `docker start`

```bash
docker start demo-nginx
docker start -a demo-nginx
docker ps --filter name=demo-nginx
```

![菜鸟教程公开的 docker start 演示截图](../assets/20-docker-start-runoob.png)

*图 12：启动已停止的容器。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

`docker start` 复用原容器的端口、环境变量、卷和可写层。

`-a` 会附着输出并等待，适合看一次性容器；生产服务通常不加 `-a`。

运行后 `docker ps` 的 `STATUS` 从 `Exited` 变成 `Up`。

失败原因常见是端口被别的进程占用或配置已失效，先看 `docker logs`。

### `docker restart`

```bash
docker restart demo-nginx
docker restart -t 20 demo-nginx
docker ps --filter name=demo-nginx
```

![菜鸟教程公开的 docker restart 演示截图](../assets/20-docker-restart-runoob.png)

*图 13：重启容器。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

`restart` 等价于 stop 再 start，常用于改了挂载配置或想重载进程。

它不是重新构建镜像，代码更新若没有挂载或重建镜像不会自动生效。
`-t` 指定停止阶段等待秒数。

失败边界：频繁重启不能代替查日志，Nginx 配置写错时重启仍会失败。

### `docker rm`

```bash
docker rm demo-nginx
docker rm -f demo-nginx
docker rm -v demo-nginx
docker ps -a --filter name=demo-nginx
```

![菜鸟教程公开的 docker rm -f 演示截图](../assets/20-docker-rm-f-runoob.png)

*图 14：强制删除运行中的容器。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

| 选项 | 作用 | 风险 |
| --- | --- | --- |
| 无选项 | 删除已停止容器 | 运行中会拒绝 |
| `-f` | 强制停止并删除 | 可能中断事务 |
| `-v` | 同时删除匿名卷 | 不删除命名卷，先核对 |

`docker rm` 删除容器记录和可写层，不会自动删除绑定挂载的宿主机目录或命名卷。

失败常见于容器还在运行，先 `docker stop`；如果提示 `container ... is already in use` 或名字冲突，用 `docker ps -a` 找旧记录。

不要用 `docker rm -f $(docker ps -aq)` 清空全部容器，这会包括数据库和其他服务。

## 查看容器详情：`docker inspect`

### 基本语法

```text
docker inspect [选项] 容器
```

```bash
docker inspect demo-nginx
docker inspect --format '{{.State.Status}}' demo-nginx
docker inspect --format '{{.State.ExitCode}}' demo-nginx
docker inspect --format '{{json .NetworkSettings.Ports}}' demo-nginx
docker inspect --format '{{json .Mounts}}' demo-nginx
docker inspect --format '{{.Config.Image}}' demo-nginx
```

| 字段 | 作用 | 排查用途 |
| --- | --- | --- |
| `.State.Status` | created/running/exited 等 | 当前状态 |
| `.State.ExitCode` | 主进程退出码 | 0 正常，非 0 错误 |
| `.State.OOMKilled` | 是否被内存限制杀死 | 内存不足 |
| `.State.Error` | 启动错误文本 | 看为什么没起来 |
| `.Config.Image` | 使用的镜像 | 确认版本 |
| `.Config.Env` | 环境变量 | 注意可能含秘密 |
| `.Mounts` | 挂载清单 | 查卷和绑定 |
| `.NetworkSettings.Ports` | 端口映射 | 确认发布端口 |

`docker inspect` 输出 JSON，不修改状态。

取单个字段时用 Go 模板 `{{...}}`，字段不存在可能输出空。

失败边界：容器已删除后 inspect 找不到，重要配置要在删除前导出记录；`inspect` 会显示环境变量中的秘密，不要公开贴出。

## 一次性容器的导出和导入

`docker export` 把容器的文件系统导出成一个 tar 归档；`docker import` 再把这种文件系统快照导入成新镜像。

它们处理的不是完整镜像复制，也不会保留镜像的分层历史、默认入口、环境变量等元数据。

```text
docker export [选项] 容器
docker import [选项] tar文件|URL|- [镜像名[:标签]]
```

| 命令与选项 | 作用 | 说明 |
| --- | --- | --- |
| `export -o 文件` | 把导出内容写到 tar 文件 | 不写 `-o` 时写到标准输出 |
| `export 容器` | 指定容器名或 ID | 容器可以是停止状态，练习中先停止写入更稳妥 |
| `import -c "指令"` | 导入时追加 `CMD`、`ENV`、`EXPOSE` 等配置 | 导出快照丢失原镜像元数据，常用它补启动命令 |
| `import -m "说明"` | 给导入的镜像写注释 | 只记录说明，不保留原构建历史 |
| `import -` | 从标准输入读取 tar | 可配合管道，出错时较难定位 |

`export` 不会导出挂载卷里的数据；如果卷挂在某个目录上，导出的是卷下面的原目录内容。

也不要把正在写入的数据库容器直接导出当作备份，它不能保证数据库事务一致性。

```bash
docker create --name demo-export nginx:stable
docker export -o demo-nginx.tar demo-export
ls -lh demo-nginx.tar
tar -tf demo-nginx.tar | head
docker import -c 'CMD ["nginx", "-g", "daemon off;"]' demo-nginx.tar demo-nginx:imported
docker images demo-nginx
docker run --rm demo-nginx:imported ls /etc/nginx | head
docker rm demo-export
docker rmi demo-nginx:imported
```

![菜鸟教程公开的 docker export 演示截图](../assets/20-docker-export-runoob.png)

*图 15：导出容器文件系统。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

![菜鸟教程公开的 docker import 演示截图](../assets/20-docker-import-runoob.png)

*图 16：从 tar 导入为镜像。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

第一步只创建停止的容器，`export` 后 `ls -lh` 应看到非空 tar，`tar -tf` 能看到根文件系统条目。

`import` 成功后 `docker images demo-nginx` 出现 `demo-nginx:imported`，最后的 `docker run --rm ... ls /etc/nginx` 验证镜像内文件确实存在。

`export` 不保存镜像分层历史、默认环境变量、入口点等元数据；`import` 生成单层镜像，所以示例用 `-c` 显式补了启动命令。

迁移镜像优先 `docker save`/`docker load`；备份数据库必须用数据库工具。

示例最后删除 `demo-export` 和导入的演示镜像，删除前确认 tar 已经生成。

失败边界：容器已经运行时 `docker rm demo-export` 会拒绝，先 `docker stop`。

tar 文件为空时检查 `-o` 文件名和容器名；`docker import` 后直接运行若提示找不到命令，说明快照缺少 `CMD`，要用 `-c` 补充。

在会议室项目里，导出容器只适合交查文件系统或一次性实验，PostgreSQL 17 的数据备份要用 `pg_dump` 或停库后的卷备份，应用镜像发布要用第 63 章的 `save`/`load` 或 Registry。

## 完整示例：一个 Nginx 容器的完整生命周期

下面从创建到删除走一遍，所有操作围绕 `demo-life` 这一个容器。

```bash
docker pull nginx:stable
docker run -d --name demo-life -p 8081:80 nginx:stable
docker ps --filter name=demo-life
docker logs --tail 20 demo-life
docker inspect --format '{{.State.Status}}' demo-life
curl -I http://127.0.0.1:8081
docker exec demo-life ls /usr/share/nginx/html
docker cp demo-life:/etc/nginx/nginx.conf ./demo-life-nginx.conf
docker stop -t 20 demo-life
docker ps -a --filter name=demo-life
docker start demo-life
docker restart demo-life
docker ps --filter name=demo-life
docker stop demo-life
docker rm -v demo-life
docker ps -a --filter name=demo-life
```

每一步对应一个状态：pull 后本地有镜像；run 后容器 `Up`；curl 验证 8081 入口。

exec 和 cp 不改变容器状态；stop 变成 `Exited`；start 回到 `Up`；restart 重新启动。

最后 stop 再 rm，`ps -a` 查不到记录。

这里绑定的是宿主机 8081，避免和之前的 8080 演示冲突。

执行 `docker cp` 生成的文件在宿主机当前目录，练习结束可以删除。

如果容器已经存在，`docker run --name demo-life` 会报名称冲突，先执行 `docker stop demo-life` 和 `docker rm demo-life`，或者改用另一个名字。

端口 8081 被占用时，用 `ss -ltnp | grep :8081` 查占用者。

## 常见失败先查哪里

### 容器一直处于 Exited

先看退出码：

```bash
docker ps -a --filter name=容器名
docker logs --tail 100 容器名
docker inspect --format '{{.State.ExitCode}} {{.State.Error}}' 容器名
```

退出码 0 表示命令正常完成但容器本来是一次性任务；非 0 要看日志。

镜像默认命令不对、缺少环境变量、配置文件权限错误都会导致退出。

不要把 `-d` 当成万能后台开关，主进程没有持续运行的进程就会退出。

### 容器运行但访问不了

```bash
docker ps --filter name=容器名
ss -ltnp | grep :宿主机端口
curl -v http://127.0.0.1:宿主机端口
docker logs 容器名
```

先确认映射端口和容器端口写对，再看监听地址是 `127.0.0.1` 还是 `0.0.0.0`，最后看应用是否监听容器内端口。

容器内部 `127.0.0.1` 指容器自己，不是宿主机；从宿主机访问要靠 `-p` 转发。

### `exec` 报容器未运行

`exec` 只能进运行中的容器。

先 `docker ps -a` 看状态，必要时 `docker start`，仍然退出就查日志。

不要为了进一个已停止容器而改成 `docker run` 创建新的容器。

### 误用 `attach` 把服务停了

`attach` 连接主进程，Ctrl+C 可能结束它。

退出而不停止用 `Ctrl+P`、`Ctrl+Q`；重进容器优先 `docker exec -it 容器 sh`。

服务停了可以 `docker start` 恢复，若启动失败看日志。

### `docker rm` 报容器正在运行

先 `docker stop`，确认事务和日志已经收尾，再 `docker rm`。

用 `-f` 会直接发终止信号，可能丢数据；数据库容器尤其要先停服务或走正常关闭流程。

### 日志和容器一起消失

容器删除后其可写层默认丢失，日志若只在容器内部或被 `--rm` 清掉就无法追查。

把应用日志写到 stdout 并配置日志驱动，重要日志外送；数据用命名卷或数据库备份。

第 67 章和第 121 章会继续讨论日志、资源限制和可观测性。

## 和会议室预订项目的关系

会议室项目的每个服务都按同一套生命周期管理：NestJS API、PostgreSQL 17、Redis 8、Nginx 各自从镜像创建容器，通过端口只暴露必要的入口，通过卷保存数据库和上传文件，通过同一网络互相访问。

日常排错顺序是 `docker ps -a` 看状态，`docker logs` 看输出，`docker inspect` 看配置和退出码，`docker exec` 查容器内部文件，最后才停止和重启。

第 65 章会把 `-p`、`-v` 和卷的命令单独展开，第 66 章讲容器之间的网络和 DNS，第 67 章讲日志轮转、资源限制和清理。

现在你应该能对任意一个演示容器说清它处于哪个状态、由哪条命令改变、下一次该看什么证据。

## 再补几个排错常用的容器命令

`run`、`ps`、`logs`、`exec`、`stop`、`start`、`rm` 这些命令贯穿了本章。

实际排错时还会遇到“文件被谁改了”“容器已经退出多久”“进程为什么卡住”，下面这些命令只读或低风险，适合放在工具箱里。

### `docker diff`：看容器可写层改了什么

`docker diff` 比较容器当前文件系统与创建它的镜像，只显示可写层中的变化。

```text
docker diff 容器
```

```text
A 路径    新增（Added）
C 路径    内容或属性被修改（Changed）
D 路径    被删除（Deleted）
```

它不接受常用过滤参数，输出的是相对路径列表；要看挂载卷里的变化，应进入卷或在宿主机检查对应目录。

```bash
docker run -d --name demo-diff nginx:stable
docker exec demo-diff sh -c 'echo hello > /tmp/note.txt'
docker diff demo-diff
docker rm -f demo-diff
```

执行后能看到 `/tmp/note.txt` 被标记为 `A`。

如果先在容器里删除一个镜像自带文件，再执行 `docker diff`，对应路径会标为 `D`；修改已有文件会标为 `C`。

它不能用来备份数据，也不能检查卷内改动；排查“容器里哪里多了文件”时很有用。

失败边界：`docker diff` 对已删除容器返回找不到容器；它只比较文件系统，不说明是哪个进程改的，要结合 `docker logs`、`docker top` 和挂载清单。

在会议室项目里，它可以确认某个排查操作是否改动了容器可写层；生产容器不应依赖这些临时改动，修复要落到镜像构建和配置里。

### `docker rename`：给容器改名

`docker rename` 在不停止、不删除容器的前提下修改容器名，旧名字随即释放。

```text
docker rename 旧容器名或ID 新容器名
```

它没有常用选项，接受旧名字或 ID 和新名字两个位置参数；新名字必须在当前 daemon 中唯一。

```bash
docker run -d --name demo-old nginx:stable
docker rename demo-old demo-renamed
docker ps -a --filter name=demo-renamed
docker inspect --format '{{.Name}}' demo-renamed
docker stop demo-renamed
docker rm demo-renamed
```

执行后 `docker ps` 显示新名字 `demo-renamed`，旧名字查不到；容器 ID、端口、卷和进程状态都不变。

失败边界：新名字已被其他容器使用时命令报名称冲突；依赖旧容器名解析的服务可能继续找旧名字，改名后要检查网络别名和脚本。

会议室项目里的容器名应和 Compose 服务、日志和监控标签一致；不要靠事后 rename 修复服务发现，正式部署应在创建时就固定命名。

### `docker pause` 与 `docker unpause`：挂起和恢复进程

`docker pause` 用 cgroup freezer 挂起容器里的全部进程，`docker unpause` 让它们继续运行。

```text
docker pause 容器 [容器...]
docker unpause 容器 [容器...]
```

这两个命令没有常用必需选项；暂停不会停止容器，也不会释放端口和内存。

```bash
docker run -d --name demo-pause nginx:stable
docker pause demo-pause
docker ps --filter name=demo-pause
docker unpause demo-pause
docker ps --filter name=demo-pause
docker stop demo-pause
docker rm demo-pause
```

暂停后 `docker ps` 的 STATUS 显示 `Up ... (Paused)`，端口仍被占用但请求不会得到处理；unpause 后恢复 `Up`。

失败边界：暂停期间健康检查会超时，生产服务不要长时间 pause；内存和端口仍算占用，想释放资源应使用 `docker stop`。

会议室项目中，pause 只用于短暂冻结现场做检查，不能当成停服、发布或缩容手段。

### `docker wait`：等待容器退出并取退出码

`docker wait` 阻塞当前终端，直到指定容器停止，然后打印它的退出码；适合脚本等待一次性任务结束。

```text
docker wait 容器 [容器...]
```

传入多个容器时，每行对应一个容器的退出码；它只返回退出码，不输出日志。

```bash
docker run --name demo-wait -d ubuntu:24.04 sh -c 'sleep 2; exit 7'
docker wait demo-wait
docker inspect --format '{{.State.ExitCode}}' demo-wait
docker logs demo-wait
docker rm demo-wait
```

执行 `docker wait` 后会等待约 2 秒再打印 `7`，因为容器主进程以退出码 7 结束；`docker inspect` 应显示同一个退出码。

失败边界：对长期运行的服务执行 `docker wait` 会一直卡住，按 Ctrl+C 只退出等待命令，不会停止容器；容器名拼错应立即报错，检查名字即可。

会议室项目中，初始化脚本、离线计算或一次性检查任务可以用 `docker wait` 配合退出码判断结果；常驻的 API、数据库和 Redis 不使用它同步。

### `docker kill`：发送终止信号

`docker kill` 立即向容器主进程发送信号，默认是 `SIGKILL`，不会像 `docker stop` 那样先给 `SIGTERM` 并等待。

```text
docker kill [选项] 容器 [容器...]
```

| 选项 | 作用 | 默认值 |
| --- | --- | --- |
| `-s 信号` / `--signal 信号` | 指定发给主进程的信号 | `SIGKILL` |

```bash
docker run -d --name demo-kill nginx:stable
docker kill --signal TERM demo-kill
docker wait demo-kill
docker inspect --format '{{.State.ExitCode}}' demo-kill
docker rm demo-kill
```

`--signal TERM` 发送 `SIGTERM`，但不会等待可配置的宽限期；默认 `docker kill` 发送 `SIGKILL`，进程无法捕获或清理。

执行后容器停止并保留，`docker ps -a` 能看到退出码。

失败边界：数据库和其他有写入的容器用默认 SIGKILL 可能损坏数据或丢失未刷盘内容；日常停止优先 `docker stop`，只有进程不响应或明确要发送特定信号时才用 kill。

会议室项目中，kill 是故障处置的最后手段；收到信号后的优雅退出和资源收尾在后面的生产运行章节展开。

### `docker events`：观察 Docker 层面发生的事件

`docker events` 实时读取 daemon 事件流，显示镜像、容器、网络、卷的创建、启动、停止、删除和异常事件。

```text
docker events [选项]
```

| 选项 | 作用 | 常用写法 |
| --- | --- | --- |
| `--filter` / `-f` | 按对象类型、容器或事件过滤 | `--filter type=container`、`--filter event=die` |
| `--since` | 从某个时间或相对时间开始 | `--since 10m` |
| `--until` | 到某个时间结束 | `--until "$(date -u +%Y-%m-%dT%H:%M:%SZ)"` |
| `--format` | 用 Go 模板定制输出 | `'{{.Time}} {{.Type}} {{.Action}}'` |

```bash
docker run -d --name demo-events nginx:stable
docker stop demo-events
docker events --since 5m --until "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --filter container=demo-events
docker rm demo-events
```

执行 `docker events` 不带 `--until` 会持续阻塞；执行示例时间窗命令后，应看到该容器 `create`、`start`、`stop`、`die` 等事件记录。

它回答“Docker 层面什么时候创建、停止或杀掉容器”，不显示应用打印的内容；应用日志仍用 `docker logs` 查看。

失败边界：容器已经删除后，用名字过滤最近历史事件可能不可靠，排错前先保存容器 ID；事件流本身不长期保存历史，重要告警要接监控或日志系统。

会议室项目中，结合 `docker events`、`docker inspect` 和 `docker logs`，才能区分是发布重建、人为停止还是容器被内核杀死；第 67 章会进一步把三者组合起来看重启与 OOM。

## 本章小结

- `docker create` 只创建，`docker start` 启动，`docker run` 创建并启动。
- `-d` 后台运行，`-it` 交互运行，`--name` 命名，`--rm` 退出即删。
- `-p` 发布端口，`-e` 传环境变量，`-v` 挂载数据。
- `docker ps -a` 查看全部容器，`docker logs` 查看标准输出。
- `docker exec` 在运行容器中开新进程，`docker attach` 连接主进程。
- `docker cp` 在宿主机和容器之间复制文件。
- `docker stop` 先温和停止，必要时再强制停止。
- `docker start`、`restart` 复用容器，`docker rm` 删除记录和可写层。
- `docker inspect` 查看状态、退出码和挂载。
- `docker diff` 看可写层变化，`docker rename` 改名，`pause`/`unpause` 暂停和恢复。
- `docker wait` 等容器退出并取退出码，`docker kill` 发信号，`docker events` 看 daemon 事件。
- 删除前确认数据已经在卷或备份里。

## 参考链接

- [菜鸟教程：Docker 容器使用](https://www.runoob.com/docker/docker-container-usage.html)
- [菜鸟教程：Docker Hello World](https://www.runoob.com/docker/docker-hello-world.html)
- [菜鸟教程：Docker 命令大全](https://www.runoob.com/docker/docker-command-manual.html)
- [菜鸟教程：docker create 命令](https://www.runoob.com/docker/docker-create-command.html)
- [菜鸟教程：docker run 命令](https://www.runoob.com/docker/docker-run-command.html)
- [菜鸟教程：docker ps 命令](https://www.runoob.com/docker/docker-ps-command.html)
- [菜鸟教程：docker logs 命令](https://www.runoob.com/docker/docker-logs-command.html)
- [菜鸟教程：docker exec 命令](https://www.runoob.com/docker/docker-exec-command.html)
- [菜鸟教程：docker attach 命令](https://www.runoob.com/docker/docker-attach-command.html)
- [菜鸟教程：docker cp 命令](https://www.runoob.com/docker/docker-cp-command.html)
- [菜鸟教程：docker inspect 命令](https://www.runoob.com/docker/docker-inspect-command.html)
- [菜鸟教程：docker export 命令](https://www.runoob.com/docker/docker-export-command.html)
- [菜鸟教程：docker import 命令](https://www.runoob.com/docker/docker-import-command.html)
- [菜鸟教程：docker diff 命令](https://www.runoob.com/docker/docker-diff-command.html)
- [菜鸟教程：docker rename 命令](https://www.runoob.com/docker/docker-rename-command.html)
- [菜鸟教程：docker pause/unpause 命令](https://www.runoob.com/docker/docker-pause-unpause-command.html)
- [菜鸟教程：docker wait 命令](https://www.runoob.com/docker/docker-wait-command.html)
- [菜鸟教程：docker kill 命令](https://www.runoob.com/docker/docker-kill-command.html)
- [菜鸟教程：docker events 命令](https://www.runoob.com/docker/docker-events-command.html)
- [菜鸟教程：docker rm 命令](https://www.runoob.com/docker/docker-rm-command.html)
- [菜鸟教程：docker start/stop/restart 命令](https://www.runoob.com/docker/docker-start-stop-restart-command.html)
- [Docker Docs：docker run](https://docs.docker.com/reference/cli/docker/container/run/)
- [Docker Docs：docker ps](https://docs.docker.com/reference/cli/docker/container/ls/)
- [Docker Docs：docker logs](https://docs.docker.com/reference/cli/docker/container/logs/)
- [Docker Docs：docker exec](https://docs.docker.com/reference/cli/docker/container/exec/)
- [Docker Docs：docker attach](https://docs.docker.com/reference/cli/docker/container/attach/)
- [Docker Docs：docker cp](https://docs.docker.com/reference/cli/docker/container/cp/)
- [Docker Docs：docker inspect](https://docs.docker.com/reference/cli/docker/inspect/)

---

← [第 63 章 Docker 镜像和仓库](63-Docker镜像与仓库.md) · [返回教程目录](../README.md) · [第 65 章 Docker 端口、卷和持久化](65-Docker端口卷与持久化.md) →
