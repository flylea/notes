# 第二十一章 Redis 安全

Redis 按“可信客户端位于可信网络”的模型设计。把 6379 端口直接暴露到公网，会让攻击者尝试读取数据、清空数据库或修改服务器配置。安全部署要同时处理网络隔离、身份认证、权限控制、传输加密和运行账户，单独设置一个密码远远不够。

## 安全边界与网络隔离

应用访问 Redis 时，通常由后端服务充当中介。浏览器或移动端先访问应用接口，应用再按业务规则查询 Redis。未受信任的客户端不直接连接 Redis 端口，也不直接决定要执行的 Redis 命令。

最外层的限制来自网络。Redis 只应监听可信网卡，安全组和防火墙只放行应用服务器、监控系统和集群节点。

```text
bind 127.0.0.1 -::1
protected-mode yes
```

`bind` 指定监听的地址。上面的默认配置只监听本机回环地址。应用与 Redis 不在同一台机器时，可以绑定内网地址，并配合防火墙限制来源 IP。不要为了远程连接直接改成 `bind *` 后再把端口暴露到公网。

`protected-mode` 从 Redis 3.2 起提供。它针对“监听所有网卡且没有配置认证”的情况，只回应本机回环地址的连接。保护模式是一层兜底，不能替代防火墙、`bind` 和 ACL。

需要本机进程之间通信时，可以使用 Unix 域套接字。套接字依赖文件系统权限，不经过 TCP 端口：

```text
unixsocket /run/redis/redis.sock
unixsocketperm 700
```

容器部署还要检查端口发布方式。`-p 6379:6379` 会把端口发布到宿主机所有地址；只给本机应用使用时，可以写成 `-p 127.0.0.1:6379:6379`。不要把“容器网络隔离”当成认证机制。

## 密码认证与旧版 requirepass

Redis 6 之前主要使用 `requirepass` 设置一个全局密码。这个配置仍然兼容，作用是给 `default` 用户设置密码。所有客户端共享同一个密码，无法按应用划分命令和键的权限。

查看当前配置：

```text
127.0.0.1:6379> CONFIG GET requirepass
1) "requirepass"
2) ""
```

空字符串表示没有启用这个旧式密码。可以在配置文件中写入：

```text
requirepass replace-with-a-long-random-secret
```

也可以在运行时修改：

```text
127.0.0.1:6379> CONFIG SET requirepass "replace-with-a-long-random-secret"
OK
```

`CONFIG SET` 只改当前进程的内存配置。重启后会恢复原值。需要持久化时，应修改启动配置文件并重启，或者在服务器以配置文件启动、文件可写时执行 `CONFIG REWRITE`。密码包含特殊字符时，配置文件里的引号和转义要写正确。

启用密码后，新连接必须先认证。旧式单参数写法认证 `default` 用户：

```text
AUTH "replace-with-a-long-random-secret"
```

Redis 6 起可以使用双参数写法：

```text
AUTH default "replace-with-a-long-random-secret"
```

认证成功后，连接才能执行受保护的命令。未认证时通常会收到 `NOAUTH Authentication required.`，密码错误时收到 `WRONGPASS` 错误。

Redis 处理认证请求的速度很快，短密码容易遭受暴力尝试。官方建议生成足够长的随机密码。内置命令可以直接生成 256 位随机值：

```text
127.0.0.1:6379> ACL GENPASS
"dd721260bfe1b3d9601e7fbab36de6d04e2e67b0ef1c53de59d45950db0dd3cc"
```

`AUTH` 在普通 TCP 连接中传输明文。它能防止不知道密码的连接执行命令，不能防止网络中间人窃听。跨不可信网络传输时必须使用 TLS。

## ACL 用户与权限

ACL（Access Control List，访问控制列表）从 Redis 6.0 开始提供，是当前推荐的多用户认证和授权方式。每个 ACL 用户可以限制可执行的命令、可访问的键和 Pub/Sub 频道。

默认配置只有一个用户：

```text
127.0.0.1:6379> ACL LIST
1) "user default on nopass ~* &* +@all"
```

这行规则表示 `default` 用户已启用、无需密码、可访问所有键和频道、可执行全部命令。`nopass` 让新连接自动以 `default` 身份认证，因此未设置密码的默认实例没有访问隔离。

创建业务用户时，把权限限制到实际需要的键和命令。下面的用户只能访问 `app:` 前缀的键和频道，并移除了 `@dangerous` 类别：

```text
ACL SETUSER app on >replace-with-app-secret ~app:* &app:* +@all -@dangerous
```

规则从左到右执行。`on` 启用用户，`>` 添加密码，`~` 添加键模式，`&` 添加频道模式，`+@all` 允许所有命令，`-@dangerous` 再移除高风险命令。`@dangerous` 包含 `CONFIG`、`FLUSHALL`、`KEYS`、`MONITOR`、`ACL`、`SHUTDOWN` 等管理命令，具体列表可以用 `ACL CAT dangerous` 查询。

应用重连时使用双参数认证：

```text
AUTH app replace-with-app-secret
```

只读用户可以只授予读命令和读权限：

```text
ACL SETUSER reader on >replace-with-reader-secret %R~cache:* +@read +ping
```

`%R~cache:*` 只允许读取匹配 `cache:*` 的键。Redis 7.0 起还支持 `%W~pattern` 写权限和 `%RW~pattern` 读写权限，普通的 `~pattern` 等价于读写权限。

键模式只约束命令参数中明确出现的键。`FLUSHALL`、`FLUSHDB` 和 `SWAPDB` 这类不接收键参数、却会操作整个数据库的命令，不受键模式限制。只写 `~tenant1:* +@all` 的用户仍然可以执行 `FLUSHALL`。必须再显式移除危险命令：

```text
ACL SETUSER tenant1 on >replace-with-tenant-secret ~tenant1:* +@all -flushall -flushdb -swapdb
```

命令可以按类别授予。常见类别包括 `@read`、`@write`、`@string`、`@hash`、`@list`、`@set`、`@sortedset`、`@stream`、`@pubsub`、`@transaction`、`@connection`、`@admin` 和 `@dangerous`。

子命令也可以单独控制。Redis 7.0 起，`+config|get` 只允许 `CONFIG GET`，`-config|set` 禁止 `CONFIG SET`。`ACL CAT` 可以查看完整类别列表，`ACL CAT string` 可以查看某个类别下的命令。

Redis 7.0 起支持选择器，用括号写出另一组独立权限：

```text
ACL SETUSER app +@all ~app:* (+@read ~analytics:*)
```

这条规则保留根规则对 `app:*` 的完全访问，同时允许通过选择器只读访问 `analytics:*`。执行命令时，根权限或任意一个选择器满足条件即可放行。`clearselectors` 可以清除全部选择器。

权限分配完成后，可以用下面的命令核对：

```text
ACL WHOAMI
ACL USERS
ACL GETUSER app
```

`ACL WHOAMI` 返回当前连接的用户名，`ACL GETUSER` 显示用户状态、命令、键模式和频道模式。RESP2 与 RESP3 返回的结构不同，解析结果时要按协议版本处理。

## ACL 持久化与审计

用户可以直接写在 `redis.conf` 中，也可以集中放在外部 ACL 文件。多用户环境更适合外部文件：

```text
aclfile /etc/redis/users.acl
```

ACL 文件中的每一行使用与 `ACL SETUSER` 相同的规则格式。修改文件后执行 `ACL LOAD` 重新加载，加载失败时 Redis 会保留旧配置。需要把运行时用户写回文件时执行 `ACL SAVE`。

启用 `aclfile` 后，`CONFIG REWRITE` 不会自动执行 `ACL SAVE`。配置文件与 ACL 文件要分别维护。`requirepass` 与 `aclfile` 也不兼容，使用 ACL 文件时应移除 `requirepass`。

如果用户规则直接写在 `redis.conf`，可以使用 `CONFIG REWRITE` 把运行时创建的用户规则写回配置文件。执行前要确认 Redis 由可写的配置文件启动，否则会返回错误。

ACL 会记录认证失败和越权访问。下面的命令查看最近的安全事件：

```text
ACL LOG 10
ACL LOG RESET
```

日志条目包含原因、上下文、对象、用户名、客户端信息和时间。`reason` 可能是 `auth`、`command`、`key` 或 `channel`。`ACL LOG` 默认最多保留 10 条，保留上限由 `acllog-max-len` 控制，默认值为 128。

Redis 还支持停用用户和断开旧连接。执行 `ACL SETUSER app off` 后，已经认证的连接仍然有效，需要再用 `CLIENT KILL USER app` 关闭它们。执行 `ACL DELUSER app` 会删除用户，并断开以该用户认证的连接。

`rename-command` 可以隐藏或禁用命令，但该方式已经废弃，未来版本可能移除。新部署应使用 ACL 的 `-command`、`-@category` 和子命令规则。

## TLS 加密

TLS 可以保护客户端连接、主从复制和集群总线，防止密码与数据在网络上明文传输。TLS 是可选功能，需要在编译 Redis 时启用：

```bash
make BUILD_TLS=yes
```

部分发行版和容器镜像已经内置 TLS 支持。服务器需要配置证书、私钥和 CA 证书：

```text
tls-port 6379
port 0
tls-cert-file /etc/redis/tls/redis.crt
tls-key-file /etc/redis/tls/redis.key
tls-ca-cert-file /etc/redis/tls/ca.crt
tls-auth-clients yes
```

`tls-port` 开启 TLS 监听；`port 0` 关闭普通 TCP 监听，只保留 TLS。只想在同一端口关闭普通连接时，必须同时配置正确的 TLS 文件，否则客户端将无法连接。

客户端证书认证默认开启，即双向 TLS。客户端必须提供由受信任 CA 签发的证书。只要求服务端证书、不要求客户端证书时，可以设置：

```text
tls-auth-clients no
```

也可以设为 `optional`，让客户端证书成为可选项。`redis-cli` 连接 TLS 端口：

```bash
redis-cli --tls \
  --cacert /etc/redis/tls/ca.crt \
  --cert /etc/redis/tls/client.crt \
  --key /etc/redis/tls/client.key \
  -h 127.0.0.1 -p 6379
```

主从复制使用 TLS 时，副本配置 `tls-replication yes`；Redis Cluster 节点之间使用 TLS 时，配置 `tls-cluster yes`。Sentinel 的网络配置同样受这些参数影响。

Redis 8.12 新增 `tls-groups`，用于指定 TLS 握手使用的命名组，例如密钥交换曲线：

```text
tls-groups X25519:prime256v1
```

该值按优先级从高到低用冒号分隔，并原样交给 OpenSSL。通信双方至少要有一个共同支持的组，否则握手失败。8.12 可以在运行时执行 `CONFIG SET tls-groups` 修改，传入空字符串会恢复 OpenSSL 默认列表。

TLS 会增加加密、解密和完整性校验的开销，吞吐量通常低于明文连接。它解决传输机密性和身份校验，不替代 ACL，也不会自动限制哪些命令可以执行。

## 运行账户与高风险命令

Redis 不需要 root 权限。生产环境应以专用的非特权用户运行，例如 `redis`，并限制数据目录、日志文件和配置文件的读写权限。即使 Redis 进程被利用，非特权账户也能减少影响范围。

`CONFIG` 可以修改工作目录和 RDB 文件名，从而把文件写到其他路径。对不可信用户开放 `CONFIG`、`MODULE`、`DEBUG`、`SHUTDOWN`、`FLUSHALL`、`MONITOR` 和 `MIGRATE` 会扩大攻击面。应按角色使用 ACL 收紧这些命令，不要把管理员权限授予业务客户端。

普通客户端库按长度前缀发送参数，协议本身是二进制安全的，正常使用不会出现 SQL 风格的字符串拼接注入。应用仍要避免把未受信任的输入直接拼进 Lua 脚本源码，也要限制超大参数、超长查询和恶意构造的数据，防止内存与 CPU 被耗尽。

日志、RDB、AOF 和备份文件可能包含业务数据、令牌或个人数据。备份传输应加密，文件权限只授予 Redis 用户和备份程序。`MONITOR` 会显示经过服务器的命令，生产环境应严格限制其权限和使用时间。

## 常见故障与恢复

连接返回 `NOAUTH`，说明服务器要求认证，而客户端还没有执行 `AUTH`。检查客户端是否使用了正确的用户名和密码。返回 `WRONGPASS` 时，核对密码、用户名以及密码轮换时间。

连接返回 `NOPERM`，说明当前 ACL 用户没有执行该命令、访问该键或访问该频道的权限。先用 `ACL WHOAMI` 确认连接身份，再用 `ACL GETUSER` 和 `ACL LOG` 定位被拒绝的规则。修改规则前保留原来的 ACL 配置，避免误删管理员权限。

修改默认用户或 ACL 文件时，不要直接关闭唯一的管理员连接。先保留一个已经认证的管理会话，在另一个连接中验证新用户、`PING`、关键读写命令和 `ACL GETUSER`，确认无误后再保存配置。`ACL LOAD` 校验失败会保留旧规则；Redis 启动时如果 ACL 文件语法错误，会拒绝启动，需要从备份恢复文件。

启用 TLS 后连接失败，先确认客户端使用 `--tls` 和 `rediss://`，端口指向 `tls-port`。再检查 CA 是否受信任、客户端证书是否满足 `tls-auth-clients` 要求，以及双方是否有共同支持的 `tls-groups`。错误日志通常会给出握手失败原因，不要把私钥内容写入日志。

发现 Redis 暴露在公网时，先限制安全组和防火墙，再修改 `bind`、开启 ACL 和 TLS。只改密码无法阻止扫描、暴力尝试或利用高风险命令的攻击。
