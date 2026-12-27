# 第二章 Redis 安装

Redis Open Source 当前主要通过 Docker、Linux 软件包和 macOS Homebrew 安装。Windows 原生环境没有官方 Redis Open Source 服务端，官方推荐使用 Docker Desktop 运行 Linux 容器；官方合作伙伴 Memurai 提供 Windows 兼容版本。

本章以 Redis 8.12.2 为例。安装前先确认端口 6379 没有被其他程序占用，并准备好持久化数据目录。

## 使用 Docker 启动

Docker 是官方推荐的快速启动方式。Windows 用户需要先让 Docker Desktop 使用 Linux 容器。

```bash
$ docker run -d \
  --name redis \
  -p 6379:6379 \
  -v redis-data:/data \
  redis:8.12.2
```

`-d` 在后台运行容器，`--name redis` 指定名称，`-p 6379:6379` 开放宿主机端口，`-v redis-data:/data` 把数据写入命名卷。删除容器后，命名卷中的数据仍然保留。

容器启动后可以直接使用容器内的客户端：

```bash
$ docker exec -it redis redis-cli
127.0.0.1:6379> PING
PONG
```

如果本机已安装 `redis-cli`，也可以执行 `redis-cli -h 127.0.0.1 -p 6379`。以下命令检查容器状态和日志：

```bash
$ docker ps --filter name=redis
$ docker logs redis
```

停止容器使用 `docker stop redis`，再次启动使用 `docker start redis`。删除容器使用 `docker rm -f redis`；需要同时删除数据卷时，再执行 `docker volume rm redis-data`。删除数据卷会永久清除数据，操作前要先确认。

### 挂载配置文件

准备一个本地目录保存 `redis.conf`，启动时把目录映射到容器并指定配置文件：

```bash
$ docker run -d \
  --name redis \
  -p 6379:6379 \
  -v "$PWD/conf:/usr/local/etc/redis" \
  -v redis-data:/data \
  redis:8.12.2 \
  redis-server /usr/local/etc/redis/redis.conf
```

容器中的 `/data` 是可写数据目录，配置中的 `dir`、AOF 目录和 RDB 文件应指向这里。挂载的配置目录要允许 Redis 读取；如果启用了 `CONFIG REWRITE`，配置目录还需要可写。

### 自定义镜像

也可以把配置文件写进镜像：

```dockerfile
FROM redis:8.12.2
COPY redis.conf /usr/local/etc/redis/redis.conf
CMD ["redis-server", "/usr/local/etc/redis/redis.conf"]
```

配置随镜像版本发布，适合固定部署；运行期修改配置时，`CONFIG REWRITE` 不会修改镜像层，需要把配置放在挂载卷中。

## Ubuntu 与 Debian：APT

官方 APT 仓库提供 Redis Open Source 和 `redis-tools`。添加仓库前要使用当前签名密钥地址 `https://packages.redis.io/keys/deb`。

```bash
$ sudo apt-get install lsb-release curl gpg
$ curl -fsSL https://packages.redis.io/keys/deb \
  | sudo gpg --dearmor --yes \
  -o /usr/share/keyrings/redis-archive-keyring.gpg
$ sudo chmod 644 /usr/share/keyrings/redis-archive-keyring.gpg
$ echo "deb [signed-by=/usr/share/keyrings/redis-archive-keyring.gpg] https://packages.redis.io/deb $(lsb_release -cs) main" \
  | sudo tee /etc/apt/sources.list.d/redis.list
$ sudo apt-get update
$ sudo apt-get install redis
```

安装后检查服务状态：

```bash
$ sudo systemctl status redis-server
$ redis-cli PING
```

服务没有启动时，执行 `sudo systemctl enable redis-server` 和 `sudo systemctl start redis-server`。旧安装如果仍引用 `https://packages.redis.io/gpg`，需要删除旧密钥和旧源配置，再按上面的步骤添加新密钥。官方公告说明旧签名密钥已被撤销。

需要固定版本时，先查看仓库中的候选版本：

```bash
$ apt policy redis
```

再指定完整版本安装 `redis`、`redis-server`、`redis-sentinel` 和 `redis-tools`。包版本包含发行版前缀和仓库后缀，必须使用 `apt policy` 显示的实际版本号。

## Rocky Linux 与 AlmaLinux：RPM

导入官方 RPM 仓库密钥，并选择与系统匹配的仓库目录。Rocky Linux 9 的配置如下：

```bash
$ curl -fsSL https://packages.redis.io/keys/rpm -o /tmp/redis-rpm.asc
$ gpg --show-keys /tmp/redis-rpm.asc
$ sudo rpm --import /tmp/redis-rpm.asc
```

写入仓库配置：

```ini
[Redis]
name=Redis
baseurl=https://packages.redis.io/rpm/rockylinux9
enabled=1
gpgcheck=1
gpgkey=https://packages.redis.io/keys/rpm
```

把内容保存为 `/etc/yum.repos.d/redis.repo`，然后安装：

```bash
$ sudo dnf install -y redis
$ sudo systemctl enable redis
$ sudo systemctl start redis
```

Rocky Linux 8、AlmaLinux 8 和 9 使用相同步骤，只需把 `baseurl` 中的系统目录换成 `rockylinux8`、`almalinux8` 或 `almalinux9`。旧密钥指纹如果仍在系统密钥环中，应按照官方说明删除后再导入新密钥。

## Ubuntu：Snap

Snap 版本由 Ubuntu 软件包管理。先安装 Redis 命令行工具，再安装服务：

```bash
$ sudo apt update
$ sudo apt install redis-tools
$ sudo snap install redis
```

Snap 安装后会自动启动并设置开机启动。使用 `redis-cli` 执行 `PING` 检查。若本机还安装过 APT 版本，需要确认当前连接的是目标实例，避免两个服务占用同一端口。

## macOS：Homebrew

先安装 Homebrew，再安装 `redis` formula：

```bash
$ brew install redis
$ brew services start redis
```

Homebrew 会安装最新的 Redis Open Source，并包含 Search、JSON、时间序列、概率数据结构和向量集合组件。8.10.1 之前通过该 formula 安装的版本不包含这些额外组件。

不作为后台服务运行时，可以直接用配置文件启动：

```bash
$ redis-server "$(brew --prefix)/etc/redis.conf"
```

配置目录位于 `$(brew --prefix)/etc/`。Homebrew 升级不会覆盖已经修改的 `redis.conf`，而是把新默认文件写到 `redis.conf.default`。升级后可以比较两个文件，备份旧配置，再把需要保留的修改合并到新配置。

检查服务：

```bash
$ redis-cli PING
$ redis-cli MODULE LIST
```

`MODULE LIST` 可以确认当前配置加载了哪些模块。停止后台服务使用 `brew services stop redis`。直接启动的实例可以用 `redis-cli SHUTDOWN` 关闭。

## Windows：Docker 与 Memurai

在 Windows 上安装 Docker Desktop，并切换到 Linux 容器后，在 PowerShell 中运行与前面相同的 Docker 命令：

```powershell
docker run -d --name redis -p 6379:6379 redis:8.12.2
```

连接容器内客户端：

```powershell
docker exec -it redis redis-cli
```

Memurai 是官方 Windows 兼容合作伙伴。当前官方文档说明，通过 Memurai 提供 Redis Open Source 8.2 RC1 的预览。生产环境选择 Memurai 时，要核对它支持的 Redis 版本、命令和许可条款。

## 从源码构建

Redis 源码主要依赖 C 编译器和 libc。下载稳定版源码并编译：

```bash
$ wget https://download.redis.io/redis-stable.tar.gz
$ tar -xzvf redis-stable.tar.gz
$ cd redis-stable
$ make
```

编译成功后，`src` 目录包含 `redis-server`、`redis-cli`、`redis-benchmark` 等程序。把程序安装到 `/usr/local/bin`：

```bash
$ sudo make install
```

需要 TLS 时，先安装 OpenSSL 开发库，再编译：

```bash
$ make BUILD_TLS=yes
```

只构建客户端可以减少编译时间：

```bash
$ make redis-cli
```

从源码启动测试实例时，可以直接运行 `redis-server`。这种方式使用内置默认配置，适合开发和测试。长期运行时应指定配置文件，并由 systemd、容器编排或进程管理器托管。

## 单独安装 redis-cli

只需要连接远程 Redis 时，Linux 和 macOS 可以安装独立的静态 `redis-cli`。该方法支持 `x86_64` 和 `arm64`，不支持原生 Windows。

```bash
$ curl -fsSL https://packages.redis.io/redis-cli/install.sh | sh
```

脚本会校验 SHA-256 并安装到 `/usr/local/bin`，目录不可写时安装到 `~/.local/bin`。运行前应先查看脚本内容：

```bash
$ curl -fsSL https://packages.redis.io/redis-cli/install.sh
```

安装指定版本或目录时，通过环境变量传入：

```bash
$ curl -fsSL https://packages.redis.io/redis-cli/install.sh \
  | REDIS_CLI_VERSION=8.12.2 sh
$ curl -fsSL https://packages.redis.io/redis-cli/install.sh \
  | REDIS_CLI_INSTALL_DIR="$HOME/bin" sh
```

## 安装后的验证

先检查版本和连接：

```bash
$ redis-server --version
$ redis-cli --version
$ redis-cli PING
```

`PING` 返回 `PONG` 表示服务器已完成协议握手并能处理命令。再读取服务器信息中的版本和运行模式：

```bash
$ redis-cli INFO server
```

`INFO server` 会显示 `redis_version`、`redis_mode`、`os`、`tcp_port` 等字段。用 `CONFIG GET dir` 和 `CONFIG GET dbfilename` 确认持久化文件路径，避免恢复数据时找错目录。

## 常见安装问题

`bind: Address already in use` 表示端口已被占用。先执行 `ss -ltnp` 或 `lsof -i :6379` 找到占用进程，停止旧实例，或在配置中改用其他端口。Docker 端口冲突时，修改 `-p` 的宿主机一侧，例如 `-p 6380:6379`。

服务启动后立刻退出时，查看日志 `journalctl -u redis-server`、`docker logs redis`，或直接运行 `redis-server /path/redis.conf` 查看前台错误。常见原因是配置指令拼写错误、目录没有写权限、TLS 证书路径不正确，或端口和 `bind` 地址冲突。

容器测试中把 `daemonize` 设为 `yes` 会让主进程退出，容器随之停止。容器内应保持 `daemonize no`，由 Docker 管理进程生命周期。

## 升级与回滚

升级前先备份 RDB、AOF 目录和配置文件，并阅读目标版本发布说明。单机升级要停止写入、保存数据、替换程序、验证启动和键数量。集群升级需要逐个处理副本和主节点，不能同时重启全部主节点。

回滚需要可用的旧程序包、旧配置和升级前的数据备份。Redis 新版本的 RDB 或 AOF 格式不保证能被旧版本读取，所以不能只替换程序。升级演练必须在隔离环境中验证恢复流程。
