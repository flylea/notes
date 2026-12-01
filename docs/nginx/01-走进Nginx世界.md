# 第 1 章 走进 Nginx 世界

> 本章先不背配置。打开 `nginx-lab`，执行：
>
> ```bash
> curl -I http://127.0.0.1:8080/
> ```
>
> 看到 `HTTP/1.1 200 OK` 和 `Server: nginx`，说明请求已经落到 Nginx。接下来要回答的是：它为什么要把请求交给 Nginx，而不是让 Node 直接面对浏览器？

## 1.1 本章目标

学完本章，你应当能：

1. 画出浏览器请求进入 Nginx 后，分别落到静态文件和 Node API 的路径。
2. 解释 master 进程、worker 进程和事件循环各自负责什么。
3. 说清 Nginx 适合做什么，以及哪些事情不应该交给它做。

## 1.2 一条请求到底经过谁

先看 `nginx-lab` 的实际结构：

```text
浏览器
  └─ 127.0.0.1:8080  Nginx
       ├─ /             → /tmp/nginx-lab/site/index.html
       ├─ /assets/*     → /tmp/nginx-lab/site/assets/*
       └─ /api/*        → 127.0.0.1:3000 或 3001 的 Node
```

![图 1-1 一次请求在 nginx-lab 里的落点](assets/ch01/ch01-request-path.svg)

图 1-1 一次请求在 nginx-lab 里的落点。结论：浏览器只认识 8080 端口；静态文件和动态接口由 Nginx 在内部拆分。

如果没有 Nginx，浏览器会直接访问 Node。这样也能跑，但会带来三个问题：

- Node 要同时处理静态文件、TLS、压缩、缓存和业务逻辑，职责过重。
- Node 进程重启或崩溃时，静态页面也会一起不可用。
- 多个 Node 实例需要自己实现请求分发、健康检查和 HTTPS 终止。

Nginx 站在前面，把“网络入口”和“业务计算”拆开。它不是业务服务器，而是请求的分拣台、缓存层和安全边界。

## 1.3 为什么会有 Nginx

早期 Web 服务器常用“一个连接对应一个进程或线程”的模型。连接数上来后，进程创建、上下文切换和内存占用会一起变贵。这个瓶颈被概括为 **C10K 问题**：如何在一台机器上同时处理一万个连接。

Nginx 的选择是事件驱动：少量 worker 进程通过 `epoll`（Linux）或 `kqueue`（macOS/BSD）同时等待大量 socket，哪个连接有数据就处理哪个，不为每个连接常驻一个线程。

![图 1-2 多进程模型与事件驱动模型的差别](assets/ch01/ch01-c10k.svg)

图 1-2 多进程模型与事件驱动模型的差别。结论：C10K 的关键不是“进程越多越好”，而是避免为每个空闲连接保留昂贵资源。

这并不表示 Nginx 在所有场景都更快。它擅长的是大量连接、静态文件、TLS 终止和反向代理；复杂业务逻辑仍然应该放在 Node、Java、Python 或 Go 里。

## 1.4 master 与 worker

Nginx 启动后通常有两个角色：

| 角色 | 主要工作 | 不做什么 |
|---|---|---|
| master | 读配置、启动/停止 worker、处理信号 | 不直接处理 HTTP 请求 |
| worker | 接收连接、解析请求、访问磁盘或转发后端 | 不负责整体进程管理 |

执行：

```bash
ps -eo pid,ppid,cmd | grep '[n]ginx'
```

通常会看到一个 master 和一到多个 worker。`worker_processes auto;` 让 worker 数量跟随 CPU 核心数；但 worker 多不等于吞吐一定高，瓶颈可能在磁盘、后端或带宽。

![图 1-3 master 与 worker 的职责边界](assets/ch01/ch01-master-worker.svg)

图 1-3 master 与 worker 的职责边界。结论：改配置时是 master 拉起新 worker，再让旧 worker 优雅退出；不是所有进程一起重启。

## 1.5 事件循环与模块

一个 worker 内部有一个事件循环。它维护监听 socket、已建立连接、可读事件、可写事件和定时器。请求到达时，worker 不需要“守着一个连接等数据”，而是把连接注册到事件机制里，等内核通知。

![图 1-4 worker 的事件循环](assets/ch01/ch01-event-loop.svg)

图 1-4 worker 的事件循环。结论：一个 worker 可以同时管理很多连接；慢后端仍会占住请求，所以代理超时和连接池同样重要。

Nginx 的功能按模块拆分，常见的有：

- `ngx_http_core_module`：`server`、`location`、`root`、`try_files`。
- `ngx_http_proxy_module`：`proxy_pass`、代理请求头和超时。
- `ngx_http_ssl_module`：证书、TLS 版本和会话复用。
- `ngx_http_gzip_module`：响应压缩。
- `ngx_http_limit_req_module`：请求速率限制。

执行 `nginx -V` 可以看到编译进来的模块。`--with-http_ssl_module` 这类参数表示模块在编译时加入；动态模块则通过 `load_module` 在运行时加载。

## 1.6 Nginx 能做什么，不能做什么

| 适合 | 不适合 |
|---|---|
| 静态文件、SPA、图片和下载 | 复杂业务计算 |
| TLS 终止、HTTP/2 | 长时间运行的数据分析任务 |
| 反向代理、负载均衡 | 替代消息队列 |
| 缓存、压缩、限流 | 承担数据库事务 |
| 统一入口、访问日志 | 编写大型业务工作流 |

![图 1-5 Nginx 在应用架构中的位置](assets/ch01/ch01-roles.svg)

图 1-5 Nginx 在应用架构中的位置。结论：Nginx 是入口和流量治理层，不是业务层；把它当成“万能后端”会让配置越来越难维护。

## 1.7 什么时候该引入 Nginx

满足下面任意一条，就值得引入：

- 需要把静态资源和 API 分开。
- 需要 HTTPS，且不想让每个 Node 进程都处理证书。
- 有多个后端实例，需要统一入口和故障转移。
- 需要访问日志、限流、缓存或统一安全头。
- 需要让部署和重启不直接暴露给用户。

![图 1-6 引入 Nginx 的决策路径](assets/ch01/ch01-choose.svg)

图 1-6 引入 Nginx 的决策路径。结论：先看是否真的存在“入口治理”需求；只有一台静态页服务器时，Nginx 也可能只是增加一层。

## 1.8 卡住了

**现象 1：`curl` 返回 `Connection refused`。**

先查 Nginx 是否启动、是否监听 8080：

```bash
ss -lntp | grep ':8080'
nginx -t -c /tmp/nginx-lab/conf/nginx.conf
```

`Connection refused` 表示 TCP 连接被拒绝，通常不是 Nginx 配置语法问题，而是进程没起、端口没监听或地址写错。

**现象 2：首页能开，`/api/hello` 返回 502。**

先绕过 Nginx 直连后端：

```bash
curl -i http://127.0.0.1:3000/healthz
```

直连也不通，问题在 Node；直连通但 Nginx 502，才去看 `proxy_pass`、`upstream` 和 `error_log`。

**现象 3：改完配置后页面没变化。**

`nginx -t` 只检查语法，不会自动应用配置。需要：

```bash
sudo nginx -t
sudo systemctl reload nginx
```

本地实验则用 `nginx -s reload -c ...`。reload 不是 restart，已经建立的连接可以继续完成。

## 1.9 自测

1. 为什么 Nginx 的 master 不直接处理请求？
2. `worker_processes auto` 的依据是什么？它一定能提升吞吐吗？
3. C10K 问题和线程数有什么关系？
4. 静态文件和 API 分开有什么实际收益？
5. 什么时候不应该引入 Nginx？

<details>
<summary>参考答案</summary>

1. master 负责配置、信号和 worker 生命周期，避免管理逻辑和请求处理互相干扰。
2. 通常按 CPU 核心数；不一定，瓶颈可能在磁盘、后端、带宽或锁。
3. 传统模型为每个连接保留线程/进程，连接多时内存和切换成本高；事件驱动用少量 worker 管理大量连接。
4. 降低应用进程负担、让静态资源独立缓存、缩小故障范围、统一 TLS 和日志。
5. 只有简单静态页、没有多实例、没有 TLS/限流/统一入口需求时，直接由托管平台或应用服务器提供可能更简单。

</details>

## 1.10 官方文档

- [Nginx 官方文档](https://nginx.org/en/docs/)
- [核心模块](https://nginx.org/en/docs/ngx_core_module.html)
- [HTTP 核心模块](https://nginx.org/en/docs/http/ngx_http_core_module.html)
- [Nginx 管理指南](https://docs.nginx.com/nginx/admin-guide/)

