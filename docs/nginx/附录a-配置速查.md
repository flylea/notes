# 附录 A Nginx 配置速查

## A.1 最小可用配置

```nginx
worker_processes auto;

events {
    worker_connections 1024;
}

http {
    include mime.types;
    default_type application/octet-stream;

    server {
        listen 80;
        server_name example.com;

        root /srv/www/example;
        index index.html;

        location / {
            try_files $uri $uri/ =404;
        }

        location /api/ {
            proxy_pass http://127.0.0.1:3000;
            proxy_set_header Host $host;
            proxy_set_header X-Real-IP $remote_addr;
            proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
            proxy_set_header X-Forwarded-Proto $scheme;
        }
    }
}
```

## A.2 高频指令

| 指令 | 作用 | 常见错误 |
|---|---|---|
| `listen` | 监听地址和端口 | 只监听 127.0.0.1，外部访问不到 |
| `server_name` | 选择虚拟主机 | DNS 对了但 Host 不匹配 |
| `root` | 拼接完整 URI 到目录 | 多拼一层目录 |
| `alias` | 替换 location 前缀 | 尾部斜杠不对 |
| `try_files` | 按顺序尝试文件 | SPA 回退吞掉 API |
| `proxy_pass` | 转发上游 | 末尾斜杠改写路径 |
| `proxy_set_header` | 传递请求头 | 后端拿不到真实 IP/协议 |
| `proxy_read_timeout` | 等待上游响应 | 太长占连接，太短误杀 |
| `upstream` | 定义后端组 | 健康检查误认为主动探活 |
| `limit_req` | 请求速率限制 | 没有还原真实 IP |
| `proxy_cache` | 代理缓存 | 缓存键/私有数据错误 |
| `ssl_certificate` | 证书链 | 只配站点证书 |
| `gzip` | 响应压缩 | 压缩图片或已压缩内容 |
| `add_header` | 添加响应头 | 忽略继承规则 |
| `stub_status` | 状态页 | 暴露公网 |

## A.3 固定检查顺序

```bash
nginx -t
nginx -T | grep -nE 'server_name|listen|root|location|proxy_pass'
systemctl reload nginx
systemctl is-active nginx
curl -I http://127.0.0.1/
```

## A.4 危险操作

- `nginx -s stop`：立即停止，不等连接完成。优先用 `quit` 或 `systemctl reload`。
- `rm -rf /var/log/nginx/*`：可能删掉正在写的日志；用 logrotate。
- 直接改线上 `nginx.conf` 不备份：先复制一份带时间戳的配置。
- `chmod -R 777`：不解决权限问题，只扩大风险。

## A.5 官方文档入口

- [核心模块](https://nginx.org/en/docs/ngx_core_module.html)
- [HTTP 核心模块](https://nginx.org/en/docs/http/ngx_http_core_module.html)
- [proxy 模块](https://nginx.org/en/docs/http/ngx_http_proxy_module.html)
- [upstream 模块](https://nginx.org/en/docs/http/ngx_http_upstream_module.html)
- [SSL 模块](https://nginx.org/en/docs/http/ngx_http_ssl_module.html)

