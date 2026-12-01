# 第 7 章 HTTPS 与 SSL

> 先看一个 HTTPS 站点的证书和协议：
>
> ```bash
> curl -Iv https://nginx.org/ 2>&1 | grep -E 'SSL|TLS|subject|issuer|HTTP/'
> ```
>
> 你会看到证书主题、签发者、TLS 版本和 HTTP 状态。HTTPS 不是“把 http 改成 https”，而是证书、私钥、SNI、协议版本和续期一起工作。

## 7.1 本章目标

1. 能解释 TLS 握手、证书链和 SNI。
2. 能配置 80 跳 443、证书路径和安全协议版本。
3. 能用 `openssl s_client` 和 `curl` 验证证书、协议和续期风险。

## 7.2 TLS 在保护什么

HTTP 明文传输，链路上的代理、Wi-Fi 和设备都能看到内容。TLS 提供三件事：

- **加密**：中间人看不到请求体和响应体。
- **完整性**：内容被篡改会被发现。
- **身份认证**：客户端确认证书确实属于目标域名。

![图 7-1 TLS 握手与证书校验](assets/ch07/ch07-tls-handshake.svg)

图 7-1 TLS 握手与证书校验。结论：浏览器先验证证书链和域名，再协商密钥；Nginx 负责出示证书并完成握手。

## 7.3 证书、私钥和链

Nginx 至少需要两个文件：

```nginx
ssl_certificate     /etc/letsencrypt/live/example.com/fullchain.pem;
ssl_certificate_key /etc/letsencrypt/live/example.com/privkey.pem;
```

`fullchain.pem` 包含服务器证书和中间证书；`privkey.pem` 是私钥。只配服务器证书，部分客户端会报“证书链不完整”。

![图 7-2 证书链的组成](assets/ch07/ch07-cert-chain.svg)

图 7-2 证书链的组成。结论：浏览器信任根证书，服务器必须提供“站点证书 + 中间证书”，私钥只留在服务器。

## 7.4 一个可用的 HTTPS server

```nginx
server {
    listen 80;
    server_name example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    http2 on;
    server_name example.com;

    ssl_certificate     /etc/letsencrypt/live/example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/example.com/privkey.pem;

    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;

    location / {
        root /srv/www/example;
        try_files $uri $uri/ =404;
    }
}
```

`listen 443 ssl;` 和 `http2 on;` 是较新的写法；老配置里的 `listen 443 ssl http2;` 仍能运行，但新版本更推荐把 HTTP/2 独立成指令。升级前先看当前版本的官方文档。

## 7.5 申请证书：优先自动化

Let's Encrypt + certbot 的最小流程：

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d example.com -d www.example.com
sudo certbot renew --dry-run
```

前提是域名 A/AAAA 记录已经指向这台机器，80 端口能从公网访问。没有域名时，可以用 `<公网IP>.sslip.io` 做练习，但它不适合长期生产。

![图 7-3 证书签发与续期流程](assets/ch07/ch07-renew.svg)

图 7-3 证书签发与续期流程。结论：HTTP-01 验证依赖 80 端口；续期要由 timer 自动完成，并定期用 dry-run 验证。

## 7.6 安全配置的边界

```nginx
ssl_protocols TLSv1.2 TLSv1.3;
ssl_prefer_server_ciphers off;
add_header Strict-Transport-Security "max-age=31536000" always;
```

HSTS 会让浏览器以后只走 HTTPS，**先确认证书续期稳定再开**。如果证书坏了又开了长 HSTS，用户连“继续访问”都点不了。

不要盲目复制“SSL Labs A+”配置。加密套件要和客户端兼容性、合规要求一起看；内部老客户端可能需要 TLS 1.2。

## 7.7 验证

```bash
curl -I https://example.com/
openssl s_client -connect example.com:443 -servername example.com </dev/null 2>/dev/null |
  openssl x509 -noout -subject -issuer -dates
```

`curl` 看 HTTP 是否成功，`openssl` 看证书主题、签发者和有效期。两者都通过，再谈 HSTS 和 HTTP/2。

## 7.8 卡住了

**现象 1：`nginx: [emerg] cannot load certificate`。**

证书路径错了，或 Nginx 用户没有读权限。先用 `ls -l` 和 `namei -l` 检查路径，再用 `nginx -t`。

**现象 2：浏览器提示证书链不完整。**

把 `fullchain.pem` 配到 `ssl_certificate`，不要只配 `cert.pem`。用 `openssl s_client -showcerts` 看服务器实际发了几个证书。

**现象 3：90 天后证书过期。**

检查 timer：

```bash
systemctl list-timers | grep certbot
sudo certbot certificates
```

续期失败通常是 80 端口被拦截、Nginx 配置改坏或域名解析变了。

## 7.9 自测

1. TLS 提供的三个保证是什么？
2. `fullchain.pem` 为什么不能换成单独的站点证书？
3. HTTP-01 验证依赖哪个端口？
4. 为什么 HSTS 不能一开始就开很长？
5. `curl` 成功是否等于证书链一定完整？

<details>
<summary>参考答案</summary>

1. 加密、完整性、身份认证。
2. 缺少中间证书时，部分客户端无法构建到受信任根证书的链。
3. 80 端口。
4. 证书故障时浏览器会强制 HTTPS，无法降级访问。
5. 不一定，curl 使用系统信任库，某些客户端对链的要求更严格。

</details>

## 7.10 官方文档

- [SSL 模块](https://nginx.org/en/docs/http/ngx_http_ssl_module.html)
- [HTTPS 服务器配置](https://nginx.org/en/docs/http/configuring_https_servers.html)
- [Certbot 官方文档](https://certbot.eff.org/instructions)

