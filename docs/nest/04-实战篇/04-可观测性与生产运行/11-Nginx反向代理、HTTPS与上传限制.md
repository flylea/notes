# Nginx反向代理、HTTPS与上传限制

浏览器直接访问 NestJS 的 3000 端口时，证书、域名、上传大小和访问日志都落在应用进程上。
生产环境通常在入口放一个反向代理，让 Nginx 接收 443 的 HTTPS 请求，再把请求转给内部网络里的 `api:3000`。

## 一个请求怎样经过 Nginx

反向代理接收客户端请求，按域名和路径匹配 `server`、`location`，再把请求转发给上游服务。
客户端只和 Nginx 建立 TLS 连接，NestJS 只监听容器网络，不需要直接暴露到公网。

![浏览器经 Nginx 转发到 NestJS、PostgreSQL 和 Redis 的路径](../../assets/30-nginx-flow.png)

*图 1：TLS 在 Nginx 终止，`/api` 请求通过内部服务名转到 `api:3000`。*
*证书私钥挂载到代理容器，应用镜像里不放私钥。*

Nginx 转发时可以保留或改写请求头。
`Host` 让应用知道原始域名，`X-Real-IP` 和 `X-Forwarded-For` 记录客户端地址，`X-Forwarded-Proto` 记录原始协议。
只有在请求确实来自受信代理时，应用才能相信这些头；如果后端端口能被公网直接访问，客户端可以伪造 `X-Forwarded-For`。

## 配置 HTTP 转发和上传大小

`location /api/` 匹配 API 路径，`proxy_pass http://api:3000;` 末尾没有 URI，Nginx 会把原始路径 `/api/...` 原样转给上游。
若写成 `proxy_pass http://api:3000/;`，路径会被改写，接口会变成 `/...`，需要同时修改 NestJS 的全局前缀。

生产环境可以先配置一个 HTTP 服务验证转发，再补上 HTTPS。
下面的片段只展示代理部分：

```nginx
server {
    listen 80;
    server_name api.example.com;

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location /api/ {
        proxy_pass http://api:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        client_max_body_size 6m;
        proxy_read_timeout 60s;
    }
}
```

`client_max_body_size 6m` 给 5 MB 文件留出 multipart 头部和表单字段的空间。
NestJS 的 `limits.fileSize` 也要设置同样的上限，两层都限制，才不会出现 Nginx 放行、应用内存被大文件占满的情况。
默认 Nginx 上限较小，上传返回 413 时首先检查这一项。

## 开启 HTTPS 并管理证书

证书可以由 Let's Encrypt 签发，也可以由云负载均衡或企业证书平台提供。
Nginx 用 `fullchain.pem` 和 `privkey.pem` 建立 TLS 连接；私钥只放在服务器或密钥系统里，不提交到 Git，不复制进应用镜像。

使用 Let's Encrypt 时，先让 HTTP 的 ACME 校验路径可访问，再申请证书：

```bash
sudo certbot certonly --webroot \
  -w deploy/certbot-webroot \
  -d api.example.com
```

`deploy/certbot-webroot` 是宿主机上的目录，需要提前创建；下面的 Compose 覆写把同一目录挂到容器的 `/var/www/certbot`，让 Nginx 能读取 ACME 校验文件。

证书拿到后，Nginx 配置 80 跳转到 443，并在 443 上加载证书：

```nginx
server {
    listen 80;
    server_name api.example.com;
    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }
    location / {
        return 301 https://$host$request_uri;
    }
}

server {
    listen 443 ssl;
    http2 on;
    server_name api.example.com;

    ssl_certificate     /etc/letsencrypt/live/api.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.example.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    location /api/ {
        proxy_pass http://api:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        client_max_body_size 6m;
        proxy_read_timeout 60s;
    }
}
```

证书续期要交给 `certbot renew` 的定时器或平台的自动续期机制，续期成功后执行 `nginx -s reload`。
先把 HTTP 跳转、证书链和续期都验证通，再考虑 HSTS；HSTS 一旦下发，浏览器会在有效期内强制使用 HTTPS，证书配置回退会变得更困难。

## 用 Compose 覆写文件加入 Nginx

`deploy/compose.yaml` 管应用、PostgreSQL 和 Redis。
Nginx 单独放在 `deploy/compose.nginx.yaml` 覆写文件里，这样本地开发不需要证书也能启动基础服务：

```yaml
services:
  nginx:
    image: nginx:stable-alpine
    restart: unless-stopped
    ports:
      - '80:80'
      - '443:443'
    volumes:
      - ./nginx/meeting-booking.conf:/etc/nginx/conf.d/default.conf:ro
      - /etc/letsencrypt:/etc/letsencrypt:ro
      - ./certbot-webroot:/var/www/certbot:ro
    depends_on:
      api:
        condition: service_healthy
    networks:
      - internal
```

`docker compose` 同时传入两个 `-f` 文件时，会把服务合并；`nginx` 只存在于覆写文件里。
`depends_on` 只控制启动顺序，Nginx 启动时如果证书路径不存在会直接失败。
先把证书放到挂载目录，再启动代理。
修改配置后先检查语法，再平滑重载：

```bash
docker compose --env-file .env.production -f deploy/compose.yaml -f deploy/compose.nginx.yaml up -d nginx
docker compose --env-file .env.production -f deploy/compose.yaml -f deploy/compose.nginx.yaml exec nginx nginx -t
docker compose --env-file .env.production -f deploy/compose.yaml -f deploy/compose.nginx.yaml exec nginx nginx -s reload
```

配置检查通过后，输出会给出语法和加载成功的信息：

```text
nginx: the configuration file /etc/nginx/nginx.conf syntax is ok
nginx: configuration file /etc/nginx/nginx.conf test is successful
```

## Nginx 是什么，为什么入口不直接给 NestJS

Nginx 是一个事件驱动的高性能 HTTP 服务器和反向代理。
它既能直接返回静态文件，也能把请求转发给其他进程，还能负责 TLS 终止、压缩、缓存、限流和访问日志。
它和 Node.js 都可以监听 80/443，但通常只让 Nginx 占据公网入口，NestJS 监听内部 3000。
这样证书、域名、上传限制、慢连接和访问日志由专门的代理统一处理，应用只处理业务。

正向代理替客户端访问外部服务，反向代理替服务端接收客户端请求并转发到内部服务。
对浏览器而言，它连接的是 `https://<domain>`；对 NestJS 而言，请求来自 Nginx。
理解这一点后，`X-Forwarded-For`、`X-Forwarded-Proto`、`Host` 这些头才有意义：应用看到的直连地址是代理地址，真实客户端信息和协议需要通过可信代理头传递。
若应用直接暴露在公网，不能盲目信任客户端自己提供的这些头。

## 配置层级与查找顺序

Nginx 主配置 `/etc/nginx/nginx.conf` 包含 `http {}` 块，`conf.d/*.conf` 和 `sites-enabled/*` 常在其中被 `include`。
一个请求先按监听端口找到 `server` 块，再按 `server_name` 匹配域名，然后按 `location` 的最长前缀或正则规则找到处理位置。
`upstream` 块定义一组后端实例，`proxy_pass` 把请求转发给它。
容器里挂载的 `default.conf` 如果覆盖了镜像默认的 `default_server`，就要明确 80 和 443 每个 server 的职责。

`server_name` 不是访问控制。
写了域名只表示匹配主机名，不会阻止用 IP 或其他 Host 访问默认 server。
要让未匹配的 Host 不暴露应用，可以设置一个只返回 444 或重定向的默认 server，并在防火墙层限制来源。
TLS 证书域名和 `server_name` 必须对应，否则浏览器会提示证书不匹配。

## location 与 proxy_pass 的路径规则

`location /api/` 匹配所有以 `/api/` 开头的路径。
`proxy_pass http://api:3000;` 不带 URI 部分时，转发路径保持原样，`/api/rooms` 到后端仍是 `/api/rooms`；`proxy_pass http://api:3000/;` 末尾有一个斜杠，会把匹配的 `/api/` 前缀替换成 `/`，后端收到的是 `/rooms`。
NestJS 如果控制器没有全局 `/api` 前缀，就选择去除前缀的写法；如果应用自己设置了 `app.setGlobalPrefix('api')`，代理应保留 `/api`。
用一条 `curl -v` 观察请求路径，比在多个配置片段之间猜测可靠。

精确匹配 `location = /health` 优先于前缀匹配，正则 `location ~` 按出现顺序匹配；`^~` 让某个前缀匹配后不再检查正则。
自定义 404、静态资源、上传大小和代理缓存时，要明确它们属于哪个 location。
把 `client_max_body_size` 只放在一个 location 里，其他 location 仍使用默认的 1 MB，上传端口就会返回 413。
把 `proxy_set_header` 写在 http、server、location 不同层级时，子层级不会自动继承父级全部头，最稳妥的是放在真正执行转发的位置并在 `nginx -t` 后确认最终配置。

## 代理头、协议与真实客户端地址

```nginx
location /api/ {
    proxy_pass http://api:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

`Host` 保留用户访问的域名，方便应用构造绝对 URL 和判断租户；`X-Real-IP` 传递直连代理的客户端地址；`X-Forwarded-For` 是由多个代理逐跳追加的地址链，Nginx 在前面已有值时会继续添加，不能只取第一项作为可信来源，因为客户端可以伪造初始值；`X-Forwarded-Proto` 告诉应用浏览器使用的是 HTTPS。
NestJS 若使用 Express 后面的 `trust proxy`，要只信任明确的代理网段，否则限流、审计和 Cookie Secure 判断都可能被伪造请求头欺骗。

WebSocket 需要 `Upgrade` 和 `Connection` 头的转发，并把 `proxy_http_version` 设为 1.1；普通 HTTP 升级时若漏掉这两个头，握手会失败。
SSE 和流式响应需要关闭代理缓冲或使用 `X-Accel-Buffering: no`，否则 Nginx 会等待缓冲区积累后再发送，浏览器看不到实时输出。
大文件下载启用 `proxy_buffering off` 或直接流式传递，并设置合理的 `proxy_read_timeout`；不要为了“避免 504”把超时设成无限，否则坏请求会长期占用连接。

## 超时、上传与静态资源

`proxy_connect_timeout` 是连接上游的超时，`proxy_send_timeout` 与 `proxy_read_timeout` 是两次读写之间的空闲超时，不是整个请求的总时长。
NestJS 内部也有请求超时和数据库超时，三层应有层次：代理超时略大于应用正常最坏耗时，应用超时小于上游不可接受的等待时间。
把代理超时和数据库连接池超时设为同一个值，会让错误归因混乱。

Nginx 的 `client_max_body_size` 必须与 NestJS 的 `fileSize` 和 `UPLOAD_MAX_BYTES` 协调。
代理层限制的是整个请求体，包括 multipart 边界和普通字段，所以通常略大于单文件限制；应用层再检查单文件、文件数和总大小。
上传目录不能通过 Nginx 直接公开，私有附件必须由 NestJS 做认证和授权后以流返回；需要公开的静态资源可以放独立 `location`，配置长缓存和内容类型白名单，但不能与上传目录共用可执行路径。

`gzip`、`brotli` 和 `proxy_cache` 要按响应类型启用。
压缩 API JSON 能减少带宽，但会消耗 CPU，流式响应和已压缩图片不应再压缩；缓存带 `Authorization` 或用户私有信息的响应要设置绕过规则，避免不同用户共享内容。
静态资源加内容哈希后使用长期缓存，HTML 和 API 使用 `no-cache` 或短缓存。
代理层缓存不是 Redis 缓存的替代品，它不知道业务失效语义。

## 日志、重载与配置验证

Nginx 访问日志至少记录时间、客户端地址、请求方法、URI、状态码、上游响应时间和 request ID。
不要把带令牌的查询串完整写进日志，必要时对敏感参数脱敏。
代理错误日志记录上游地址和错误原因，但不记录请求体。
`nginx -t` 只检查语法和文件可读性，不验证后端是否可用；`nginx -s reload` 平滑重载，旧 worker 处理完现有连接后退出，不需要停止整个容器。
配置错误时保留上一份可用配置，先检查再重载，失败则回滚文件。

## 失败边界、发布与回滚

浏览器返回 502，通常是 Nginx 找不到上游服务或端口：检查 `api` 容器是否健康、服务名是否为 `api`、NestJS 是否监听 `3000`。
返回 504 表示 Nginx 等上游超时，先看接口本身是否卡在数据库或外部调用，不要把超时无限调大。
返回 413 先核对 Nginx 的 `client_max_body_size` 和 NestJS 的 `fileSize`。

发布时给镜像打不可变标签，不用 `latest` 覆盖无法追溯。
服务器拉取新镜像后更新 `api`，再访问 `/api/health/ready` 确认数据库连通：

```bash
docker compose --env-file .env.production -f deploy/compose.yaml -f deploy/compose.nginx.yaml pull api
docker compose --env-file .env.production -f deploy/compose.yaml -f deploy/compose.nginx.yaml up -d api
curl -fsS https://api.example.com/api/health/ready
```

需要回滚时把 `APP_VERSION` 切回上一个已验证的标签，再执行 `up -d api`，不要把数据库卷一起重建。
单实例更新会短暂中断请求；需要零停机时，要在负载均衡后面运行多个 API 实例，并确认数据库变更兼容新旧版本，这部分属于更高一级的发布设计。

发布顺序按“先备份和准备证书，再更新镜像，再检查就绪，最后切换或重载代理”执行。
DNS 的 TTL、云防火墙的 80/443 端口和证书到期时间也要在发布前确认。
不要把私钥写进命令历史或聊天记录，检查配置时也不要打印完整的环境变量。

下一章把前面的模块、数据库、认证、文件、容器和代理放进同一个会议室预订项目，完整走一遍业务流程。

## 本章小结

Nginx 作为反向代理终止 HTTPS，再把内部请求转给 `api:3000`。
转发 `/api/` 时注意 `proxy_pass` 末尾斜杠和路径改写的关系，上传大小要在 Nginx 与应用两层一致。

证书私钥只放在服务器或密钥系统，HTTP 80 用于跳转和 ACME 校验。
发布用不可变镜像标签，更新容器后先检查就绪接口再切流量；回滚同样先验证再切回。

## 参考链接

- [Nginx Docs: Reverse Proxy](https://docs.nginx.com/nginx/admin-guide/web-server/reverse-proxy/)
- [Nginx Docs: HTTPS](https://docs.nginx.com/nginx/admin-guide/security-controls/configuring-https/)
- [Nginx ngx_http_proxy_module](https://nginx.org/en/docs/http/ngx_http_proxy_module.html)
- [Let's Encrypt Documentation](https://letsencrypt.org/docs/)
- [OWASP HTTP Headers Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html)

---

← [第 114 章 Compose 编排 API、PostgreSQL、Redis 与备份](./10-Compose编排API、PostgreSQL与Redis.md) · [返回教程目录](../../README.md) · [第 116 章 HTTPS、证书链、ACME 与自动续期](./11-Nginx反向代理、HTTPS与上传限制.md) →

## 补充：HTTPS、证书链、ACME 与自动续期

HTTP 明文传输密码、令牌和 Cookie，任何中间网络节点都可能读取或篡改。
HTTPS 在 TCP 之上使用 TLS 加密，浏览器通过服务器证书确认身份，客户端和服务器协商出对称密钥后再传输 HTTP 数据。

![HTTPS 在 Nginx 终止 TLS，再把请求转给内部 API](../../assets/60-https-acme.png)

*图 1：浏览器与 Nginx 建立 TLS，Nginx 通过内部网络 HTTP 访问 API；证书私钥只保存在服务器。*

#### 证书、私钥和证书链

服务器持有证书和私钥。
证书包含域名、公钥、颁发者、有效期和签名，浏览器用系统信任的根证书验证证书链。
私钥不能泄露，不能提交到 Git，不能复制到应用镜像，权限设为只有 root 或相关服务用户可读。

Nginx 配置证书和私钥路径：

```nginx
ssl_certificate     /etc/letsencrypt/live/api.example.com/fullchain.pem;
ssl_certificate_key /etc/letsencrypt/live/api.example.com/privkey.pem;
ssl_protocols TLSv1.2 TLSv1.3;
```

`fullchain.pem` 包含服务器证书和中间证书，缺少中间证书时部分客户端会显示证书链不完整。

#### Let's Encrypt 和 ACME

Let's Encrypt 是免费证书颁发机构，Certbot 是常用的 ACME 客户端。
HTTP-01 校验让证书颁发机构访问 `http://<domain>/.well-known/acme-challenge/<token>`，验证域名控制权。

先让 Nginx 的 80 端口提供 ACME 目录：

```nginx
server {
    listen 80;
    server_name api.example.com;

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location / {
        return 301 https://$host$request_uri;
    }
}
```

在服务器请求证书：

```bash
sudo certbot certonly --webroot \
  -w deploy/certbot-webroot \
  -d api.example.com
```

证书尚未签发时，Nginx 的 443 `server` 块不要引用不存在的证书文件，否则 Nginx 容器会启动失败。
可以先用只有 80 的配置完成签发，再加入 443 配置并重载。

#### TLS 握手和应用加密边界

浏览器访问 HTTPS 时先完成 DNS 解析和 TCP 握手，再发送 TLS ClientHello，内容包括支持的 TLS 版本、密码套件和服务器名称指示（SNI）。
服务器返回证书链和密钥交换参数，双方验证身份并协商会话密钥，之后的 HTTP 请求在该加密通道中传输。
证书解决“我连接的服务器是否真的是这个域名”，TLS 解决传输中内容被窃听和篡改，它们都不等于应用层权限控制。

证书里包含域名、公钥、有效期、颁发者和数字签名等字段，但不包含服务器私钥。
浏览器用操作系统或浏览器信任的根证书验证服务器证书的签名链，并检查域名匹配和有效期。
中间证书通常由服务器一并发送，`fullchain.pem` 就是服务器证书加中间证书的组合。
缺少中间证书时，桌面浏览器可能因为缓存而正常，手机或命令行客户端却提示链不完整，因此不能只验证自己电脑能打开。

服务器私钥权限要限制为 root 或专用用户可读，目录权限 700、私钥文件通常 600。
私钥不能进入 Docker 镜像、Git、前端打包产物或聊天记录；需要放进容器时通过只读挂载或 secret 提供，不要通过 `COPY . .` 把整个证书目录带进去。
证书本身是公开信息，但仍建议和私钥一起纳入受控目录，避免被误替换。

#### ACME 的申请流程

ACME 是自动颁发和管理证书的协议，Let's Encrypt 是使用该协议的证书颁发机构，Certbot 是 ACME 客户端工具。
使用 HTTP-01 校验时，客户端向 CA 请求为 `<domain>` 签发证书；CA 给出一次性 token；客户端把 token 写入服务器 `http://<domain>/.well-known/acme-challenge/<token>`；CA 从公网访问该地址并核对内容，确认域名指向这台服务器且客户端能控制它，然后签发证书。

这条流程要求域名的 DNS A/AAAA 记录指向 `<server-ip>`，80 端口对公网可达，且没有把 ACME 路径提前 301 到 HTTPS 导致校验请求失败。
如果 CDN、对象存储或 WAF 挡住了 `/.well-known/acme-challenge/`，校验会返回 404 或被重定向到别的站点。
使用多个子域时，每个域名都要解析和校验，通配符证书需要 DNS-01 而不是 HTTP-01。

ACME 的目录和账户信息保存在证书客户端的数据目录，续期时复用账户和订单。
首次签发失败不要直接改 DNS TTL 或反复提交大量请求，先确认域名解析、端口、路径和限流。
Let's Encrypt 有速率限制，调试时可以使用测试环境或只对一个测试域名申请，成功后清掉测试配置再切换生产证书。

#### 在容器环境中使用 Certbot

如果 Nginx 运行在 Compose 中，可以把共享的 `certbot-webroot` 目录挂载给 Nginx 的 80 端口和 Certbot 的 `--webroot`。
下面是一次性申请证书的流程，域名、邮箱和路径都是占位符：

```bash
mkdir -p deploy/certbot-webroot deploy/letsencrypt
docker run --rm \
  -v "$PWD/deploy/letsencrypt:/etc/letsencrypt" \
  -v "$PWD/deploy/certbot-webroot:/var/www/certbot" \
  certbot/certbot certonly --webroot \
  -w /var/www/certbot \
  -d <domain> \
  --email <admin-email> \
  --agree-tos --no-eff-email
```

申请成功后，Nginx 挂载的证书目录应能看到 `live/<domain>/fullchain.pem` 和 `privkey.pem`。
`live` 通常由软链接指向 `archive` 中的带版本文件，备份或复制时要解引用或同时复制 `archive`，只复制一个空的 `live` 目录没有意义。
首次签发前 Nginx 的 443 server 不能引用不存在的证书，否则容器启动失败；可以先只启动 80 server 完成校验，再启用 443 配置。

续期可以由宿主机的 `certbot renew` 定时器完成，或在 Compose 中运行一个按固定间隔执行的 certbot 服务。
续期成功后要重载 Nginx，否则进程仍使用旧证书。
不要在每次 Nginx 请求里检查证书是否过期，也不要把私钥挂载为所有容器都可读。
监控证书 `notAfter` 和续期命令退出码，至少提前 30 天告警，留出 DNS、限流和人工处理时间。

#### TLS 参数与安全响应头

`ssl_protocols TLSv1.2 TLSv1.3` 禁用已经淘汰的旧协议；`ssl_prefer_server_ciphers off` 在现代 TLS 1.3 下让客户端和服务器选择兼容套件；`ssl_session_cache shared:SSL:10m` 可以减少重复握手开销，但在多实例或多代理环境中每个实例各自缓存。
证书链文件、私钥文件和 SNI 可以使用多个 `server` 块，每个 `server_name` 对应各自的证书；一个证书覆盖多个域名时，证书的 SAN 列表必须包含所有域名。

HSTS 头 `Strict-Transport-Security` 只在 HTTPS 响应中生效，`max-age` 告诉浏览器在指定秒数内始终用 HTTPS 访问该域名，`includeSubDomains` 会把规则扩展到所有子域，`preload` 则是提交到浏览器预加载列表，撤销非常慢。
首次上线不要直接加 `preload` 或很长的 `max-age`，先用短时间确认 HTTPS、重定向和所有子域都正常。
HSTS 不能弥补已经泄露的证书私钥，也不能替代应用层鉴权。

重定向只在 HTTP 端口处理：保留 ACME 路径，其他请求用 `return 301 https://$host$request_uri;`。
301 会被浏览器长期缓存，配置错误时可能难以回退；确认跳转目标正确前可以使用 302 或先清理浏览器缓存。
应用收到 `X-Forwarded-Proto` 后生成绝对 URL 和 Secure Cookie 时要信任受控代理，不能让客户端伪造头改变协议判断。

#### 证书校验和日常维护

`openssl s_client -connect <domain>:443 -servername <domain> -showcerts` 可以观察服务器实际发送的证书链，`openssl x509 -in cert.pem -noout -dates -subject -issuer` 查看有效期和主体。
命令行工具和浏览器的证书信任库不同，交付前至少用浏览器、curl 和移动设备各验证一次。
证书申请、续期、更换 DNS 和迁移代理之后，都要检查证书域名和实际服务是否一致。

证书到期前自动续期失败往往不是证书本身的问题，而是 DNS 被改走、80 端口被防火墙关闭、Nginx 配置被改动或速率限制。
续期日志、证书剩余天数和告警接收人必须明确；生产环境建议双人可接管。
备份证书目录时注意私钥权限，不要上传到公共网盘；如果怀疑私钥泄露，立即吊销并重新签发，再更新 Nginx 配置和监控，不能只等自然过期。

#### 续期、HSTS 和常见问题

Let's Encrypt 证书有效期约 90 天，改用 `certbot renew` 定时器或平台自动续期；续期成功后执行 `nginx -s reload` 加载新证书。
不要手工复制证书到应用镜像。

验证配置：

```bash
docker compose exec nginx nginx -t
docker compose exec nginx nginx -s reload
curl -I https://api.example.com/api/health/ready
```

HSTS 让浏览器在有效期内强制使用 HTTPS，先确认证书链、自动续期和所有子域 HTTPS 都正常，再发送 `Strict-Transport-Security`。
HSTS 一旦下发，回退到 HTTP 会变得更困难。
DNS 未解析、80 端口未放行或 ACME 目录路径错误时，证书申请会失败。
