# 图片与素材来源

本文件记录 `docs/nest/assets/` 中图片的本地文件、所属章节、来源、原始地址和用途。
核对日期：2026-12-25。
当前主线为 **9 个部分 / 122 章**，正文共引用 **508 张不同的本地图片、590 处引用**；`assets/` 中另有 **20 个**未被当前正文引用的历史素材，列在文末。

## 记录规则

- 正文只使用本地相对路径引用图片：第 1、2 部分用 `../../assets/...`，第 3–9 部分用 `../assets/...`，不直接使用远程图片热链。
- 菜鸟教程用于主题清单、讲解节奏和公开图片来源；版本、命令和行为结论以 Docker、Ubuntu、PostgreSQL、Redis、Nginx、NestJS、Prisma 官方文档为准。
- 下载的公开图片保留原有水印、署名和版权信息，不裁剪、不改字、不去水印。
- “本教程自绘”是依据正文概念绘制的结构图、流程图或状态图，属于概念示意，不是服务器、Docker 或数据库的实际运行截图，也不冒充当前版本的运行结果。
- 表中的“章节”是当前 122 章主线的章节号；同一个文件在多个章节使用时全部列出。

## 一、菜鸟教程公开图片

以下 59 张图片与菜鸟教程公开页面有关：前 3 张是早期 SQL 教程截图或集合示意图，另有 55 张是 2026-12-25 第 3 部分 Linux 与 Docker 改写时读取页面 `img` 的 `src` 与懒加载 `data-src` 后下载、检查并本地化的公开图片；表中的 `23-sql-join-tables.jpg` 是早期本地副本，内容与菜鸟教程 SQL JOIN 页的公开图一致。
旧版终端截图只用于观察命令和结果关系，不代表 Docker 29 或 Ubuntu 24.04 当前输出；实际命令以官方文档为准。

| 本地文件 | 章节 | 来源页面 | 原始图片地址 | 用途与说明 |
| --- | --- | --- | --- | --- |
| `22-sql-groupby.jpg` | 75 | [SQL GROUP BY 语句](https://www.runoob.com/sql/sql-groupby.html) | `https://www.runoob.com/wp-content/uploads/2013/09/groupby1.jpg` | 展示按 `site_id` 分组后每组一行的结果形状；截图中的 MySQL 提示符和旧数据不是本教程的运行环境。 |
| `23-sql-joins.png` | 76 | [SQL 连接 (JOIN)](https://www.runoob.com/sql/sql-join.html) | `https://www.runoob.com/wp-content/uploads/2019/01/sql-join.png` | 用维恩图说明 INNER、LEFT、RIGHT、FULL 和反连接的集合范围。图中原有的版权署名“© C.L. Moffatt, 2008”原样保留，未裁切或删除。 |
| `24-sql-union.jpg` | 77 | [SQL UNION 操作符](https://www.runoob.com/sql/sql-union.html) | `https://www.runoob.com/wp-content/uploads/2013/09/union1.jpg` | 展示 UNION 去重后只保留一个列集合的结果形状；截图中的 MySQL 提示符不是本教程的运行环境。 |
| `23-sql-join-tables.jpg` | 69、72、76 | [SQL 连接 (JOIN)](https://www.runoob.com/sql/sql-join.html) | `https://www.runoob.com/wp-content/uploads/2013/09/join1.jpg` | 与菜鸟教程 SQL JOIN 示例表关系图内容一致的早期本地副本，现用于会议室 SQL 章节的 JOIN 示意。 |
| `11-linux-distro-logos-runoob.jpg` | 55 | [Linux 简介](https://www.runoob.com/linux/linux-intro.html) | `https://www.runoob.com/wp-content/uploads/2014/06/wKioL1bvVPWAu7hqAAEyirVUn3c446.jpg-wh_651x-s_3197843091.jpg` | 常见 Linux 发行版标识。 |
| `11-linux-distro-tree-runoob.jpg` | 55 | [Linux 简介](https://www.runoob.com/linux/linux-intro.html) | `https://www.runoob.com/wp-content/uploads/2014/06/1511849829609658.jpg` | Linux 发行版与发行家族关系图。 |
| `12-linux-dir-purpose-runoob.png` | 56 | [Linux 系统目录结构](https://www.runoob.com/linux/linux-system-contents.html) | `https://www.runoob.com/wp-content/uploads/2014/06/3c0080b6-df63-44b3-b188-e224455a32.png` | Linux 根目录用途示意。 |
| `12-ls-root-runoob.png` | 56 | [Linux 系统目录结构](https://www.runoob.com/linux/linux-system-contents.html) | `https://www.runoob.com/wp-content/uploads/2014/06/db547f9c-b24f-428c-9082-104db9230a1a.png` | `ls /` 输出截图。 |
| `14-chown-chmod-cartoon-runoob.png` | 58 | [Linux 文件基本属性](https://www.runoob.com/linux/linux-file-attr-permission.html) | `https://www.runoob.com/wp-content/uploads/2014/06/1_151733904241.png` | `chmod` 与 `chown` 漫画示意。 |
| `14-ls-l-annotated-runoob.jpg` | 58 | [Linux 文件基本属性](https://www.runoob.com/linux/linux-file-attr-permission.html) | `https://www.runoob.com/wp-content/uploads/2014/06/file-llls22.jpg` | `ls -l` 字段位置示意。 |
| `14-rwx-digits-runoob.png` | 58 | [Linux 文件基本属性](https://www.runoob.com/linux/linux-file-attr-permission.html) | `https://www.runoob.com/wp-content/uploads/2014/06/363003_1227493859FdXT.png` | `rwx` 数字对照图。 |
| `15-apt-autoremove-runoob.png` | 59 | [Linux apt 命令](https://www.runoob.com/linux/linux-comm-apt.html) | `https://www.runoob.com/wp-content/uploads/2020/09/apt-commands-examples-10.png` | `apt autoremove` 演示截图。 |
| `15-apt-install-runoob.png` | 59 | [Linux apt 命令](https://www.runoob.com/linux/linux-comm-apt.html) | `https://www.runoob.com/wp-content/uploads/2020/09/apt-commands-examples-3.png` | `apt install` 演示截图。 |
| `15-apt-list-upgradable-runoob.png` | 59 | [Linux apt 命令](https://www.runoob.com/linux/linux-comm-apt.html) | `https://www.runoob.com/wp-content/uploads/2020/09/apt-commands-examples-9.png` | `apt list --upgradable` 演示截图。 |
| `15-apt-no-upgrade-runoob.png` | 59 | [Linux apt 命令](https://www.runoob.com/linux/linux-comm-apt.html) | `https://www.runoob.com/wp-content/uploads/2020/09/apt-commands-examples-4.png` | `--no-upgrade` 演示截图。 |
| `15-apt-only-upgrade-runoob.png` | 59 | [Linux apt 命令](https://www.runoob.com/linux/linux-comm-apt.html) | `https://www.runoob.com/wp-content/uploads/2020/09/apt-commands-examples-5.png` | `--only-upgrade` 演示截图。 |
| `15-apt-remove-runoob.png` | 59 | [Linux apt 命令](https://www.runoob.com/linux/linux-comm-apt.html) | `https://www.runoob.com/wp-content/uploads/2020/09/apt-commands-examples-6-e1499720021872.png` | `apt remove` 演示截图。 |
| `15-apt-search-runoob.png` | 59 | [Linux apt 命令](https://www.runoob.com/linux/linux-comm-apt.html) | `https://www.runoob.com/wp-content/uploads/2020/09/apt-commands-examples-8.png` | `apt search` 演示截图。 |
| `15-apt-show-runoob.png` | 59 | [Linux apt 命令](https://www.runoob.com/linux/linux-comm-apt.html) | `https://www.runoob.com/wp-content/uploads/2020/09/apt-commands-examples-7.png` | `apt show` 演示截图。 |
| `15-apt-update-runoob.png` | 59 | [Linux apt 命令](https://www.runoob.com/linux/linux-comm-apt.html) | `https://www.runoob.com/wp-content/uploads/2020/09/apt-commands-examples.png` | `apt update` 演示截图。 |
| `15-apt-upgrade-runoob.png` | 59 | [Linux apt 命令](https://www.runoob.com/linux/linux-comm-apt.html) | `https://www.runoob.com/wp-content/uploads/2020/09/apt-commands-examples-1.png` | `apt upgrade` 演示截图。 |
| `17-docker-exit-runoob.png` | 61 | [Docker 容器使用](https://www.runoob.com/docker/docker-container-usage.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker-container-exit.png` | 容器内 `exit` 退出演示。 |
| `17-docker-file-image-container-runoob.png` | 61 | [Docker 容器使用](https://www.runoob.com/docker/docker-container-usage.html) | `https://www.runoob.com/wp-content/uploads/2016/05/0_Uw0RmvCbgHBkZfi1.png` | 镜像、容器和文件视图示意。 |
| `17-docker-run-it-runoob.png` | 61 | [Docker 容器使用](https://www.runoob.com/docker/docker-container-usage.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker-container-run.png` | `docker run -it` 演示截图。 |
| `17-docker-stop-runoob.png` | 61 | [Docker Hello World](https://www.runoob.com/docker/docker-hello-world.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker25.png` | `docker stop` 演示截图。 |
| `19-docker-hub-tags-runoob.png` | 63 | [Docker 安装 Redis](https://www.runoob.com/docker/docker-install-redis.html) | `https://www.runoob.com/wp-content/uploads/2016/06/docker-redis2.png` | Docker Hub 标签页面截图。 |
| `19-docker-images-runoob.png` | 63 | [Docker 安装 Nginx](https://www.runoob.com/docker/docker-install-nginx.html) | `https://www.runoob.com/wp-content/uploads/2016/06/docker-nginx4.png` | `docker images` 输出。 |
| `19-docker-pull-nginx-runoob.png` | 63 | [Docker 安装 Nginx](https://www.runoob.com/docker/docker-install-nginx.html) | `https://www.runoob.com/wp-content/uploads/2016/06/docker-nginx3.png` | 拉取 Nginx 镜像截图。 |
| `19-docker-pull-redis-runoob.png` | 63 | [Docker 安装 Redis](https://www.runoob.com/docker/docker-install-redis.html) | `https://www.runoob.com/wp-content/uploads/2016/06/docker-redis3.png` | 拉取 Redis 镜像截图。 |
| `19-docker-rmi-runoob.png` | 63 | [Docker 镜像使用](https://www.runoob.com/docker/docker-image-usage.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker-rmi-image.png` | `docker rmi` 演示截图。 |
| `19-docker-search-runoob.jpg` | 63 | [Docker 镜像使用](https://www.runoob.com/docker/docker-image-usage.html) | `https://www.runoob.com/wp-content/uploads/2016/05/423F2A2C-287A-4B03-855E-6A78E125B346.jpg` | `docker search` 输出。 |
| `17-docker-ps-a-runoob.png` | 64 | [Docker 容器使用](https://www.runoob.com/docker/docker-container-usage.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker-container-psa.png` | `docker ps -a` 输出。 |
| `17-docker-run-echo-runoob.png` | 64 | [Docker Hello World](https://www.runoob.com/docker/docker-hello-world.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker19.png` | `docker run echo` 演示截图。 |
| `20-docker-attach-runoob.png` | 64 | [Docker 容器使用](https://www.runoob.com/docker/docker-container-usage.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker-attach.png` | `docker attach` 演示截图。 |
| `20-docker-exec-redis-cli-runoob.png` | 64 | [Docker 安装 Redis](https://www.runoob.com/docker/docker-install-redis.html) | `https://www.runoob.com/wp-content/uploads/2016/06/docker-redis7.png` | `docker exec` 运行 `redis-cli` 示例。 |
| `20-docker-exec-runoob.png` | 64 | [Docker 容器使用](https://www.runoob.com/docker/docker-container-usage.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker-exec.png` | `docker exec` 演示截图。 |
| `20-docker-export-runoob.png` | 64 | [Docker 容器使用](https://www.runoob.com/docker/docker-container-usage.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker-export.png` | `docker export` 演示截图。 |
| `20-docker-import-runoob.png` | 64 | [Docker 容器使用](https://www.runoob.com/docker/docker-container-usage.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker-import.png` | `docker import` 演示截图。 |
| `20-docker-logs-id-runoob.png` | 64 | [Docker Hello World](https://www.runoob.com/docker/docker-hello-world.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker23.png` | 按容器 ID 查看日志。 |
| `20-docker-logs-name-runoob.png` | 64 | [Docker Hello World](https://www.runoob.com/docker/docker-hello-world.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker24.png` | 按容器名查看日志。 |
| `20-docker-ps-up-runoob.png` | 64 | [Docker 容器使用](https://www.runoob.com/docker/docker-container-usage.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker-run-d2.png` | `docker ps` 运行中容器截图。 |
| `20-docker-restart-runoob.png` | 64 | [Docker 容器使用](https://www.runoob.com/docker/docker-container-usage.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker-stop-2.png` | `docker restart` 演示截图。 |
| `20-docker-rm-f-runoob.png` | 64 | [Docker 容器使用](https://www.runoob.com/docker/docker-container-usage.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker-container-rmi.png` | `docker rm -f` 演示截图。 |
| `20-docker-run-itd-runoob.png` | 64 | [Docker 容器使用](https://www.runoob.com/docker/docker-container-usage.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker-run-d.png` | `docker run -itd` 输出。 |
| `20-docker-start-runoob.png` | 64 | [Docker 容器使用](https://www.runoob.com/docker/docker-container-usage.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker-container-start.png` | `docker start` 演示截图。 |
| `20-docker-stop-container-runoob.png` | 64 | [Docker 容器使用](https://www.runoob.com/docker/docker-container-usage.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker-stop-1.png` | 停止容器截图。 |
| `21-docker-nginx-browser-runoob.png` | 65 | [Docker 安装 Nginx](https://www.runoob.com/docker/docker-install-nginx.html) | `https://www.runoob.com/wp-content/uploads/2016/06/docker-nginx6.png` | 浏览器访问 Nginx 页面。 |
| `21-docker-ps-ports-runoob.png` | 65 | [Docker 安装 Redis](https://www.runoob.com/docker/docker-install-redis.html) | `https://www.runoob.com/wp-content/uploads/2016/06/docker-redis6.png` | `docker ps` 端口列。 |
| `21-docker-run-nginx-port-runoob.png` | 65 | [Docker 安装 Nginx](https://www.runoob.com/docker/docker-install-nginx.html) | `https://www.runoob.com/wp-content/uploads/2016/06/docker-nginx5.png` | Nginx 端口映射演示。 |
| `21-docker-run-publish-random-runoob.png` | 65 | [Docker 容器使用](https://www.runoob.com/docker/docker-container-usage.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker29.png` | 随机端口发布示例。 |
| `21-docker-run-redis-port-runoob.png` | 65 | [Docker 安装 Redis](https://www.runoob.com/docker/docker-install-redis.html) | `https://www.runoob.com/wp-content/uploads/2016/06/docker-redis5.png` | Redis 端口映射示例。 |
| `21-docker-webapp-browser-runoob.png` | 65 | [Docker 容器使用](https://www.runoob.com/docker/docker-container-usage.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker31.png` | Web 应用浏览器访问演示。 |
| `22-docker-custom-dns-runoob.png` | 66 | [Docker 容器连接](https://www.runoob.com/docker/docker-container-connection.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker-net6.png` | 自定义 DNS 演示。 |
| `22-docker-network-create-runoob.png` | 66 | [Docker 容器连接](https://www.runoob.com/docker/docker-container-connection.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker-net.png` | `docker network create` 输出。 |
| `22-docker-ping-test1-runoob.png` | 66 | [Docker 容器连接](https://www.runoob.com/docker/docker-container-connection.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker-net4.png` | test1 ping test2 演示。 |
| `22-docker-ping-test2-runoob.png` | 66 | [Docker 容器连接](https://www.runoob.com/docker/docker-container-connection.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker-net3.png` | test2 ping test1 演示。 |
| `22-docker-ps-names-runoob.png` | 66 | [Docker 容器连接](https://www.runoob.com/docker/docker-container-connection.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker-net2.png` | 两个自定义网络容器演示。 |
| `22-docker-resolv-conf-runoob.png` | 66 | [Docker 容器连接](https://www.runoob.com/docker/docker-container-connection.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker-net5.png` | 容器 `resolv.conf` 截图。 |
| `23-docker-stats-help-runoob.png` | 67 | [Docker 容器使用](https://www.runoob.com/docker/docker-container-usage.html) | `https://www.runoob.com/wp-content/uploads/2016/05/docker28.png` | `docker stats --help` 截图。 |

## 二、Docker 官方公开资料图片

以下 5 张图片于 2026-12-25 从 Docker 官方文档公开页面获取。
原文件为 WebP 或 PNG，统一转为本地 PNG 保存，未裁剪、未删除水印或署名；图片仅用于解释概念或结构，不作为当前版本运行截图。

| 本地文件 | 章节 | 来源页面 | 原始图片地址 | 用途与说明 |
| --- | --- | --- | --- | --- |
| `17-compose-application-docker-docs.png` | 61 | [Docker Compose overview](https://docs.docker.com/compose/) | `https://docs.docker.com/compose/images/compose-application.webp` | Compose 应用由多容器服务、网络和卷组成。 |
| `19-docker-image-layers-docker-docs.png` | 63 | [Storage drivers](https://docs.docker.com/engine/storage/drivers/) | `https://docs.docker.com/engine/storage/drivers/images/container-layers.webp` | 镜像层与容器层示意；图内 `ubuntu:15.04` 是历史示例，仅说明层结构。 |
| `19-docker-sharing-layers-docker-docs.png` | 63 | [Storage drivers](https://docs.docker.com/engine/storage/drivers/) | `https://docs.docker.com/engine/storage/drivers/images/sharing-layers.webp` | 多个镜像共享基础层。 |
| `19-official-image-badge-docker-docs.png` | 63 | [Trusted content](https://docs.docker.com/docker-hub/image-library/trusted-content/) | `https://raw.githubusercontent.com/docker/docs/main/content/manuals/docker-hub/images/official-image-badge-iso.png` | Docker Hub 官方镜像标识示意。 |
| `21-shared-storage-docker-docs.png` | 65 | [Volumes](https://docs.docker.com/engine/storage/volumes/) | `https://docs.docker.com/engine/storage/images/volumes-shared-storage.webp` | 多容器共享持久存储示意。 |

## 三、原教程仓库既有图片

以下图片在当前改写前就已存在于原教程仓库的 `docs/nest/assets/`，包括第 1、2 部分沿用并重新引用的早期本地矢量示意图。
仓库没有记录可核实的外部原始 URL，因此按本地既有素材保留，不虚构外部来源。

| 本地文件 | 章节 | 来源 | 原始地址 | 用途与说明 |
| --- | --- | --- | --- | --- |
| `0104-1-status-codes.svg` | 12 | 原教程仓库既有本地矢量示意图 | 无外部地址记录 | 返回值序列化、默认状态码与 204 响应。 |
| `0201-1-provider-map.svg` | 入门篇 10、深入篇 07、09、12 | 原教程仓库既有本地矢量示意图 | 无外部地址记录 | Provider 在模块中的登记与注入关系。 |
| `0312-1-validation-pipeline.svg` | 32、33 | 原教程仓库既有本地矢量示意图 | 无外部地址记录 | NestJS 校验管道把请求数据交给 Zod Schema。 |
| `1005-1-registry-push-pull.png` | 63 | 原教程仓库既有本地矢量示意图 | 无外部地址记录 | 展示 Registry、Docker Engine、镜像、容器以及 push/pull/build/run 的关系；随原仓库迁入，本次未改动。 |
| `0101-1-nest-layers.svg` | 2、11 | 原教程仓库既有本地示意图 | 无外部地址记录 | NestJS 启动时从根模块、依赖容器到 HTTP 适配器与业务对象的层次关系。 |
| `0106-1-module-scope.svg` | 9 | 原教程仓库既有本地示意图 | 无外部地址记录 | 模块通过 exports 暴露窄接口，内部 Provider 保持不可见。 |
| `0201-2-provider-recipes.svg` | 进阶篇 01-02 | 原教程仓库既有本地示意图 | 无外部地址记录 | 四种 Provider 配方分别控制实例化、复用和注入 token。 |
| `0202-1-lifecycle-timeline.svg` | 进阶篇 01-06 | 原教程仓库既有本地示意图 | 无外部地址记录 | 应用生命周期钩子的先后顺序与模块初始化方向。 |
| `0204-1-reexport.svg` | 进阶篇 01-01 | 原教程仓库既有本地示意图 | 无外部地址记录 | 模块再导出导入模块时，对外公开的是原模块的导出集合。 |
| `0301-1-adapter-layers.svg` | 43 | 原教程仓库既有本地示意图 | 无外部地址记录 | Nest 的请求管线通过 HttpAdapter 落到具体的 node:http 服务器。 |
| `0302-1-decorator-readers.svg` | 22 | 原教程仓库既有本地示意图 | 无外部地址记录 | 装饰器写入元数据，Nest 在启动或处理请求时读取。 |
| `0303-1-aop-pipeline.svg` | 23 | 原教程仓库既有本地示意图 | 无外部地址记录 | Nest 请求处理管线上的 AOP 扩展点与执行顺序。 |
| `0304-1-middleware-position.svg` | 24 | 原教程仓库既有本地示意图 | 无外部地址记录 | Middleware 在请求处理管线中的位置。 |
| `0305-1-context-normalize.svg` | 25 | 原教程仓库既有本地示意图 | 无外部地址记录 | ArgumentsHost 与 ExecutionContext 如何把不同传输层上下文归一化。 |
| `0306-1-reflector-priority.svg` | 26 | 原教程仓库既有本地示意图 | 无外部地址记录 | Reflector 读取方法级与类级元数据时的覆盖与合并语义。 |
| `0307-1-guard-position.svg` | 27 | 原教程仓库既有本地示意图 | 无外部地址记录 | Guard 在请求处理管线中的位置。 |
| `0307-2-guard-scope.svg` | 27 | 原教程仓库既有本地示意图 | 无外部地址记录 | Guard 的作用域：控制器级、方法级与全局。 |
| `0308-1-decorator-timeline.svg` | 28 | 原教程仓库既有本地示意图 | 无外部地址记录 | 自定义参数装饰器的 callback 在请求处理时间线上的执行时机。 |
| `0309-1-interceptor-onion.svg` | 29、35 | 原教程仓库既有本地示意图 | 无外部地址记录 | 拦截器在 handler 进入前与返回后的洋葱模型。 |
| `0310-1-response-envelope.svg` | 35、36 | 原教程仓库既有本地示意图 | 无外部地址记录 | 全局 ResponseInterceptor 在返回路径上统一包装成功响应。 |
| `0311-1-pipe-transform.svg` | 32、33 | 原教程仓库既有本地示意图 | 无外部地址记录 | Pipe 在参数进入 handler 前完成类型转换与校验。 |
| `0313-1-parse-custom-pipe.svg` | 31 | 原教程仓库既有本地示意图 | 无外部地址记录 | 内置 ParsePipe 与自定义 Pipe 在参数校验中的位置。 |
| `0314-1-header-validation.svg` | 34 | 原教程仓库既有本地示意图 | 无外部地址记录 | 请求头校验装饰器生成的参数与管道校验关系。 |
| `0315-1-exception-filter.svg` | 37 | 原教程仓库既有本地示意图 | 无外部地址记录 | 异常过滤器把抛出的异常转换为统一错误响应。 |
| `0316-1-filter-scope.svg` | 38 | 原教程仓库既有本地示意图 | 无外部地址记录 | 异常过滤器的优先级与作用域判断。 |
| `0317-1-timeout.svg` | 30 | 原教程仓库既有本地示意图 | 无外部地址记录 | RxJS 请求超时与下游取消的边界。 |
| `0318-1-error-code.svg` | 39 | 原教程仓库既有本地示意图 | 无外部地址记录 | 业务错误码在统一错误响应中的位置。 |
| `0401-1-upload-pipeline.svg` | 106 | 原教程仓库既有本地示意图 | 无外部地址记录 | multipart 上传经过解析、限额、类型检查、写入磁盘的管线。 |
| `0402-1-upload-routes.svg` | 107 | 原教程仓库既有本地示意图 | 无外部地址记录 | 单文件、多文件、多字段与未知字段上传的路由组织。 |
| `0403-1-chunked-upload.svg` | 108 | 原教程仓库既有本地示意图 | 无外部地址记录 | 大文件分片上传的客户端与服务端流程。 |
| `0404-1-range-download.svg` | 109 | 原教程仓库既有本地示意图 | 无外部地址记录 | 基于 Range 的分片下载与断点续传流程。 |
| `1008-1-nginx-request-flow.png` | 50 | 原教程仓库既有本地示意图 | 无外部地址记录 | Nginx 接收请求后的静态资源、反向代理与上游转发流程。 |
| `1101-1-swagger-ui.png` | 42 | 原教程仓库既有本地示意图 | 无外部地址记录 | Swagger UI 按标签分组展示 OpenAPI 路径与操作。 |
| `1102-1-scalar-ui.png` | 42 | 原教程仓库既有本地示意图 | 无外部地址记录 | Scalar 展示同一份 OpenAPI 文档的另一种界面。 |
| `2104-1-log-pipeline.svg` | 40 | 原教程仓库既有本地示意图 | 无外部地址记录 | 结构化日志从标准输出进入采集器并按 requestId 关联。 |

## 四、本教程自绘示意图

以下 119 张图片为本教程自绘的概念示意图，全部没有外部图片地址。
它们用统一配色和结构图方式解释概念、流程、边界或状态变化；其中 Linux、Docker 相关新图明确不是服务器执行截图。
`25-upload-pipeline.png` 是早期自绘素材，当前正文未引用，保留在表中备查。

| 本地文件 | 章节 | 用途与说明 |
| --- | --- | --- |
| `01-positioning.png` | 2、进阶篇 04-11 | NestJS 与 HTTP 适配器、数据库和部署工具的位置关系 |
| `01-request-mainline.png` | 1、3、8、12 | 一次最小 NestJS 请求从 Controller 到 Service 的主线 |
| `06-request-pipeline.png` | 4、23 | 请求方法与路径先匹配路由，再把路径参数、查询参数和请求体交给控制器 |
| `03-provider-map.png` | 12、14 | Provider 在模块中的登记与注入关系 |
| `04-module-scope.png` | 12 | 模块作用域、导入与导出的边界 |
| `32-production-loop.png` | 40、120、121 | 日志、探针与优雅退出组成生产运行闭环 |
| `07-exception-filter.png` | 37 | 异常过滤器统一处理 HttpException 和未知错误 |
| `11-linux-stack.png` | 55 | Linux 从硬件、内核、发行版到 Shell 与用户进程的层次 |
| `11-server-ports.png` | 55、60 | 服务器入口、公网端口和内部服务的边界 |
| `12-linux-filesystem-tree.png` | 56 | Linux 文件系统从根目录开始的目录树 |
| `12-linux-path-resolution.png` | 56 | 当前工作目录如何决定相对路径的最终位置 |
| `13-linux-file-commands-map.png` | 57 | Linux 文件与目录常用命令按操作类型分组 |
| `13-linux-find-read.png` | 57 | find 按条件筛选文件，stat 查看元数据，file 判断内容类型 |
| `14-linux-chmod-umask.png` | 58 | rwx 在文件和目录上的不同含义及八进制转换 |
| `14-linux-users-rwx.png` | 58 | 用户、组和 sudo 如何共同决定文件访问 |
| `15-linux-resources.png` | 59 | df、du、free 和 uptime 分别回答不同的主机资源问题 |
| `15-linux-systemd-process.png` | 59 | 软件包、systemd 服务、进程和 journal 日志之间的关系 |
| `16-ssh-dns-firewall.png` | 60 | SSH 管理入口、DNS 解析、端口监听和两层防火墙的链路 |
| `27-docker-architecture.png` | 61、62、70 | 镜像、容器、卷、网络和镜像仓库的整体关系 |
| `32-container-vm-compare.png` | 61 | 虚拟机与容器共享内核的边界对比 |
| `18-docker-install-flow.png` | 62 | Docker 官方 apt 仓库安装 Docker Engine 与 Compose 插件的流程 |
| `19-image-layers.png` | 63 | 镜像层、标签和 digest 的关系 |
| `13-docker-lifecycle.png` | 64 | 镜像到容器的生命周期以及常用操作 |
| `20-container-state.png` | 64 | 容器状态与命令的对应关系 |
| `14-container-network.png` | 65 | 端口、卷、绑定挂载与桥接网络的整体关系 |
| `21-port-volume-lifecycle.png` | 65 | 端口发布和三种文件挂载的生命周期边界 |
| `22-network-dns.png` | 66 | 自定义 bridge 网络中的 Docker DNS、容器名和内部端口 |
| `23-docker-cleanup-scope.png` | 67 | 容器、镜像、网络、卷和构建缓存的清理对象与风险边界 |
| `23-docker-logs-limits.png` | 67 | Docker 日志驱动、资源限制与退出观察的关系 |
| `08-er-meeting.png` | 68、69、72、118 | 会议室预订系统的用户、会议室和预订关系图 |
| `17-postgres-docker.png` | 70 | PostgreSQL 17 容器、命名卷、角色、数据库与 psql 连接 |
| `18-sql-select.png` | 71、73、75、77、78 | SELECT 的逻辑步骤与结果表示意 |
| `20-null-logic.png` | 73 | NULL、空字符串与三值逻辑的关键规则 |
| `21-dml-returning.png` | 74 | INSERT、UPDATE、DELETE 的安全边界与 RETURNING |
| `25-window-function.png` | 78 | 窗口函数保留明细行并计算排名与累计值 |
| `26-view-function.png` | 79 | 基表、视图、物化视图、函数和存储过程的区别 |
| `13-booking-race.png` | 80、81、82、91 | 两个并发请求都检查无冲突后重复插入的竞态 |
| `28-mvcc.png` | 81、82 | MVCC 快照、行版本和清理的关系 |
| `30-btree-index.png` | 83、84 | B-tree、复合索引、唯一/部分索引与写放大 |
| `31-explain.png` | 83、84 | 从 SQL 到 EXPLAIN ANALYZE 计划节点的阅读路径 |
| `15-orm-mapping.png` | 85、87、89、90、92 | 对象模型中的用户与预订，映射到关系数据库的行、列和外键 |
| `16-prisma-workflow.png` | 86、88 | Prisma 8 从契约文件到生成物和运行时客户端的流程 |
| `31-system-architecture.png` | 68、71、74、79、80、93、118、119 | NestJS 与数据库、缓存和外部服务的整体边界 |
| `20-auth-flow.png` | 51、94、95、97 | 登录签发令牌、访问受保护接口和刷新令牌的流程 |
| `43-web-attacks.png` | 51、96 | Web 常见攻击面与对应的分层防线 |
| `45-refresh-rotation.png` | 98 | 刷新令牌族、轮换与重用检测 |
| `46-rbac-policy.png` | 99 | 认证、RBAC 与资源级授权的边界 |
| `47-event-loop.png` | 100 | Node.js 事件循环与线程池处理 I/O 的关系 |
| `48-cache-aside.png` | 101 | Cache Aside 模式：先查缓存，未命中查数据库再写回缓存 |
| `24-queue-flow.png` | 102、105 | HTTP 请求完成业务写入，Worker 从队列消费耗时任务 |
| `50-redis-data-types.png` | 103 | Redis 的 String、Hash、List、Set、Sorted Set 与 Stream 六种常用数据类型 |
| `51-redis-fallback.png` | 104 | NestJS 通过 RedisModule 注入 RedisService，业务代码只依赖封装接口 |
| `24-idempotency.png` | 9、105 | 幂等键通过唯一约束和事务保存请求结果，阻止重复创建 |
| `25-upload-pipeline.png` | 未引用 | 文件上传经过 multipart 解析、限额、类型检查、写入磁盘和响应 |
| `28-multistage-build.png` | 111、112 | 多阶段构建把 builder 阶段和 runtime 阶段分开 |
| `29-compose-topology.png` | 113、114 | Compose 项目把 API、数据库、Redis 和 Nginx 放在同一个网络里 |
| `30-nginx-flow.png` | 50、115 | 浏览器经 Nginx 转发到 NestJS、PostgreSQL 和 Redis 的路径 |
| `60-https-acme.png` | 116 | HTTPS 在 Nginx 终止 TLS，再把请求转给内部 API |
| `61-deploy-rollback.png` | 117 | 从代码到服务器容器，再到就绪检查与回滚 |
| `66-slo-burn-rate.png` | 122 | 错误预算消耗决定发布和告警策略 |
| `45-http-client-flow.png` | 45 | 业务 Service 只调用集成层，上游地址、认证头、超时和错误转换集中在 HttpClientModule。（本教程自绘） |
| `45-http-client-retry.png` | 45 | 单次 timeout 约束每次尝试，整个调用的截止时间由 AbortSignal 控制。（本教程自绘） |
| `47-ws-rooms.png` | 47 | Gateway 与 HTTP 服务共用端口，服务端通过 Socket.IO 房间把消息发给相关连接。（本教程自绘） |
| `47-ws-auth.png` | 47 | 握手中间件尽早拒绝未登录连接，Guard 再检查每条消息和资源归属。（本教程自绘） |
| `48-events-decouple.png` | 48 | 发布者只发送事实，多个监听器独立决定后续动作。（本教程自绘） |
| `48-events-outbox.png` | 48 | 直接 emit 解决解耦但不持久化；可靠副作用要把待发送事件和业务写入放进同一事务。（本教程自绘） |
| `52-cli-workspace.png` | 52 | 工作区包含可独立运行的 applications 和只能被导入的 libraries。（本教程自绘） |
| `52-cli-build-flow.png` | 52 | 项目名决定入口、tsconfig 与构建输出，部署镜像只复制需要的 dist。（本教程自绘） |
| `0321-1-cookie-roundtrip.svg` | 进阶篇 03-01 | 浏览器发送 Cookie、服务端用 Set-Cookie 写回的往返过程。（本教程自绘） |
| `0321-2-cookie-attributes.svg` | 进阶篇 03-01 | Cookie 的 Domain、Path、HttpOnly、Secure 与 SameSite 属性作用边界。（本教程自绘） |
| `0322-1-session-store.svg` | 进阶篇 03-02 | 浏览器只带会话编号，服务端会话存储保存用户数据。（本教程自绘） |
| `0322-2-shared-session-store.svg` | 进阶篇 03-02 | 多实例共享会话存储，任意实例都能读取同一个会话编号。（本教程自绘） |
| `0324-1-email-verification.svg` | 进阶篇 03-04 | 注册后发放验证令牌并校验邮箱的流程。（本教程自绘） |
| `0324-2-reset-revocation.svg` | 进阶篇 03-04 | 重置令牌一次性使用，重置后旧会话和旧链接一起失效。（本教程自绘） |
| `0325-1-credential-providers.svg` | 进阶篇 03-05 | OAuth、Passkey、MagicLink、两步验证与 API Key 的凭证入口对比。（本教程自绘） |
| `0325-2-oauth-state-callback.svg` | 进阶篇 03-05 | OAuth 授权码流程中 state 校验与回调交换令牌。（本教程自绘） |
| `0326-1-memory-auth-wiring.svg` | 进阶篇 03-06 | 内存版认证模块中 UsersService、AuthService 与守卫的接线。（本教程自绘） |
| `0329-1-cors-preflight.svg` | 进阶篇 03-09 | 浏览器跨域预检请求先询问允许的方法和请求头。（本教程自绘） |
| `0329-2-cors-allowlist.svg` | 进阶篇 03-09 | 服务端按来源白名单决定是否返回允许跨域的响应头。（本教程自绘） |
| `0330-1-csrf-attack.svg` | 进阶篇 03-10 | 恶意站点借用浏览器已保存的 Cookie 发起跨站请求。（本教程自绘） |
| `0330-2-csrf-defense.svg` | 进阶篇 03-10 | SameSite、CSRF Token 与来源校验组成的防线。（本教程自绘） |
| `0331-1-rate-window.svg` | 进阶篇 03-11 | 固定时间窗口内累计请求并在超过上限时拒绝。（本教程自绘） |
| `0331-2-proxy-tracking.svg` | 进阶篇 03-11 | 反向代理后按真实客户端地址限流需要正确的代理信任配置。（本教程自绘） |
| `0342-1-als-context.svg` | 进阶篇 04-02 | AsyncLocalStorage 沿异步调用链传播请求上下文，并发请求各自独立。（本教程自绘） |
| `0343-1-logger-adapter.svg` | 进阶篇 04-03 | Nest Logger 通过自定义适配器交给 Winston 等日志库输出。（本教程自绘） |
| `0344-1-contract-source.svg` | 进阶篇 04-04 | Zod Schema 同时成为运行时校验与 OpenAPI 文档的契约来源。（本教程自绘） |
| `0345-1-openapi-operation.svg` | 进阶篇 04-05 | 控制器路由与请求响应 Schema 生成 OpenAPI 操作描述。（本教程自绘） |
| `0346-1-docs-security.svg` | 进阶篇 04-06 | OpenAPI 文档中的安全方案声明与接口认证要求。（本教程自绘） |
| `0349-1-ws-pipeline.svg` | 进阶篇 04-09 | WebSocket 消息同样经过守卫、管道、拦截器与过滤器。（本教程自绘） |
| `0350-1-redis-adapter.svg` | 进阶篇 04-10 | Socket.IO RedisAdapter 在多个实例之间广播房间消息。（本教程自绘） |
| `0351-1-json-vs-view.svg` | 进阶篇 04-11 | JSON 接口返回数据与视图渲染返回 HTML 的响应路径差别。（本教程自绘） |
| `0501-1-erase-pipeline.svg` | 深入篇 01 | TypeScript 类型经编译擦除，运行时只保留 JavaScript 值和构造函数。（本教程自绘） |
| `0501-2-token-erasure.svg` | 深入篇 01 | 接口没有运行时 token，类与 Symbol 可以匹配 Provider。（本教程自绘） |
| `0502-1-decorator-timeline.svg` | 深入篇 02 | 装饰器在类定义时执行一次，启动扫描和请求处理都在其后。（本教程自绘） |
| `0502-2-decorator-kinds.svg` | 深入篇 02 | 类、方法、属性、参数四类装饰器接收的目标对象。（本教程自绘） |
| `0503-1-metadata-store.svg` | 深入篇 03 | 类装饰器写构造函数、方法装饰器写方法函数的元数据表。（本教程自绘） |
| `0503-2-metadata-inheritance.svg` | 深入篇 03 | getMetadata 沿原型链查找，getOwnMetadata 只看自身。（本教程自绘） |
| `0504-1-design-paramtypes.svg` | 深入篇 04 | 编译器生成 design:paramtypes，@Inject 写入 self:paramtypes 且优先。（本教程自绘） |
| `0504-2-design-types-table.svg` | 深入篇 04 | 类、接口、基本类型、数组、泛型与 import type 生成的 design:paramtypes 结果。（本教程自绘） |
| `0505-1-mini-container-resolve.svg` | 深入篇 05 | 最小容器 resolve 时查缓存、读元数据、递归创建依赖。（本教程自绘） |
| `0505-2-container-maps.svg` | 深入篇 05 | 工厂表与实例表的分工，多次解析返回同一个单例实例。（本教程自绘） |
| `0506-1-bootstrap-stages.svg` | 深入篇 06 | Nest 启动的创建容器、配置应用、监听端口三个阶段。（本教程自绘） |
| `0506-2-route-table.svg` | 深入篇 06 | 全局前缀、控制器路径与方法路径拼成路由表。（本教程自绘） |
| `0507-1-token-visibility.svg` | 深入篇 07 | Provider 通过模块 imports 与 exports 决定对其他模块是否可见。（本教程自绘） |
| `0507-2-provider-recipes.svg` | 深入篇 07 | useValue、useClass、useFactory、useExisting 四种配方的解析结果。（本教程自绘） |
| `0508-1-request-pipeline-order.svg` | 深入篇 08 | 一次 POST /api/rooms 请求经过的处理层与异常出口。（本教程自绘） |
| `0508-2-failure-exits.svg` | 深入篇 08 | Guard、Pipe、Controller 失败后的停止位置与统一异常过滤器。（本教程自绘） |
| `0509-1-scope-subtrees.svg` | 深入篇 09 | 单例应用级缓存与请求作用域 ContextId 子树。（本教程自绘） |
| `0509-2-lifecycle-timeline.svg` | 深入篇 09 | 启动与关闭阶段的 Nest 生命周期钩子顺序。（本教程自绘） |
| `0510-1-constructor-cycle.svg` | 深入篇 10 | 两个服务在构造器里互相依赖，forwardRef 把类引用改为延迟求值。（本教程自绘） |
| `0510-2-extract-shared-service.svg` | 深入篇 10 | 抽出公共查询服务后依赖图恢复单向。（本教程自绘） |
| `0511-1-param-decorator-flow.svg` | 深入篇 11 | createParamDecorator 工厂按请求取值并传给方法参数。（本教程自绘） |
| `0511-2-metadata-override.svg` | 深入篇 11 | Reflector.getAllAndOverride 按方法优先、类兜底查找元数据。（本教程自绘） |
| `0512-1-module-ref-actions.svg` | 深入篇 12 | ModuleRef 的 get、each、resolve、create 四种动作与适用作用域。（本教程自绘） |
| `0512-2-discovery-and-lazy.svg` | 深入篇 12 | DiscoveryService 扫描元数据，LazyModuleLoader 按需加载模块。（本教程自绘） |
| `0513-1-adapter-layers.svg` | 深入篇 13 | Nest 应用层通过 HttpAdapter 抽象对接三种 HTTP 适配器。（本教程自绘） |
| `0513-2-http-vs-standalone.svg` | 深入篇 13 | HTTP 应用与独立应用上下文共用依赖容器，差别在适配器与请求管线。（本教程自绘） |
| `0514-1-decorator-to-controller.svg` | 深入篇 14 | 从装饰器登记到一次 Controller 调用的完整路径。（本教程自绘） |
| `0514-2-request-id-trace.svg` | 深入篇 14 | 成功与失败两条请求在 requestId 关联下的处理路径对比。（本教程自绘） |

## 五、第 1、2 部分补充的公开网络图片

第 1、2 部分改写时，从早期第 1 部分拆章稿的 Markdown 图片地址下载了 255 张公开 CDN 图片（主要是掘金图片 CDN 上的截图和示意图）。
下载后逐批检查格式与内容：可正常显示的 PNG/GIF 保存在 `assets/`，无法下载的 14 个失效 OSS 地址（`p1-104-*`）已排除。
原始文章页未在仓库中完整记录，下表登记每张图的原始图片地址；能对应到早期稿件文件名的在“来源”列注明。
图片原有的水印和署名未作删除。
`p1-098-01.gif` 当前未引用。

| 本地文件 | 章节 | 来源 | 原始图片地址 | 用途与说明 |
| --- | --- | --- | --- | --- |
| `p1-002-01.png` | 4 | 早期稿件 `002-路由.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f017e924c90f46228618d0e20a0effca~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1356&h=996&s=234625&e=png&b=1f1f1f` | 先加一个控制器 |
| `p1-002-02.png` | 4 | 早期稿件 `002-路由.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a19d46cc04f8400da242cdf3256b87c4~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1908&h=1002&s=260008&e=png&b=1f1f1f` | 把控制器注册进模块 |
| `p1-003-01.png` | 5 | 早期稿件 `003-参数.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b09a4411e26a40a0be7272dae3213eeb~tplv-k3u1fbpfcp-watermark.image?` | form-urlencoded |
| `p1-003-02.png` | 5 | 早期稿件 `003-参数.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/af563395e1984ea5b90a19a04ce6730f~tplv-k3u1fbpfcp-watermark.image?` | form-data |
| `p1-003-03.png` | 5 | 早期稿件 `003-参数.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c429166d35264cea922ebe45d399d4ef~tplv-k3u1fbpfcp-watermark.image?` | json |
| `p1-003-04.png` | 5 | 早期稿件 `003-参数.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/90a973017feb47e48e69c5054b2faa83~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=942&h=738&s=241806&e=png&b=010101` | json |
| `p1-003-05.png` | 5 | 早期稿件 `003-参数.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/11b0c13aa815440eac113ad6b73f42a7~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=834&h=458&s=111235&e=png&b=191919` | json |
| `p1-003-06.png` | 5 | 早期稿件 `003-参数.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3a5e59b898a14bfbbfa649299f91d2ec~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1536&h=550&s=228917&e=png&b=181818` | json |
| `p1-003-07.png` | 5 | 早期稿件 `003-参数.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/47547045ae0e48f0959e9f52b284cfe7~tplv-k3u1fbpfcp-watermark.image?` | json |
| `p1-003-08.png` | 5 | 早期稿件 `003-参数.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b290de4da2f249358342ceb7aa3c3dcf~tplv-k3u1fbpfcp-watermark.image?` | json |
| `p1-003-09.png` | 5 | 早期稿件 `003-参数.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/03cc5b8bea74411eb1d2c13ff9951be2~tplv-k3u1fbpfcp-watermark.image?` | url param |
| `p1-003-10.png` | 5 | 早期稿件 `003-参数.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9c07cbcf33e64205904f6dd0a813cda6~tplv-k3u1fbpfcp-watermark.image?` | query |
| `p1-003-11.png` | 5 | 早期稿件 `003-参数.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f4648b0e210f49f2885e0f2e10654cdc~tplv-k3u1fbpfcp-watermark.image?` | query |
| `p1-003-12.png` | 5 | 早期稿件 `003-参数.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e33a33bdee4541eaab6af22108010161~tplv-k3u1fbpfcp-watermark.image?` | form urlencoded |
| `p1-003-13.png` | 5 | 早期稿件 `003-参数.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e2579657d1464c618e7ef7f5b1032f2d~tplv-k3u1fbpfcp-watermark.image?` | form urlencoded |
| `p1-003-14.png` | 5 | 早期稿件 `003-参数.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c1e8cb55184943d9be3df6ccf9644f74~tplv-k3u1fbpfcp-watermark.image?` | json |
| `p1-003-15.png` | 5 | 早期稿件 `003-参数.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8976bc8696d846a58e4812a7ab5f6d2f~tplv-k3u1fbpfcp-watermark.image?` | json |
| `p1-003-16.png` | 5 | 早期稿件 `003-参数.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2e22d13b586a4d358cb569acd4cf35dc~tplv-k3u1fbpfcp-watermark.image?` | form data |
| `p1-003-17.png` | 5 | 早期稿件 `003-参数.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/29fbb5ee24af48c1b1744c129c77fb7a~tplv-k3u1fbpfcp-watermark.image?` | form data |
| `p1-003-18.png` | 5 | 早期稿件 `003-参数.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c56d6418815c4726a493d4f1ffef72b0~tplv-k3u1fbpfcp-watermark.image?` | form data |
| `p1-003-19.png` | 5 | 早期稿件 `003-参数.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8924b69b7c044b65a475ad8576f6c549~tplv-k3u1fbpfcp-watermark.image?` | form data |
| `p1-003-20.png` | 5 | 早期稿件 `003-参数.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/78efe5d63a0846799583ca66f3dc5c39~tplv-k3u1fbpfcp-watermark.image?` | form data |
| `p1-004-01.png` | 7 | 早期稿件 `004-五个HTTP方法与状态码.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cf5a32293fde40beb8e9f19d91e81329~tplv-k3u1fbpfcp-watermark.image?` | 状态码先看第一位 |
| `p1-004-02.png` | 7 | 早期稿件 `004-五个HTTP方法与状态码.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a10d3521580a486ca1348b3f9b7bdde8~tplv-k3u1fbpfcp-watermark.image?` | PUT 整体替换 |
| `p1-004-03.png` | 7 | 早期稿件 `004-五个HTTP方法与状态码.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7148d5f586494f9891b1d4a43cebc103~tplv-k3u1fbpfcp-watermark.image?` | DELETE 删除 |
| `p1-004-04.png` | 7 | 早期稿件 `004-五个HTTP方法与状态码.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e2e4d8c9ee3b4598b6bfdd53f6d1c61d~tplv-k3u1fbpfcp-watermark.image?` | DELETE 删除 |
| `p1-005-01.png` | 11 | 早期稿件 `005-拆出服务.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6a02ad15e2504619920e06730a00fedb~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=932&h=550&s=103716&e=png&b=1f1f1f` | 让控制器依赖服务 |
| `p1-005-02.png` | 11 | 早期稿件 `005-拆出服务.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2d890fa5e94e49beb7b296589afb4452~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=898&h=540&s=101458&e=png&b=1f1f1f` | 让控制器依赖服务 |
| `p1-006-01.png` | 12、13 | 早期稿件 `014-模块再导出.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8ff932e0494441da85e47b51cc9fdcaf~tplv-k3u1fbpfcp-watermark.image?` | 把会议室搬进 rooms 目录 |
| `p1-006-02.png` | 12、13 | 早期稿件 `014-模块再导出.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1bcac36f1bc04497b4bcf37d493a82f5~tplv-k3u1fbpfcp-watermark.image?` | 预订模块要查会议室 |
| `p1-006-03.png` | 12、13 | 早期稿件 `014-模块再导出.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/54cf732cedfa4221a857494b26db92b1~tplv-k3u1fbpfcp-watermark.image?` | 预订模块要查会议室 |
| `p1-007-01.png` | 13 | 早期稿件 `007-共享模块与Global.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a24dd6994bfc47ffabe70bbc8f88ce39~tplv-k3u1fbpfcp-watermark.image?` | 改成全局模块 |
| `p1-008-01.png` | 14、15 | 早期稿件 `011-token与四种配方.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/97d89fe1295f4898b8efb818cbcf022e~tplv-k3u1fbpfcp-watermark.image?` | providers 里那行是简写 |
| `p1-008-02.png` | 14 | 早期稿件 `008-依赖注入与单例.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0805d65c9d074b5c85288d73928f6e39~tplv-k3u1fbpfcp-watermark.image?` | token 不一定是类 |
| `p1-008-03.png` | 14、15 | 早期稿件 `011-token与四种配方.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/572363326c364b05ac54a72b0c84b2b7~tplv-k3u1fbpfcp-watermark.image?` | 给现成对象用 useValue |
| `p1-008-04.png` | 14、15 | 早期稿件 `011-token与四种配方.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e6f2d3acc1144107bd8c20e8f0c6a1dc~tplv-k3u1fbpfcp-watermark.image?` | 对象要算出来时用 useFactory |
| `p1-008-05.png` | 14 | 早期稿件 `008-依赖注入与单例.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2b7c4ae6ba8a49fdbea47270b7745c01~tplv-k3u1fbpfcp-watermark.image?` | 两个 token 指向同一个对象 |
| `p1-011-01.png` | 15 | 早期稿件 `011-token与四种配方.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/395855d591fa4170a3b6cf22c5b6e16e~tplv-k3u1fbpfcp-watermark.image?` | 配方三：useFactory 调函数 |
| `p1-011-02.png` | 15 | 早期稿件 `011-token与四种配方.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/861e16c386de4bc783d0c617414afc1d~tplv-k3u1fbpfcp-watermark.image?` | 配方四：useExisting 起别名 |
| `p1-012-01.png` | 20 | 早期稿件 `012-生命周期.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cd793a59d8a24b3e86312746c25eeb32~tplv-k3u1fbpfcp-watermark.image?` | 细讲：02.02 生命周期：谁先创建，谁先销毁 |
| `p1-012-02.png` | 20 | 早期稿件 `012-生命周期.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b84285b51b5441ef9759438bc302fbf3~tplv-k3u1fbpfcp-watermark.image?` | 先加两个启动钩子 |
| `p1-012-03.png` | 20 | 早期稿件 `012-生命周期.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5bb1ccd84fb14e638274df35198c3cff~tplv-k3u1fbpfcp-watermark.image?` | 关闭钩子要显式打开 |
| `p1-012-04.png` | 20 | 早期稿件 `012-生命周期.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a7882084092c4259943880eb14c9405d~tplv-k3u1fbpfcp-watermark.image?` | 五个钩子的时间点 |
| `p1-012-05.png` | 20 | 早期稿件 `012-生命周期.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2cb550b088b34ad3b0edf770a806f1ac~tplv-k3u1fbpfcp-watermark.image?` | 启动时和请求时不要混 |
| `p1-013-01.png` | 17 | 早期稿件 `013-动态模块.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/45215ab2add145518da9a0d7a82b8dc5~tplv-k3u1fbpfcp-watermark.image?` | 让模块接收参数 |
| `p1-013-02.png` | 17 | 早期稿件 `013-动态模块.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/83f6b4e7df91480188fa7bf997bedae3~tplv-k3u1fbpfcp-watermark.image?` | 在入口模块传配置 |
| `p1-015-01.png` | 19 | 早期稿件 `015-循环依赖.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b52f40029b84469fa53c670856d62fb6~tplv-k3u1fbpfcp-watermark.image?` | 先复现服务之间的循环 |
| `p1-015-02.png` | 19 | 早期稿件 `015-循环依赖.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0894ff37cf7a42cab36ca61ea7cad9bc~tplv-k3u1fbpfcp-watermark.image?` | 先复现服务之间的循环 |
| `p1-017-01.png` | 22 | 早期稿件 `017-装饰器基础.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/835bb7e52eb24497bec4a6c97a682307~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.02 装饰器基础 |
| `p1-017-02.png` | 22 | 早期稿件 `017-装饰器基础.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/63c2e0a4e2e04d638fd510e658429265~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.02 装饰器基础 |
| `p1-018-01.png` | 23、43 | 早期稿件 `018-AOP与五个扩展点.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/580375b654ac445cb2cd07784824104c~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.03 同一段代码，为什么要复制到每个接口 |
| `p1-018-02.png` | 23、43 | 早期稿件 `018-AOP与五个扩展点.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/109025024af543febb44ca2a70ca9f92~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.03 同一段代码，为什么要复制到每个接口 |
| `p1-018-03.png` | 23 | 早期稿件 `018-AOP与五个扩展点.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9f99087120e847eab901738bf8504d21~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.03 同一段代码，为什么要复制到每个接口 |
| `p1-019-01.png` | 24 | 早期稿件 `019-Nest的Middleware.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2120886bafd547569e157e22618acc9e~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.04 Nest 的 Middleware |
| `p1-019-02.png` | 24 | 早期稿件 `019-Nest的Middleware.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2bba52f7fe81499290cbdaa94e1e38f0~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.04 Nest 的 Middleware |
| `p1-020-01.png` | 25 | 早期稿件 `020-ArgumentsHost与ExecutionContext.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6b471adbf830411ca1d354bcefc432e2~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.05 守卫拿到的不是 Request |
| `p1-020-02.png` | 25 | 早期稿件 `020-ArgumentsHost与ExecutionContext.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b12f151047c149cfafaf56008050eaa7~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.05 守卫拿到的不是 Request |
| `p1-021-01.png` | 26 | 早期稿件 `021-Metadata与Reflector.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b5a7ba0e6dc94d0fb842cafc25ac4dd2~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.06 方法上的标记，守卫怎么读 |
| `p1-021-02.png` | 26 | 早期稿件 `021-Metadata与Reflector.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a9cf799a18794e0a903170b6bf76fa21~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.06 方法上的标记，守卫怎么读 |
| `p1-022-01.png` | 27 | 早期稿件 `022-Guard守卫.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9e9a9eee8aa74881b6789dd753916202~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.07 守卫：一个判断，挂到所有控制器 |
| `p1-022-02.png` | 27 | 早期稿件 `022-Guard守卫.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/12dd5753fcfa428a94e558c85ae7eb82~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.07 守卫：一个判断，挂到所有控制器 |
| `p1-023-01.png` | 28 | 早期稿件 `023-自定义参数装饰器.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/34a2f8ed60a3463dbfacdae8bc18db87~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.08 把 request.user 收进一个参数装饰器 |
| `p1-023-02.png` | 28 | 早期稿件 `023-自定义参数装饰器.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a85dbbd4a45b4c5a8bcf7993164a8d2a~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.08 把 request.user 收进一个参数装饰器 |
| `p1-024-01.png` | 29 | 早期稿件 `024-RxJS与拦截器基础.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3c0d7a255bb84cee9c3cd29cc2dfd009~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.09 拦截器：包住 handler 的返回值 |
| `p1-024-02.png` | 29 | 早期稿件 `024-RxJS与拦截器基础.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f53b914317474cb88ead3a21ac30d19c~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.09 拦截器：包住 handler 的返回值 |
| `p1-025-01.png` | 36 | 早期稿件 `025-统一成功响应.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9d9bd2a014e840de8bbd782c4caee1cc~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.10 统一成功响应 |
| `p1-025-02.png` | 36 | 早期稿件 `025-统一成功响应.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9c65983ca7714b7d9e13effcedc5f474~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.10 统一成功响应 |
| `p1-026-01.png` | 32 | 早期稿件 `026-为什么URL和JSON里的值不可信.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/89880e17ce6c458dbbdd098a4cca78b3~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.11 为什么 URL 和 JSON 里的值不可信 |
| `p1-026-02.png` | 32 | 早期稿件 `026-为什么URL和JSON里的值不可信.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/745b9d9702b54dde8d84ef37df47bd84~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.11 为什么 URL 和 JSON 里的值不可信 |
| `p1-027-01.png` | 33、34 | 早期稿件 `029-请求头校验与错误消息.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/85882d3e4a6e424e91c032bfbfc115c5~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.12 用 Standard Schema 校验请求 |
| `p1-027-02.png` | 33、34 | 早期稿件 `029-请求头校验与错误消息.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dfb8e96a92eb454d8240f878e6ee3637~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.12 用 Standard Schema 校验请求 |
| `p1-028-01.png` | 31 | 早期稿件 `028-内置Parse与自定义Pipe.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8ed89de3d40e498bade8a478e22f4b2f~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.13 内置 Parse 与自定义 Pipe |
| `p1-028-02.png` | 31 | 早期稿件 `028-内置Parse与自定义Pipe.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/062d2f24b9874a8fbedc7a3085e62e63~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.13 内置 Parse 与自定义 Pipe |
| `p1-028-03.png` | 31 | 早期稿件 `028-内置Parse与自定义Pipe.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f168c749eb014e869d44ddc4e8b89870~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.13 内置 Parse 与自定义 Pipe |
| `p1-030-01.png` | 37 | 早期稿件 `030-异常过滤器基础.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3b9d75dc99fc4121a6679f7530555925~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.15 异常过滤器基础 |
| `p1-030-02.png` | 37 | 早期稿件 `030-异常过滤器基础.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f859b57160eb4facbedd424e1beeb017~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.15 异常过滤器基础 |
| `p1-031-01.png` | 38 | 早期稿件 `031-过滤器作用域.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2d5bd0d07fcb4477814ca97b8fe287ff~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.16 过滤器作用域 |
| `p1-031-02.png` | 38 | 早期稿件 `031-过滤器作用域.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/991278f81105477baf1fc9426ca38db7~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.16 过滤器作用域 |
| `p1-032-01.png` | 30 | 早期稿件 `032-请求超时.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4f5989c408b14c5ca0a40ad97f433647~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.17 请求超时 |
| `p1-032-02.png` | 30 | 早期稿件 `032-请求超时.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/32efac20c280471898effb85d91fe169~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.17 请求超时 |
| `p1-033-01.png` | 39 | 早期稿件 `033-业务错误码.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/27012d32c72f472186b05bbfa3f6bfe4~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.18 业务错误码 |
| `p1-033-02.png` | 39 | 早期稿件 `033-业务错误码.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/96886fcf1ee7463889c6ec18ae45a099~tplv-k3u1fbpfcp-watermark.image?` | 细讲：03.18 业务错误码 |
| `p1-039-01.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/749f82a9fc894ac6859f9827b7845c34~tplv-k3u1fbpfcp-watermark.image?` | 细讲：04.06 Nest 里如何打印日志 |
| `p1-039-02.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4f669d2514084ef7894f35bfe92e9439~tplv-k3u1fbpfcp-watermark.image?` | 先用 Logger 打五条 |
| `p1-039-03.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6c24ac2a4e1540fa88fdb51e8b11123d~tplv-k3u1fbpfcp-watermark.image?` | 先用 Logger 打五条 |
| `p1-039-04.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7ead7a4c67254e3aa20ffe4bd84f1266~tplv-k3u1fbpfcp-watermark.image?` | 先用 Logger 打五条 |
| `p1-039-05.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/17ec845196684061a38da9f7daa4e2a6~tplv-k3u1fbpfcp-watermark.image?` | 关掉日志，或者只留一部分 |
| `p1-039-06.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/aaea63a9c9e04a52854e6a58a5b0bd92~tplv-k3u1fbpfcp-watermark.image?` | 关掉日志，或者只留一部分 |
| `p1-039-07.gif` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8ee54307de014b418c708cd3bf0013e5~tplv-k3u1fbpfcp-watermark.image?` | 自定义 LoggerService |
| `p1-039-08.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ac42f8d90a4f4192b95823d5e5d9c18f~tplv-k3u1fbpfcp-watermark.image?` | 自定义 LoggerService |
| `p1-039-09.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7079be45489d46c4a3306e4444c77460~tplv-k3u1fbpfcp-watermark.image?` | 自定义 LoggerService |
| `p1-039-10.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/31f90826822f4a70be7c1c477f8c9a69~tplv-k3u1fbpfcp-watermark.image?` | 自定义 LoggerService |
| `p1-039-11.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e5a89634bcb6430dab1b772e1787d4d0~tplv-k3u1fbpfcp-watermark.image?` | 自定义 LoggerService |
| `p1-039-12.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9f46ab655eca441b8bd02bbab812ff86~tplv-k3u1fbpfcp-watermark.image?` | 自定义 LoggerService |
| `p1-039-13.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b8720102246e465a8b0dcfcc22ac2028~tplv-k3u1fbpfcp-watermark.image?` | 自定义 LoggerService |
| `p1-039-14.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3142d31e9ba74b2ba22691b302ed6c87~tplv-k3u1fbpfcp-watermark.image?` | Logger 里注入依赖 |
| `p1-039-15.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/060b4c8ba5d94b02a072f6cb4d138f47~tplv-k3u1fbpfcp-watermark.image?` | Logger 里注入依赖 |
| `p1-039-16.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f10ef3733c2c40649386dc2c89b7adba~tplv-k3u1fbpfcp-watermark.image?` | Logger 里注入依赖 |
| `p1-039-17.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/637c9632df204d3fa73be21165d5f3f6~tplv-k3u1fbpfcp-watermark.image?` | 放进全局模块 |
| `p1-039-18.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e4611d105de248558d7c2505d9e80066~tplv-k3u1fbpfcp-watermark.image?` | 放进全局模块 |
| `p1-039-19.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0044702b569b4409a84bd4332d329cbc~tplv-k3u1fbpfcp-watermark.image?` | 放进全局模块 |
| `p1-039-20.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d298f6fe65d5497d9be34c896d01a95b~tplv-k3u1fbpfcp-watermark.image?` | 放进全局模块 |
| `p1-039-21.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ef03de64216c400c872a9e737d25e668~tplv-k3u1fbpfcp-watermark.image?` | 放进全局模块 |
| `p1-039-22.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b8a3106dfb784d0ab969682dab783ae2~tplv-k3u1fbpfcp-watermark.image?` | 用动态模块传配置 |
| `p1-039-23.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/64739b1d8eb84b85b541eb12e6c60422~tplv-k3u1fbpfcp-watermark.image?` | 用动态模块传配置 |
| `p1-039-24.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/efbe72168bec42788f75c7bbc53fcd01~tplv-k3u1fbpfcp-watermark.image?` | 用动态模块传配置 |
| `p1-039-25.png` | 40 | 早期稿件 `039-Nest里如何打印日志.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6ffe39b3413d4d07b4d770a0cf5678eb~tplv-k3u1fbpfcp-watermark.image?` | 用动态模块传配置 |
| `p1-040-01.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3a0d65f5b90548bfaa4c5ac12a888697~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=556&h=604&s=47935&e=png&b=fefefe` | 细讲：04.07 为什么 Node 里要用 Winston 打印日志 |
| `p1-040-02.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/642f73bedb39404aaebab2522cd2f7fe~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=812&h=686&s=127944&e=png&b=000000` | 细讲：04.07 为什么 Node 里要用 Winston 打印日志 |
| `p1-040-03.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6e342e670838498b8f1b1a42dc913bed~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=530&h=402&s=55987&e=png&b=202020` | 细讲：04.07 为什么 Node 里要用 Winston 打印日志 |
| `p1-040-04.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5ea61bd0d0cf45e6b0f31ade40551308~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1210&h=564&s=88217&e=png&b=1b1b1b` | 细讲：04.07 为什么 Node 里要用 Winston 打印日志 |
| `p1-040-05.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/527f2f4f626948e6bc30fb40e6ae038c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=908&h=338&s=56832&e=png&b=1d1d1d` | 细讲：04.07 为什么 Node 里要用 Winston 打印日志 |
| `p1-040-06.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a4f8daa3082c4ff3a323e2a9c60ecef1~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1114&h=642&s=119756&e=png&b=1f1f1f` | 日志文件太大怎么办 |
| `p1-040-07.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4b0e054204ef45438c81d714c76c0515~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1132&h=1148&s=223224&e=png&b=1a1a1a` | 日志文件太大怎么办 |
| `p1-040-08.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d3d388d3363547be863123c531bdba92~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=910&h=332&s=59599&e=png&b=1e1e1e` | 日志文件太大怎么办 |
| `p1-040-09.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1ec72c1f41154446827eaa063bd5435e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=926&h=596&s=67453&e=png&b=fefefe` | 日志文件太大怎么办 |
| `p1-040-10.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ea5db55345e24f0bb77ddc3c37d37ba3~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=864&h=1016&s=106987&e=png&b=ffffff` | 按日期滚动日志 |
| `p1-040-11.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/33f0cb082f31458e988525910787d0fb~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1182&h=322&s=62610&e=png&b=1e1e1e` | 按日期滚动日志 |
| `p1-040-12.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9d82b3a3bc694cdebed44d65a4a6dcdd~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=942&h=674&s=284602&e=png&b=010101` | 把日志发到 Nest 服务 |
| `p1-040-13.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b9627e64fdb34e36a2bc0ae411bbb06b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=814&h=666&s=117492&e=png&b=1f1f1f` | 把日志发到 Nest 服务 |
| `p1-040-14.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a877b312c1e84825b8ab687f52a80866~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1228&h=366&s=122431&e=png&b=181818` | 把日志发到 Nest 服务 |
| `p1-040-15.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e78108e221b74dcf81e7551f990e49b4~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=542&h=164&s=23391&e=png&b=191919` | 把日志发到 Nest 服务 |
| `p1-040-16.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9b39035003c343b7a6d31e89a3a6576c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=830&h=512&s=111820&e=png&b=181818` | 把日志发到 Nest 服务 |
| `p1-040-17.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4e4a9ad955fb498182bda9231b0dd581~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1082&h=684&s=92309&e=png&b=1c1c1c` | 动态增删 transport |
| `p1-040-18.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5577d07cbe21459f9b4fffcba5443e7b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=472&h=486&s=30770&e=png&b=f7f7f7` | 日志级别 |
| `p1-040-19.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/65d7eba57be74bb4a295117aa74a0b89~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=826&h=608&s=91608&e=png&b=1d1d1d` | 日志级别 |
| `p1-040-20.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/38f5993e89a44ae08d6d38512d7a62f4~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=858&h=702&s=105645&e=png&b=1d1d1d` | 日志级别 |
| `p1-040-21.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8399f03b559e4d35ab022d17bec48d48~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=786&h=744&s=114721&e=png&b=1d1d1d` | 日志格式 |
| `p1-040-22.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f1a86f51a19b4aedb73ca853a4d49b7d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=794&h=718&s=120569&e=png&b=1d1d1d` | 日志格式 |
| `p1-040-23.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/eff507e4696e453eaa6f10d272bf2bc4~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=896&h=792&s=131623&e=png&b=1d1d1d` | 日志格式 |
| `p1-040-24.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9740fb3f13414789884fb2d615676d25~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1296&h=742&s=149315&e=png&b=1d1d1d` | 日志格式 |
| `p1-040-25.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f453f0e45de044509a7de965edefdd15~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1488&h=626&s=142403&e=png&b=1d1d1d` | 日志格式 |
| `p1-040-26.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/61e3762babce4aa681dc2d132b825ee5~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=834&h=698&s=113226&e=png&b=1d1d1d` | 日志格式 |
| `p1-040-27.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9ba9e0e9c4ac47a5a1563c3bc2e6dce1~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=514&h=160&s=22739&e=png&b=181818` | 日志格式 |
| `p1-040-28.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/50cea20a3307415c8ba1369094ead62b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1190&h=210&s=50227&e=png&b=1e1e1e` | 日志格式 |
| `p1-040-29.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ee8252d81b5b4d6fbacdaa32eded9861~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=386&h=148&s=18845&e=png&b=181818` | 多个 logger 实例 |
| `p1-040-30.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/eb3fa4aba52e4e54bb7059e8317c89cb~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1228&h=214&s=45557&e=png&b=1f1f1f` | 多个 logger 实例 |
| `p1-040-31.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/05be437a9ab24732a2c04d0b57e8bd5d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1224&h=246&s=52553&e=png&b=1f1f1f` | 未捕获异常 |
| `p1-040-32.png` | 41 | 早期稿件 `040-为什么Node里要用Winston打印日志.md` | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/50ec5aff43824a1ba3df19fefa42aca6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1238&h=268&s=66666&e=png&b=1f1f1f` | 未捕获异常 |
| `p1-041-01.png` | 41 | 早期稿件 `041-Nest集成日志框架Winston.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2a6ddf416f7847b4a12d9fc2732a0307~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1044&h=734&s=179723&e=png&b=020202` | 细讲：04.08 Nest 集成日志框架 Winston |
| `p1-041-02.png` | 41 | 早期稿件 `041-Nest集成日志框架Winston.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/832f3c922d9a42ec9c72f4f3e6ae1e15~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=898&h=454&s=93386&e=png&b=1f1f1f` | 先自定义 Logger |
| `p1-041-03.png` | 41 | 早期稿件 `041-Nest集成日志框架Winston.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/63a4ccef41024896984cc364a8ddae11~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1234&h=292&s=71857&e=png&b=181818` | 先自定义 Logger |
| `p1-041-04.png` | 41 | 早期稿件 `041-Nest集成日志框架Winston.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7f85411fb623487294b99ea259f8f329~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1126&h=592&s=124574&e=png&b=1f1f1f` | 先自定义 Logger |
| `p1-041-05.png` | 41 | 早期稿件 `041-Nest集成日志框架Winston.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6a60d5d558794fe7b448267881887987~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=622&h=208&s=18157&e=png&b=ffffff` | 先自定义 Logger |
| `p1-041-06.png` | 41 | 早期稿件 `041-Nest集成日志框架Winston.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/139cd0a1b1dd4178b250a24b12e85164~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=998&h=368&s=72573&e=png&b=181818` | 先自定义 Logger |
| `p1-041-07.png` | 41 | 早期稿件 `041-Nest集成日志框架Winston.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a6d7b41086534c52984e9b820425b72d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1040&h=420&s=97595&e=png&b=191919` | 换成 Winston |
| `p1-041-08.png` | 41 | 早期稿件 `041-Nest集成日志框架Winston.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5586d8f5b4cd4305bea2797bf2e459de~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1338&h=392&s=126132&e=png&b=181818` | 模仿 Nest 的日志格式 |
| `p1-041-09.png` | 41 | 早期稿件 `041-Nest集成日志框架Winston.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9db123bf4e974ca7a6e3cb0cf3ce8056~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1378&h=952&s=184712&e=png&b=1f1f1f` | 模仿 Nest 的日志格式 |
| `p1-041-10.png` | 41 | 早期稿件 `041-Nest集成日志框架Winston.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f5a4bb470c244503ac0a6d9cd4cc6dc6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1292&h=372&s=126240&e=png&b=191919` | 模仿 Nest 的日志格式 |
| `p1-041-11.png` | 41 | 早期稿件 `041-Nest集成日志框架Winston.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ecb310931904490f8569e929cd5334fe~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2032&h=274&s=107610&e=png&b=1f1f1f` | 模仿 Nest 的日志格式 |
| `p1-041-12.png` | 41 | 早期稿件 `041-Nest集成日志框架Winston.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6e3b134ef6834e20af7011c1ddb674f2~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=722&h=110&s=28520&e=png&b=191919` | 封装动态模块 |
| `p1-041-13.png` | 41 | 早期稿件 `041-Nest集成日志框架Winston.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/064e62df7d7549fab47b1074d919548e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1586&h=700&s=206697&e=png&b=1d1d1d` | 封装动态模块 |
| `p1-041-14.png` | 41 | 早期稿件 `041-Nest集成日志框架Winston.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ad440d150d934da7aa711b62dce8e17d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1562&h=1234&s=251865&e=png&b=1f1f1f` | 封装动态模块 |
| `p1-041-15.png` | 41 | 早期稿件 `041-Nest集成日志框架Winston.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/42d162c402d144e3b2f7d5f9268ef399~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1092&h=502&s=104732&e=png&b=1f1f1f` | 封装动态模块 |
| `p1-041-16.png` | 41 | 早期稿件 `041-Nest集成日志框架Winston.md` | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2241720859204baaaf86b519c85e3273~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1294&h=438&s=129221&e=png&b=181818` | 封装动态模块 |
| `p1-041-17.png` | 41 | 早期稿件 `041-Nest集成日志框架Winston.md` | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/06cd31d3fde048e199b09f19a550c9f2~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1074&h=728&s=160802&e=png&b=1f1f1f` | 注入同一个实例 |
| `p1-041-18.png` | 41 | 早期稿件 `041-Nest集成日志框架Winston.md` | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ce857271b4fb44c69c5f7ba521febeb8~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2430&h=1486&s=325020&e=png&b=fefefe` | 注入同一个实例 |
| `p1-098-01.gif` | 未引用 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fa3391bda1ff4967abecbd2a0da7e8c5~tplv-k3u1fbpfcp-watermark.image?` | 当前正文未引用 |
| `p1-114-01.png` | 53 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/47df7a17e54349809f98ad9cae4eabdb~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1246&h=670&s=56502&e=png&b=181818` | 细讲：Compodoc 与 API 文档工具 |
| `p1-114-02.png` | 53 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6ff2612a4d6148ac9e34136364748ef6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2136&h=1438&s=299871&e=png&b=fdfdfd` | 细讲：Compodoc 与 API 文档工具 |
| `p1-114-03.png` | 53 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/883e1471264d4254b17272f7179adb6c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1328&h=944&s=158651&e=png&b=1c1c1c` | 细讲：Compodoc 与 API 文档工具 |
| `p1-114-04.png` | 53 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/050755c00629402aacd7b6f27cc09aeb~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1490&h=1040&s=115146&e=png&b=fdfdfd` | 细讲：Compodoc 与 API 文档工具 |
| `p1-114-05.png` | 53 | 早期第 1 部分拆章稿 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bbd969ac7ee34156884f7c834475139c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2532&h=1336&s=207004&e=png&b=fdfdfd` | 细讲：Compodoc 与 API 文档工具 |
| `p1-114-06.png` | 53 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2eee91ece02a44b5a1f1311460ec052a~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=776&h=412&s=100199&e=png&b=191919` | 细讲：Compodoc 与 API 文档工具 |
| `p1-114-07.png` | 53 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a39fed6d77454a6fbcb68012fe9739de~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=780&h=360&s=88181&e=png&b=191919` | 细讲：Compodoc 与 API 文档工具 |
| `p1-114-08.png` | 53 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f42bca5192534333a1ba14beea6418b9~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1534&h=614&s=275578&e=png&b=181818` | 细讲：Compodoc 与 API 文档工具 |
| `p1-114-09.png` | 53 | 早期第 1 部分拆章稿 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/19bb581382514a4db7fcb7830c89794a~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=812&h=248&s=24966&e=png&b=ffffff` | 细讲：Compodoc 与 API 文档工具 |
| `p1-114-10.png` | 53 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4e2f65a59f4e4a9a86b34c8748fdfe92~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1548&h=1284&s=140377&e=png&b=ffffff` | 细讲：Compodoc 与 API 文档工具 |
| `p1-114-11.png` | 53 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ee7548ad946641d68d96ab273d9ec054~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2334&h=1004&s=171232&e=png&b=fdfdfd` | 细讲：Compodoc 与 API 文档工具 |
| `p1-114-12.png` | 53 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5167be109f8245faa4d533cd6ac35a7d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2160&h=1098&s=162601&e=png&b=fdfdfd` | 细讲：Compodoc 与 API 文档工具 |
| `p1-114-13.png` | 53 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4141dce1360f4286b660ec150a552529~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2378&h=1086&s=181131&e=png&b=fdfdfd` | 细讲：Compodoc 与 API 文档工具 |
| `p1-114-14.png` | 53 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4b50a3f4efb44fed8f058b495c584d68~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2206&h=1260&s=173584&e=png&b=fdfdfd` | 细讲：Compodoc 与 API 文档工具 |
| `p1-114-15.png` | 53 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a58345f247864d2ab8af833aba937b64~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1800&h=1322&s=195763&e=png&b=fdfdfd` | 细讲：Compodoc 与 API 文档工具 |
| `p1-114-16.png` | 53 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/799ce8ea459d449a80b007a1c72fa83f~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2266&h=1250&s=211864&e=png&b=fdfdfd` | 细讲：Compodoc 与 API 文档工具 |
| `p1-114-17.png` | 53 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/eaefa079eef24d669f77f20db59edb4e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1558&h=1170&s=120468&e=png&b=fcfcfc` | 细讲：Compodoc 与 API 文档工具 |
| `p1-119-01.png` | 49 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/213eba42ce5744308a280f266f802b6c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=890&h=680&e=png&b=010101` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-02.png` | 49 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/193df5b55a5645ce816d7cb05424411c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=916&h=544&e=png&b=1f1f1f` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-03.png` | 49 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9e53c8b6762f4e90b632021c60483b55~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=690&h=94&e=png&b=191919` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-04.gif` | 49 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5e9b86802d874c619cafb25350b6fdf2~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1426&h=776&e=gif&f=59&b=181818` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-05.png` | 49 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3b1de143ef95469fb334dcfee2acc15c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=764&h=340&e=png&b=191919` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-06.png` | 49 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/acb14a55b1054d51a10da476748e51c0~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=828&h=432&e=png&b=1f1f1f` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-07.png` | 49 | 早期第 1 部分拆章稿 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8593a48b386e4f1e814b542a62566801~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=710&h=424&e=png&b=191919` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-08.png` | 49 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5a3625307fea4b7b8da80b2872ed4a65~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=912&h=232&e=png&b=202020` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-09.png` | 49 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f92a440ff82e4d34971c5216ae91afd7~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1390&h=726&e=png&b=fdfdfd` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-10.png` | 49 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/73a4c83260754c39b9b2e0112a21600b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1042&h=568&e=png&b=fdfcfc` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-11.png` | 49 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/94a21b7f57694d058867501eb22dc1fa~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1586&h=506&e=png&b=202020` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-12.png` | 49 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ac50ed680eed4f54bfce87c0d67a900a~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1000&h=700&e=png&b=1f1f1f` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-13.gif` | 49 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2861497a64d946d2be2b8091e51508d7~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2336&h=1234&e=gif&f=31&b=f9f9f9` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-14.png` | 49 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c6aee23d36204dea97179744fd27a5bf~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=660&h=524&e=png&b=1f1f1f` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-15.gif` | 49 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b62d02b93bb54f518e8904e39c1a7f5b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=882&h=640&e=gif&f=23&b=191919` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-16.png` | 49 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c2f1d8e0d07344ee80b4bcc55022dbc6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=610&h=478&e=png&b=191919` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-17.png` | 49 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4be8ad8d01ba4d5899ff71f0da5b40d8~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1024&h=862&e=png&b=1f1f1f` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-18.png` | 49 | 早期第 1 部分拆章稿 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a703882479694a5e9c21a257fdf9fd07~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=810&h=978&e=png&b=181818` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-19.png` | 49 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/342296921655462b8377fb6e35c7f8ee~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=616&h=336&e=png&b=181818` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-20.png` | 49 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/15a4cbc631cc4e34a0645e8ca9ade3b1~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=990&h=416&e=png&b=1f1f1f` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-21.png` | 49 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/543c815416c94c13a6ec5e6308d4805a~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=680&h=496&e=png&b=1a1a1a` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-22.png` | 49 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/da8d00e8fa2e41559299ef3379368464~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1180&h=728&e=png&b=202020` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-23.png` | 49 | 早期第 1 部分拆章稿 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c31a49c4d9cd436e89f62b369a95bf86~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=960&h=836&e=png&b=191919` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-24.png` | 49 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e53d6d31ef4448e9a2584a96dfb4c5ad~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=942&h=624&e=png&b=191919` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-25.png` | 49 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ec5dbed4e0a7403e9d0df1098af8e771~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=830&h=564&e=png&b=191919` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-26.png` | 49 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7bf1a5180e7e46af9d1d63d8693e1d4a~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=890&h=578&e=png&b=191919` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-27.png` | 49 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/afe882e46e954b5caea2392dfbec44b0~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=912&h=860&e=png&b=191919` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-28.png` | 49 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6fac8c496de14fc59259245efeaf7172~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=808&h=656&e=png&b=181818` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-29.png` | 49 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1f01b9dd3a4849779e6746381e4c2ebf~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1022&h=852&e=png&b=1f1f1f` | 细讲：定时任务与 @nestjs/schedule |
| `p1-119-30.png` | 49 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d5f40e90890b4c059628fbacff91d0c6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=514&h=602&e=png&b=181818` | 细讲：定时任务与 @nestjs/schedule |
| `p1-121-01.png` | 46 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d77dfe73e74d4fac89f8747266c01cd1~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1260&h=810&e=png&b=ffffff` | 细讲：SSE 服务端推送 |
| `p1-121-02.png` | 46 | 早期第 1 部分拆章稿 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8d99ee4d7ad0471db06cb16280001d77~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1294&h=832&e=png&b=ffffff` | 细讲：SSE 服务端推送 |
| `p1-121-03.gif` | 46 | 早期第 1 部分拆章稿 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/008f737072b3484ea1362a14139c49f6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2156&h=1232&e=gif&f=45&b=fdfdfd` | 细讲：SSE 服务端推送 |
| `p1-121-04.png` | 46 | 早期第 1 部分拆章稿 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5dea4c6489fa45e0905ddc5d16551daa~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=894&h=598&e=png&b=ffffff` | 细讲：SSE 服务端推送 |
| `p1-121-05.png` | 46 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9902559ed7b74b1c8e7851ec8f247dd6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2636&h=1446&s=565001&e=png&b=fbfbfb` | 细讲：SSE 服务端推送 |
| `p1-121-06.png` | 46 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f72947cc056542e6af55829fb50bf435~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1784&h=646&s=191801&e=png&b=ffffff` | 细讲：SSE 服务端推送 |
| `p1-121-07.png` | 46 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/adde2c230c76422495a89e8d98d11ab6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=804&h=686&e=png&b=010101` | 细讲：SSE 服务端推送 |
| `p1-121-08.png` | 46 | 早期第 1 部分拆章稿 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ca328c8232d04975bc43366c6fae6d14~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1900&h=452&e=png&b=181818` | 细讲：SSE 服务端推送 |
| `p1-121-09.png` | 46 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/53b674db7798413193a4c69560368a95~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=604&h=186&e=png&b=ffffff` | 细讲：SSE 服务端推送 |
| `p1-121-10.png` | 46 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/34eabde3dd8f48aaa2448dd0d5ebef6b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1162&h=1122&e=png&b=1f1f1f` | 细讲：SSE 服务端推送 |
| `p1-121-11.png` | 46 | 早期第 1 部分拆章稿 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8e01a275e8994ecc9da577af5aa80db7~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1092&h=244&e=png&b=010101` | 细讲：SSE 服务端推送 |
| `p1-121-12.png` | 46 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/66d522b6a18944f09ebb9a6755588199~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1062&h=504&e=png&b=1f1f1f` | 细讲：SSE 服务端推送 |
| `p1-121-13.png` | 46 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b495ad20d295425888b3759d2238d929~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=846&h=456&e=png&b=1f1f1f` | 细讲：SSE 服务端推送 |
| `p1-121-14.png` | 46 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c25c8cf6f05241bf8a02f695e022f442~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=966&h=434&e=png&b=181818` | 细讲：SSE 服务端推送 |
| `p1-121-15.gif` | 46 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ce8133bed60e490dba2fba6c99943358~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=986&h=842&e=gif&f=37&b=fefefe` | 细讲：SSE 服务端推送 |
| `p1-121-16.png` | 46 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/caacaaed946a4ca9b744ccfb7564d629~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1442&h=622&e=png&b=ffffff` | 细讲：SSE 服务端推送 |
| `p1-121-17.png` | 46 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/42356050a93842ce81ea68d16d9b79f7~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1224&h=336&e=png&b=ffffff` | 细讲：SSE 服务端推送 |
| `p1-121-18.png` | 46 | 早期第 1 部分拆章稿 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/738fa0f21305432bbec7f5e9d51d5064~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1462&h=538&e=png&b=fcfcfc` | 细讲：SSE 服务端推送 |
| `p1-121-19.png` | 46 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cc91875b11784430af4e49df01b4e990~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1390&h=1088&e=png&b=ffffff` | 细讲：SSE 服务端推送 |
| `p1-121-20.gif` | 46 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/981b74e7c9474732867d32ad8b9f5992~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1284&h=1180&e=gif&f=46&b=1b1b1b` | 细讲：SSE 服务端推送 |
| `p1-121-21.gif` | 46 | 早期第 1 部分拆章稿 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/89d57f5c4c8a43b6a0020c07cc8df196~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1040&h=1018&e=gif&f=31&b=1d1d1d` | 细讲：SSE 服务端推送 |
| `p1-121-22.png` | 46 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/23ba4a4421ce4324956053feb043be08~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1470&h=720&e=png&b=1f1f1f` | 细讲：SSE 服务端推送 |
| `p1-121-23.gif` | 46 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6c46cf62c6194fc28f614337bcbe6b81~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1752&h=934&e=gif&f=38&b=1d1d1d` | 细讲：SSE 服务端推送 |
| `p1-121-24.png` | 46 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e01065105a604bc38582258f51db45b6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1208&h=176&e=png&b=181818` | 细讲：SSE 服务端推送 |
| `p1-121-25.png` | 46 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e87134d7364b4b2f9a84f850bf0eae84~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1120&h=1048&e=gif&f=31&b=1b1b1b` | 细讲：SSE 服务端推送 |
| `p1-121-26.png` | 46 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ace2ca2874ec4161ac09ca557a5f6d96~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1454&h=758&e=png&b=1f1f1f` | 细讲：SSE 服务端推送 |
| `p1-121-27.png` | 46 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3dd21acf5d4a42a4b16b1e9142f72add~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1058&h=1404&e=png&b=ffffff` | 细讲：SSE 服务端推送 |
| `p1-124-01.png` | 54 | 早期第 1 部分拆章稿 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/777cf2c0ab8b4f648dc795a37f320162~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=566&h=482&s=51437&e=png&b=000000` | 细讲：REPL 与交互式调试 |
| `p1-124-02.png` | 54 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/137a3efc322e4e26ba648fb4a617f2f9~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=840&h=642&s=141942&e=png&b=010101` | 细讲：REPL 与交互式调试 |
| `p1-124-03.png` | 54 | 早期第 1 部分拆章稿 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6754d51a50bb4e16866d1c4483ba3c2b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=926&h=1016&s=239764&e=png&b=191919` | 细讲：REPL 与交互式调试 |
| `p1-124-04.png` | 54 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/086be719b6654c86a246a2858423b588~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1704&h=994&s=451390&e=png&b=181818` | 细讲：REPL 与交互式调试 |
| `p1-124-05.png` | 54 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c09659fd4f4649f59ad5f9ba34369c4c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=600&h=182&s=19289&e=png&b=ffffff` | 细讲：REPL 与交互式调试 |
| `p1-124-06.png` | 54 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c0d3997c6ede4de5a952612758bd4505~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=604&h=204&s=19983&e=png&b=ffffff` | 细讲：REPL 与交互式调试 |
| `p1-124-07.png` | 54 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2b21e78e1a14452c80196ae20c545812~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=690&h=114&s=25838&e=png&b=202020` | 细讲：REPL 与交互式调试 |
| `p1-124-08.png` | 54 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2b15e5eb0e5b474db29720e3211d9a9d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=588&h=794&s=87297&e=png&b=181818` | 细讲：REPL 与交互式调试 |
| `p1-124-09.png` | 54 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ebfcd94265ab490a8d31e3ebf6b542f5~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1062&h=698&s=116051&e=png&b=1c1c1c` | 细讲：REPL 与交互式调试 |
| `p1-124-10.png` | 54 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cdf7f5845e854489b829e8186aac5695~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=690&h=286&s=36309&e=png&b=1f1f1f` | 细讲：REPL 与交互式调试 |
| `p1-124-11.png` | 54 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/01be04999b794519b5e3fdf793c37b82~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1046&h=612&s=127403&e=png&b=1f1f1f` | 细讲：REPL 与交互式调试 |
| `p1-124-12.png` | 54 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c14f46a195014e37b9c954d504fbfb5c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=788&h=838&s=83951&e=png&b=fcfcfc` | 细讲：REPL 与交互式调试 |
| `p1-124-13.png` | 54 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bfd8ec0cd0ff4570b7a77d1794988bcd~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1098&h=804&s=167939&e=png&b=1b1b1b` | 细讲：REPL 与交互式调试 |
| `p1-124-14.png` | 54 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/637e0aaca9bd4ffca0ea475da193c2bc~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=644&h=214&s=26237&e=png&b=181818` | 细讲：REPL 与交互式调试 |
| `p1-124-15.png` | 54 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c56f9d0f87ac40a5978c5f47ecd902fa~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1534&h=1422&s=336812&e=png&b=191919` | 细讲：REPL 与交互式调试 |
| `p1-124-16.png` | 54 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/47567c24da6341bb93687460679247a5~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=466&h=644&s=62438&e=png&b=181818` | 细讲：REPL 与交互式调试 |
| `p1-124-17.png` | 54 | 早期第 1 部分拆章稿 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a8bf9ec2ffbd40a8a1b9b97fc276aa44~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=426&h=296&s=28159&e=png&b=181818` | 细讲：REPL 与交互式调试 |
| `p1-124-18.png` | 54 | 早期第 1 部分拆章稿 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/843e3284b7444bff885c5a825cf853a0~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=530&h=338&s=27089&e=png&b=181818` | 细讲：REPL 与交互式调试 |
| `p1-124-19.png` | 54 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7e4482f8468f4657aa76e08100e363d1~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=800&h=288&s=40856&e=png&b=181818` | 细讲：REPL 与交互式调试 |
| `p1-124-20.gif` | 54 | 早期第 1 部分拆章稿 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/981e59361f9e45b0b425cdedcf8e0bd3~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1234&h=718&s=96689&e=gif&f=26&b=191919` | 细讲：REPL 与交互式调试 |
| `p1-124-21.gif` | 54 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4d9ffa40680b4004a7f84bba633b0524~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1572&h=764&s=319655&e=gif&f=42&b=191919` | 细讲：REPL 与交互式调试 |
| `p1-124-22.png` | 54 | 早期第 1 部分拆章稿 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7adf2d8d4d024957b788c25fd46cf2af~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=482&h=272&s=27250&e=png&b=1f1f1f` | 细讲：REPL 与交互式调试 |
| `p1-124-23.png` | 54 | 早期第 1 部分拆章稿 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e8da4ff55b144c98b61c6a4ab7af0873~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=924&h=114&s=25935&e=png&b=202020` | 细讲：REPL 与交互式调试 |

## 六、文件上传与下载章节补充的公开网络图片

第 106–110 章（multipart、multer、大文件分片上传、分片下载和流式下载）在补写时从早期上传教程稿件引用的掘金图片 CDN 下载了 88 张公开图片。
它们用于展示请求体分段、multer 运行结果、分片上传交互和流式下载的实验截图。
原始文章页未在仓库中完整记录，下表登记原始图片地址；原图水印与署名未删除。

| 本地文件 | 章节 | 来源 | 原始图片地址 | 用途与说明 |
| --- | --- | --- | --- | --- |
| `66-multipart-01.png` | 106 | 早期上传教程稿件 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4081f20c201849e3ac9a2e27e4e461dc~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `66-multipart-02.png` | 106 | 早期上传教程稿件 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/76cefb7b228543e29e1702c2ac70044f~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `66-multipart-03.png` | 106、107 | 早期上传教程稿件 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f7c34f46db274df6bc550055de2135ae~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-01.png` | 107 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/882bb2b261dc498e9c86eac064e9b71d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=928&h=658&s=268268&e=png&b=010101` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-02.png` | 107 | 早期上传教程稿件 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3c4eb5949e5c4db58be3a5e609a9cfec~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-03.png` | 107 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/753d11400bb24de990c88aed2747e5b7~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1102&h=434&s=101648&e=png&b=1f1f1f` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-04.png` | 107 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/880bed6b418146429c3ffefcf9fd122d~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-05.png` | 107 | 早期上传教程稿件 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/79133c8d30e24ac697a70f77a89beade~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-06.png` | 107 | 早期上传教程稿件 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e926c1cac43e4e7582582f3df856bc4b~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-07.png` | 107 | 早期上传教程稿件 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/94658887fadf4555ad96831b807e7161~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-08.png` | 107 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/205af2332049409c99314f874019dcca~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-09.png` | 107 | 早期上传教程稿件 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a613787305044330a21da8819748e3a1~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-10.png` | 107 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ecb670f0f7c74247ae5d28ed67ba3b22~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-11.png` | 107 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6a9c49812e6347ea85448ef02c47ecf6~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-12.png` | 107 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b18c4423b6f944588a6ed526493d98d0~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-13.png` | 107 | 早期上传教程稿件 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/70f7d2696cf74b92bc7717cb97e56b54~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-14.png` | 107 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0ec1738c231b404f987188d0a889d8d7~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-15.png` | 107 | 早期上传教程稿件 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d4c8d3a72bf5409b9063e63a4bab4b82~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-16.png` | 107 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2cf97274ab374920ae7ad7cef44c3782~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-17.png` | 107 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f718fcfe8b1a40c983afcf6819374eb9~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-18.png` | 107 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/88bfd8c8b8f54580b58c424d663465eb~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-19.png` | 107 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/99c9bc9118334a67b02ec3f988e6ea3d~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-20.png` | 107 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/13e71610bb544aa3bfa3660c1e89f588~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-21.png` | 107 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4192a44fd2bd4116ba72c6f5b84ca935~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-22.png` | 107 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/503b8d783e364a1d86f4e54dcae7a74a~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-23.png` | 107 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e3399d79b81e413d8afbeab48e1e9b58~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-24.png` | 107 | 早期上传教程稿件 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/eb21c5bd18524ad682bb1963447a1213~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-25.png` | 107 | 早期上传教程稿件 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e3c9e71974a24148872514e620c68491~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-26.png` | 107 | 早期上传教程稿件 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fe54b13c46c644648d512d1d7a695d51~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-27.png` | 107 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f92f91e62e20429f8385ecfa94f46cbe~tplv-k3u1fbpfcp-watermark.image?` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-28.png` | 107 | 早期上传教程稿件 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c42affeadb6d4d7885ba4223fe8b6b49~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=954&h=656&s=50009&e=png&b=fefdfd` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-29.png` | 107 | 早期上传教程稿件 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/20e190a20da341198e36f7e45060d1b1~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=742&h=356&s=19427&e=png&b=ffffff` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-30.png` | 107 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b363bfe995714131b0f25dea6ad18822~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1302&h=302&s=29501&e=png&b=ffffff` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-31.png` | 107 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d4a4d64a83884b6c8670c4ed09ccd716~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=842&h=514&s=38047&e=png&b=ffffff` | 文件上传/下载章节的公开示例截图或示意图 |
| `67-multer-32.png` | 107 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a4b44d3c76ae4c1ca38230fd09f5770e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1778&h=936&s=296704&e=png&b=fefefe` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-01.png` | 108 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3f2e069a81ba4d75a7c92f010adfe644~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1440&h=836&s=405486&e=png&b=fdfdfd` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-02.png` | 108 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e06f7d7e18b04eb5812223cc20025027~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=460&h=604&s=24207&e=png&b=fefbfb` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-03.png` | 108 | 早期上传教程稿件 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e8b1015bdc6349238bb7a18b1b2c6095~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=606&h=844&s=53296&e=png&b=fefaf9` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-04.png` | 108 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5a75a0f31cca4bf98954655488a1b8b0~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1522&h=686&s=93393&e=png&b=f9f9f9` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-05.png` | 108 | 早期上传教程稿件 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b339e52f61984a4dba01e75a5dcc370f~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1524&h=244&s=63895&e=png&b=fdfdfd` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-06.png` | 108 | 早期上传教程稿件 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5e2bce0816bb4e54ac46f363c600aab8~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1958&h=1200&s=271917&e=png&b=fefefe` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-07.png` | 108 | 早期上传教程稿件 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/50562833c5cb4297998e3803536ab369~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1020&h=688&s=176132&e=png&b=010101` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-08.png` | 108 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fad550c256f04e8bbca80d126271cbfe~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1318&h=856&s=192796&e=png&b=1f1f1f` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-09.png` | 108 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/80387470962c48f0a0385c50da74dff4~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=878&h=402&s=77339&e=png&b=1f1f1f` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-10.png` | 108 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/963cad3215e74adda04408c2e8b18e89~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=760&h=614&s=94942&e=png&b=181818` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-11.png` | 108 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b4ad8f16478246868e4c5d6a5fb12f0c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=700&h=410&s=26857&e=png&b=fefefe` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-12.gif` | 108 | 早期上传教程稿件 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/480c15d09dc044659723b175cb8d4fd0~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1572&h=1020&s=1136212&e=gif&f=42&b=fdfdfd` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-13.png` | 108 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2171fb3efe294ae384b5ba54ce40e051~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1730&h=1232&s=361371&e=png&b=191919` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-14.png` | 108 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/68fbe48d17cc428497d0483a1405a79e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=846&h=564&s=204232&e=png&b=fefefe` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-15.gif` | 108 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/43d077a6f685449b9cf5087d3629c3ce~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1606&h=1102&s=1031020&e=gif&f=31&b=fefefe` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-16.png` | 108 | 早期上传教程稿件 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/096df6ae3eeb4508bc83867423fb33a0~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1306&h=1346&s=315887&e=png&b=181818` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-17.png` | 108 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/09835fc0320b4edd9985e61a19ef5b94~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=530&h=100&s=18743&e=png&b=fefdfd` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-18.png` | 108 | 早期上传教程稿件 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6a69d360cd314fa6becb5ad96488f266~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1512&h=1198&s=276105&e=png&b=191919` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-19.png` | 108 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dcd76b0568f54cf09d779b819fbd220c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1044&h=900&s=176091&e=png&b=1f1f1f` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-20.png` | 108 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0d0870734f674c8990672228814432e7~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=486&h=416&s=40728&e=png&b=181818` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-21.png` | 108 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3105597f454d4cf1baff08949c6016ce~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=804&h=220&s=19364&e=png&b=ffffff` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-22.png` | 108 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7ebc3c0c4a2143cf9a37676f40937415~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1816&h=1050&s=450395&e=png&b=1d1d1d` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-23.png` | 108 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/847eb844a2204e08888d084cdb18bff8~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=898&h=284&s=23027&e=png&b=ffffff` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-24.png` | 108 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bd9e36416e4f4b86ba54303de9936964~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1838&h=1054&s=487249&e=png&b=1d1d1d` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-25.png` | 108 | 早期上传教程稿件 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/741d40da15414716b4cb07f15390e025~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=814&h=786&s=122018&e=png&b=202020` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-26.png` | 108 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5da3ccb6b0bc4b40bc724560618895ca~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1176&h=918&s=200174&e=png&b=1f1f1f` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-27.gif` | 108 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/faeb926af8e34efeb7001d020fd6d447~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1802&h=1172&s=2346315&e=gif&f=70&b=181818` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-28.png` | 108 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d535852ecbb24d72bbbf68fec7980269~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1166&h=648&s=114159&e=png&b=f7f7f7` | 文件上传/下载章节的公开示例截图或示意图 |
| `68-chunked-29.png` | 108、110 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/896de2622dbf4b5a8f110388f91fee51~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2028&h=1046&s=285258&e=png&b=fefefe` | 文件上传/下载章节的公开示例截图或示意图 |
| `69-range-01.png` | 109、110 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0164a3f47d74484ebb80a0e5ebe570c1~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1912&h=552&s=107753&e=png&b=ffffff` | 文件上传/下载章节的公开示例截图或示意图 |
| `69-range-02.gif` | 109、110 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c6ce5db01d2343458c0452d03eb5eed2~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1754&h=790&s=204649&e=gif&f=23&b=fefefe` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-01.png` | 110 | 早期上传教程稿件 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cd350a368f95466282163b0d59537196~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=848&h=686&s=160615&e=png&b=010101` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-02.gif` | 110 | 早期上传教程稿件 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e6ca7548308b43d3902b0277d094d8ec~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1716&h=732&s=201634&e=gif&f=20&b=fdfdfd` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-03.png` | 110 | 早期上传教程稿件 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6876968033b44759a5a97f4eeedce012~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1088&h=316&s=63926&e=png&b=fefefe` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-04.gif` | 110 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c840647e73394dd99865a821a717d37e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1716&h=732&s=395017&e=gif&f=34&b=fefefe` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-05.png` | 110 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/08d00a6f9c854b23a1eb930972ca30f1~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1916&h=508&s=109188&e=png&b=ffffff` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-06.png` | 110 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7cf7c87433d840b5bd2e4f90db39080f~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1046&h=434&s=74033&e=png&b=202020` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-07.gif` | 110 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e2d36625c8e74638839a562bf23af984~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1548&h=574&s=325813&e=gif&f=31&b=fefefe` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-08.png` | 110 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a0f06d1eb15d41fb80032ebdfff3019e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1924&h=550&s=120317&e=png&b=fefefe` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-09.png` | 110 | 早期上传教程稿件 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7803b8ec2c3642efaeb2721bbb2ef773~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1916&h=516&s=116600&e=png&b=fefefe` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-10.png` | 110 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/decd175f0cd7443599ba8da676a63a72~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1316&h=462&s=74880&e=png&b=fefefe` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-11.png` | 110 | 早期上传教程稿件 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dc7ab892b6114efe832d5f78b8275cbd~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1796&h=1138&e=png&b=081121` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-12.png` | 110 | 早期上传教程稿件 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3345ccfb87f644bf9be1b3b3c1da5869~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=292&h=290&e=png&b=971900` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-13.png` | 110 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a7a614404c334bd2a714efa53fb16947~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1344&h=848&s=111555&e=png&b=fafafa` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-14.png` | 110 | 早期上传教程稿件 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a012fc36cbe14b5faa434c295ed8df6b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1436&h=508&e=png&b=f2f2f2` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-15.png` | 110 | 早期上传教程稿件 | `https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fac9aaa51b434bbeaa18a143646a85fa~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1864&h=466&e=png&b=e6e5fe` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-16.png` | 110 | 早期上传教程稿件 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ad9595c45eef4fe8ada1c7f7ca84e420~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1990&h=1128&s=300985&e=png&b=fafafa` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-17.png` | 110 | 早期上传教程稿件 | `https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3480efd1fcfb4f0db8355cbab123a911~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1842&h=422&s=153670&e=png&b=f0e8de` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-18.png` | 110 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/eff8facd2f034e8fb1ec39921a034487~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=960&h=620&s=107262&e=png&b=fefefe` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-19.png` | 110 | 早期上传教程稿件 | `https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/eb5607ab0ab046c3b86cc82d6bb7578b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1848&h=1106&s=287818&e=png&b=fcfcfc` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-20.png` | 110 | 早期上传教程稿件 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/99743aae8c434d318b3fe3b5f9c8e05d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=346&h=214&s=12664&e=png&b=ffffff` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-21.png` | 110 | 早期上传教程稿件 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a17f70d2588a4e59aff0f6212760e459~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1942&h=1040&s=277544&e=png&b=f9f9f9` | 文件上传/下载章节的公开示例截图或示意图 |
| `70-stream-22.png` | 110 | 早期上传教程稿件 | `https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/951a6246405c4b58b5b54ceaab2dd928~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1006&h=456&s=95703&e=png&b=fefefe` | 文件上传/下载章节的公开示例截图或示意图 |
| `0102-1-startup-flow.svg` | 2 | 本教程自绘 | — | 从启动脚本到 HTTP 监听的启动顺序 |
| `0103-1-entry-module.svg` | 3、4、9、深入篇 06 | 本教程自绘 | — | 入口文件、根模块与功能模块的职责 |
| `0104-1-route-match.svg` | 4 | 本教程自绘 | — | 控制器前缀、方法路径、路径参数与静态路由优先匹配 |
| `0105-1-request-inputs.svg` | 5 | 本教程自绘 | — | 路径、查询串与请求体分别通过不同装饰器进入控制器 |
| `0105-2-create-flow.svg` | 5 | 本教程自绘 | — | JSON 请求体解析、运行时检查与创建成功或失败的分支 |
| `0106-1-http-methods.svg` | 6 | 本教程自绘 | — | GET、POST、PUT、PATCH、DELETE 对会议室资源的动作与幂等性 |
| `0106-2-put-vs-patch.svg` | 6 | 本教程自绘 | — | PUT 完整替换与 PATCH 只修改出现字段的差别 |
| `0107-1-response-modes.svg` | 7 | 本教程自绘 | — | 标准返回、passthrough 与完全手动响应三种方式 |
| `0108-1-service-split.svg` | 8 | 本教程自绘 | — | 将路由与响应保留在控制器，把会议室数据和业务规则移入 Service |
| `0110-1-di-token.svg` | 10 | 本教程自绘 | — | 类 token 与 Symbol token 查找 Provider 并注入构造器 |
| `0111-1-exception-flow.svg` | 11 | 本教程自绘 | — | 内置 HTTP 异常与普通 Error 经过 Nest 异常处理层生成响应 |
| `0108-1-status-decision.svg` | 7、11 | 本教程自绘 | — | 按处理结果选择状态码 |
| `0109-1-conditional-request.svg` | 9 | 本教程自绘 | — | ETag 与 `If-None-Match` 的 304/200 分支 |
| `0110-1-version-negotiation.svg` | 10 | 本教程自绘 | — | 路由前缀、版本与内容协商的分工 |
| `0110-2-version-routing.svg` | 10 | 本教程自绘 | — | 不同接口版本的请求进入不同契约 |
| `0210-1-provider-scope.svg` | 进阶篇 01-05 | 本教程自绘 | — | 单例、请求和临时作用域的创建与释放范围 |
| `0212-1-config-load.svg` | 进阶篇 01-04 | 本教程自绘 | — | 配置从环境变量到业务模块的校验流程 |
| `0212-2-config-failure.svg` | 进阶篇 01-04 | 本教程自绘 | — | 启动校验与请求到达后才报错的差别 |
| `0201-1-module-visibility.svg` | 进阶篇 01-01 | 本教程自绘 | — | `imports` 与 `exports` 控制模块间 Provider 可见范围 |
| `0202-1-async-provider.svg` | 进阶篇 01-02 | 本教程自绘 | — | 异步工厂完成后才创建依赖它的业务对象 |
| `0203-1-dynamic-module.svg` | 进阶篇 01-03 | 本教程自绘 | — | 动态模块方法把导入参数变成 Provider 登记 |
| `0203-2-register-lifecycle.svg` | 进阶篇 01-03 | 本教程自绘 | — | 同步注册与异步注册准备选项的时机差别 |
| `0205-1-request-scope-propagation.svg` | 进阶篇 01-05 | 本教程自绘 | — | 请求作用域沿注入链向上传播 |
| `0205-2-optional-dependency.svg` | 进阶篇 01-05 | 本教程自绘 | — | `@Optional` 允许依赖缺席，业务仍负责降级 |
| `0206-1-lifecycle-resources.svg` | 进阶篇 01-06 | 本教程自绘 | — | 启动、停止新任务、关闭 HTTP 与释放资源的阶段分工 |
| `0207-1-circular-dependency.svg` | 进阶篇 01-07 | 本教程自绘 | — | 两个构造器互相等待形成依赖环 |
| `0207-2-extract-lookup.svg` | 进阶篇 01-07 | 本教程自绘 | — | 抽出共同查询服务后依赖图恢复单向 |
| `0208-1-prefix-version.svg` | 进阶篇 01-08 | 本教程自绘 | — | 全局前缀、API 版本与资源路径的组成关系 |
| `0208-2-version-routing.svg` | 进阶篇 01-08 | 本教程自绘 | — | 同一会议室资源为 v1 与 v2 生成不同字段 |
| `0209-1-router-module.svg` | 进阶篇 01-09 | 本教程自绘 | — | `RouterModule` 为模块增加独立挂载路径 |
| `0209-2-global-vs-router.svg` | 进阶篇 01-09 | 本教程自绘 | — | 全局前缀、版本与模块前缀的叠加关系 |
| `0214-1-container-discovery.svg` | 21 | 本教程自绘 | — | `ModuleRef`、`DiscoveryService` 与懒加载的边界 |
| `0141-1-request-timeline.svg` | 44 | 本教程自绘 | — | 创建预订请求经过的处理层与失败出口 |

## 七、当前主线未引用的历史素材

以下 18 个文件是早期扩展稿留下、当前 122 章正文未引用的本地素材。
它们保留在 `assets/` 中，不删除、不并入主线，也不作为当前正文的图片依据。
`25-upload-pipeline.png`（自绘）与 `p1-098-01.gif`（补充网络图片）分别在上方对应表中标记为“未引用”。
这些历史素材的外部来源未在仓库中完整记录，不虚构出处。

`0611-1-one-database.svg`、`09-zod-validation.png`、`1106-1-aliyun-message.png`、`1106-1-aliyun-sms-flow.svg`、`1106-2-aliyun-sms-api.svg`、`12-docker-what.png`、`13-docker-container-run.png`、`14-docker-network.png`、`2001-1-idempotency-flow.svg`、`2101-1-otel-pipeline.svg`、`2102-1-span-tree.svg`、`2103-1-metrics-pipeline.svg`、`2105-1-error-flow.svg`、`2106-1-burn-rate.svg`、`2107-1-cicd-pipeline.svg`、`50-redis-data-types.jpg`、`52-redis-stream.png`、`65-otel-pipeline.png`。
