# 10.08 可直接使用的 Nginx 配置

改完配置执行了 reload，页面行为却没变。这时先别继续改，去看 `nginx -T` 打印的合并结果。多数“配置不生效”出在文件没被 include、容器挂载路径不对，或者指令写在了不允许的层级，指令本身往往没写错。

这一节从层级开始，拼出一份能进 Git、能 Review、能用 `nginx -T` 完整打印的配置，最后给上线前的检查顺序。

它更像一份可查阅的配置参考，不要求一次读完。第一次读先看“配置是一棵树”和最后的检查顺序，中间的指令块遇到时再回来查。

> 下文默认值对照 Nginx 1.30 官方文档。命令没有在你的 VPS 上跑过，输出标为【预期输出】。

## 配置是一棵树

Nginx 配置按层嵌套。每条指令只能出现在允许它的层，写错层会直接报 `directive is not allowed here`。

```mermaid
flowchart TD
    M[main 全局<br/>worker_processes / error_log / pid] --> E[events<br/>worker_connections]
    M --> H[http<br/>log_format / gzip / upstream]
    H --> S1[server 站点 A]
    H --> S2[server 站点 B]
    S1 --> L1[location /]
    S1 --> L2[location ^~ /api/]
    L2 --> P[proxy_pass 到 upstream]
```

记忆方法：main 管进程，events 管连接，http 管所有站点，server 管一个域名，location 管一类路径。想全局生效就写在 http，想复用的片段就用 include。

![Nginx 请求处理流程](../../assets/1008-1-nginx-request-flow.png)

> **图 10.08-1** Nginx 处理一个请求的实际顺序。配置里的 http、server、location 主要影响 Identify Configuration Block 这一步；限流、鉴权、生成响应分别对应后面的块。来源：[NGINX Blog](https://blog.nginx.org/blog/inside-nginx-how-we-designed-for-performance-scale)

### main 与 events

```nginx
user  nginx;
worker_processes auto;
pid /run/nginx.pid;
error_log /var/log/nginx/error.log warn;

events {
    worker_connections 4096;
    multi_accept on;
    use epoll;
}
```

`worker_processes auto` 让 Nginx 按 CPU 核数启动 worker，比手写固定值稳。`worker_connections 4096` 是单个 worker 的连接上限；反向代理时，一条客户端连接还会占一条到上游的连接，所以实际能承接的请求数约为上限的一半。

`error_log` 平时用 `warn` 就够。排障时临时改成 `info` 或 `debug`，抓完一轮要改回来，这两个级别会写大量日志。`use epoll` 在 Linux 上是默认值，写出来只是让读者一眼看到。

### http 层值得改的默认值

```nginx
http {
    include       /etc/nginx/mime.types;
    default_type  application/octet-stream;

    sendfile        on;
    tcp_nopush      on;
    tcp_nodelay     on;

    keepalive_timeout  75s;
    keepalive_requests 1000;

    server_tokens off;
    client_max_body_size 20m;
    client_body_timeout  15s;
    send_timeout         15s;

    gzip on;
    gzip_comp_level 5;
    gzip_min_length 1024;
    gzip_vary on;
    gzip_types text/plain text/css application/javascript application/json
               application/xml image/svg+xml;
}
```

`sendfile` 让内核直接把文件送到网卡，静态资源多时收益明显。`tcp_nopush` 配合 `sendfile`，等数据凑满一个包再发；`tcp_nodelay` 则让小响应立刻发出。三个开关可以同时开，Nginx 会按场景选择。

`client_max_body_size` 默认只有 1m，这是上传接口返回 413 的最常见原因。`client_body_timeout` 和 `send_timeout` 控制读写客户端时的等待时间，慢客户端会一直占着连接，调小能早点释放。

`gzip` 默认关闭。文本类响应开启后能明显省带宽，图片和视频不要加进 `gzip_types`，它们本身已经压缩过。

如果构建时已经生成了 `.gz` 文件，再开 `gzip_static`，Nginx 会优先发送现成文件，省掉实时压缩的 CPU：

```nginx
gzip_static on;
```

官方 Nginx 镜像带 `ngx_http_gzip_static_module`，用之前可以跑 `nginx -V` 确认。

真正需要改的默认值并不多。下面这张表适合新站点上线前对照一遍：

| 指令 | 默认值 | 建议 | 原因 |
| --- | --- | --- | --- |
| `worker_processes` | `1` | `auto` | 用满 CPU 核数 |
| `worker_connections` | `512` | `4096` | 反向代理时连接计数翻倍 |
| `keepalive_timeout` | `75s` | 保持默认 | 前面有负载均衡时，让 Nginx 的空闲时间略长于它 |
| `sendfile` | `off` | `on` | 静态文件走零拷贝 |
| `tcp_nopush` | `off` | `on` | 与 `sendfile` 配合，减少小包 |
| `client_max_body_size` | `1m` | 按业务设置 | 上传接口会踩 413 |
| `client_body_timeout` | `60s` | `15s` | 慢客户端占连接 |
| `proxy_read_timeout` | `60s` | 普通接口 `30s`，长任务单独放开 | 默认值对慢查询太短，对长连接又太长 |
| `proxy_buffering` | `on` | 保持开启，流式接口关闭 | 解耦慢客户端和快后端 |
| `server_tokens` | `on` | `off` | 不暴露版本号 |
| `gzip` | `off` | `on` | 文本响应省带宽 |
| `add_header` | 仅部分状态码 | 加 `always` | 4xx 和 5xx 也需要安全头 |
| `error_log` | `logs/error.log` | 绝对路径加 `warn` | 容器里的相对路径容易写错位置 |

## 域名和路径怎么匹配

请求进来后，Nginx 先按 `listen` 端口和 `server_name` 选站点，再按 URI 选 `location`。这两步选错，后面的 proxy 配置写得再对也没用。

### server_name 与 default_server

```nginx
server {
    listen 80 default_server;
    server_name _;
    return 444;
}

server {
    listen 443 ssl;
    http2 on;
    server_name meeting.example.net www.meeting.example.net;

    ssl_certificate     /etc/nginx/certs/fullchain.pem;
    ssl_certificate_key /etc/nginx/certs/privkey.pem;
}
```

`server_name` 的匹配顺序是：精确名字，前缀通配 `*.example.net`，后缀通配 `mail.*`，正则 `~^www\d+\.example\.net$`，最后交给 `default_server`。没有显式指定 `default_server` 时，该端口上的第一个 server 块会接住所有未知域名。

这就是“域名指向了别的站点”的常见原因。别人用 IP 直接访问，或者扫描器乱填 Host，都会落到默认块。给默认块 `return 444`，Nginx 会直接断开连接，不返回响应，比返回 404 更省事。

`return 444` 只适合挡无效请求。正常站点仍要有一个 HTTP 到 HTTPS 的跳转块：

```nginx
server {
    listen 80;
    server_name meeting.example.net;
    return 301 https://$host$request_uri;
}
```

`http2 on` 从 Nginx 1.25.1 开始替代 `listen 443 ssl http2`。旧写法还能用，但会提示参数已废弃。

### location 的优先级与静态资源

`location` 的匹配顺序分四步。先找精确匹配 `=`，命中就结束。没有精确匹配时，找出最长的前缀；如果这个前缀带 `^~`，跳过正则，直接用它。否则按书写顺序试正则 `~` 或 `~*`，第一个命中的正则生效。正则都不匹配，才回到刚才记住的最长普通前缀。动态接口用 `^~` 提权，避免被后面的静态正则抢走。

```nginx
root /srv/meeting/web/current;
index index.html;

location / {
    try_files $uri $uri/ /index.html;
    expires -1;
}

location ^~ /assets/ {
    expires 1y;
    access_log off;
}

location = /favicon.ico {
    access_log off;
    log_not_found off;
}
```

`try_files $uri $uri/ /index.html` 是 SPA 的回退规则：文件存在就返回文件，目录存在就找目录下的 index，最后都找不到就交给前端路由。

`expires -1` 等价于 `Cache-Control: no-cache`，浏览器每次都会回来确认 HTML 有没有更新。`/assets/` 下的文件名带哈希，可以放心缓存一年。

`expires` 会自己生成 `Cache-Control`。如果再写一条 `add_header Cache-Control ...`，响应里会出现两个同名头。更麻烦的是，location 里只要出现 `add_header`，server 层的安全头就不再继承。要么只用 `expires`，要么把安全头抽成 snippet，在每个写了 `add_header` 的 location 里重新 include。

静态站 QPS 高时，可以打开文件缓存，减少 `stat` 系统调用：

```nginx
open_file_cache max=10000 inactive=60s;
open_file_cache_valid 60s;
open_file_cache_min_uses 2;
```

`max=10000` 是缓存条目上限，`inactive=60s` 表示 60 秒内没人访问就淘汰，`min_uses=2` 表示访问两次以上才缓存。文件频繁更新时不要开太久，否则客户端会拿到旧内容。

自定义错误页要放在 `server` 或 `location` 里，并给错误页自身加 `internal`：

```nginx
error_page 502 503 504 /50x.html;

location = /50x.html {
    internal;
}
```

`internal` 表示这个路径只能由 Nginx 内部跳转访问，外部直接请求会得到 404。错误页文件要放在 `root` 指向的目录里，否则错误页自己也会 404。

## 反代要调哪些参数

反向代理的指令很多，日常只需要盯住四类：连接复用、请求头、超时和缓冲。

```nginx
upstream api_upstream {
    least_conn;
    server api:3000 max_fails=2 fail_timeout=10s;
    keepalive 32;
}

location ^~ /api/ {
    include snippets/proxy-common.conf;
    proxy_pass http://api_upstream;

    proxy_connect_timeout 5s;
    proxy_send_timeout 30s;
    proxy_read_timeout 30s;
}

# snippets/proxy-common.conf
proxy_http_version 1.1;
proxy_set_header Connection "";
proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
```

`upstream` 里的 `keepalive 32` 是每个 worker 保留的空闲连接数。要让长连接真正生效，还必须写 `proxy_http_version 1.1` 和 `proxy_set_header Connection ""`，缺一个都会退回到短连接。

`proxy_pass http://api_upstream;` 结尾没有斜杠，原始 URI 会完整转给后端，Nest 收到的是 `/api/users`。示例工程用 `app.setGlobalPrefix('api')` 声明了前缀，所以这里不能加斜杠；加了会剥掉 `/api/`，后端收到 `/users`，直接 404。

`X-Forwarded-For` 会追加客户端 IP，`X-Real-IP` 只保留一个。Nest 侧要开 `trust proxy`，否则拿到的还是 Nginx 的地址。

超时和缓冲按症状调，比背默认值有效：

| 现象 | 常见原因 | 处理 |
| --- | --- | --- |
| 502 Bad Gateway | 后端没启动、端口不通、容器不在同一网络 | 先在 Nginx 容器里 `curl` 后端地址 |
| 502 且日志有 `upstream sent too big header` | 上游响应头超过 `proxy_buffer_size` | 调大 `proxy_buffer_size`，再按需调 `proxy_buffers` |
| 504 Gateway Timeout | 后端在 `proxy_read_timeout` 内没返回 | 查慢查询；长任务单独放长超时 |
| 上传 413 | `client_max_body_size` 太小 | 调大，并同步应用侧限制 |
| SSE 或流式接口没有输出 | `proxy_buffering` 把响应攒住了 | 该 location 关掉 `proxy_buffering` 和 `proxy_cache` |

流式接口要单独开一个 location，不要为了它把全局缓冲关掉：

```nginx
location = /api/events {
    include snippets/proxy-common.conf;
    proxy_pass http://api_upstream;
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 1h;
}
```

精确匹配 `=` 的优先级高于 `/api/` 的 `^~`，所以这个块能接住 SSE 请求。普通接口仍然走带缓冲的配置。

安全响应头和限流分别写在 server 和 location 两层：

```nginx
# http 层
limit_req_zone  $binary_remote_addr zone=api:10m rate=30r/s;
limit_conn_zone $binary_remote_addr zone=perip:10m;

# server 层
add_header X-Content-Type-Options nosniff always;
add_header X-Frame-Options SAMEORIGIN always;
add_header Referrer-Policy strict-origin-when-cross-origin always;
add_header Strict-Transport-Security "max-age=15552000" always;

# location 层
limit_req zone=api burst=60 nodelay;
limit_req_status 429;
limit_conn perip 20;
```

`always` 不能省。不加它，Nginx 只在 2xx 和 3xx 响应里加这些头，4xx 和 5xx 不带，安全扫描会判不合规。

`limit_req_status 429` 也要显式写。默认返回 503，监控会把它当成服务不可用，半夜容易误告警。

## 配置怎么拆、怎么多环境

不要把三百行全塞进 `nginx.conf`。按“一个站点一个文件”拆开，公共片段抽出来复用：

```text
/etc/nginx/
  nginx.conf
  conf.d/*.conf
  snippets/proxy-common.conf
  snippets/security-headers.conf
```

`nginx.conf` 的 `http` 段末尾留一个 include：

```nginx
include /etc/nginx/conf.d/*.conf;
```

include 按文件名字典序加载。用 `10-api.conf`、`20-web.conf` 这种前缀，比 `a.conf`、`b.conf` 更可控。`include snippets/proxy-common.conf;` 里的相对路径，是相对 Nginx 的配置前缀 `/etc/nginx`，不是相对当前文件。

配置进 Git 后，机器上的 `/etc/nginx` 只是部署产物。改配置走“改仓库、同步、`nginx -t`、reload”，不要直接 `vim` 线上文件。这样才有 diff、有回滚、有 Review。

多环境可以借官方镜像的模板机制。把以 `.template` 结尾的文件放进 `/etc/nginx/templates/`，容器启动时会替换其中的 `${VAR}`：

```yaml
services:
  web:
    image: nginx:1.30-alpine
    environment:
      SERVER_NAME: meeting.example.net
      API_UPSTREAM: api:3000
    volumes:
      - ./nginx/templates:/etc/nginx/templates:ro
```

```nginx
# nginx/templates/default.conf.template
server {
    listen 80;
    server_name ${SERVER_NAME};

    location /api/ {
        proxy_pass http://${API_UPSTREAM};
    }
}
```

模板脚本只替换确实定义了的环境变量，所以 `$host`、`$uri` 这类 Nginx 变量不会被误伤。反过来说，`${API_UPSTREAM}` 没定义时会原样留在配置里，`nginx -t` 直接失败。这个失败比静默连到错误地址好。

需要按条件改行为时，优先用 `map` 派生变量，不要写一堆 `if`：

```nginx
map $host $api_pool {
    api.example.net   api_upstream;
    admin.example.net admin_upstream;
    default           api_upstream;
}

map $http_user_agent $cache_ok {
    default        1;
    ~*(bot|spider) 0;
}
```

`map` 只能写在 `http` 层，结果在请求开始时计算一次，同一请求内不变。它不能给 `$uri` 这类内置变量赋值；想改 URI 只能用 `rewrite`。

跳转优先用 `return`，它语义清楚，也不会重新走 location 匹配：

```nginx
server {
    listen 80;
    server_name example.net;
    return 301 https://example.net$request_uri;
}

location = /old-page {
    return 301 /new-page;
}

location /legacy/ {
    rewrite ^/legacy/(.*)$ /v2/$1 permanent;
}
```

`rewrite` 的标志位决定流程：`last` 改写后重新匹配 location，`break` 在本 location 继续处理，`redirect` 返回 302，`permanent` 返回 301。`permanent` 会被浏览器长期缓存，路径还在试错时先用 302。

`if` 写在 location 里会创建一个隐式嵌套的 location，只有 `return`、`rewrite`、`set` 这几个指令的行为符合直觉。下面两种写法，后一种更稳：

```nginx
# 不推荐：proxy_pass 写在 if 里
if ($cookie_gray = "1") {
    proxy_pass http://api_v2;
}

# 推荐：用 map 选后端
map $cookie_gray $api_pool {
    default api_v1;
    "1"     api_v2;
}

location /api/ {
    proxy_pass http://$api_pool;
}
```

## 上线前怎么验

配置写对也可能出问题。排障顺序固定为四步，前三步能解决大部分“没生效”和“不知道请求去了哪”。

第一步，`nginx -t` 检查语法和文件是否存在。这一步不过，后面的都不用看。

第二步，`nginx -T` 打印合并后的真实配置。它能看到 include 的最终结果，适合确认容器挂载路径、文件顺序和被覆盖的块：

```bash
docker exec meeting-web nginx -T | grep -nE 'server_name|proxy_pass|limit_req'
```

【预期输出】

```text
42:    server_name meeting.example.net;
58:        proxy_pass http://api_upstream;
59:        limit_req zone=api burst=60 nodelay;
```

第三步，临时把 `error_log` 调到 `debug`。日志里会显示请求匹配了哪个 location、走了哪个 upstream、命中了哪条 rewrite。抓完一轮立刻改回 `warn`。

第四步，需要看连接数时开 `stub_status`：

```nginx
location = /nginx-status {
    stub_status;
    allow 127.0.0.1;
    deny all;
}
```

```bash
curl -s http://127.0.0.1/nginx-status
```

【预期输出】

```text
Active connections: 12
server accepts handled requests
 1024 1024 5120
Reading: 0 Writing: 1 Waiting: 11
```

`Waiting` 高通常是 keepalive 的空闲连接，属于正常。`Reading` 持续高说明请求头收不完，可能是慢客户端。`Writing` 高说明响应发不出去，先去查后端耗时。

TLS 生产配置还值得补三行：

```nginx
ssl_session_tickets off;
ssl_stapling on;
ssl_stapling_verify on;
resolver 223.5.5.5 1.1.1.1 valid=300s;
```

`resolver` 容易漏。只要配置里出现运行时才解析的域名，比如 `proxy_pass http://$backend;`、OCSP 装订或 `auth_request`，就必须显式给 DNS 服务器。Nginx 启动时不会校验，只在运行时报 `no resolver defined to resolve ...`。

HTTP/2 用一行 `http2 on;` 开启。HTTP/3 还需要 UDP 端口、`Alt-Svc` 响应头和编译时带 QUIC 模块，部署前用 `nginx -V` 确认，本教程不展开。

把上面的层拼起来，就是一份可以直接改域名使用的配置：

```nginx
user  nginx;
worker_processes auto;
error_log /var/log/nginx/error.log warn;
pid /run/nginx.pid;

events {
    worker_connections 4096;
    multi_accept on;
}

http {
    include /etc/nginx/mime.types;
    default_type application/octet-stream;

    sendfile on;
    tcp_nopush on;
    tcp_nodelay on;
    keepalive_timeout 75s;
    server_tokens off;

    client_max_body_size 20m;
    client_body_timeout 15s;
    send_timeout 15s;

    open_file_cache max=10000 inactive=60s;
    open_file_cache_valid 60s;
    open_file_cache_min_uses 2;

    gzip on;
    gzip_comp_level 5;
    gzip_min_length 1024;
    gzip_vary on;
    gzip_types text/plain text/css application/javascript application/json image/svg+xml;

    log_format main '$remote_addr [$time_local] "$request" $status '
                    'rt=$request_time urt=$upstream_response_time '
                    'ua=$upstream_addr rid=$request_id';
    access_log /var/log/nginx/access.log main;

    limit_req_zone  $binary_remote_addr zone=api:10m rate=30r/s;
    limit_conn_zone $binary_remote_addr zone=perip:10m;

    upstream api_upstream {
        least_conn;
        server api:3000 max_fails=2 fail_timeout=10s;
        keepalive 32;
    }

    server {
        listen 80 default_server;
        server_name _;
        return 444;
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

        root /srv/meeting/web/current;
        index index.html;

        location ^~ /api/ {
            limit_req zone=api burst=60 nodelay;
            limit_req_status 429;
            limit_conn perip 20;
            include snippets/proxy-common.conf;
            proxy_pass http://api_upstream;
            proxy_connect_timeout 5s;
            proxy_read_timeout 30s;
        }

        location = /api/events {
            include snippets/proxy-common.conf;
            proxy_pass http://api_upstream;
            proxy_buffering off;
            proxy_cache off;
            proxy_read_timeout 1h;
        }

        location ^~ /assets/ {
            expires 1y;
            access_log off;
        }

        location / {
            try_files $uri $uri/ /index.html;
            expires -1;
        }

        error_page 502 503 504 /50x.html;
        location = /50x.html {
            internal;
        }
    }
}
```

这份配置的层级是清楚的：进程和连接在 main、events，全局开关在 http，站点在 server，路径在 location，重复的代理头在 snippet。`snippets/proxy-common.conf` 和证书路径都要换成机器上的真实路径。

上线前按这十条过一遍：

1. 每个 server 都有明确的 `server_name`，并且有一个 `default_server` 兜底；
2. 所有 `add_header` 都带 `always`；
3. `client_max_body_size` 与业务上传上限一致，应用侧也做了校验；
4. 动态路径用 `^~` 或 `=` 提权，不会被静态正则抢走；
5. `Host`、`X-Real-IP`、`X-Forwarded-For` 三个头齐全，Nest 开了 `trust proxy`；
6. 每个 `proxy_pass` 的结尾斜杠都确认过语义；
7. 流式接口单独配了长超时和 `proxy_buffering off`；
8. `error_page` 指向 `internal` 的静态页，不会递归；
9. 配置在 Git 里，`nginx -T` 的结果与仓库一致；
10. 改完执行 `nginx -t && nginx -s reload`，观察 `error_log` 三分钟。

最后是 checkpoint：

```bash
docker exec meeting-web nginx -t
docker exec meeting-web nginx -T | grep -nE 'server_name|proxy_pass|limit_req'
docker exec meeting-web nginx -V 2>&1 | tr ' ' '\n' | grep -E 'gzip_static|http_v2|realip'
docker exec meeting-web nginx -s reload
docker exec meeting-web ps aux | grep 'nginx: worker'
```

【预期输出】

```text
nginx: configuration file /etc/nginx/nginx.conf test is successful
42:    server_name meeting.example.net;
58:        proxy_pass http://api_upstream;
--with-http_gzip_static_module
--with-http_v2_module
nginx: worker process
```

`nginx -T` 是排查“我明明改了为什么没生效”的最终手段。它打印的是合并后真正加载的配置，include 路径写错、文件没挂进容器、后面的块覆盖前面的块，都能在这里看出来。

常见坑集中在下面几类：

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `directive is not allowed here` | 指令层级写错 | `proxy_*` 放 location 或 server，`log_format` 放 http |
| 改完不生效 | 改的是宿主文件，容器挂载路径不同，或者没 reload | 用 `nginx -T` 看真实内容，再 `-t && reload` |
| 未知域名跑到别的站 | 没有 `default_server` | 加默认块 `return 444` |
| 4xx 和 5xx 缺安全头 | `add_header` 没加 `always`，或者 location 里的 `add_header` 断了继承 | 补 `always`，公共头抽成 snippet |
| 响应里出现两个 `Cache-Control` | `expires` 和 `add_header` 同时设置 | 只保留一个 |
| 静态 404 但文件确实在 | `root` 和 `alias` 语义搞混 | 目录映射用 `root`，路径替换用 `alias`，并带尾斜杠 |
| 大文件上传 413 | `client_max_body_size` 太小 | 调大并同步应用侧限制 |
| 限流触发后监控报 503 | 默认状态码是 503 | 写 `limit_req_status 429` |
| 自定义 50x 页导致 500 循环 | 错误页自身又触发 `error_page` | 错误页 location 加 `internal`，不要指向代理路径 |

第 10 章到这里收尾：10.05 讲镜像放在哪，10.06 讲请求怎么进来，10.07 讲新版本怎么放量，10.08 讲配置怎么长期维护。下一章进入工程化工具箱。

<!-- chapter-nav:start -->
---

← [10.07 基于 Nginx 实现灰度系统](07-基于Nginx实现灰度系统.md) · [返回教程目录](../../README.md) · [11.01 用 Swagger 自动生成 API 文档](../11-工程化/01-用Swagger自动生成api文档.md) →
<!-- chapter-nav:end -->
