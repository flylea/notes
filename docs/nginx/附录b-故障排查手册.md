# 附录 B 故障排查手册

每条都按“症状 → 先查什么 → 命令 → 常见原因”使用。不要一上来就改配置。

| # | 症状 | 先查什么 | 命令 | 常见原因 |
|---|---|---|---|---|
| 1 | `Connection refused` | 进程和端口 | `ss -lntp \| grep ':80'` | Nginx 没启动、监听地址错 |
| 2 | 浏览器超时 | 安全组/防火墙 | `ufw status verbose` | 云安全组没放行 |
| 3 | 403 Forbidden | 目录/文件权限 | `namei -l /path/file` | 缺少目录 `x` 或文件 `r` |
| 4 | 404 Not Found | 实际文件路径 | `tail error.log` | `root`/`alias` 拼错 |
| 5 | 首页正常，API 502 | 后端是否活着 | `curl 127.0.0.1:3000/healthz` | Node 崩溃、端口没监听 |
| 6 | API 504 | 后端耗时 | `$upstream_response_time` | 慢查询、超时太短 |
| 7 | API 499 | 客户端为何断开 | 访问日志 | 后端太慢、客户端取消 |
| 8 | 静态资源 404 | URI 与磁盘路径 | `curl -I` + error.log | SPA 回退顺序错 |
| 9 | CSS 没样式 | MIME | `curl -I` | `include mime.types` 缺失 |
| 10 | gzip 不生效 | 客户端头 | `curl -H 'Accept-Encoding: gzip'` | 文件太小、类型不在列表 |
| 11 | 上传 413 | 请求体限制 | `grep client_max_body_size` | 默认 1m 太小 |
| 12 | WebSocket 断开 | Upgrade 头 | 浏览器 Network | `Connection` 写死 |
| 13 | 证书错误 | 证书链/域名 | `openssl s_client` | fullchain 缺失、SNI 不对 |
| 14 | 证书即将过期 | 续期 timer | `certbot certificates` | 80 端口/域名变化 |
| 15 | 两个域名同一站点 | Host/SNI | `curl -H 'Host: ...'` | `server_name` 或默认 server |
| 16 | 一直命中同一后端 | 算法 | `grep -E 'ip_hash\|hash'` | 会话粘滞或连接复用 |
| 17 | 后端挂了仍 502 | 健康检查 | `grep max_fails` | 被动检查有窗口 |
| 18 | 缓存一直是 MISS | 缓存键/响应头 | `X-Cache-Status` | Set-Cookie、键含随机参数 |
| 19 | 用户串数据 | 缓存键 | 立即关闭缓存 | 私有响应被共享缓存 |
| 20 | 限流误伤 | 真实 IP | `real_ip` 配置 | 所有请求共用一个代理 IP |
| 21 | 配置改了没生效 | 实际加载文件 | `nginx -T` | 改错文件、没 reload |
| 22 | reload 失败 | 配置语法 | `nginx -t` | 证书/目录/指令上下文错误 |
| 23 | 日志不轮转 | logrotate/信号 | `logrotate -d` | 没发 USR1、权限错 |
| 24 | 状态页 403 | allow/deny | `curl` 来源 | 只允许 127.0.0.1 |
| 25 | 模块加载失败 | ABI/路径 | `nginx -V`、`ldd` | 版本不匹配、依赖缺失 |

## B.1 通用排错顺序

1. 请求有没有到机器：DNS、安全组、防火墙、监听地址。
2. Nginx 有没有选中正确 server/location：`curl -H Host`、`nginx -T`。
3. 静态文件是否存在且可读：`namei -l`、error.log。
4. 后端是否活着：直连健康检查。
5. 后端是否慢：`$upstream_response_time`。
6. 最后才改超时、缓冲区和缓存参数。

## B.2 三条不要做

- 不要在没看 `nginx -t` 的情况下 reload。
- 不要把所有 502 都归因于 Nginx。
- 不要把限流、隐藏版本号当成完整安全方案。

