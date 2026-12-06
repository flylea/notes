# 10.06 Nginx 的两个核心用法

上一节把镜像放进了仓库，这一节让请求进得来。前后端分离的 Nest 应用上线后，公网只开 80/443，所有请求先落到 Nginx：路径是 `/api/` 的转给 Node，其余直接从磁盘读文件。

所谓两大核心用法，就是静态资源服务和反向代理。其余上百个指令都在为它们服务。

![Nginx 反向代理示意](../../assets/1006-1-nginx-reverse-proxy.png)

> **图 10.06-1** 客户端只看见 Nginx，Nginx 再把请求转给后端；后端可以是 Node、Apache 或其他服务。来源：[KeyCDN](https://www.keycdn.com/support/nginx-reverse-proxy)

## 请求进来后的两条路

一个最小可用结构长这样：

```yaml
services:
  web:
    image: nginx:1.30-alpine
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:80"
    volumes:
      - ./dist:/usr/share/nginx/html:ro
      - ./nginx/default.conf:/etc/nginx/conf.d/default.conf:ro
```

上面这段把前端构建产物挂进容器，配置文件只读挂载。先监听 `127.0.0.1:8080`，TLS 和公网入口交给外层，方便在没域名的机器上先跑通。

请求进来后只分两条路：

1. `/api/*`、`/socket.io/*` 转给 Nest 容器。
2. `/` 及其余路径从 `/usr/share/nginx/html` 读文件。

路径越少越好。动态请求多绕一层都慢，静态文件交给 Nginx 才划算。

## 静态站点与 SPA 回退

静态站点的最小 `server` 块只有几行，但每一行都能踩坑：

```nginx
server {
    listen 80;
    server_name _;
    root /usr/share/nginx/html;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

上面这段里，`try_files $uri $uri/ /index.html` 是 SPA 的命门。前端路由 `/rooms/42` 在服务器上没有对应文件，用户按 F5 就会 404。`try_files` 先试文件、再试目录、最后交给 `index.html`，由前端路由接管。少了这一行，表现是“点链接能跳，刷新就白屏”。

缓存要分两类。带哈希的产物可以长缓存，`index.html` 绝对不能缓存：

```nginx
location ~* \.(js|css|woff2|png|svg)$ {
    expires 1y;
    add_header Cache-Control "public, immutable";
}

location = /index.html {
    add_header Cache-Control "no-store";
}
```

上面这段让 `app.8f3a2c.js` 这类文件缓存一年，`index.html` 每次都回源。反过来配，用户会一直拿到旧入口，新版本发布后白屏。

压缩和目录列表也顺手配掉：

```nginx
gzip on;
gzip_comp_level 5;
gzip_min_length 1024;
gzip_types text/plain text/css application/javascript application/json image/svg+xml;
autoindex off;
```

上面这段开启 gzip，关掉目录列表。`autoindex on` 会让 `/uploads/` 被任何人翻出所有文件，默认就该关。

`root` 和 `alias` 的区别是另一个高频错。`root /usr/share/nginx/html` 会把 URI 原样拼在后面：`/a/b.css` 变成 `/usr/share/nginx/html/a/b.css`。`alias` 会替换掉 location 匹配的那段，且必须以 `/` 结尾：

```nginx
location /static/ {
    alias /data/static/;
}
```

上面这段里，`/static/a.png` 会读到 `/data/static/a.png`。写成 `root` 就会多出一层 `/static/`，文件找不到。

## 反向代理：最容易出事故的一段

一个“能用”的反代配置和“生产可用”的配置差七八行，差的每一行都对应一类线上事故：

```nginx
upstream api_upstream {
    least_conn;
    server api:3000 max_fails=2 fail_timeout=10s;
    keepalive 32;
}

server {
    listen 80;
    server_name _;

    location /api/ {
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
        client_max_body_size 20m;
    }
}
```

上面这段里，`proxy_pass` 结尾没有斜杠。写 `http://api_upstream` 会把原始 URI 整个转过去，后端收到 `/api/users`；写 `http://api_upstream/` 会剥掉 `/api/`，后端收到 `/users`。Nest 里 `app.setGlobalPrefix('api')` 已经声明了前缀，所以这里要用不带斜杠的写法，否则 404。

`Host` 和 `X-Forwarded-*` 决定后端怎么看你。不传 `X-Forwarded-For`，Nest 里 `request.ip` 永远是 Nginx 的容器 IP，限流会把所有用户当成一个人；不传 `X-Forwarded-Proto`，应用生成的回调地址会变成 `http://`。NodeAdapter 还要配 `trustProxy`，它才肯信任这些头。

`keepalive` 要三件套：`keepalive 32`、`proxy_http_version 1.1`、`proxy_set_header Connection ""`。只写第一行不生效，Nginx 仍然每个请求新建连接。

上传体积和超时是两个独立的坑。413 是 `client_max_body_size`，504 是 `proxy_read_timeout`。一个 20 MB 的导入任务，两个都得改。

多副本时选对均衡策略。默认轮询适合无状态接口；`least_conn` 把新请求给当前连接最少的节点，长任务多时更稳；`ip_hash` 让同一 IP 固定到同一副本，只在“会话存在进程内存”这种反模式里才需要。这份记录的主线用 JWT，不依赖粘性会话。

WebSocket 需要把 `Upgrade` 头原样传过去：

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

location /socket.io/ {
    proxy_pass http://api_upstream;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $connection_upgrade;
    proxy_read_timeout 3600s;
}
```

上面这段里，`map` 根据请求有没有 `Upgrade` 决定 `Connection` 的值。聊天应用“连上几秒就断、重连又断”，九成是这三行少了一行。`proxy_read_timeout 3600s` 是给空闲长连接留时间，默认 60 秒会把它掐掉。

SSE 不需要 Upgrade，但必须关掉缓冲：

```nginx
location /api/events {
    proxy_pass http://api_upstream;
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 3600s;
    chunked_transfer_encoding on;
}
```

上面这段让事件流边产生边发送。不关缓冲，Nginx 会把事件攒着，前端一个都收不到。应用侧再发一个 `X-Accel-Buffering: no` 响应头，双保险。

location 的匹配顺序也要记住：精确 `=` 最先，`^~` 前缀命中后不再尝试正则，正则 `~`/`~*` 按书写顺序，普通前缀取最长。动态路径用 `^~` 提权：

```nginx
location ^~ /api/ { proxy_pass http://api_upstream; }
location ~* \.(js|css|png)$ { expires 1y; }
```

上面这段保证 `/api/logo.png` 不会被静态正则抢走。

## reload、TLS、日志和限流

`nginx -s reload` 不掐断用户，靠的是进程模型：master 只做管理，worker 处理连接。reload 时 master 读新配置、校验语法、启动新 worker、给老 worker 发退出信号，老 worker 处理完手上的请求再退。

所以改配置不要 `docker restart`，那会把 master 杀掉重建，所有长连接和 WebSocket 都会断。标准流程是先测语法再平滑重载：

```bash
docker exec meeting-web nginx -t
docker exec meeting-web nginx -s reload
```

上面两条命令，第一条只检查语法，第二条让新 worker 接管。`nginx -t` 报 `host not found in upstream`，通常是 `api` 容器还没起来；Nginx 启动时会解析 upstream 域名，解析失败直接退出。

TLS 只在 Nginx 这一层配，Node 容器里不要放证书：

```nginx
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

    add_header Strict-Transport-Security "max-age=15552000" always;

    location /api/ { proxy_pass http://api_upstream; }
    location /       { root /usr/share/nginx/html; try_files $uri $uri/ /index.html; }
}
```

上面这段里，`fullchain.pem` 必须是完整链。只给叶子证书，安卓和部分 curl 会报 `unable to get local issuer certificate`。HSTS 一旦下发就撤不回，先用短 `max-age` 观察一周再调长。证书续期后要 reload，否则 Nginx 还拿着内存里的旧证书。

日志默认看不出慢在哪里。把 upstream 耗时加进去：

```nginx
log_format main '$remote_addr [$time_local] "$request" '
                '$status $body_bytes_sent rt=$request_time '
                'urt=$upstream_response_time rid=$request_id';
access_log /var/log/nginx/access.log main;
```

上面这段里，`rt` 是 Nginx 视角的总耗时，`urt` 是后端耗时。`rt=0.003 urt=-` 说明请求没到后端；`rt=3.010 urt=3.005` 说明慢在 Node；`rt=3.010 urt=0.002` 说明 Nginx 在等客户端。`$request_id` 透传给后端后，前端报错时能拿它在两边日志里对上同一条请求。

限流分两层。Nginx 的 `limit_req` 是入口级，按 IP 挡爬虫和暴力破解；Nest 的 `ThrottlerModule` 是接口级，按用户和路由做业务配额：

```nginx
limit_req_zone $binary_remote_addr zone=login:10m rate=5r/m;

location = /api/auth/login {
    limit_req zone=login burst=3 nodelay;
    limit_req_status 429;
    proxy_pass http://api_upstream;
}
```

上面这段限制单个 IP 每分钟 5 次登录，允许 3 个突发。`burst` 设太大等于没限，登录接口给 3 就够。`$binary_remote_addr` 比 `$remote_addr` 省内存，`10m` 大约能存 16 万个 IP 的计数状态。

## checkpoint 与上线检查

先验证静态站点和反向代理：

```bash
docker exec meeting-web nginx -t
docker exec meeting-web nginx -T | grep -n 'proxy_pass'
```

上面两条命令，第一条测语法，第二条打印合并后的完整配置，确认自己的块真的生效。

```bash
curl -sI http://127.0.0.1:8080/
curl -sI http://127.0.0.1:8080/rooms/42
# 【预期输出】两次都是 200，第二次由 index.html 接住

curl -s http://127.0.0.1:8080/api/health
# 【预期输出】接口返回正常
```

上面这段验证 SPA 深链不 404、接口能通。接口 502 时，先看后端是否监听 `0.0.0.0:3000`；监听 `127.0.0.1` 的进程在容器网络里连不上。

上线前逐条打勾：

1. `nginx -t` 通过，`nginx -T` 里没有残留的测试 `server` 块。
2. 80 端口只做 301，443 是唯一入口，HTTP/2 已开。
3. 证书链完整，HSTS 的 `max-age` 从短值起步。
4. `/api/` 与静态目录的 location 前缀不重叠，动态路径用 `^~` 提权。
5. WebSocket 有 Upgrade 头，SSE 关了缓冲，两处超时单独调过。
6. 日志带 `rt/urt` 与 `$request_id`，并且有轮转。
7. 发布和回滚各演练一次：切镜像 tag、切前端软链、观察 5 分钟。

常见故障和恢复办法：

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 首页正常，刷新子路由 404 | 缺 SPA 回退 | `try_files $uri $uri/ /index.html` |
| 接口 404，后端日志路径少一段 | `proxy_pass` 多写了结尾 `/` | 去掉斜杠，或让两边前缀一致 |
| 上传报 413 | 默认 `client_max_body_size 1m` | 调大，同时改后端校验 |
| 长任务 504 | `proxy_read_timeout` 默认 60s | 按接口调大，别全局调成 1h |
| WebSocket 连上就断 | 缺 `Upgrade` 或 `Connection` 头 | 加 `map` 两行 |
| SSE 前端收不到事件 | Nginx 缓冲 | `proxy_buffering off` 和 `X-Accel-Buffering: no` |
| 限流把所有用户当一个人 | 没传 `X-Forwarded-For`，或后端没 `trust proxy` | 两头都配 |
| 后端连不上，502 | upstream 域名解析失败，或端口没监听 0.0.0.0 | 查 `docker compose logs`，加 `depends_on` |

配好之后，Nginx 成了所有流量的唯一入口。下一节用它按比例把流量分给不同版本，做灰度发布。

<!-- chapter-nav:start -->
---

← [10.05 搭建私有 Docker 镜像仓库](05-搭建私有Docker镜像仓库.md) · [返回教程目录](../../README.md) · [10.07 基于 Nginx 实现灰度系统](07-基于Nginx实现灰度系统.md) →
<!-- chapter-nav:end -->
