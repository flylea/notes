# 10.08 可直接使用的 Nginx 配置

改完配置，执行了 reload，页面却没变。

先别继续改。

看 Nginx 实际加载了什么：

```bash
docker exec nginx1 nginx -T
```

【预期输出】完整打印主配置和所有 `include` 进来的子配置。

多数“配置不生效”出在三个地方：

- 文件没被 include。
- 容器挂载路径不对。
- 指令写在了不允许的层级。

指令本身写错的概率反而低。

先看配置树：

```text
main
├── events
└── http
    ├── upstream
    ├── map
    ├── server
    │   └── location
    └── server
        └── location
```

`main` 管进程。

`events` 管连接。

`http` 管所有站点。

`server` 管一个域名。

`location` 管一类路径。

Nginx 处理请求时，也是按这棵树逐层匹配：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/00e5aee594134afaa61f694318f5e5bc~tplv-k3u1fbpfcp-watermark.image?)

先找 `server`，再找 `location`。
每个 `location` 里再决定代理、重写还是返回静态文件。

写错层级，会报：

```text
nginx: [emerg] "proxy_pass" directive is not allowed here
```

![](./assets/1008-1-nginx-request-flow.png)

`nginx -T` 打印出来的内容，也能按这棵树检查：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bdd09b12aa0f44cb81391d4fa6f01c6d~tplv-k3u1fbpfcp-watermark.image?)

主配置负责 `events` 和 `http`。
站点配置放进 `server`。
路径规则放进 `location`。

先写主配置。

```nginx
# nginx/nginx.conf
user  nginx;
worker_processes auto;
pid /run/nginx.pid;
error_log /var/log/nginx/error.log warn;

events {
    worker_connections 4096;
    multi_accept on;
}

http {
    include       /etc/nginx/mime.types;
    default_type  application/octet-stream;

    log_format main '$remote_addr - $remote_user [$time_local] "$request" '
                    '$status $body_bytes_sent "$http_referer" '
                    '"$http_user_agent" "$http_x_forwarded_for"';
    access_log /var/log/nginx/access.log main;

    sendfile        on;
    tcp_nopush      on;
    tcp_nodelay     on;
    keepalive_timeout 75s;

    server_tokens off;
    client_max_body_size 20m;
    client_body_timeout 15s;
    send_timeout 15s;

    gzip on;
    gzip_comp_level 5;
    gzip_min_length 1024;
    gzip_vary on;
    gzip_types
        text/plain
        text/css
        application/javascript
        application/json
        application/xml
        image/svg+xml;

    limit_req_zone $binary_remote_addr zone=api:10m rate=30r/s;

    include /etc/nginx/conf.d/*.conf;
}
```

这里，`worker_processes` 等指令设置 worker、日志、压缩和限流区，`include` 把站点配置接进来。

`worker_processes auto` 按 CPU 核数启动 worker。

`worker_connections 4096` 是单个 worker 的连接上限。

反向代理时，一条客户端连接还会占一条到上游的连接。

实际并发要按一半估算。

`client_max_body_size` 默认是 `1m`。

上传接口报 413 时，先改这里。

但文件上传应尽量走对象存储直传，不要把 Nginx 当文件中转站。

`gzip` 默认关闭。

文本压缩收益大。

图片、视频不要再压，它们本身已经压缩过。

`nginx.conf` 的 `include` 顺序按文件名字典序。

用 `10-api.conf`、`20-web.conf` 更容易控制。

接下来配置站点。

```nginx
# nginx/conf.d/meeting.conf
upstream api_upstream {
    least_conn;
    server api:3000 max_fails=2 fail_timeout=10s;
    keepalive 32;
}

server {
    listen 80;
    server_name meeting.example.net;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    http2 on;
    server_name meeting.example.net;

    ssl_certificate     /etc/nginx/certs/fullchain.pem;
    ssl_certificate_key /etc/nginx/certs/privkey.pem;
    ssl_protocols       TLSv1.2 TLSv1.3;
    ssl_session_cache   shared:SSL:10m;
    ssl_session_timeout 1d;

    add_header X-Content-Type-Options nosniff always;
    add_header X-Frame-Options SAMEORIGIN always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;
    add_header Strict-Transport-Security "max-age=15552000" always;

    root /usr/share/nginx/html;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location ^~ /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        include /etc/nginx/snippets/security-headers.conf;
        access_log off;
    }

    location = /index.html {
        add_header Cache-Control "no-store";
        include /etc/nginx/snippets/security-headers.conf;
    }

    location ^~ /api/ {
        proxy_pass http://api_upstream;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        proxy_connect_timeout 5s;
        proxy_send_timeout 30s;
        proxy_read_timeout 30s;

        limit_req zone=api burst=60 nodelay;
        limit_req_status 429;
    }

    location = /api/events {
        proxy_pass http://api_upstream;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 1h;
    }
}
```

这里 `upstream` 定义后端，两个 `server` 分别处理 HTTP 跳转和 HTTPS 站点。

先从 `server_name` 看。

请求进来，Nginx 先按 `listen` 端口和 `server_name` 选站点。

`meeting.example.net` 不匹配时，会落到该端口的默认站点。

没有显式 `default_server`，第一个 `server` 块就是默认站点。

这会导致“域名指向了别的项目”。

要挡住乱填 Host 的请求，加一个默认块：

```nginx
server {
    listen 80 default_server;
    server_name _;
    return 444;
}
```

这里 `default_server` 接住没有匹配域名的请求，`444` 直接断开。

`444` 是 Nginx 的特殊返回码。

它直接断开连接，不返回响应体。

适合挡扫描器，不适合正常站点。

正常域名仍要保留 HTTP 到 HTTPS 的跳转。

```nginx
server {
    listen 80;
    server_name meeting.example.net;
    return 301 https://$host$request_uri;
}
```

这里 `return 301` 把 HTTP 请求永久跳到 HTTPS。

TLS 证书路径换成自己的。

Let's Encrypt 的证书通常是 `fullchain.pem` 和 `privkey.pem`。

`http2 on` 从 Nginx 1.25.1 起使用。

旧写法 `listen 443 ssl http2` 仍能跑，但会提示参数废弃。

再看 `location`。

匹配顺序不是从上到下那么简单。

实际顺序是：

1. 精确匹配 `=`，命中就结束。
2. 找最长前缀。
3. 如果最长前缀带 `^~`，跳过正则。
4. 否则按书写顺序试正则 `~` 和 `~*`。
5. 正则都不中，回到最长普通前缀。

所以 `/api/` 用 `^~`，避免被后面的静态正则抢走。

`location = /api/events` 是精确匹配。

它的优先级高于 `/api/`，能单独关缓冲。

`location /` 的 `try_files` 是单页应用的回退规则。

```nginx
try_files $uri $uri/ /index.html;
```

这里先找文件，再找目录，都找不到就交给 `index.html`。

没有这一行，前端路由刷新就会 404。

`/assets/` 下是带哈希的构建产物，可以缓存一年。

`index.html` 不能缓存。

```nginx
location = /index.html {
    add_header Cache-Control "no-store";
}
```

这里 `index.html` 不缓存，避免入口文件被旧版本占住。

`expires 1y` 会自动生成 `Cache-Control`。

再手写一条 `add_header Cache-Control`，响应里会出现两个同名头。

另外，只要 `location` 里出现 `add_header`，`server` 层的 `add_header` 就不再继承。

安全头要么抽成 snippet，在每个 `location` 重新 include：

```nginx
# nginx/snippets/security-headers.conf
add_header X-Content-Type-Options nosniff always;
add_header X-Frame-Options SAMEORIGIN always;
add_header Referrer-Policy strict-origin-when-cross-origin always;
```

这里的 snippet 在 location 有自己响应头时补回安全头。

要么只在一个层级写，别混着来。

`always` 不能省。

不加它，4xx 和 5xx 响应不会带这些头。

再看反向代理。

```nginx
upstream api_upstream {
    least_conn;
    server api:3000 max_fails=2 fail_timeout=10s;
    keepalive 32;
}
```

这里 `least_conn` 选连接最少的后端，`keepalive` 复用空闲连接。

`api` 是 Compose 里的服务名。

`least_conn` 把新请求交给当前连接最少的实例。

`keepalive 32` 是每个 worker 保留的空闲连接数。

要让它生效，`location` 里必须有：

```nginx
proxy_http_version 1.1;
proxy_set_header Connection "";
```

这里两个指令让 Nginx 用 HTTP/1.1 长连接访问后端。

少一个，都会退回短连接。

`proxy_pass http://api_upstream;` 结尾不能加斜杠。

Nest 的全局前缀是 `/api`。

Nginx 把原始 URI 完整转过去，Nest 才能匹配到 `/api/health`。

`X-Forwarded-For` 追加客户端 IP。

`X-Real-IP` 只保留一个。

后端要信任代理，否则拿到的还是 Nginx 的地址。

超时别背默认值，按症状调：

| 现象 | 原因 | 改哪里 |
| --- | --- | --- |
| 502 | 后端没启动，或服务名解析失败 | 先在 Nginx 容器里 `curl http://api:3000/api/health` |
| 504 | 后端超过 `proxy_read_timeout` 没返回 | 查慢查询，或给长任务单独放超时 |
| 上传 413 | `client_max_body_size` 太小 | 调大，并同步应用侧限制 |
| SSE 没输出 | `proxy_buffering` 把响应攒住了 | 该 location 关缓冲 |
| 日志里全是 Nginx IP | 没有传 `X-Forwarded-For` | 两头都配 |

流式接口要单独一个 `location`：

```nginx
location = /api/events {
    proxy_pass http://api_upstream;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 1h;
}
```

这里 `proxy_buffering off` 让事件流边产生边发送。

不要为了一个 SSE 接口，把全局缓冲都关掉。

普通 JSON 接口需要缓冲。

限流也放在 `location`：

```nginx
limit_req zone=api burst=60 nodelay;
limit_req_status 429;
```

这里 `limit_req_status 429` 把限流响应从默认 503 改成 429。

`limit_req_status` 默认是 503。

监控会把 503 当成服务不可用。

改成 429，语义才对。

日志格式里保留 `$http_x_forwarded_for`。

排查灰度、代理链和真实客户端 IP 都要用。

完整目录：

```text
nginx/
  nginx.conf
  conf.d/
    meeting.conf
  snippets/
    security-headers.conf
  certs/
    fullchain.pem
    privkey.pem
dist/
  index.html
  assets/
```

Compose 挂载：

```yaml
services:
  web:
    image: nginx:1.30-alpine
    restart: unless-stopped
    ports:
      - '80:80'
      - '443:443'
    volumes:
      - ./nginx/nginx.conf:/etc/nginx/nginx.conf:ro
      - ./nginx/conf.d:/etc/nginx/conf.d:ro
      - ./nginx/snippets:/etc/nginx/snippets:ro
      - ./nginx/certs:/etc/nginx/certs:ro
      - ./dist:/usr/share/nginx/html:ro
    depends_on:
      - api
```

这里只读挂载防止容器改宿主机配置，`dist` 目录单独挂载。

改完配置先验证：

```bash
docker compose exec web nginx -t
```

这里 `-t` 只检查语法，不改变正在运行的 worker。

【预期输出】

```text
nginx: configuration file /etc/nginx/nginx.conf test is successful
```

再 reload：

```bash
docker compose exec web nginx -s reload
```

这里 `reload` 让新 worker 接流量，旧 worker 处理完再退出。

【预期输出】没有输出。

最后验证请求：

```bash
curl -I http://meeting.example.net
curl -I https://meeting.example.net
curl https://meeting.example.net/api/health
curl -I https://meeting.example.net/assets/app.js
```

这里四条命令分别验证跳转、HTTPS、API 和静态资源缓存。

【预期输出】

```text
HTTP/1.1 301 Moved Permanently
HTTP/2 200
{"status":"ok"}
HTTP/2 200
cache-control: public, immutable
```

如果结果不对，按这个顺序查：

```bash
docker compose ps
docker compose logs --tail=100 web
docker compose exec web nginx -T
```

这里先确认容器活着。

再看错误日志。

最后看 Nginx 实际加载的配置。

常见失败：

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `directive is not allowed here` | 指令写错层级 | 对照配置树移动 |
| 静态文件 404 | `root` 和挂载路径对不上 | 看 `nginx -T` 里的 `root` |
| 刷新前端路由 404 | 少了 `try_files` | 加 SPA 回退 |
| 接口 502 | `api` 服务名解析不了 | 确认在同一 Compose 网络 |
| 接口 504 | 后端超时 | 查慢查询和 `proxy_read_timeout` |
| 上传 413 | 请求体超过限制 | 调 `client_max_body_size` |
| SSE 不输出 | 缓冲没关 | 单独 location 关 `proxy_buffering` |
| 限流误报 503 | 没改状态码 | `limit_req_status 429` |
| 响应里有两条 `Cache-Control` | `expires` 和 `add_header` 重复 | 只留一种写法 |
| 安全头只在 200 有 | 少了 `always` | 所有 `add_header` 补 `always` |

Nginx 配置进 Git。

线上文件只作为部署产物。

改配置走“改仓库、验证、reload”。

不要直接 `vim` 线上文件。

## 参考链接

- [Nginx core module](https://nginx.org/en/docs/http/ngx_http_core_module.html)
- [Nginx proxy module](https://nginx.org/en/docs/http/ngx_http_proxy_module.html)
- [Nginx request processing](https://nginx.org/en/docs/http/request_processing.html)

<!-- chapter-nav:start -->
---

← [10.07 基于 Nginx 实现灰度系统](./110-基于Nginx实现灰度系统.md) · [返回教程目录](./README.md) · [11.01 用 Swagger 自动生成 API 文档](./112-用Swagger自动生成api文档.md) →
<!-- chapter-nav:end -->
