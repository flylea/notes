# 附录 G Nginx 实战手册

> 一句话结论：Nginx 的核心只有三件事——**把请求路由到正确的位置（location）、把静态文件高效地发出去、把动态请求安全地转给后端**；其余配置都是这三件事的修饰。

这份手册对应编程导航《Nginx 教程》的 15 章，但按“上线时会用到的顺序”重排成 10 个主题。Linux 笔记第 11 章只讲部署流程，Nginx 的细节查这里。

## G.1 它为什么快

Nginx 采用 **master + worker** 多进程模型：master 负责读配置、管理 worker；worker 用异步事件驱动（Linux 上是 epoll）处理连接，一个 worker 可以同时盯着上万个 socket，不会为每个连接开一个线程。

![图 G-1 Nginx 的 master-worker 与事件循环](assets/chD/chD-nginx-master.svg)

图 G-1 Nginx 的 master-worker 与事件循环。结论：`worker_processes auto` 通常等于 CPU 核数；瓶颈通常在磁盘、后端或带宽，而不是 worker 数量。

适用边界：Nginx 擅长静态文件、TLS 终止、反向代理、缓存和限流；不适合跑业务逻辑（那是 Node/Java/Python 的事），也不适合做需要复杂健康检查的七层网关（那是 HAProxy/云 LB 的强项）。

## G.2 安装与目录

```bash
sudo apt update
sudo apt install -y nginx
nginx -v            # 版本
nginx -V            # 版本 + 编译参数 + 模块
systemctl status nginx
```

Ubuntu 的目录约定：

| 路径 | 作用 |
|---|---|
| `/etc/nginx/nginx.conf` | 主配置，含 `events`、`http`、`include` |
| `/etc/nginx/sites-available/` | 站点配置，放在这里不一定生效 |
| `/etc/nginx/sites-enabled/` | 指向 `sites-available` 的软链接，**生效的是这里** |
| `/etc/nginx/conf.d/` | 片段配置，`*.conf` 会被 include |
| `/var/www/` | 静态站点根目录 |
| `/var/log/nginx/access.log` | 访问日志 |
| `/var/log/nginx/error.log` | 错误日志 |

启用一个站点：

```bash
sudo ln -s /etc/nginx/sites-available/notes-demo /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

`nginx -t` 通过再 reload；reload 是平滑重载，不会断开现有连接。只有改监听端口、换二进制、加模块才需要 restart。

## G.3 配置模型

![图 G-2 Nginx 配置层级与请求落点](assets/chD/chD-nginx-conf.svg)

图 G-2 Nginx 配置层级与请求落点。结论：`server` 管“哪个域名/端口”，`location` 管“哪个路径”；指令按层级继承，子级覆盖父级。

匹配优先级（简化）：

1. `location = /path` 精确匹配；
2. `location ^~ /prefix/` 前缀匹配且不再检查正则；
3. `location ~ regex` / `~*` 正则匹配；
4. `location /prefix/` 普通前缀匹配，取最长。

不要在同一台机器上堆几十个正则 location；能用前缀就用前缀，排错成本低得多。

## G.4 静态站点与 SPA

最小静态站点：

```nginx
server {
    listen 80;
    server_name demo.example.com;

    root /var/www/notes-demo/public;
    index index.html;

    location / {
        try_files $uri $uri/ =404;
    }
}
```

SPA（Vue/React）需要把未知路径回落到 `index.html`：

```nginx
location / {
    try_files $uri $uri/ /index.html;
}
```

`root` 与 `alias` 的区别：

```nginx
# 请求 /assets/app.js -> /var/www/notes-demo/public/assets/app.js
root /var/www/notes-demo/public;

# 请求 /static/app.js -> /var/www/notes-demo/public/app.js
location /static/ {
    alias /var/www/notes-demo/public/;
}
```

`alias` 末尾的 `/` 和 `location` 末尾的 `/` 必须对应，否则路径会拼错。

压缩与缓存头：

```nginx
gzip on;
gzip_min_length 1024;
gzip_types text/css application/javascript application/json image/svg+xml;

# 带 hash 的静态资源可以长缓存
location /assets/ {
    expires 1y;
    add_header Cache-Control "public, immutable";
}

# index.html 不要缓存，否则发版后用户还看旧页面
location = /index.html {
    add_header Cache-Control "no-cache";
}
```

## G.5 反向代理

```nginx
location /api/ {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_connect_timeout 5s;
    proxy_read_timeout 60s;
}
```

**`proxy_pass` 末尾有没有 `/`，行为完全不同**：

| 配置 | 请求 `/api/notes` 转发到 |
|---|---|
| `proxy_pass http://127.0.0.1:3000;` | `http://127.0.0.1:3000/api/notes` |
| `proxy_pass http://127.0.0.1:3000/;` | `http://127.0.0.1:3000/notes` |

WebSocket 需要升级头：

```nginx
location /ws/ {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 3600s;
}
```

常见状态码的归因：

| 状态码 | 含义 | 先看哪里 |
|---|---|---|
| 502 | 后端拒绝连接/进程崩了 | `systemctl status notes-demo`、`ss -lntp \| grep 3000`、error.log |
| 504 | 后端超时 | `proxy_read_timeout`、后端慢查询、日志耗时 |
| 499 | 客户端先断开 | 后端太慢或客户端超时，结合 `$request_time` |
| 413 | 请求体超过限制 | `client_max_body_size` |
| 403 | 文件权限/目录 `x` 位 | `namei -l`、Nginx worker 用户 |

## G.6 HTTPS

最省事的路径是 certbot 的 Nginx 插件：

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d demo.example.com
sudo certbot renew --dry-run
```

它会把 80 端口的验证做完，自动改配置并加续期定时器。手动配置的核心是：

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name demo.example.com;

    ssl_certificate     /etc/letsencrypt/live/demo.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/demo.example.com/privkey.pem;

    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;
    ssl_prefer_server_ciphers off;

    add_header Strict-Transport-Security "max-age=31536000" always;
}

server {
    listen 80;
    server_name demo.example.com;
    return 301 https://$host$request_uri;
}
```

HSTS 先别急着开：确认 HTTPS 稳定、证书续期正常后再加，否则证书出问题时浏览器会强制走 HTTPS，连降级都做不到。

没有域名时，可以用 `<公网IP>.sslip.io` 走同样的 HTTP-01 验证；它会把域名解析回这个 IP，适合练手，不适合长期生产。

续期检查：

```bash
systemctl list-timers | grep certbot
sudo certbot certificates
```

## G.7 负载均衡

```nginx
upstream notes_backend {
    least_conn;
    server 10.0.0.11:3000 max_fails=3 fail_timeout=10s;
    server 10.0.0.12:3000 max_fails=3 fail_timeout=10s;
    keepalive 32;
}

server {
    location /api/ {
        proxy_pass http://notes_backend;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
    }
}
```

| 策略 | 适用 | 注意 |
|---|---|---|
| 默认轮询 | 后端性能接近 | 无状态服务 |
| `least_conn` | 请求耗时差异大 | 长连接会干扰判断 |
| `ip_hash` | 需要会话粘性 | 负载可能不均，NAT 后大量用户同 IP |
| `hash $request_uri` | 缓存命中率优先 | 后端需一致 |

`max_fails` + `fail_timeout` 只是被动标记，不是主动健康检查；开源版 Nginx 没有 `health_check`（商业版/部分第三方模块才有）。单机负载均衡也不是高可用——Nginx 自己挂了就全挂，真正的高可用要两台 Nginx + VIP（keepalived）或云负载均衡，放到第二季。

## G.8 性能与缓存

```nginx
worker_processes auto;
events {
    worker_connections 2048;
    multi_accept on;
}

http {
    sendfile on;
    tcp_nopush on;
    tcp_nodelay on;
    keepalive_timeout 65;
    open_file_cache max=10000 inactive=30s;
    open_file_cache_valid 60s;
}
```

代理缓存（适合读多写少、可容忍短暂旧数据的接口）：

```nginx
proxy_cache_path /var/cache/nginx/notes levels=1:2 keys_zone=notes_cache:10m max_size=1g inactive=60m;

location /api/public/ {
    proxy_cache notes_cache;
    proxy_cache_valid 200 30s;
    proxy_cache_key "$scheme$host$request_uri";
    add_header X-Cache-Status $upstream_cache_status;
}
```

`$upstream_cache_status` 会显示 `HIT/MISS/EXPIRED/STALE`，这是验证缓存是否生效的最直接方式。

不要做的事：给登录接口、带用户身份的接口开公共缓存；把 `proxy_buffering off` 当成万能优化；在没有压测数据时乱调 `worker_connections`。

## G.9 日志、监控与排错

推荐在 `http` 里定义带耗时的格式：

```nginx
log_format main '$remote_addr - $remote_user [$time_local] "$request" '
                '$status $body_bytes_sent "$http_referer" "$http_user_agent" '
                'rt=$request_time urt=$upstream_response_time';
access_log /var/log/nginx/access.log main;
```

`rt` 是 Nginx 看到的总耗时，`urt` 是后端耗时；两者差距大，说明慢在客户端或网络，不在后端。

开一个只允许本机访问的状态页：

```nginx
location = /nginx_status {
    stub_status;
    allow 127.0.0.1;
    deny all;
}
```

排错顺序（以 502 为例）：

1. `sudo nginx -t`：配置有没有语法错误；
2. `sudo tail -n 50 /var/log/nginx/error.log`：Nginx 自己怎么说；
3. `systemctl status notes-demo`：后端活没活；
4. `ss -lntp | grep 3000`：端口有没有监听；
5. `curl -v http://127.0.0.1:3000/healthz`：绕过 Nginx 直连后端；
6. `journalctl -u notes-demo -n 100 --no-pager`：后端为什么死。

日志分析可以用 GoAccess 快速看 TOP IP、状态码、UA；长期方案是第 11 章的日志轮转 + 第二季的 Prometheus/Grafana。

## G.10 安全与限流

```nginx
server_tokens off;
client_max_body_size 10m;

limit_req_zone $binary_remote_addr zone=api_limit:10m rate=10r/s;
limit_conn_zone $binary_remote_addr zone=conn_limit:10m;

location /api/ {
    limit_req zone=api_limit burst=20 nodelay;
    limit_conn conn_limit 20;
    proxy_pass http://127.0.0.1:3000;
}

location ~ /\.(git|env) {
    deny all;
}
```

注意：

- `limit_req` 按 IP 限速，NAT/代理后大量用户共享 IP 时会误伤；有 CDN 时要看 `X-Forwarded-For`，但不能无条件信任。
- `deny all` 要放在正确层级，location 的继承规则容易写错。
- 不要用 Nginx 做 WAF；真正的 WAF、DDoS 清洗在云厂商或专用设备。

## G.11 一页最小可用配置

`/etc/nginx/sites-available/notes-demo`：

```nginx
server {
    listen 80;
    server_name demo.example.com;

    root /var/www/notes-demo/public;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }

    location /healthz {
        proxy_pass http://127.0.0.1:3000/healthz;
        access_log off;
    }
}
```

上线检查单：

- [ ] `nginx -t` 通过
- [ ] `systemctl reload nginx` 后 `curl -I http://127.0.0.1` 返回 200
- [ ] 域名 A 记录指向 VPS，`dig +short demo.example.com` 正确
- [ ] 安全组与 ufw 都放行 80/443
- [ ] `certbot --nginx -d` 成功，`certbot renew --dry-run` 通过
- [ ] `curl -I https://demo.example.com` 返回 200，证书链完整
- [ ] 日志里没有持续 502/504，`$request_time` 在可接受范围

## G.12 与原课程 15 章的对照

| 原课程章节 | 本手册位置 |
|---|---|
| 1 走进 Nginx 世界 | D.1 |
| 2 环境搭建与安装 | D.2 |
| 3 基础配置 | D.3 |
| 4 静态资源服务 | D.4 |
| 5 反向代理基础 | D.5 |
| 6 负载均衡 | D.7 |
| 7 HTTPS 与 SSL | D.6 |
| 8 虚拟主机与域名 | D.4、D.6 |
| 9 性能调优 | D.8 |
| 10 缓存策略 | D.8 |
| 11 常见业务场景 | D.4、D.5 |
| 12 安全防护 | D.10 |
| 13 监控与运维 | D.9 |
| 14 模块扩展 / OpenResty | 第二季候选 |
| 15 集群与高可用 | D.7 末尾概述，第二季展开 |

官方资料：<https://nginx.org/en/docs/> · 中文文档：<https://nginx.org/cn/docs/>

上一章：[第 15 章 集群与高可用](15-集群与高可用.md) · 返回：[README](README.md)
