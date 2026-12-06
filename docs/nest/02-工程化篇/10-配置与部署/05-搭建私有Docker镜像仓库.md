# 10.05 搭建私有 Docker 镜像仓库

镜像构建出来，只躺在你机器上。要让 CI 构建、让服务器拉取，就得有一个“所有机器都能访问、只让自家人访问”的仓库。

这一节从零起一个 `registry:3`：先把 TLS 和认证跑通，再走一遍 push/pull，最后处理磁盘回收和 CI。读完你能判断什么时候继续用 registry，什么时候该换 Harbor。

## 先选路：registry 还是 Harbor

私有仓库的需求只有三条：不能让公网随便拉、CI 和服务器能自动登录、磁盘能回收。三条之外还有一个隐性需求：镜像地址要稳定，跨机器必须带仓库域名。

| 方案 | 起步成本 | 认证/权限 | 适合 |
| --- | --- | --- | --- |
| Docker Hub 私有仓库 | 0 | 账号 + token | 个人玩具、公开镜像 |
| 云厂商托管 | 低 | 云 IAM、临时凭证 | 已在用该云、团队协作 |
| 自建 `registry:3` | 10 分钟 | htpasswd 单账号或反代接 OIDC | 1～3 人、镜像几十个 |
| 自建 Harbor | 半天 | 项目级 RBAC、机器人账号、配额 | 团队、需要审计与扫描 |

上面的表里，个人 VPS 和三五人团队用 `registry:3` 就够了。它只有“一个账号、平铺所有仓库”，没有项目隔离、配额和漏洞扫描。等出现下面任意一条，再换 Harbor：

- 要让前端组只能推 `web/`、后端只能推 `api/`；
- 要按项目设存储配额；
- 要镜像漏洞扫描和保留策略；
- 要让 CI 用机器人账号，而不是人的密码。

Harbor 对内存敏感。6 GB 的机器上跑 Harbor + PostgreSQL + Redis + 业务 API，压测时很容易被 OOM Killer 带走容器。先用 registry 把流程跑顺，等真的需要权限和审计时再换。

## 十分钟起一个 registry

目录放在 `/srv/registry`，和业务 Compose 分开，避免 `docker compose down` 把仓库也带下去：

```bash
sudo mkdir -p /srv/registry/{data,auth,certs}
cd /srv/registry
```

上面这条命令建三个目录：`data` 存镜像层，`auth` 存账号，`certs` 存证书。三者都要持久化，不能跟容器一起删。

先造账号。`htpasswd` 不用额外装，借 `httpd` 镜像里的工具生成：

```bash
docker run --rm --entrypoint htpasswd httpd:2 \
  -Bbn deploy '换成你的强密码' > auth/htpasswd
ls -l auth/htpasswd
# 【预期输出】deploy:$2y$05$... 这样一行
```

上面这段用 `-B` 生成 bcrypt 哈希，`-n` 输出到标准输出，`-b` 从参数取密码。文件里不能出现明文密码。

再签证书。没有域名、没有备案也能先跑：用 IP 签一张自签证书，把 IP 写进 SAN：

```bash
cd /srv/registry/certs
openssl req -x509 -nodes -days 825 -newkey rsa:2048 \
  -keyout registry.key -out registry.crt \
  -subj "/CN=你的服务器IP" \
  -addext "subjectAltName=IP:你的服务器IP"
```

上面这段生成自签证书。`subjectAltName` 必须包含客户端实际访问的地址，否则 Docker 会报 `certificate signed by unknown authority` 或主机名不匹配。

`compose.yaml` 把三样东西挂进去：

```yaml
name: registry

services:
  registry:
    image: registry:3
    container_name: registry
    restart: unless-stopped
    ports:
      - "127.0.0.1:5000:5000"
    environment:
      REGISTRY_HTTP_ADDR: 0.0.0.0:5000
      REGISTRY_STORAGE_DELETE_ENABLED: "true"
      REGISTRY_AUTH: htpasswd
      REGISTRY_AUTH_HTPASSWD_REALM: "Registry Realm"
      REGISTRY_AUTH_HTPASSWD_PATH: /auth/htpasswd
      REGISTRY_HTTP_TLS_CERTIFICATE: /certs/registry.crt
      REGISTRY_HTTP_TLS_KEY: /certs/registry.key
    volumes:
      - ./data:/var/lib/registry
      - ./auth:/auth:ro
      - ./certs:/certs:ro
```

上面这段先只监听 `127.0.0.1:5000`，等反向代理配好再决定是否对外。`data` 是镜像层本体，必须持久化；`auth` 和 `certs` 只读挂载。`REGISTRY_STORAGE_DELETE_ENABLED` 不开，后面的删 manifest 和 GC 都没有意义。

启动后验证：

```bash
docker compose up -d
docker compose logs -f registry
# 【预期输出】listening on [::]:5000

curl -k https://127.0.0.1:5000/v2/
# 【预期输出】401 Unauthorized
```

上面第二行返回 401 是好事。它表示服务活着，但要凭证。返回 200 反而说明认证漏配了。

## push、pull 与磁盘回收

镜像名的结构是 `仓库地址/命名空间/仓库名:标签`。只有第一段是域名时，Docker 才走远端；否则默认当成 Docker Hub。

![镜像仓库的 push 与 pull](../../assets/1005-1-registry-push-pull.png)

> **图 10.05-1** 镜像由 Dockerfile 构建，push 到 Registry，服务器再 pull 下来运行。私有仓库只是把中间的 Registry 换成自己的地址。来源：[Coding Shuttle](https://www.codingshuttle.com/docker-handbook/docker-registry)

先让本机信任自签证书：

```bash
sudo mkdir -p /etc/docker/certs.d/你的服务器IP:5000
sudo cp registry.crt /etc/docker/certs.d/你的服务器IP:5000/ca.crt
```

上面这段的路径规则是固定的：`/etc/docker/certs.d/<地址>/ca.crt`。macOS 和 Windows 桌面版可以在 Docker Engine 设置里加 `insecure-registries`，或把 CA 导入系统钥匙串。

然后登录、打标签、推送：

```bash
docker login 你的服务器IP:5000 -u deploy
docker tag meeting-booking-api:1.0.0 \
  你的服务器IP:5000/meeting/meeting-booking-api:1.0.0
docker push 你的服务器IP:5000/meeting/meeting-booking-api:1.0.0
```

上面三条命令里，`docker login` 的凭证默认存在 `~/.docker/config.json`；`docker tag` 只是给本地镜像加一个远端名字；`docker push` 会逐层上传，已存在的层显示 `Layer already exists`。这说明层复用生效，改了应用代码只上传变动的那一层。

服务器侧只需要 `docker login` 一次，之后 `docker compose pull` 即可。

删镜像是最容易踩的坑：删 tag 只是删指针，层数据还在。要两步：

```bash
curl -k -u deploy:密码 -X DELETE \
  https://你的服务器IP:5000/v2/meeting/meeting-booking-api/manifests/sha256:xxxx

docker compose stop registry
docker run --rm -v /srv/registry/data:/var/lib/registry registry:3 \
  garbage-collect --dry-run --delete-untagged /etc/distribution/config.yml
```

上面第一段删 manifest，第二段做可达性分析，`--dry-run` 只打印能省多少。确认无误去掉 `--dry-run` 再跑一次，然后 `du -sh /srv/registry/data` 对比。

GC 期间必须停写。官方要求只读或停机，因为回收的同时有人 push，新写的 blob 还没被任何 manifest 引用，会被当成垃圾删掉，镜像直接损坏。放凌晨 cron，把“停服务 → GC → 起服务”写成脚本：

```bash
cd /srv/registry
docker compose stop registry
docker run --rm -v /srv/registry/data:/var/lib/registry registry:3 \
  garbage-collect --delete-untagged /etc/distribution/config.yml \
  >> /var/log/registry-gc.log 2>&1
docker compose start registry
```

上面这段可以挂到 `crontab`。脚本里不要漏掉 `start`，否则仓库会一直停着。

理解 manifest、config 和 blob 的关系，前面这些“为什么”就能自己推出来：

- blob 是真正的数据块，按内容寻址，文件名就是 `sha256(内容)`；
- manifest 是一份 JSON，列出 config 和各层 blob 的 digest；
- tag 是可读名字，指向某个 manifest digest。

所以删 tag 只删了“名字 → manifest”的映射，manifest 和 blob 还在。GC 从所有还存在的 manifest 出发做可达性分析，回收没人引用的 blob。

还有一个安全推论：密钥进了层就永远在仓库里。`config.json` 记录了构建历史，`ENV`、`ARG`、`COPY` 进去的文件都在层里。哪怕下一个 commit 删掉了，旧层仍然可以被拉下来。密钥只能通过 `--mount=type=secret` 或运行时注入，`.dockerignore` 要挡住 `.env`、`*.pem`。

## 对外、CI 与多架构

把 5000 端口直接暴露到公网不是好主意。TLS 轮换、限流、审计都要在仓库里再做一遍。用 Nginx 挡一层，仓库只监听回环：

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name registry.example.net;

    ssl_certificate     /etc/nginx/certs/registry.crt;
    ssl_certificate_key /etc/nginx/certs/registry.key;

    client_max_body_size 0;
    proxy_request_buffering off;

    location / {
        proxy_pass http://127.0.0.1:5000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

上面这段里，`client_max_body_size 0` 表示不限制上传体积，镜像层动辄上百 MB；漏了会得到 `413 Request Entity Too Large`。`proxy_request_buffering off` 让 Nginx 边收边转，否则大层会先落盘再转发，磁盘和速度都吃亏。

CI 里用官方动作，凭证放 Secrets：

```yaml
- uses: docker/login-action@v3
  with:
    registry: ${{ secrets.REGISTRY_HOST }}
    username: ${{ secrets.REGISTRY_USER }}
    password: ${{ secrets.REGISTRY_PASSWORD }}

- uses: docker/build-push-action@v6
  with:
    context: ./example
    push: true
    tags: ${{ secrets.REGISTRY_HOST }}/meeting/meeting-booking-api:${{ github.sha }}
```

上面这段把 tag 设成 `github.sha`，不用 `latest`。`latest` 无法回滚，也无法判断线上跑的是哪次提交。服务器侧 Compose 写 `image: <仓库>/meeting/meeting-booking-api:${TAG}`，部署时只改 `TAG`。

Apple Silicon 构建、x86 服务器运行，会遇到 `exec format error`。错误信息完全不提架构，很容易查错方向：Mac M 系列默认构建 `linux/arm64`，VPS 是 `linux/amd64`。

用 buildx 一次构建多架构：

```bash
docker buildx build \
  --platform linux/amd64,linux/arm64 \
  -t 你的服务器IP:5000/meeting/meeting-booking-api:1.0.0 \
  --push ./example
```

上面这条命令推一个 manifest list，客户端 `docker pull` 时按自己的架构自动挑。跨架构构建需要 QEMU 模拟，本地 Mac 要先装 binfmt；CI 里用 `docker/setup-buildx-action` 自带。模拟构建会慢 3～10 倍，只在服务器上跑的话，直接在 CI 构建 amd64 更省事。

`docker login` 之后的凭证只是 base64，不是加密。任何人拿到 `~/.docker/config.json` 就等于拿到密码。服务器上只放只读账号，CI 用只推账号，用 token 而不是主密码。

## checkpoint 与坑表

按顺序做三步：

```bash
docker push 你的服务器IP:5000/meeting/meeting-booking-api:1.0.0
curl -k -u deploy:密码 https://你的服务器IP:5000/v2/_catalog
# 【预期输出】{"repositories":["meeting/meeting-booking-api"]}
```

上面这段验证 push 成功，并且仓库 API 能看到镜像名。`_catalog` 返回的是仓库名，不是 tag；tag 要再查 `/tags/list`。

```bash
docker rmi 你的服务器IP:5000/meeting/meeting-booking-api:1.0.0
docker pull 你的服务器IP:5000/meeting/meeting-booking-api:1.0.0
docker run --rm 你的服务器IP:5000/meeting/meeting-booking-api:1.0.0 \
  node -e "console.log('ok')"
# 【预期输出】ok
```

上面这段验证换一台机器也能拉下来并跑起来。先 `rmi` 是为了确认不是本地缓存。

```bash
du -sh /srv/registry/data
# 删 manifest → stop → garbage-collect → start
du -sh /srv/registry/data
# 【预期输出】第二次明显小于第一次
```

上面这段验证 GC 真的回收了磁盘。如果数值没变，先确认删的是 manifest 而不是 tag，再确认 GC 跑的是同一个 data 目录。

常见故障和恢复办法：

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `server gave HTTP response to HTTPS client` | 仓库没开 TLS，地址被当成 https | 配证书，或临时加 `insecure-registries` |
| `x509: certificate signed by unknown authority` | 自签 CA 没装到客户端 | 复制 `ca.crt` 到 `/etc/docker/certs.d/<host>:<port>/` |
| push 报 `413` | Nginx `client_max_body_size` 太小 | 设 `0` |
| 删了 tag，盘没小 | 只删指针，没做 GC | 删 manifest + `garbage-collect` |
| GC 后镜像坏了或 502 | GC 时有并发写入 | GC 期间停写，脚本化 |
| 登录成功但 push 403 | htpasswd 没这个用户，或 Harbor 没建项目 | 重新生成账号；Harbor 先建项目 |
| `down` 后镜像全丢 | `data` 用了匿名卷或路径写错 | 确认 `./data:/var/lib/registry` |
| 磁盘被镜像层吃满 | 没有保留策略 | 定时 GC，只保留最近 N 个 tag |

仓库解决“镜像往哪放”，下一节解决“外部请求怎么进来”。

<!-- chapter-nav:start -->
---

← [10.04 Docker 支持重启策略，是否还需要 PM2](04-Docker支持重启策略，是否还需要PM2.md) · [返回教程目录](../../README.md) · [10.06 Nginx 的两个核心用法](06-Nginx的两个核心用法.md) →
<!-- chapter-nav:end -->
