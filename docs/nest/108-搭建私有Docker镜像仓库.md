# 10.05 搭建私有 Docker 镜像仓库

镜像构建出来，只在本机。

换台机器就要重新构建。

服务器要拉镜像，CI 也要推镜像。

得有一个所有机器都能访问的仓库。

最简单的方案是 Docker Registry。

一个进程，一个数据目录，一套账号。

![](./assets/1005-1-registry-push-pull.png)

它适合个人项目和三五人团队。

需要项目隔离、漏洞扫描、保留策略时，再换 Harbor。

先确认本机 Docker 能正常拉取和推送镜像：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bf8ee80acf09467e9d873455f0ab545a~tplv-k3u1fbpfcp-watermark.image?)

本机能构建，才谈得上把镜像推到仓库。
后面的 `docker push` 和 `docker pull` 都依赖这一步。

Docker Desktop 里能同时看到本地镜像和容器：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7a395455ab5941d8af56a0342efda985~tplv-k3u1fbpfcp-watermark.image?)

镜像列表里的名称和标签，就是后面要推送到仓库的地址。
标签写错，服务器拉到的就是另一版。

先跑起来。

准备目录：

```bash
sudo mkdir -p /srv/registry/{data,auth,certs}
cd /srv/registry
```

这里，`data` 存镜像层，`auth` 存账号，`certs` 存证书。

三个目录都要持久化。

生成账号：

```bash
docker run --rm --entrypoint htpasswd httpd:2 \
  -Bbn deploy '换成你的密码' > auth/htpasswd
```

【预期输出】`auth/htpasswd` 里出现一行 `deploy:$2y$...`。

密码不能明文写进文件。

`-B` 用 bcrypt，`-n` 输出到标准输出，`-b` 从参数读密码。

没有域名也能先跑。

用 IP 签一张自签证书：

```bash
cd /srv/registry/certs
openssl req -x509 -nodes -days 825 -newkey rsa:2048 \
  -keyout registry.key \
  -out registry.crt \
  -subj "/CN=你的服务器IP" \
  -addext "subjectAltName=IP:你的服务器IP"
```

【预期输出】目录里出现 `registry.key` 和 `registry.crt`。

`subjectAltName` 必须写客户端实际访问的地址。

写错会报证书主机名不匹配。

`compose.yaml`：

```yaml
name: registry

services:
  registry:
    image: registry:3
    restart: unless-stopped
    ports:
      - '5000:5000'
    environment:
      REGISTRY_HTTP_ADDR: 0.0.0.0:5000
      REGISTRY_STORAGE_DELETE_ENABLED: 'true'
      REGISTRY_AUTH: htpasswd
      REGISTRY_AUTH_HTPASSWD_REALM: Registry Realm
      REGISTRY_AUTH_HTPASSWD_PATH: /auth/htpasswd
      REGISTRY_HTTP_TLS_CERTIFICATE: /certs/registry.crt
      REGISTRY_HTTP_TLS_KEY: /certs/registry.key
    volumes:
      - ./data:/var/lib/registry
      - ./auth:/auth:ro
      - ./certs:/certs:ro
```

这里用 `REGISTRY_*` 环境变量覆盖配置，三个卷把数据留在宿主机。

这些环境变量名来自 Distribution 的配置覆盖规则。

`REGISTRY_` 开头，下划线对应 YAML 层级。

例如 `REGISTRY_HTTP_ADDR` 对应 `http.addr`。

规则见文末的配置文档。

这里先把 5000 端口开出来，方便客户端登录。

生产环境应只放行自己的 IP，后面再用 Nginx 接管。

启动：

```bash
docker compose up -d
docker compose logs -f registry
```

【预期输出】日志里出现 `listening on [::]:5000`。

验证：

```bash
curl -k https://你的服务器IP:5000/v2/
```

【预期输出】`401 Unauthorized`。

返回 401 是好事。

说明仓库活着，但要求登录。

返回 200 反而说明认证没生效。

让本机信任自签证书：

```bash
sudo mkdir -p "/etc/docker/certs.d/你的服务器IP:5000"
sudo cp certs/registry.crt "/etc/docker/certs.d/你的服务器IP:5000/ca.crt"
```

【预期输出】`ca.crt` 出现在对应目录。

路径规则是固定的：`/etc/docker/certs.d/<地址>/ca.crt`。

Linux 主机直接写这个目录。

Docker Desktop 要把证书放进 Docker 虚拟机的同一路径，或者换成受信任证书。

登录：

```bash
docker login 你的服务器IP:5000 -u deploy
```

【预期输出】`Login Succeeded`。

给本地镜像补上仓库地址：

```bash
docker tag meeting-api:1.0.0 \
  你的服务器IP:5000/meeting/meeting-api:1.0.0
```

这里，`docker tag` 只给本地镜像加一个仓库地址，不会复制镜像层。

推送：

```bash
docker push 你的服务器IP:5000/meeting/meeting-api:1.0.0
```

【预期输出】最后出现 `1.0.0: digest: sha256:... size: ...`。

中间出现 `Layer already exists`，说明这一层仓库里已有，正常。

查看仓库：

```bash
curl -k -u deploy \
  https://你的服务器IP:5000/v2/_catalog
```

【预期输出】

```json
{"repositories":["meeting/meeting-api"]}
```

这段 JSON 表示仓库里已经有 `meeting/meeting-api` 这个镜像。

服务器侧登录一次：

```bash
docker login 你的服务器IP:5000 -u deploy
docker pull 你的服务器IP:5000/meeting/meeting-api:1.0.0
```

【预期输出】`Status: Downloaded newer image`，或者 `Image is up to date`。

拉下来运行：

```bash
docker run --rm \
  你的服务器IP:5000/meeting/meeting-api:1.0.0 \
  node -e "console.log('ok')"
```

【预期输出】`ok`。

镜像多了，磁盘会满。

删标签不等于删数据。

标签只是名字，manifest 是清单，blob 才是真正的层。

删标签只删了“名字到 manifest”的映射。

要回收空间，先删 manifest：

```bash
curl -k -u deploy -X DELETE \
  https://你的服务器IP:5000/v2/meeting/meeting-api/manifests/sha256:xxxx
```

【预期输出】`202 Accepted`。

`REGISTRY_STORAGE_DELETE_ENABLED=true` 没开时，这一步会被拒绝。

然后停写，做垃圾回收：

```bash
docker compose stop registry
docker run --rm \
  -v /srv/registry/data:/var/lib/registry \
  registry:3 garbage-collect --delete-untagged \
  /etc/docker/registry/config.yml
docker compose start registry
```

【预期输出】日志里列出删掉的 blob，`du -sh data` 变小。

回收期间不能写。

一边推送一边 GC，新 blob 可能还没被 manifest 引用，会被误删。

仓库不要直接对公网开 5000。

用 Nginx 接 TLS 和限流：

Nginx 跑在宿主机时，`127.0.0.1:5000` 才能指向仓库。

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

`client_max_body_size 0` 表示不限上传大小。

镜像层动辄几百 MB。

漏了会报 `413 Request Entity Too Large`。

`proxy_request_buffering off` 让 Nginx 边收边转发。

CI 里不要用 `latest`：

```yaml
- uses: docker/login-action@v3
  with:
    registry: ${{ secrets.REGISTRY_HOST }}
    username: ${{ secrets.REGISTRY_USER }}
    password: ${{ secrets.REGISTRY_PASSWORD }}

- uses: docker/build-push-action@v6
  with:
    context: .
    push: true
    tags: ${{ secrets.REGISTRY_HOST }}/meeting/meeting-api:${{ github.sha }}
```

这里 `tags` 使用提交哈希，回滚时能对应到具体源码。

服务器上的 `compose.yaml` 只写镜像地址：

```yaml
services:
  api:
    image: registry.example.net/meeting/meeting-api:1.4.0-9f2c1ab
```

这里服务器只拉固定标签，不在本地重新构建。

不要把仓库密码写进 Compose。

Compose 文件会进 Git。

登录凭证放在服务器的 `~/.docker/config.json`。

常见失败：

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `server gave HTTP response to HTTPS client` | 仓库没开 TLS | 配证书，或临时加 `insecure-registries` |
| `x509: certificate signed by unknown authority` | 客户端没装自签 CA | 复制 `ca.crt` 到证书目录 |
| push 返回 413 | Nginx 上传大小太小 | `client_max_body_size 0` |
| 删了 tag，磁盘没变小 | 没删 manifest，也没 GC | 删 manifest 后停机回收 |
| GC 后镜像损坏 | 回收时有并发写入 | GC 前停写 |
| `down` 后数据没了 | `data` 路径没挂对 | 检查 `./data:/var/lib/registry` |
| 登录成功但 push 403 | 账号没权限，或项目不存在 | 检查 htpasswd 或 Harbor 项目 |

仓库解决镜像放哪。

下一节解决外部请求怎么进来。

## 参考链接

- [Distribution registry](https://distribution.github.io/distribution/)
- [Distribution configuration](https://distribution.github.io/distribution/about/configuration/)
- [Docker registry authentication](https://distribution.github.io/distribution/spec/auth/)
- [Docker Official Image: registry](https://hub.docker.com/_/registry)

<!-- chapter-nav:start -->
---

← [10.04 Docker 支持重启策略，是否还需要 PM2](./107-Docker支持重启策略，是否还需要PM2.md) · [返回教程目录](./README.md) · [10.06 Nginx 的两个核心用法](./109-Nginx的两个核心用法.md) →
<!-- chapter-nav:end -->
