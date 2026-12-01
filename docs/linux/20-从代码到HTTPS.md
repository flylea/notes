# 第 20 章 从代码到 HTTPS：把整套流程收束起来

> 先确认最终目标：
>
> ```bash
> curl -I https://notes.example.com/
> curl -fsS https://notes.example.com/healthz
> ```
>
> 第一条要看到 `200`，第二条要返回 `{"ok":true}`。如果第一条超时，回到第 16 章查 DNS、安全组和 ufw；如果返回 `502`，先直连 `127.0.0.1:3000`，不要先改证书。
>
> 本章把前面的内容收束成一条完整链路：代码 → release → systemd → Nginx → HTTPS → 备份 → 故障演练。

## 20.1 本章目标

1. 能把 `notes-demo` 的 systemd unit 指向 `current`，让部署脚本切换 release 后服务真正使用新代码。
2. 能配置 Nginx 反向代理，让静态文件由 Nginx 返回、`/api/` 和 `/healthz` 转发到本机 Node。
3. 能用 certbot 签发证书、验证自动续期，并完成一次备份恢复和一次 502 故障演练。

**放到你的项目里**：这一章不再增加新的 Linux 大类，而是把用户、权限、进程、包管理、网络、脚本和日志串起来。能独立复现这套流程，才算真正会部署。

最终验收不是“页面上出现一个锁”，而是：换一台同版本的 VPS，你能按笔记从空系统重新走到 HTTPS；服务挂掉时，你能在 10 分钟内说清是 DNS、防火墙、Nginx、Node 还是数据库的问题。

## 20.2 最终链路

上线后的请求路径是：

```text
Browser
  -> DNS
  -> 云安全组 + ufw
  -> Nginx :443（TLS 终止）
       -> current/public（静态文件）
       -> 127.0.0.1:3000（Node API）
            -> data/notes.db（SQLite）
```

Node 不直接对公网开放。Nginx 负责 TLS、静态文件、反向代理和访问日志；Node 只监听回环地址，处理 `/api/` 和 `/healthz`。

![图 20-1 HTTPS 请求的最终落点](assets/ch20/ch20-request-path.svg)

图 20-1 HTTPS 请求的最终落点。结论：公网只暴露 80/443；Nginx 终止 TLS；静态文件和 API 分流；Node 只监听 `127.0.0.1:3000`。

这条链路的每一段都可能单独坏掉：DNS 错了，浏览器根本找不到机器；安全组没放行，TCP 连接超时；Nginx 配置错了，可能返回 404 或 502；Node 挂了，只有 `/api/` 和 `/healthz` 受影响；SQLite 文件权限不对，API 可能启动成功但第一次写入就失败。排错时先确定“哪一段还有响应”，不要把所有问题都归因于证书。

## 20.3 让 systemd 指向 current

第 12 章的 unit 还是 Python 占位服务。现在把它换成 Node，并把工作目录指向 `current`：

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

几个关键点：

- `WorkingDirectory` 指向 `current`，部署脚本切换软链接后，服务下次启动就读到新 release。
- `ExecStart` 用 `/usr/bin/node`，不依赖 deploy 用户的 nvm PATH。
- `ReadWritePaths` 只放行数据目录；SQLite 文件不能被 systemd 的只读沙箱挡住。
- 不要用 root 跑 Node；`User=deploy` 和 `NoNewPrivileges=true` 是底线。

`ProtectSystem=strict` 会把 `/usr`、`/boot`、`/etc` 等系统目录设为只读，应用只能写 `ReadWritePaths` 明确列出的路径。这样做的好处是：即使 Node 被利用，也不能随手改系统二进制；代价是应用如果还要写缓存、上传目录或日志文件，必须逐个放行。

`WorkingDirectory=/opt/notes-demo/current` 里的 `current` 是软链接。systemd 启动时解析到具体 release；部署脚本切换软链接后，下一次 `restart` 才会读新目录。只切换软链接而不重启，正在运行的 Node 仍然使用旧代码。

`NODE_ENV=production` 让很多框架关闭开发模式、减少调试输出；`PORT=3000` 要和 Nginx 的 `proxy_pass` 一致。环境变量写在 unit 里，部署脚本就不需要把配置塞进命令行，也不会在 shell 历史里留下敏感值。

```bash
sudo systemctl daemon-reload
sudo systemctl enable notes-demo
```

这里只 `enable`，不 `start`：`current` 还不存在，现在启动只会得到 `status=200/CHDIR`，然后不停重启。等 11.6 首次部署生成 `current` 之后，再 `systemctl start notes-demo` 并看日志。

改 unit 后必须 `daemon-reload`；只改应用代码不需要。

## 20.4 先把 HTTP 跑通

先确认 Nginx 和证书插件已安装：

```bash
sudo apt update
sudo apt install -y nginx certbot python3-certbot-nginx
```

先把站点配置写到 `/etc/nginx/sites-available/notes-demo`。这一步只监听 80，不写 443：

```nginx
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

为什么先不写 443？因为 `ssl_certificate` 指向的证书文件还不存在。此时执行 `nginx -t` 会直接报错，Nginx 也不会重新加载。正确顺序是：先让 80 端口能正常提供站点和 ACME challenge，再让 certbot 申请证书，最后加 443。

这段配置解决三件事：

- `location /` 只返回 `current/public` 下的静态文件；找不到就 404，不会把请求乱转给 Node。
- `location /api/` 把 API 请求转给本机 Node；`proxy_set_header` 把原始 Host、客户端 IP 和协议传给应用。
- `location = /healthz` 精确匹配健康检查，不让它落到静态文件目录。

`try_files $uri $uri/ =404` 的顺序是：先找同名文件，再找目录，最后返回 404。它不会自动变成 SPA 的 `index.html` 回退；如果项目是前端单页应用，要显式写 `try_files $uri $uri/ /index.html`，并确认 API 路径不会被这条规则吞掉。

`X-Forwarded-For` 让 Node 知道真实客户端 IP，`X-Forwarded-Proto` 让应用知道外部是 HTTPS。缺少这些头，应用生成的绝对链接、日志里的客户端地址和限流规则都可能出错。

`client_max_body_size 2m` 限制上传大小，防止一个请求把内存和磁盘打满；`proxy_read_timeout 30s` 限制 Nginx 等上游的时间。它们不是越大越好：超时太长会让故障请求占住连接，太短会误杀慢查询。

启用站点：

```bash
sudo ln -s /etc/nginx/sites-available/notes-demo /etc/nginx/sites-enabled/notes-demo
sudo nginx -t
sudo systemctl reload nginx
curl -I http://notes.example.com/healthz
```

`proxy_pass` 末尾不要随手加 `/`。`proxy_pass http://127.0.0.1:3000;` 会保留原始路径；加了 `/` 可能把 `/api/notes` 改写成 `/notes`，接口就会 404。

Nginx 以 `www-data` 运行，必须能穿过 `/opt/notes-demo` 并读取 `current/public`。第一次部署生成 `current` 后，在 11.6 节执行 ACL 命令；`deploy.sh` 也会给新 release 的 `public/` 补 ACL。如果系统没装 `acl`，先安装并确认 `setfacl` 可用。

如果 `curl http://notes.example.com/healthz` 返回 502，先不要执行 certbot。此时说明 80 端口的 Nginx 已经到了，但 Node 不可用；先按第 16 章检查 `ss`、`systemctl status` 和 `journalctl`。证书解决的是“加密”，不是“后端进程没起”。

## 20.5 签发证书，再加 443

![图 20-2 证书签发与续期链路](assets/ch20/ch20-cert-renew.svg)

图 20-2 证书签发与续期链路。结论：HTTP-01 需要 80 端口可达，续期失败先查 80 和 DNS。

前提条件：

1. 域名的 A/AAAA 记录指向这台 VPS。
2. 云安全组和 ufw 放行 80/443。
3. Nginx 的 80 端口配置能返回 `/.well-known/acme-challenge/`。

```bash
dig +short notes.example.com
sudo ufw status verbose
sudo certbot --nginx -d notes.example.com
```

certbot 会完成 HTTP-01 验证，写入证书并修改 Nginx 配置。它通常会新增 443 server、把 80 重定向到 HTTPS。最终形态大致是：

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name notes.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name notes.example.com;

    ssl_certificate /etc/letsencrypt/live/notes.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/notes.example.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers off;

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

这段是签发成功后的目标形态，不是签发前就要写死的配置。证书文件不存在时，先写 443 会让 `nginx -t` 失败；如果你选择自己维护配置，就在 certbot 成功后按这个结构替换，再执行 `sudo nginx -t && sudo systemctl reload nginx`。

HTTP-01 的本质是：Let's Encrypt 从公网访问 `http://你的域名/.well-known/acme-challenge/随机串`，Nginx 必须把 certbot 写下的内容原样返回。DNS 没生效、80 被安全组挡住、Nginx 把请求重定向到 HTTPS，都会让验证失败。失败后先看 certbot 的错误类型，不要连续重复申请；Let's Encrypt 对失败和重复签发有速率限制。

certbot 生成的 `fullchain.pem` 包含服务器证书和中间证书，`privkey.pem` 是私钥。Nginx 配 `fullchain` 而不是只配站点证书，浏览器才能补全证书链；私钥权限要保持 `600` 左右，不要复制到仓库或聊天窗口。

签发后检查：

```bash
sudo certbot certificates
sudo certbot renew --dry-run
systemctl list-timers | grep certbot
curl -I https://notes.example.com/
openssl s_client -connect notes.example.com:443 -servername notes.example.com </dev/null 2>/dev/null | openssl x509 -noout -dates
```

![图 20-3 certbot 的 HTTP-01 验证与续期](assets/ch20/ch20-cert.svg)

图 20-3 certbot 的 HTTP-01 验证与续期。结论：证书不是“装一次就完了”；DNS、80 端口和 Nginx challenge 三者都通，才能签发和续期。

只有 HTTPS 稳定后，才考虑 HSTS：

```nginx
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
```

HSTS 会让浏览器在一段时间内强制走 HTTPS。先确认所有子域都支持 HTTPS，再加 `includeSubDomains`。

## 20.6 一条命令部署

把代码放到 `/opt/notes-demo/source`，由 `deploy` 用户拥有。项目源码结构、systemd unit 和 Nginx 配置见本章 20.2–20.5 节；两个脚本的写法见 [Shell 教程第 10 章](../shell/10-实战脚本.md)。部署脚本默认使用这个目录。脚本本身也放在这台机器上，`/opt/notes-demo/scripts/`：

```bash
sudo mkdir -p /opt/notes-demo/source
sudo chown -R deploy:deploy /opt/notes-demo
sudo -u deploy git clone <你的仓库地址> /opt/notes-demo/source
sudo install -d -o deploy -g deploy /opt/notes-demo/scripts
sudo install -o deploy -g deploy -m 755 scripts/deploy.sh scripts/backup.sh /opt/notes-demo/scripts/
```

`deploy.sh` 会执行 `npm ci --omit=dev`，所以仓库里必须有 `package-lock.json`；只有 `package.json` 会直接失败。

脚本要求“用 `deploy` 用户运行”，用 root 加 `APP_USER=deploy` 不行，会停在“请用 deploy 用户运行”。先检查配置：

```bash
sudo -u deploy /opt/notes-demo/scripts/deploy.sh --check
```

再执行真实部署：

```bash
sudo -u deploy /opt/notes-demo/scripts/deploy.sh
readlink -f /opt/notes-demo/current
sudo systemctl start notes-demo
sleep 1
systemctl status notes-demo --no-pager
curl -fsS https://notes.example.com/healthz
```

首次部署后补 Nginx 读取权限：

```bash
sudo install -d -o deploy -g deploy -m 755 /opt/notes-demo/releases
sudo setfacl -m u:www-data:x /opt/notes-demo /opt/notes-demo/releases
sudo setfacl -R -m u:www-data:rX /opt/notes-demo/current/public
sudo setfacl -R -d -m u:www-data:rX /opt/notes-demo/current/public
sudo -u www-data test -r /opt/notes-demo/current/public/index.html
```

![图 20-4 从代码到 HTTPS 的部署流水线](assets/ch20/ch20-deploy-pipeline.svg)

图 20-4 从代码到 HTTPS 的部署流水线。结论：部署脚本负责 release 和 current；systemd 负责进程；Nginx 负责 TLS 和路由；健康检查负责发现坏版本并触发回滚。

如果健康检查失败，脚本会切回上一个 release。手动排查时先看：

```bash
readlink -f /opt/notes-demo/current
journalctl -u notes-demo -n 100 --no-pager
curl -v http://127.0.0.1:3000/healthz
```

为什么要把 `source`、`releases` 和 `current` 分开？`source` 是代码入口，`releases` 保留可回滚的历史版本，`current` 是当前服务实际读取的目录。每次部署都创建新目录，旧版本不被覆盖，回滚才有东西可切。直接 `git pull` 到运行目录也能上线，但一旦新代码有问题，你只能在原地反向改代码，失败时没有干净的旧版本。

第一次部署的顺序不能乱：先让 Node 在命令行能手动启动，再让 systemd unit 指向 `current`，再让 Nginx 代理 80，最后才签证书。任何一步没通，都不要继续往上叠。

手动回滚时，先 `readlink -f current` 找到当前 release，再把 `current` 指向上一个目录，最后 `systemctl restart notes-demo` 并请求 `/healthz`。回滚后仍然失败，说明问题不在新代码，可能在数据、权限或系统层，别继续反复切换软链接。

上一章：[第 19 章 安全加固](19-安全加固.md) · 下一章：[第 21 章 上线后的运维与故障演练](21-上线后的运维与故障演练.md)
