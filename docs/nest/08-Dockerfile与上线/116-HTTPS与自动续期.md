# 第 116 章 HTTPS、证书链、ACME 与自动续期

HTTP 明文传输密码、令牌和 Cookie，任何中间网络节点都可能读取或篡改。
HTTPS 在 TCP 之上使用 TLS 加密，浏览器通过服务器证书确认身份，客户端和服务器协商出对称密钥后再传输 HTTP 数据。

![HTTPS 在 Nginx 终止 TLS，再把请求转给内部 API](../assets/60-https-acme.png)

*图 1：浏览器与 Nginx 建立 TLS，Nginx 通过内部网络 HTTP 访问 API；证书私钥只保存在服务器。*

## 证书、私钥和证书链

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

## Let's Encrypt 和 ACME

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

## TLS 握手和应用加密边界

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

## ACME 的申请流程

ACME 是自动颁发和管理证书的协议，Let's Encrypt 是使用该协议的证书颁发机构，Certbot 是 ACME 客户端工具。
使用 HTTP-01 校验时，客户端向 CA 请求为 `<domain>` 签发证书；CA 给出一次性 token；客户端把 token 写入服务器 `http://<domain>/.well-known/acme-challenge/<token>`；CA 从公网访问该地址并核对内容，确认域名指向这台服务器且客户端能控制它，然后签发证书。

这条流程要求域名的 DNS A/AAAA 记录指向 `<server-ip>`，80 端口对公网可达，且没有把 ACME 路径提前 301 到 HTTPS 导致校验请求失败。
如果 CDN、对象存储或 WAF 挡住了 `/.well-known/acme-challenge/`，校验会返回 404 或被重定向到别的站点。
使用多个子域时，每个域名都要解析和校验，通配符证书需要 DNS-01 而不是 HTTP-01。

ACME 的目录和账户信息保存在证书客户端的数据目录，续期时复用账户和订单。
首次签发失败不要直接改 DNS TTL 或反复提交大量请求，先确认域名解析、端口、路径和限流。
Let's Encrypt 有速率限制，调试时可以使用测试环境或只对一个测试域名申请，成功后清掉测试配置再切换生产证书。

## 在容器环境中使用 Certbot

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

## TLS 参数与安全响应头

`ssl_protocols TLSv1.2 TLSv1.3` 禁用已经淘汰的旧协议；`ssl_prefer_server_ciphers off` 在现代 TLS 1.3 下让客户端和服务器选择兼容套件；`ssl_session_cache shared:SSL:10m` 可以减少重复握手开销，但在多实例或多代理环境中每个实例各自缓存。
证书链文件、私钥文件和 SNI 可以使用多个 `server` 块，每个 `server_name` 对应各自的证书；一个证书覆盖多个域名时，证书的 SAN 列表必须包含所有域名。

HSTS 头 `Strict-Transport-Security` 只在 HTTPS 响应中生效，`max-age` 告诉浏览器在指定秒数内始终用 HTTPS 访问该域名，`includeSubDomains` 会把规则扩展到所有子域，`preload` 则是提交到浏览器预加载列表，撤销非常慢。
首次上线不要直接加 `preload` 或很长的 `max-age`，先用短时间确认 HTTPS、重定向和所有子域都正常。
HSTS 不能弥补已经泄露的证书私钥，也不能替代应用层鉴权。

重定向只在 HTTP 端口处理：保留 ACME 路径，其他请求用 `return 301 https://$host$request_uri;`。
301 会被浏览器长期缓存，配置错误时可能难以回退；确认跳转目标正确前可以使用 302 或先清理浏览器缓存。
应用收到 `X-Forwarded-Proto` 后生成绝对 URL 和 Secure Cookie 时要信任受控代理，不能让客户端伪造头改变协议判断。

## 证书校验和日常维护

`openssl s_client -connect <domain>:443 -servername <domain> -showcerts` 可以观察服务器实际发送的证书链，`openssl x509 -in cert.pem -noout -dates -subject -issuer` 查看有效期和主体。
命令行工具和浏览器的证书信任库不同，交付前至少用浏览器、curl 和移动设备各验证一次。
证书申请、续期、更换 DNS 和迁移代理之后，都要检查证书域名和实际服务是否一致。

证书到期前自动续期失败往往不是证书本身的问题，而是 DNS 被改走、80 端口被防火墙关闭、Nginx 配置被改动或速率限制。
续期日志、证书剩余天数和告警接收人必须明确；生产环境建议双人可接管。
备份证书目录时注意私钥权限，不要上传到公共网盘；如果怀疑私钥泄露，立即吊销并重新签发，再更新 Nginx 配置和监控，不能只等自然过期。

## 续期、HSTS 和常见问题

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

## 本章小结

HTTPS 用 TLS 加密传输并验证服务器身份，证书包含公钥和签名，私钥只保存在服务器。
Let's Encrypt 通过 ACME HTTP-01 校验域名，Certbot 负责申请和续期，Nginx 配置 `fullchain.pem` 与 `privkey.pem`。
先验证证书链和续期，再启用 HSTS。

## 参考链接

- [Let's Encrypt Documentation](https://letsencrypt.org/docs/)
- [Certbot Instructions](https://certbot.eff.org/instructions)
- [Nginx HTTPS](https://docs.nginx.com/nginx/admin-guide/security-controls/configuring-https/)
- [MDN Strict-Transport-Security](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Strict-Transport-Security)

---

← [第 115 章 Nginx 反向代理、location 与流式响应](115-Nginx与反向代理.md) · [返回教程目录](../README.md) · [第 117 章 服务器上线、发布、回滚与备份](117-服务器上线与回滚.md) →
