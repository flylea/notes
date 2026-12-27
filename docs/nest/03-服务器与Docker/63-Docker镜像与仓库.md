# 第 63 章 Docker 镜像和仓库

运行容器前，Docker 要先有一份镜像。

镜像可以来自 Docker Hub，也可以来自公司私有仓库，或者由你自己的 Dockerfile 构建。

镜像里装了什么、标签指向哪个版本、磁盘上为什么多个镜像共享空间、离线机器怎么搬镜像，这些问题都归这一章管。

下面从本地镜像列表开始，依次看拉取、查看、打标签、推送、删除、离线保存和导入。

每个命令都要看清语法、参数、执行后的状态和失败边界。

会议室项目最终会用到 `postgres:17`、`redis:8`、`nginx:stable` 和自己的 NestJS 镜像，本书只用这些主线技术，不引入 MySQL、PHP、Tomcat 示例。

![镜像层、标签和 digest 的关系](../assets/19-image-layers.png)

*图 1：镜像由只读层组成，标签是人们常读的名字，digest 指向不可变内容。*

## 镜像、层、标签和 digest

镜像是一个只读模板，包含文件系统层、启动命令、环境变量、工作目录、暴露端口和元数据。

容器是镜像的一次运行实例，启动时会在镜像顶部加一层可写层。
多个镜像如果基于相同的底层，只保存一份共享层。

![Docker 官方文档中的镜像层示意](../assets/19-docker-image-layers-docker-docs.png)

*图 2：Docker 官方文档用层叠加说明镜像和容器的文件系统视图。*
*图内是历史版本示意，仅用于理解层结构。*
*来源：Docker Docs。*

![Docker 官方文档中的共享层示意](../assets/19-docker-sharing-layers-docker-docs.png)

*图 3：多个镜像共享基础层，拉取和存储时不需要重复保存相同内容。*
*来源：Docker Docs。*

镜像名字通常写成：

```text
[仓库地址/][命名空间/]名称[:标签][@digest]
```

| 部分 | 例子 | 作用 |
| --- | --- | --- |
| 仓库地址 | `docker.io`、`ghcr.io`、`registry.example.com` | 去哪个 Registry 找 |
| 命名空间 | `library`、`bitnami`、`team` | 谁发布的镜像 |
| 名称 | `nginx`、`redis`、`meeting-api` | 镜像名 |
| 标签 | `stable`、`8`、`24.04` | 人给的版本别名，可移动 |
| digest | `sha256:...` | 内容哈希，不可变 |

`nginx:stable` 和 `nginx:1.27` 可能在不同时间指向不同 digest。

生产环境要记录 digest，或用明确版本标签并定期更新，不能把 `latest` 当成可复现的版本号。

官方镜像页面有 Docker Official Image 标识，代表由 Docker 与上游维护者共同维护，但不代表任何项目都可以无条件信任。

![Docker 官方镜像标识示意](../assets/19-official-image-badge-docker-docs.png)

*图 4：Docker Hub 上官方镜像的标识。*
*来源：Docker Docs。*

## 列出本地镜像：`docker images`

### 命令格式和最小例子

```text
docker images [选项] [仓库名[:标签]]
docker image ls [选项]
```

```bash
docker images
docker image ls
docker images nginx
```

执行后表格常见列有 `REPOSITORY`、`TAG`、`IMAGE ID`、`CREATED`、`SIZE`。

`REPOSITORY:TAG` 是镜像的常用引用，`IMAGE ID` 是本地短 ID，`SIZE` 是该镜像逻辑大小，不一定等于新增占用的磁盘空间，因为共享层不会重复计算。

![菜鸟教程公开的 docker images 输出](../assets/19-docker-images-runoob.png)

*图 5：列出本地镜像。*
*菜鸟教程公开截图，旧版环境，仅用于看输出列和命令关系，不代表 Docker 29 当前结果。*

| 选项 | 作用 | 使用场景 |
| --- | --- | --- |
| `-a` / `--all` | 显示中间层镜像 | 排查构建缓存 |
| `--digests` | 显示 digest | 记录不可变版本 |
| `-q` | 只显示 IMAGE ID | 脚本批量处理 |
| `--no-trunc` | 不截断 ID 和 digest | 对照完整哈希 |
| `-f dangling=true` | 只看悬空镜像 | 清理前检查 |
| `--format` | 自定义输出格式 | 生成表格或脚本输入 |

```bash
docker images --digests
docker images --format 'table {{.Repository}}\t{{.Tag}}\t{{.ID}}\t{{.Size}}'
docker images -f dangling=true
```

如果列表为空，说明本地还没有镜像。

执行 `docker images nginx` 没输出，表示没有叫 nginx 的本地镜像，不代表仓库里没有。

失败时先检查 `DOCKER_HOST` 是否指向了另一台 daemon，以及当前用户是否连到了正确的 Docker 上下文。

## 搜索镜像：`docker search`

### 命令格式和最小例子

`docker search` 在 Docker Hub 里按关键词搜索镜像。

它能快速看有哪些仓库名，但不适合作为生产选型的唯一依据。

```text
docker search [选项] 关键词
```

```bash
docker search nginx
docker search --limit 10 redis
docker search --filter is-official=true nginx
```

![菜鸟教程公开的 docker search 输出](../assets/19-docker-search-runoob.jpg)

*图 6：搜索镜像。*
*菜鸟教程公开截图，旧版界面，仅用于认识输出列，不代表当前 Docker Hub 内容。*

| 选项 | 作用 | 说明 |
| --- | --- | --- |
| `--limit N` | 限制结果数量 | 默认返回有限条数 |
| `--filter is-official=true` | 只看官方镜像 | 快速筛选 |
| `--filter stars=N` | 按收藏数筛选 | 旧指标，参考价值有限 |
| `--no-trunc` | 不截断描述 | 输出更长 |

输出列包括名称、描述、`STARS`、`OFFICIAL` 和 `AUTOMATED`。

执行后要核对 `OFFICIAL` 是否 `[OK]`，并点进 Docker Hub 看维护者、最近更新、标签和文档。

失败边界：搜索下载量高不等于适合你的版本；陌生个人镜像可能包含挖矿程序、后门或过期依赖。

会议室项目只选官方或组织内部审查过的镜像。

## 拉取镜像：`docker pull`

### 命令格式和最小例子

`docker pull` 从 Registry 把镜像层下载到本地，不创建也不启动容器。

```text
docker pull [选项] 名称[:标签|@digest]
```

```bash
docker pull redis:8
docker pull nginx:stable
docker pull ubuntu:24.04
```

![菜鸟教程公开的拉取 Redis 镜像截图](../assets/19-docker-pull-redis-runoob.png)

*图 7：拉取 Redis 镜像。*
*菜鸟教程公开截图，旧版环境，仅用于看拉取过程和层状态，不代表 Redis 8 当前输出。*

执行时会逐层下载，常见状态有 `Pulling fs layer`、`Downloading`、`Verifying Checksum`、`Download complete`、`Extract complete`。

全部完成后终端显示 `Status: Downloaded newer image for ...` 或 `Image is up to date`。

`docker images` 或 `docker image ls` 应能看到对应仓库和标签。

![菜鸟教程公开的拉取 Nginx 镜像截图](../assets/19-docker-pull-nginx-runoob.png)

*图 8：拉取 Nginx 镜像。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

| 选项 | 作用 | 什么时候用 |
| --- | --- | --- |
| `--platform linux/amd64` | 指定平台架构 | 在 arm64 机器上拉 amd64 或反之 |
| `-q` / `--quiet` | 少输出 | 脚本里使用 |
| `--all-tags` | 拉取该仓库全部标签 | 很少用，容易占满磁盘 |

```bash
docker pull redis:8
docker pull nginx:stable
docker images
```

如果提示 `manifest unknown`，说明标签不存在或已变化，先到 Docker Hub 查可用标签。

提示 `no matching manifest for linux/arm64` 是架构不匹配，先确认 `uname -m` 和镜像支持的平台。

下载超时先检查网络和 Registry 访问，提示 `toomanyrequests` 是匿名拉取受限，登录自己的账号或使用可信镜像源，不要把账号密码写进脚本。

## 查看镜像详情：`docker image inspect`

### 命令格式和最小例子

`docker image inspect` 输出镜像的完整 JSON，用来确认入口命令、环境变量、架构、层等元数据。

```text
docker image inspect [选项] 镜像
docker inspect [选项] 镜像
```

```bash
docker image inspect nginx:stable
docker image inspect --format '{{.Architecture}}' nginx:stable
docker image inspect --format '{{json .Config.Cmd}}' nginx:stable
docker image inspect --format '{{json .Config.Env}}' redis:8
docker image inspect --format '{{len .RootFS.Layers}}' redis:8
```

| 选项或字段 | 作用 | 看什么 |
| --- | --- | --- |
| 无选项 | 输出全部 JSON | 完整元数据 |
| `--format` | 用 Go 模板取字段 | 脚本读取 |
| `.Architecture` | 镜像架构 | `amd64` / `arm64` |
| `.Config.Cmd` | 默认启动命令 | 镜像默认做什么 |
| `.Config.Env` | 内置环境变量 | 有没有默认值 |
| `.RootFS.Layers` | 只读层列表 | 层数量和 digest |
| `.RepoDigests` | 仓库 digest | 固定版本 |

执行 `inspect` 后如果报 `No such image`，先确认镜像名和标签拼写，以及是否已经 `pull`。

JSON 很长时不要整段复制，用 `--format` 取字段。

失败边界：镜像的 `Config.Env` 里可能有构建时写死的敏感配置，不要把 inspect 结果直接发到公开群；镜像层里的文件一旦被读取，删除标签并不能抹掉历史层里的内容。

## 看构建历史：`docker history`

### 命令格式和最小例子

`docker history` 按层显示镜像是怎么构建出来的，包括每层大小和创建命令。

```text
docker history [选项] 镜像
```

```bash
docker history redis:8
docker history --no-trunc nginx:stable
docker history --format 'table {{.ID}}\t{{.CreatedBy}}\t{{.Size}}' nginx:stable | head
```

| 选项 | 作用 |
| --- | --- |
| `--no-trunc` | 不截断完整命令和 ID |
| `-q` | 只显示 ID |
| `--format` | 自定义列 |
| `-H` | 显示人类可读大小 |

执行后重点看每层 `CREATED BY` 对应的 `RUN`、`COPY`、`ENV` 等指令。

层数多、单层很大时，可以在第 112 章学习多阶段构建和缓存优化。

失败边界：镜像可能使用 BuildKit 或历史构建方式，部分步骤不会以传统层形式显示；不要把 `history` 当成镜像安全的完整审计，真正的漏洞扫描要看镜像扫描工具和 SBOM。

## 给镜像起名字：`docker tag`

### 命令格式和最小例子

`docker tag` 为已有镜像增加一个新名字和标签。

它不复制文件，也不改变原镜像内容，只是新增一个指向同一个镜像 ID 的引用。

```text
docker tag 源镜像 目标镜像
```

```bash
docker tag redis:8 meeting-registry.example.com/meeting/redis:8
docker images | grep redis
docker image inspect --format '{{.Id}}' redis:8
docker image inspect --format '{{.Id}}' meeting-registry.example.com/meeting/redis:8
```

执行后两次 `inspect` 得到的镜像 ID 应一致，说明只是多了一个名字。

目标名里可以包含私有 Registry 地址、项目命名空间、名称和标签。

| 参数 | 作用 | 写法要求 |
| --- | --- | --- |
| `源镜像` | 本地已有镜像名或镜像 ID | 用 `名称:标签` 更清楚 |
| `目标镜像` | 新增的完整引用 | 可包含 `Registry/命名空间/名称:标签` |
| `:标签` | 给人读的版本别名 | 不写时默认 `latest`，发布时不要省略 |

`docker tag` 只在本机增加引用，不会把镜像上传，也不会修改镜像里的文件。

`docker images` 看到同一个 IMAGE ID 对应两行，属于正常现象；删除其中一个标签不会影响另一个标签。

失败边界：`docker tag` 不会自动检查目标仓库是否存在，也不会自动登录；标签写错会让后面的 `push` 推不上去。

不要把同一个标签同时当成两个版本使用，发布镜像要用可读且不可随意覆盖的版本号。

## 用 `docker commit` 从容器生成镜像

创建镜像有两种方式：从已经创建的容器更新镜像并提交（`docker commit`），以及用 Dockerfile 构建镜像（`docker build`）。

前者先改容器、后保存，适合临时实验；正式项目用 Dockerfile，把步骤写成文件，`docker build` 留给第 111、112 章。

### `docker commit`：把容器改动提交成新镜像

步骤是：从基础镜像启动一个容器，在容器里装软件、改配置，退出，再用 `docker commit` 把容器的可写层保存成一个新镜像。

```text
docker commit [选项] 容器 新镜像名[:标签]
```

```bash
docker run -it --name meeting-ubuntu ubuntu:24.04 /bin/bash
docker commit -m "add curl" -a "meeting" meeting-ubuntu meeting/ubuntu:curl
docker images meeting/ubuntu
docker run -it --rm meeting/ubuntu:curl curl --version
```

进到容器后可以先执行 `apt update && apt install -y curl`，再输入 `exit` 退出。

| 参数 | 作用 |
| --- | --- |
| `-m "说明"` | 提交的描述信息 |
| `-a "作者"` | 指定的镜像作者 |
| `-p` | 提交前暂停容器；默认会暂停，避免文件系统在保存瞬间变化 |
| `-c "指令"` | 给新镜像追加 `CMD`、`ENV`、`EXPOSE` 等 Dockerfile 指令 |
| `容器` | 要提交的容器 ID 或名字 |
| `新镜像名:标签` | 目标镜像的名字和标签 |

执行 `docker commit` 成功后返回一个新的镜像 ID；`docker images` 能看到新镜像，`docker run` 能从新镜像启动容器，里面已经带着刚才装好的软件。

提交时可以用容器 ID 或容器名指定要提交的容器；`-m` 和 `-a` 只是附加在镜像元数据里的说明和作者信息。

失败边界：commit 会把容器可写层里的所有内容（包括临时文件和缓存）一起打包，镜像会变大，别人也从镜像里看不出你做过哪些修改。

同样的结果应该用 Dockerfile 写清楚每一步，再用 `docker build` 构建；commit 只适合一次性实验。

## 登录、推送和私有仓库

### `docker login` 与 `docker logout`

`docker login` 把 Registry 的凭据保存到 Docker 凭据存储，之后 `push`、拉私有镜像时可以认证。

```text
docker login [选项] [Registry地址]
docker logout [Registry地址]
```

```bash
docker login
docker login registry.example.com
docker logout registry.example.com
```

| 选项 | 作用 | 安全提示 |
| --- | --- | --- |
| `-u 用户名` | 传用户名 | 可能留在 shell 历史 |
| `--password-stdin` | 从标准输入读密码或令牌 | 自动化较安全 |
| 无选项 | 交互输入 | 推荐日常使用 |

执行成功后显示 `Login Succeeded`。

凭据通常保存在 `~/.docker/config.json`，如果配置了 credential helper，实际密码由 helper 保存。

不要把带 `--password` 的命令写入脚本或教程。

失败时先检查 Registry 地址、用户名和令牌权限，公司代理环境还要检查证书信任。

### `docker push`

`docker push` 把本地镜像的层和 manifest 上传到 Registry。

推送前镜像名必须包含目标 Registry、命名空间和标签。

```text
docker push 镜像名[:标签]
```

```bash
docker tag redis:8 registry.example.com/meeting/redis:8
docker push registry.example.com/meeting/redis:8
```

执行时会逐层显示 `Preparing`、`Waiting`、`Pushing`、`Mounted` 等状态，已存在的层可能跳过上传。

完成后到 Registry 页面确认标签和 digest。
失败常见原因：未登录、没有写权限、仓库未创建、网络或证书问题。

| 选项 | 作用 | 什么时候用 |
| --- | --- | --- |
| 无选项 | 推送当前标签 | 日常发布 |
| `--all-tags` | 推送该仓库下的所有标签 | 少见，先确认不会把临时标签也推上去 |
| `--quiet` | 减少进度输出 | CI 日志 |
| `--platform` | 选择要推送的平台镜像 | 多架构构建产物需要明确平台 |

执行前先运行 `docker images 仓库名` 确认本地存在目标标签，`docker push` 不会替你把 `latest` 改写成正式版本号。

安全边界：不要把 `.env`、数据库密码、私钥或包含秘密的构建参数打进镜像；push 之前用 `docker history` 和镜像扫描检查。

```bash
docker logout registry.example.com
```

公共 Registry 和私有 Registry 的差别在于可见范围和访问控制：公共镜像谁都能拉；私有仓库需要登录并被授权。

会议室项目的生产镜像应放在受控私有仓库，只有构建流水线和目标服务器有拉取权限。

## 查看 Registry 上的标签

```bash
docker search --filter is-official=true nginx
```

![菜鸟教程公开的 Docker Hub 标签页面截图](../assets/19-docker-hub-tags-runoob.png)

*图 9：在 Docker Hub 页面查看镜像的 Tags 列表。*
*菜鸟教程公开截图，旧版界面，仅用于认识标签位置，不代表当前页面内容。*

标签是人对版本的简称，同一标签会在维护者发布新版本后移动。
需要完全可复现时，记录 digest：

```bash
docker image inspect --format '{{index .RepoDigests 0}}' nginx:stable
docker pull nginx@sha256:<digest>
```

执行 `inspect` 后把输出的 digest 记入部署文档，拉取时用 `@sha256:` 固定内容。

失败边界：digest 与平台有关，拉错架构会提示不匹配；digest 不能取代安全更新，固定旧 digest 后仍要安排漏洞修复和重新发布。

## 删除本地镜像：`docker rmi`

### 命令格式和最小例子

```text
docker rmi [选项] 镜像...
docker image rm [选项] 镜像...
```

```bash
docker rmi redis:8
docker images
docker rmi -f nginx:stable
```

![菜鸟教程公开的 docker rmi 演示截图](../assets/19-docker-rmi-runoob.png)

*图 10：删除本地镜像。*
*菜鸟教程公开截图，旧版环境，仅用于看命令和结果关系。*

| 选项 | 作用 | 风险 |
| --- | --- | --- |
| 无选项 | 删除指定标签或镜像 | 有容器引用时会被拒绝 |
| `-f` | 强制删除 | 可能让容器和镜像引用不一致 |
| `--prune` | 删除悬空镜像 | 清理前先用 `docker images -f dangling=true` 确认 |

执行时如果一个镜像有多个标签，删掉一个标签只移除该名字，镜像内容还在；最后一个标签和所有容器引用都没了才会真正释放。

常见提示 `image is being used by running container`，先停并删除容器，或者确认不需要该容器后再处理。

不要用 `docker rmi -f $(docker images -q)` 这种命令一把清空，可能删掉正在使用的数据库基础镜像。

## 离线搬运：`docker save` 与 `docker load`

### 导出镜像

`docker save` 把镜像的层和元数据保存成一个 tar 归档，用于断网机器或跨 Registry 转移。

```text
docker save [选项] -o 文件.tar 镜像[:标签]
```

```bash
docker save -o redis-8.tar redis:8
gzip redis-8.tar
ls -lh redis-8.tar.gz
```

`-o` 指定输出文件，执行后文件出现在当前目录。
压缩用系统 `gzip`，不是 Docker 子命令。

| 选项 | 作用 | 说明 |
| --- | --- | --- |
| `-o 文件` / `--output 文件` | 写入指定 tar 文件 | 不写时写到标准输出，脚本中容易把二进制混进终端 |
| `镜像名[:标签]` | 要保存的本地镜像 | 可以写多个镜像；保存的是镜像而非容器 |
| `--platform` | 指定平台 | 多架构镜像需要明确保存哪一份 |

执行 `ls -lh redis-8.tar` 能看到非空归档；只有归档字节数合理，才能复制到离线机器。

失败边界：`save` 保存的是镜像而不是运行中的容器状态；磁盘空间不够时 tar 不完整，先看 `ls -lh` 和 `df -h`。

不要用 `docker export` 导出容器来代替镜像备份，它丢失层、历史和环境元数据。

### 导入镜像

```text
docker load [选项] -i 文件.tar
```

```bash
docker load -i redis-8.tar
docker load -i redis-8.tar.gz
docker images | grep redis
```

`docker load` 读取 tar 或压缩 tar 包，把镜像和标签恢复进本地 daemon。

| 选项 | 作用 | 说明 |
| --- | --- | --- |
| `-i 文件` / `--input 文件` | 从文件读取归档 | 不写时从标准输入读取 |
| `-q` / `--quiet` | 减少加载进度 | 脚本和自动化场景 |

成功后 `docker images` 能看到对应仓库和标签。

若提示文件损坏，重新复制或校验 sha256；若提示空间不足，先清理不用的镜像和容器。

`load` 之后不需要重新 `pull`，但跨架构的镜像仍要确认目标主机支持。

## 容器导入导出与镜像保存的区别

`docker export` 和 `docker import` 操作的对象是容器的文件系统，不是完整镜像。

`export` 导出容器的可写层加文件系统快照，通常会丢失镜像历史、默认入口、环境变量和层信息；`import` 得到一个单层镜像，仍需要自己指定 `CMD` 和 `ENV`。

```bash
docker create --name redis-export redis:8
docker export redis-export -o redis-container.tar
docker import redis-container.tar redis-imported:demo
docker rm redis-export
```

这段示例只用于理解区别。

若只是迁移镜像，优先 `docker save` 和 `docker load`；若要备份数据库数据，用数据库自己的备份工具或卷备份，不要用 `export` 容器文件系统冒充数据备份。

会议室项目的 PostgreSQL 17 数据迁移必须在数据库层做备份恢复或卷快照，容器导出无法保证事务一致性。

## Registry 与镜像流转关系

![Registry、Engine、镜像与容器的推拉关系](../assets/1005-1-registry-push-pull.png)

*图 11：Registry、Docker Engine、本地镜像和容器之间的 build、push、pull、run 关系。*

```text
Dockerfile ──docker build──▶ 本地镜像 ──docker tag──▶ 仓库名:标签
                                      │
                                      ├──docker save──▶ tar 文件
                                      │
                                      └──docker push──▶ Registry
                                                             │
                         docker pull / docker load ◀─────────┘
                                      │
                                      ▼
                                   docker run ──▶ 容器
```

四个方向要分清：`build` 从 Dockerfile 生成镜像；`tag` 只改名字；`push` 上传到 Registry；`pull` 下载到本地；`run` 从镜像创建容器；`save`/`load` 在文件系统中搬镜像。

会议室项目发布 NestJS API 时，构建机 build、push，目标服务器 pull，再用 Compose 启动；离线环境则从构建机 save、拷文件、在目标主机 load。

## 完整示例：拉取、检查、重命名、离线搬运

下面在练习机上执行，不推送任何私有仓库：

```bash
docker pull nginx:stable
docker images nginx
docker image inspect --format '{{.Architecture}} {{len .RootFS.Layers}}' nginx:stable
docker history --no-trunc nginx:stable | head
docker tag nginx:stable meeting-demo/nginx:stable
docker image inspect --format '{{.Id}}' nginx:stable
docker image inspect --format '{{.Id}}' meeting-demo/nginx:stable
docker save -o nginx-stable.tar meeting-demo/nginx:stable
docker rmi meeting-demo/nginx:stable
docker load -i nginx-stable.tar
docker images meeting-demo/nginx
```

这段操作先拉镜像，核对架构和层数，打一个本地演示标签，再保存成 tar，删掉演示标签后用 `load` 恢复。

注意 `rmi` 只删演示标签，不会删除 `nginx:stable` 本体；最后用 `docker images` 确认恢复。

练习结束可以删除 tar 文件和演示标签，不要删除线上要用的镜像。

## 常见失败先查哪里

### `manifest unknown` / `pull access denied`

先核对镜像名、标签和命名空间，确认镜像是否公开。
私有镜像要 `docker login` 且有拉取权限。

不要为了绕过认证去关闭 TLS 校验或使用匿名镜像站。

### `no matching manifest for linux/arm64`

镜像没有 arm64 版本，或者本地 daemon 架构和镜像不一致。

用 `uname -m`、`docker image inspect --format '{{.Architecture}}' 镜像` 对照，必要时在目标架构机器上拉取或用 buildx 构建多架构镜像。

### `image is being used by running container`

先用 `docker ps -a --filter ancestor=镜像名` 找到引用容器，确认业务影响后再停止或删除。

不要直接 `rmi -f` 破坏引用关系。

### Registry 磁盘满或层悬空

用 `docker system df` 和 `docker images -f dangling=true` 看占用，清理前确认没有容器依赖。

第 67 章会讲安全 `prune` 的边界。

## 和会议室预订项目的关系

会议室项目使用三类镜像来源：官方 `postgres:17`、`redis:8`、`nginx:stable`，以及自己构建的 `meeting-api` 镜像。

官方镜像负责数据库、缓存和反向代理的基础层；自己的 Dockerfile 在第 111、112 章写，把 NestJS 构建产物和运行时复制进精简镜像。

第 114 章 Compose 会引用固定标签，第 117 章上线时服务器先拉取或加载这些镜像。

镜像标签和 digest 要写进发布记录，回滚时才能准确找到上一版。

## 再补镜像选型、标签和清理习惯

使用镜像的常见顺序是：先搜索、再拉取、再查看本地镜像、最后运行。

真正放到会议室项目里，还要多问几步：镜像是不是官方维护、标签是否明确、架构是否匹配、有没有把标签和 digest 记录下来、回滚时还能不能拉到同一份内容。

### 用标签表达版本意图

```bash
docker pull postgres:17
docker pull redis:8
docker pull nginx:stable
docker images --digests | grep -E 'postgres|redis|nginx'
```

`postgres:17` 固定主版本，`redis:8` 固定 Redis 主版本，`nginx:stable` 表示稳定通道。

它们仍然会接收安全更新，只是不会跨主版本漂移。
生产发布记录应写清完整镜像名、digest 和拉取时间，而不是只写“用了最新版”。

拉取后 `docker images --digests` 能看到每行的 digest；如果本地镜像没有 digest，说明可能是本地 build 出来的镜像，需要由构建流程记录镜像 ID。

### 用 digest 固定一次发布

```bash
docker image inspect --format '{{index .RepoDigests 0}}' redis:8
docker pull redis@sha256:<从上一行复制的digest>
docker image inspect --format '{{.RepoDigests}}' redis:8
```

第一行显示类似 `redis@sha256:...` 的完整引用，第二行按 digest 拉取。

把 digest 写进部署记录后，即使标签后来被更新，仍能准确说明当时发布的是哪份内容；升级时再明确改 digest 并验证。

失败边界：digest 不是跨架构通用，amd64 和 arm64 的 manifest digest 可能不同，部署记录要同时写架构。

### 清理悬空镜像前先确认

```bash
docker images -f dangling=true
docker image prune
docker system df
```

`dangling=true` 查询没有标签且不被容器使用的镜像，常见于反复构建同一标签后的旧层。

`docker image prune` 会列出候选并询问确认，执行后再用 `docker system df` 看释放量。

若生产上还保留旧镜像用于快速回滚，不要执行 `docker image prune -a`，它会删除所有未被容器使用的镜像。

卷和数据库数据不归 `image prune` 管，但不要因此误以为清理镜像能解决磁盘满。

### 私有仓库的边界

```bash
docker login registry.example.com
docker tag redis:8 registry.example.com/meeting/redis:8
docker push registry.example.com/meeting/redis:8
docker logout registry.example.com
```

这组命令展示“登录、打仓库标签、推送、退出”。

执行前必须确认 `registry.example.com/meeting/redis` 仓库存在且当前账号有写权限；push 完成后到 Registry 页面核对标签和 digest。

会议室项目的构建流水线负责构建和推送 `meeting-api`，服务器只负责拉取指定版本；服务器不直接执行 `docker build` 可以避免把源码、构建工具和私钥带到生产机。

## 本章小结

- 镜像是只读模板，由层、标签和 digest 组成。
- 多个镜像可以共享底层，不必重复保存相同内容。
- `docker images` 看本地镜像，`docker search` 查 Docker Hub，`docker pull` 拉取镜像。
- `docker image inspect` 看元数据，`docker history` 看构建层。
- `docker tag` 起新名字，`docker login` 和 `docker push` 推送私有仓库。
- `docker rmi` 删除本地引用，`docker save`/`docker load` 离线搬运完整镜像。
- `docker export`/`import` 是容器文件系统快照，不等于镜像备份。
- 记录 digest、只用可信来源、不要把密钥打进镜像。

## 参考链接

- [菜鸟教程：Docker 镜像使用](https://www.runoob.com/docker/docker-image-usage.html)
- [菜鸟教程：Docker 安装 Nginx](https://www.runoob.com/docker/docker-install-nginx.html)
- [菜鸟教程：Docker 安装 Redis](https://www.runoob.com/docker/docker-install-redis.html)
- [菜鸟教程：Docker 仓库管理](https://www.runoob.com/docker/docker-repository.html)
- [菜鸟教程：Docker 命令大全](https://www.runoob.com/docker/docker-command-manual.html)
- [菜鸟教程：docker images 命令](https://www.runoob.com/docker/docker-images-command.html)
- [菜鸟教程：docker search 命令](https://www.runoob.com/docker/docker-search-command.html)
- [菜鸟教程：docker pull 命令](https://www.runoob.com/docker/docker-pull-command.html)
- [菜鸟教程：docker inspect 命令](https://www.runoob.com/docker/docker-inspect-command.html)
- [菜鸟教程：docker history 命令](https://www.runoob.com/docker/docker-history-command.html)
- [菜鸟教程：docker tag 命令](https://www.runoob.com/docker/docker-tag-command.html)
- [菜鸟教程：docker commit 命令](https://www.runoob.com/docker/docker-commit-command.html)
- [菜鸟教程：docker login/logout 命令](https://www.runoob.com/docker/docker-login-command.html)
- [菜鸟教程：docker push 命令](https://www.runoob.com/docker/docker-push-command.html)
- [菜鸟教程：docker rmi 命令](https://www.runoob.com/docker/docker-rmi-command.html)
- [菜鸟教程：docker save 命令](https://www.runoob.com/docker/docker-save-command.html)
- [菜鸟教程：docker load 命令](https://www.runoob.com/docker/docker-load-command.html)
- [Docker Docs：What is an image](https://docs.docker.com/get-started/docker-concepts/the-basics/what-is-an-image/)
- [Docker Docs：Storage drivers and layers](https://docs.docker.com/engine/storage/drivers/)
- [Docker Docs：docker image pull](https://docs.docker.com/reference/cli/docker/image/pull/)
- [Docker Docs：docker image inspect](https://docs.docker.com/reference/cli/docker/image/inspect/)
- [Docker Docs：docker image save](https://docs.docker.com/reference/cli/docker/image/save/)
- [Docker Docs：Docker Hub repositories](https://docs.docker.com/docker-hub/repos/)

---

← [第 62 章 在 Ubuntu 24.04 安装 Docker Engine 29 和 Compose v2](62-安装DockerEngine29与Compose2.md) · [返回教程目录](../README.md) · [第 64 章 Docker 容器完整操作](64-Docker容器完整操作.md) →
