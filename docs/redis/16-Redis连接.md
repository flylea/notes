# 第十六章 Redis 连接

客户端通过 TCP 或 Unix socket 建立连接，随后执行认证、协议协商、数据库选择和普通命令。连接本身也有状态：认证用户、当前数据库、事务队列、订阅关系、客户端名称和跟踪状态都绑定在连接上。

## 建立连接与认证

默认连接地址为 `127.0.0.1:6379`。指定远程实例：

```bash
$ redis-cli -h redis.example.internal -p 6379
```

连接后可以用 `PING` 检查服务：

```text
127.0.0.1:6379> PING
PONG
127.0.0.1:6379> PING "health check"
"health check"
```

不传参数时返回 `PONG`；传入字符串时返回相同字符串。它用于健康检查，不读取业务数据。

Redis 6 起使用 ACL 管理用户，推荐按应用创建独立用户。认证使用：

```text
AUTH username password
```

只传密码的旧写法等价于认证 `default` 用户：

```text
AUTH password
```

在 `redis-cli` 命令行中，优先通过 `REDISCLI_AUTH` 环境变量或连接 URI 传递密码，避免密码留在 shell 历史和进程参数中：

```bash
$ REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli -h redis.example.internal PING
$ redis-cli -u "redis://app-user:${REDIS_PASSWORD}@redis.example.internal:6379/0" PING
```

认证失败返回：

```text
(error) WRONGPASS invalid username-password pair or user is disabled.
```

检查用户名大小写、密码、用户是否启用，以及配置是否已加载。连接未认证时执行普通命令返回 `NOAUTH Authentication required`。

## 协议协商 HELLO

Redis 6.0 起提供 `HELLO`，用于查看服务器信息并切换 RESP2 或 RESP3：

```text
127.0.0.1:6379> HELLO
127.0.0.1:6379> HELLO 3
```

带认证和客户端名称的写法：

```text
HELLO 3 AUTH app-user password SETNAME order-worker
```

RESP3 提供布尔、映射、集合、双精度浮点等类型，并允许订阅连接在执行订阅的同时处理普通命令。客户端库需要支持 RESP3 的回复解析。带认证参数的 `HELLO` 可以在切换协议的同时完成登录。

在 RESP2 和 RESP3 之间切换会改变后续回复的编码，不会改变键的数据类型。

## 选择数据库

单机 Redis 默认有 16 个逻辑数据库，编号从 0 开始：

```text
127.0.0.1:6379> SELECT 2
OK
127.0.0.1:6379[2]> DBSIZE
```

`SELECT` 只对当前连接生效。连接池中的其他连接仍在自己的数据库中，因此使用逻辑数据库时要注意每次取到连接后的数据库状态。Redis Cluster 只支持数据库 0。

逻辑数据库共享内存、持久化和访问控制，不是租户隔离边界。业务隔离应使用键前缀和 ACL 规则，而不能依赖 `SELECT`。

## 测试回显与关闭连接

`ECHO message` 原样返回字符串，用于检查协议和网络：

```text
127.0.0.1:6379> ECHO "hello"
"hello"
```

`QUIT` 请求关闭连接，服务器回复 `OK` 后断开。该命令自 Redis 7.2 起已废弃，官方建议客户端直接关闭连接。客户端库通常使用连接池管理连接，不需要每次命令后执行 `QUIT`。直接断开连接后，连接上未执行的事务和订阅状态都会丢失。

`RESET` 把连接恢复到初始状态，包括取消认证、回到数据库 0、退出订阅和监视状态、丢弃事务队列、关闭客户端跟踪等：

```text
127.0.0.1:6379> RESET
RESET
```

连接池归还连接时，某些客户端库会自动执行清理或 `RESET`，避免上一个请求的状态影响下一个请求。

## 客户端名称与元数据

`CLIENT SETNAME connection-name` 给当前连接设置名称，`CLIENT GETNAME` 读取名称：

```text
127.0.0.1:6379> CLIENT SETNAME order-worker
OK
127.0.0.1:6379> CLIENT GETNAME
"order-worker"
```

名称会显示在 `CLIENT LIST`、`CLIENT INFO` 和慢日志中，适合区分应用实例。名称不要求全局唯一。

`CLIENT SETINFO LIB-NAME libname` 和 `CLIENT SETINFO LIB-VER libver` 从 Redis 7.2 起允许客户端库报告名称和版本。例如，库名为 `node-redis` 时只报告名称可执行 `CLIENT SETINFO LIB-NAME node-redis`；需要报告版本时再执行 `CLIENT SETINFO LIB-VER libver`，其中 `libver` 是实际客户端库的版本。

这些信息只用于运维识别，不影响权限。

## 查看和定位连接

`CLIENT ID` 返回当前连接的唯一 ID，`CLIENT INFO` 返回当前连接的详细信息，`CLIENT LIST` 返回全部连接的摘要：

```text
127.0.0.1:6379> CLIENT ID
(integer) 42
127.0.0.1:6379> CLIENT INFO
127.0.0.1:6379> CLIENT LIST TYPE normal
```

`CLIENT LIST` 支持按 `TYPE` 和 `ID` 过滤。输出包含地址、用户名、数据库、协议版本、连接时长、空闲时间、当前命令、输入缓冲区、输出缓冲区等字段。

这些字段用于诊断连接泄漏、慢客户端和阻塞连接。不要在日志中长期保存完整地址或包含敏感信息的命令参数。

## 暂停、阻塞和断开连接

`CLIENT PAUSE timeout [WRITE|ALL]` 在指定毫秒内暂停处理客户端命令。`WRITE` 只暂停写入，读取仍可执行；`ALL` 暂停所有命令。`CLIENT UNPAUSE` 取消暂停。

`CLIENT KILL` 按地址、连接 ID、类型、用户名等条件断开连接。例如断开指定 ID：

```text
CLIENT KILL ID 42
```

`CLIENT UNBLOCK client-id [TIMEOUT|ERROR]` 让阻塞在 `BLPOP` 等命令上的连接提前结束等待。`TIMEOUT` 让命令返回空结果，`ERROR` 让命令返回错误。

断开和解除阻塞会影响正在运行的应用，执行前确认目标 ID 和业务影响。

## 客户端输出控制

`CLIENT REPLY ON|OFF|SKIP` 控制服务器是否回复当前连接：

- `ON`：正常回复。
- `OFF`：关闭回复。
- `SKIP`：跳过下一条命令的回复。

关闭回复后，客户端无法判断命令是否成功，除非重新开启回复或重建连接。该功能主要用于特殊协议测试，普通业务不要使用。

`CLIENT NO-TOUCH ON|OFF` 控制当前连接的命令是否更新键的 LRU/LFU 访问时间。`CLIENT NO-EVICT ON|OFF` 控制当前连接是否绕过客户端内存驱逐。两者都属于高级调优，使用前要理解对缓存和内存策略的影响。

## 客户端缓存跟踪

Redis 6.0 起支持服务端辅助的客户端缓存。客户端用 `CLIENT TRACKING ON` 开启跟踪，Redis 记录客户端读取过的键，并在键被修改时发送失效通知。在 RESP3 下，失效消息可以作为同一连接的推送消息发送；使用 RESP2 时，可以通过 `REDIRECT client-id` 把失效通知重定向到另一条连接，并在该连接上用 Pub/Sub 接收。

```text
127.0.0.1:6379> CLIENT TRACKING ON
OK
127.0.0.1:6379> CLIENT TRACKINGINFO
```

`CLIENT CACHING YES` 和 `CLIENT CACHING NO` 配合 `OPTIN`、`OPTOUT` 模式控制哪些命令参与缓存。`REDIRECT client-id` 把失效通知转发到指定连接，`BCAST` 模式按前缀广播失效事件，`NOLOOP` 不接收自己修改触发的失效。

`CLIENT GETREDIR` 查看失效通知重定向目标。客户端缓存要求客户端库实现失效消息监听和本地缓存管理，普通缓存层通常由应用代码或客户端库完成。

## TLS 连接

Redis 支持可选的 TLS，编译时需要 OpenSSL。服务端配置示例：

```text
port 0
tls-port 6379
tls-cert-file /etc/redis/tls/server.crt
tls-key-file /etc/redis/tls/server.key
tls-ca-cert-file /etc/redis/tls/ca.crt
```

`port 0` 关闭明文端口，只开放 TLS。默认要求客户端证书，设置 `tls-auth-clients no` 可以关闭客户端证书认证。

使用 `redis-cli` 连接：

```bash
$ redis-cli --tls \
  --cacert /etc/redis/tls/ca.crt \
  --cert /etc/redis/tls/client.crt \
  --key /etc/redis/tls/client.key \
  -h redis.example.internal
```

连接 URI 使用 `rediss://` 表示 TLS。Replication 和 Cluster 的加密需要额外配置 `tls-replication yes`、`tls-cluster yes`，详见第二十一章。

## 完整连接命令索引

Redis 8.12 的连接命令共 24 条：

| 命令 | 用途 |
| --- | --- |
| `AUTH` | 认证用户 |
| `HELLO` | 查询服务器信息、切换 RESP3、同时认证或命名 |
| `PING` | 测试连接 |
| `ECHO` | 回显字符串 |
| `QUIT` | 关闭连接；7.2 起已废弃，建议直接关闭连接 |
| `RESET` | 重置连接状态 |
| `SELECT` | 选择逻辑数据库 |
| `CLIENT ID` | 返回当前连接 ID |
| `CLIENT INFO` | 返回当前连接详情 |
| `CLIENT LIST` | 列出连接 |
| `CLIENT KILL` | 断开匹配的连接 |
| `CLIENT SETNAME`、`CLIENT GETNAME` | 设置和读取连接名称 |
| `CLIENT SETINFO` | 7.2+，报告客户端库名称和版本 |
| `CLIENT PAUSE`、`CLIENT UNPAUSE` | 暂停和恢复处理命令 |
| `CLIENT UNBLOCK` | 解除阻塞命令 |
| `CLIENT REPLY` | 控制回复开关 |
| `CLIENT NO-EVICT` | 控制客户端内存驱逐 |
| `CLIENT NO-TOUCH` | 控制是否更新访问时间 |
| `CLIENT TRACKING`、`CLIENT TRACKINGINFO` | 客户端缓存跟踪 |
| `CLIENT CACHING`、`CLIENT GETREDIR` | 跟踪模式和重定向 |

## 常见连接错误

`Connection refused` 表示目标端口没有进程监听，或网络策略拒绝。先用 `docker ps`、`systemctl status redis-server`、`ss -ltnp` 检查服务和端口。

`NOAUTH` 表示连接未认证，`WRONGPASS` 表示凭据错误，`NOPERM` 表示用户权限不足。三者含义不同：前两者解决登录，后者检查 ACL 规则和键模式。

`ERR DB index is out of range` 表示 `SELECT` 超过 `databases` 配置范围。单机模式检查 `CONFIG GET databases`，Cluster 模式只使用数据库 0。

`ERR TLS handshake failed` 通常由证书、CA、主机名或过期时间不匹配引起。先验证证书链，再检查客户端是否使用正确的 `--cacert` 和 `rediss://`。
