# 附录 C 术语与资源

## C.1 术语

| 术语 | 一句话解释 |
|---|---|
| worker | 真正处理连接的 Nginx 进程 |
| master | 管理配置和 worker 的进程 |
| upstream | Nginx 眼中的后端服务器组 |
| location | 按 URI 选择处理方式的配置块 |
| root | 把完整 URI 拼到目录后的静态文件根 |
| alias | 用目录替换 location 前缀 |
| try_files | 按顺序尝试文件/目录/回退 |
| TLS 终止 | Nginx 解密 HTTPS，再把 HTTP 交给后端 |
| SNI | TLS 握手时客户端声明要访问的域名 |
| 反向代理 | 替后端接收客户端请求 |
| 被动健康检查 | 请求失败后才暂时摘除节点 |
| 缓存键 | 决定两个请求是否共用缓存 |
| HSTS | 让浏览器以后只走 HTTPS |
| VRRP | 多台机器选举持有虚拟 IP 的协议 |
| 脑裂 | 多个节点同时认为自己是 master |

## C.2 官方资源

- [Nginx 官方文档](https://nginx.org/en/docs/)
- [Nginx 管理指南](https://docs.nginx.com/nginx/admin-guide/)
- [Nginx 安全控制](https://docs.nginx.com/nginx/admin-guide/security-controls/)
- [Nginx 高可用](https://docs.nginx.com/nginx/admin-guide/high-availability/)
- [OpenResty 文档](https://openresty.org/en/docs.html)
- [Certbot 文档](https://certbot.eff.org/instructions)
- [Keepalived 文档](https://keepalived.readthedocs.io/)

## C.3 学习顺序

1. 先能启动静态站，看到 200。
2. 再把 `/api/` 转到 Node，看到 JSON。
3. 再加 HTTPS，看到证书主题正确。
4. 再加多站点、缓存、限流和日志。
5. 最后再碰模块、Lua 和多机高可用。

不要从第 14、15 章开始。没有单机闭环，集群只会增加排错变量。

