# 第 33 章 从代码到 HTTPS

应用在服务器上已经能跑：

```bash
curl -fsS http://127.0.0.1:3000/healthz
```

【预期输出】

```text
{"ok":true}
```

但浏览器打开域名还是超时。代码本身没有问题，缺的是从公网到进程的整条链路。

这一章从 Node 进程开始，一段一段接通 systemd、Nginx 和证书。每接通一段，都用一条命令验证，失败时知道该退回哪一层。

## 33.1 最终请求要落到哪里

接通以后，下面两条命令都应该成功：

```bash
curl -I https://notes.example.com/
curl -fsS https://notes.example.com/healthz
```

【预期输出】

```text
HTTP/2 200
content-type: text/html
{"ok":true}
```

请求实际经过的路径是：

```text
浏览器
  -> DNS
  -> 云安全组和 ufw
  -> Nginx :443
       -> /opt/notes-demo/current/public
       -> 127.0.0.1:3000
            -> /opt/notes-demo/data/notes.db
```

DNS 把域名换成公网 IP。云安全组和 ufw 决定 80、443 能不能进来。

Nginx 负责 TLS、静态文件和反向代理。Node 只监听回环地址，处理 API 和健康检查。SQLite 文件放在 release 目录之外，发布新版本时数据不会被覆盖。

公网只暴露 80 和 443，Nginx 终止 TLS，静态文件和 API 分流，Node 只监听 `127.0.0.1:3000`。

链路上每一段都可能单独坏掉。浏览器提示找不到域名，问题在 DNS；连接一直超时，问题在安全组、ufw 或路由。

Nginx 返回 502，说明它到了，但 Node 没响应；页面能打开但提交失败，问题可能在 Node、SQLite 权限或磁盘。

## 33.2 先让 Node 在本机跑起来

假设代码已经放在 `/opt/notes-demo/source`，Node 由系统包安装，入口是 `server.js`。

先做一次手工发布，建好数据目录、第一个 release 和 `current` 软链接：

```bash
sudo install -d -o deploy -g deploy /opt/notes-demo
sudo chown -R deploy:deploy /opt/notes-demo
sudo install -d -o deploy -g deploy /opt/notes-demo/data
sudo install -d -o deploy -g deploy /opt/notes-demo/releases/20261205-1200
sudo -u deploy rsync -a --exclude node_modules --exclude .git \
  /opt/notes-demo/source/ /opt/notes-demo/releases/20261205-1200/
sudo -u deploy /usr/bin/npm --prefix /opt/notes-demo/releases/20261205-1200 ci --omit=dev
sudo -u deploy ln -sfn /opt/notes-demo/releases/20261205-1200 /opt/notes-demo/current
```

这七条命令做了一件很朴素的事：把代码复制到一个新目录，装好依赖，再让 `current` 指向这个目录。下一章会把它们写成发布脚本。

`--exclude node_modules` 避免把本机调试用的依赖带进去，`npm ci` 会按 `package-lock.json` 重新安装。

`--omit=dev` 不安装开发依赖，生产环境只保留运行需要的包。

接着写 systemd unit：

```ini
# /etc/systemd/system/notes-demo.service
[Unit]
Description=notes-demo API
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=deploy
Group=deploy
WorkingDirectory=/opt/notes-demo/current
Environment=NODE_ENV=production
Environment=HOST=127.0.0.1
Environment=PORT=3000
ExecStart=/usr/bin/node /opt/notes-demo/current/server.js
Restart=on-failure
RestartSec=2s
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/opt/notes-demo/data

[Install]
WantedBy=multi-user.target
```

先看四个关键项：

- `WorkingDirectory` 指向 `current`，以后切换软链接就能换版本。
- `Environment=HOST=127.0.0.1` 让 Node 只监听本机，公网不能直接连 3000。
- `ExecStart` 写 `/usr/bin/node`，不依赖 `deploy` 用户 PATH 里的 nvm。
- `ReadWritePaths` 只放行数据目录，其他系统目录在 `ProtectSystem=strict` 下是只读的。

`HOST` 只有在应用代码读取 `process.env.HOST` 时才生效。服务如果写死了 `0.0.0.0`，先改代码。

应用还要写日志或上传文件时，把对应目录加进 `ReadWritePaths`，否则 systemd 的只读沙箱会挡住写入。

加载并启动：

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now notes-demo
systemctl status notes-demo --no-pager
curl -fsS http://127.0.0.1:3000/healthz
```

【预期输出】

```text
Active: active (running)
{"ok":true}
```

如果状态里出现 `status=200/CHDIR`，先查 `WorkingDirectory` 是否存在。出现 `status=203/EXEC`，先查 `ExecStart` 的路径和文件权限。

服务不断重启时，先执行 `sudo systemctl stop notes-demo`，再看日志，不要让重启循环把现场刷掉。

## 33.3 让 Nginx 先把 HTTP 跑通

安装 Nginx 和 certbot：

```bash
sudo apt update
sudo apt install -y nginx certbot python3-certbot-nginx
```

站点配置先只监听 80：

```nginx
# /etc/nginx/sites-available/notes-demo
server {
    listen 80;
    listen [::]:80;
    server_name notes.example.com;

    root /opt/notes-demo/current/public;
    index index.html;
    client_max_body_size 2m;

    location / {
        try_files $uri $uri/ =404;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Connection "";
        proxy_read_timeout 30s;
    }

    location = /healthz {
        proxy_pass http://127.0.0.1:3000/healthz;
        proxy_set_header Host $host;
    }
}
```

这里先不写 443。证书文件还不存在，提前写 `ssl_certificate` 会让 `nginx -t` 失败。

三个 `location` 各管一段：

- `location /` 返回 `current/public` 下的静态文件，找不到就返回 404。
- `location /api/` 把 API 请求转给本机 Node。
- `location = /healthz` 精确匹配健康检查，不把其他路径带进来。

`proxy_pass http://127.0.0.1:3000;` 末尾没有斜杠，Nginx 会保留原始路径。

随手加一个 `/`，可能把 `/api/notes` 改写成 `/notes`，接口就会 404。

启用站点并检查：

```bash
sudo ln -s /etc/nginx/sites-available/notes-demo /etc/nginx/sites-enabled/notes-demo
sudo nginx -t
sudo systemctl reload nginx
```

【预期输出】

```text
nginx: configuration file /etc/nginx/nginx.conf test is successful
```

Nginx 以 `www-data` 运行，需要穿过应用目录，读取静态文件：

```bash
sudo setfacl -m u:www-data:x /opt/notes-demo /opt/notes-demo/releases /opt/notes-demo/releases/20261205-1200
sudo setfacl -R -m u:www-data:rX /opt/notes-demo/releases/20261205-1200/public
```

先用 `--resolve` 绕过 DNS，直接验证 Nginx：

```bash
curl -I --resolve notes.example.com:80:203.0.113.10 http://notes.example.com/
curl -fsS --resolve notes.example.com:80:203.0.113.10 http://notes.example.com/healthz
```

【预期输出】

```text
HTTP/1.1 200 OK
{"ok":true}
```

第一条验证静态页，第二条验证反向代理。返回 502 时，先直连 Node：

```bash
curl -v http://127.0.0.1:3000/healthz
sudo journalctl -u notes-demo -n 50 --no-pager
```

返回 403 时，先用 `namei -l /opt/notes-demo/current/public/index.html` 看路径上哪一级缺少 `x` 权限，再查 AppArmor。

不要先改 `chmod 777`。

## 33.4 证书只解决加密，不解决连通

签证书之前，先确认三件事：

1. 域名的 A 或 AAAA 记录指向这台机器。
2. 云安全组和 ufw 放行 80 和 443。
3. 公网访问 80 端口时，Nginx 能返回站点或 ACME challenge。

```bash
dig +short notes.example.com
sudo ufw status verbose
curl -I http://notes.example.com/
```

【预期输出】

```text
203.0.113.10
Status: active
80/tcp                     ALLOW       Anywhere
443/tcp                    ALLOW       Anywhere
HTTP/1.1 200 OK
```

三项都通过后，执行：

```bash
sudo certbot --nginx -d notes.example.com
```

certbot 会向 Let's Encrypt 申请证书，完成 HTTP-01 验证，再修改 Nginx 配置。成功时会看到类似输出：

【预期输出】

```text
Successfully received certificate.
Certificate is saved at: /etc/letsencrypt/live/notes.example.com/fullchain.pem
```

HTTP-01 的验证方式是：Let's Encrypt 从公网访问 `http://notes.example.com/.well-known/acme-challenge/随机串`。

Nginx 必须把这个路径下的指定内容原样返回。

DNS 没生效、80 被安全组挡住、Nginx 把请求重定向到 HTTPS，都会让验证失败。

签发证书依赖 DNS、80 端口和 Nginx 三件事同时成立。任何一项不通，certbot 都拿不到证书。

签发后检查 HTTPS、证书和续期：

```bash
curl -I https://notes.example.com/
sudo certbot certificates
sudo certbot renew --dry-run
systemctl list-timers | grep certbot
```

【预期输出】

```text
HTTP/2 200
Certificate Name: notes.example.com
    Expiry Date: 2027-03-05
Congratulations, all simulated renewals succeeded
```

`certbot renew --dry-run` 只模拟续期，不替换现有证书。它能提前发现 80 端口被关、Nginx 配置被改、续期任务没装上的问题。

续期也依赖 80 端口可达。只在签发当天放行 80，几个月后续期仍然会失败。

签发和续期走同一条 HTTP-01 路径，防火墙规则不能只在第一天有效。

HTTPS 稳定运行一段时间后，再考虑 HSTS：

```nginx
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
```

这行让浏览器在一年内强制使用 HTTPS。先确认所有子域都支持 HTTPS，再加 `includeSubDomains`。站点还没稳定时提前打开，出问题后浏览器不会让你轻松退回 HTTP。

证书报错时，先看 Let's Encrypt 的日志：

```bash
sudo tail -n 80 /var/log/letsencrypt/letsencrypt.log
```

日志里会写明是 DNS 解析失败、连接超时、challenge 内容不对，还是 Nginx 配置没有被找到。按错误发生的层处理，不要反复重跑 `certbot`。

下一章把这次手工发布变成可重复的流程，并让健康检查失败时自动退回上一版。

上一章：[第 32 章 安全加固](32-安全加固.md) · 下一章：[第 34 章 发布与回滚](34-发布与回滚.md)
