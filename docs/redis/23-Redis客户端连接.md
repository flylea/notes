# 第二十三章 Redis 客户端连接

Redis 通过 TCP 端口接收客户端连接，也可以配置 Unix 域套接字。连接建立后，服务器为每个客户端维护套接字、查询缓冲区、输出缓冲区、认证状态和会话属性。理解这份连接状态，能解释连接数上限、空闲超时、缓冲区告警和客户端驱逐。

## 连接建立过程

Redis 接受一个新 TCP 连接后，会完成几项初始化工作：

1. 把客户端套接字设为非阻塞模式。Redis 使用事件循环和非阻塞 I/O，不会为一个慢客户端阻塞整个进程。
2. 设置 `TCP_NODELAY`，禁用 Nagle 算法，减少小请求的发送延迟。
3. 为该套接字注册可读事件，当客户端发来数据时再读取。
4. 检查当前连接数是否达到 `maxclients` 上限。达到上限时，服务器会发送错误并立即关闭新连接。

连接成功后，可以用 `redis-cli` 验证 TCP 和 Unix 域套接字：

```bash
redis-cli -h 127.0.0.1 -p 6379
redis-cli -s /run/redis/redis.sock
```

TCP 连接需要监听地址、端口和防火墙规则。Unix 域套接字没有网络端口，依赖套接字文件权限，适合同一台主机上的应用与 Redis 通信。

Redis 处理多个客户端时，不承诺固定的全局请求顺序。事件循环可能先读到某个连接中的多条命令，再处理其他连接。服务器每次通常只对一个就绪连接执行一次 `read()`，然后把本次读到的缓冲命令依次处理，避免某个高频客户端长期独占事件循环。

## 最大连接数与资源上限

`maxclients` 控制同时连接的客户端数量。Redis 2.6 起该值可配置，默认是 10,000：

```text
127.0.0.1:6379> CONFIG GET maxclients
1) "maxclients"
2) "10000"
```

Redis 启动时会检查操作系统的文件描述符软限制。除客户端连接外，Redis 还要为内部文件、监听套接字、日志和集群总线保留文件描述符。如果系统软限制小于 `maxclients + 32`，Redis 会自动把实际可用连接数降到可承受的范围，并在日志中说明。

临时调整当前 shell 的软限制：

```bash
ulimit -Sn
ulimit -Sn 100000
```

`ulimit -Sn` 查看当前软限制。提高软限制需要系统硬限制足够大，普通用户无法超过硬限制。长期部署应通过 systemd 服务的 `LimitNOFILE` 或系统级 limits 配置提高限制，同时检查内核的 `fs.file-max`，并确保系统重启后仍然生效。

也可以在启动服务器时指定连接数：

```bash
redis-server --maxclients 100000
```

这条命令会启动一个监听默认端口的新 Redis 实例，适合在隔离环境验证参数，不要在已有生产实例的端口上执行。仅调大 `maxclients` 而不提高系统限制，服务器仍会被文件描述符限制截断。

Redis Cluster 的节点还需要为集群总线维护连接。集群越大，节点之间占用的连接和文件描述符越多，`maxclients` 不能只按业务客户端数量计算。每个主节点和副本节点的连接都应纳入容量规划。

连接数增加还会提高内存占用。每个连接至少包含套接字缓冲区、查询缓冲区和输出缓冲区，空闲连接也会消耗内存。连接池应限制最大连接数并及时归还连接，不要用无限重连来应对应用错误。

## 空闲超时、TCP keepalive 与缓冲区

`timeout` 控制普通客户端空闲多少秒后断开，默认值为 0，表示不自动断开：

```text
timeout 0
```

可以在运行时执行 `CONFIG SET timeout 300`。空闲超时只对普通客户端生效，不适用于 Pub/Sub 订阅连接。Pub/Sub 客户端长时间没有发请求属于正常情况，服务器不会因为空闲而主动断开它。

空闲检查不是精确定时器。Redis 为了减少开销，会间隔检查客户端空闲时间，因此设置为 10 秒时，实际断开时间可能略晚。超时主要用来清理泄漏连接，不能作为业务层的会话超时机制。

TCP keepalive 用于发现已经失联但对端看起来仍处于连接状态的客户端。Redis 3.2 起默认启用 `SO_KEEPALIVE`，常见配置为：

```text
tcp-keepalive 300
```

具体检测周期还取决于操作系统内核。keepalive 可以清理死连接，也可以防止中间网络设备因为长时间没有流量而断开空闲连接。

每个客户端都有查询缓冲区和输出缓冲区。查询缓冲区保存尚未解析完的请求，Redis 8.12.2 默认限制为 1 GB，可以用 `client-query-buffer-limit` 调整：

```text
client-query-buffer-limit 1gb
```

查询缓冲区达到上限时，连接会被关闭。这个限制用于防止客户端协议错误或超大请求耗尽内存。确实需要传输超大参数时，应评估内存占用，不应无条件把限制调到很大。

输出缓冲区保存尚未发送给客户端的响应。客户端发送命令的速度超过读取响应的速度时，响应会在服务器端排队。Redis 使用硬限制和软限制控制不同类别的客户端：

```text
client-output-buffer-limit normal 0 0 0
client-output-buffer-limit replica 256mb 64mb 60
client-output-buffer-limit pubsub 32mb 8mb 60
```

每一行依次是客户端类别、硬限制、软限制和软限制持续时间。硬限制一达到就断开；软限制连续达到指定秒数才断开。`normal` 默认不限制，`pubsub` 默认硬限制 32 MB、软限制 8 MB 持续 60 秒，`replica` 默认硬限制 256 MB、软限制 64 MB 持续 60 秒。

慢 Pub/Sub 消费者最容易触发输出缓冲区上限。发布速度持续高于消费速度时，服务器先积累消息，再断开连接并写入日志。应修复消费端处理速度，或在业务上使用 Stream 保存消息，而不是只把缓冲区限制调大。

Redis 7.0 起还提供客户端驱逐。`maxmemory-clients` 限制所有普通客户端连接占用的总内存，默认值为 0，表示关闭：

```text
maxmemory-clients 0
```

可以设为字节数、带单位的容量，或 `maxmemory` 的百分比。例如生产环境可以从 `5%` 开始评估：

```text
maxmemory-clients 5%
```

总内存超过阈值时，Redis 会优先断开占用内存最多的客户端，直到回到阈值以内。主从复制连接不受客户端驱逐影响。监控连接可以使用 `CLIENT NO-EVICT on` 避免被驱逐，用完后再执行 `CLIENT NO-EVICT off`。

## 查看和管理客户端

`CLIENT` 命令族可以查看连接、命名连接、终止连接、暂停客户端和解除阻塞。Redis 8.12 支持的常用子命令如下：

| 命令 | 作用 |
| --- | --- |
| `CLIENT LIST [TYPE type] [ID id ...]` | 列出客户端，可按类别或 ID 过滤 |
| `CLIENT INFO` | 返回当前连接的信息 |
| `CLIENT ID` | 返回当前连接的唯一 ID |
| `CLIENT SETNAME name` | 给当前连接设置名称 |
| `CLIENT GETNAME` | 获取当前连接名称 |
| `CLIENT SETINFO lib-name value` | 记录客户端库名称 |
| `CLIENT SETINFO lib-ver value` | 记录客户端库版本 |
| `CLIENT KILL ...` | 关闭指定连接 |
| `CLIENT PAUSE timeout [WRITE|ALL]` | 暂停处理客户端命令 |
| `CLIENT UNPAUSE` | 取消暂停 |
| `CLIENT UNBLOCK id [TIMEOUT|ERROR]` | 解除阻塞命令 |
| `CLIENT NO-EVICT on|off` | 开启或关闭当前连接免驱逐 |
| `CLIENT NO-TOUCH on|off` | 控制访问是否更新键的 LRU/LFU |
| `CLIENT REPLY on|off|skip` | 控制是否返回响应 |
| `CLIENT TRACKING ...` | 配置客户端缓存跟踪 |
| `CLIENT TRACKINGINFO` | 查看当前连接的缓存跟踪状态 |
| `CLIENT GETREDIR` | 查看缓存跟踪的重定向客户端 ID |
| `CLIENT CACHING yes|no` | 控制下一次命令的客户端缓存行为 |

为连接命名可以让审计和故障排查更直接：

```text
127.0.0.1:6379> CLIENT SETNAME web-api-1
OK
127.0.0.1:6379> CLIENT GETNAME
"web-api-1"
127.0.0.1:6379> CLIENT ID
(integer) 2934
```

名称会显示在 `CLIENT LIST`、`SLOWLOG` 和日志中。不要在连接名称里放密码、令牌或其他敏感信息。生产环境可以在客户端建立连接后设置固定的服务名和实例编号。

查看普通客户端：

```text
CLIENT LIST TYPE normal
CLIENT INFO
```

`CLIENT LIST` 的典型字段包括 `id`、`addr`、`laddr`、`name`、`age`、`idle`、`flags`、`db`、`qbuf`、`argv-mem`、`obl`、`oll`、`omem`、`tot-mem`、`events`、`cmd`、`user` 和 `resp`。`qbuf` 表示查询缓冲区已用长度，`omem` 表示输出缓冲区内存，`tot-mem` 表示该连接各缓冲区合计的内存。Redis 会持续增加调试字段，客户端解析时应允许字段缺失和新增。

`addr` 是客户端地址，`laddr` 是服务器本地地址，`fd` 是套接字文件描述符。`age` 是连接存活秒数，`idle` 是空闲秒数。`flags` 用单个或多个字母标记连接类型和状态，例如 `N` 为普通客户端、`P` 为 Pub/Sub 客户端、`S` 为副本连接、`M` 为主节点连接。

终止客户端连接：

```text
CLIENT KILL ID 2934
CLIENT KILL ADDR 127.0.0.1:52555 TYPE normal SKIPME YES
CLIENT KILL USER app
```

旧式 `CLIENT KILL ip:port` 返回 `OK`；带过滤条件的格式返回被关闭的连接数量。多个过滤条件按逻辑与组合，`SKIPME YES` 是默认值，表示不关闭执行命令的当前连接。执行前先用 `CLIENT LIST` 或 `CLIENT INFO` 核对 ID、地址和用户，避免误关副本、监控或其他业务连接。

Redis 在单线程执行命令时不能中途打断正在运行的命令。`CLIENT KILL` 主要关闭连接，客户端通常要到下一次读写时才会看到网络错误。

暂停和恢复客户端：

```text
CLIENT PAUSE 5000 WRITE
CLIENT UNPAUSE
```

`CLIENT PAUSE` 的时长单位是毫秒。`ALL` 暂停全部命令，`WRITE` 只阻止写命令，读命令继续执行。Redis 6.2 起，故障转移和升级场景更推荐 `WRITE` 模式，并在操作完成后用 `CLIENT UNPAUSE` 恢复。暂停期间，主从复制流量仍会继续，新的客户端命令可能积压在查询缓冲区。

被阻塞命令占用连接时，可以用另一个连接发送：

```text
CLIENT UNBLOCK 2934
CLIENT UNBLOCK 2934 ERROR
```

默认 `TIMEOUT` 会让被阻塞的命令按超时返回，`ERROR` 会返回 `UNBLOCKED` 错误。先通过 `CLIENT ID` 获取目标连接 ID，再执行解除操作。这个机制适合调整阻塞监听的键集合，不适合作为业务重试的替代方案。

## 协议版本与客户端缓存

Redis 支持 RESP2 和 RESP3。客户端发送 `HELLO 3` 可以切换到 RESP3，部分新功能会使用映射、集合和推送消息等类型。`CLIENT LIST` 中的 `resp` 字段显示当前协议版本。

客户端缓存允许客户端在本地保存只读结果，服务器在相关键变化时通知客户端失效。使用 `CLIENT TRACKING` 开启跟踪后，同一连接上的失效推送需要 RESP3；在 RESP2 下，可以用 `REDIRECT client-id` 把失效消息转发到另一条连接，并在该连接上通过 Pub/Sub 接收。启用前要确认客户端库支持跟踪和失效消息处理，并处理连接重建时本地缓存失效的问题。`CLIENT TRACKINGINFO` 可以查看当前连接的跟踪模式。

连接 URL 常写成 `redis://user:password@host:6379/0`，TLS 使用 `rediss://`。这只是一个通用格式：是否支持、查询参数如何解释、数据库选择方式都因客户端库而异。不要在多个客户端之间复制带私有参数的 URL，也不要把包含密码的 URL 写入日志。

## 常见连接故障

出现 `ERR max number of clients reached` 时，说明连接数已经达到上限。检查 `INFO clients`、`CLIENT LIST` 和系统文件描述符限制。先在应用层确认是否发生连接泄漏，再决定提高 `maxclients` 或 `LimitNOFILE`。只提高上限会把问题推迟到内存或 CPU 耗尽。

客户端被断开，日志出现输出缓冲区限制相关记录时，检查是否存在慢 Pub/Sub 消费者、批量读取过慢或网络阻塞。可以结合 `CLIENT LIST` 的 `omem`、`tot-mem` 和 `flags` 定位连接，再检查订阅者数量和单条消息大小。

连接不断增长但 `idle` 很高时，通常是应用创建了连接却没有关闭，或者连接池没有限制大小。设置 `timeout` 只能清理空闲连接，不能修复泄漏。连接池应在请求结束后归还连接，并设置最大连接数、获取超时和健康检查。

客户端一直阻塞在 `BLPOP`、`BRPOP` 或 `XREAD` 上时，检查命令是否本来就使用阻塞参数，以及是否应使用 `CLIENT UNBLOCK`。不要在 Pub/Sub 连接上套用普通客户端空闲超时，Pub/Sub 需要单独维护心跳和重连。
