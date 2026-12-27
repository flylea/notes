# 第五章 Redis 命令

客户端向 Redis 发送命令，服务器执行后返回带类型的响应。`redis-cli` 是随 Redis 提供的命令行客户端，既能交互式使用，也能直接执行单条命令或读取脚本输入。

## 启动客户端

不带参数运行 `redis-cli` 时，默认连接 `127.0.0.1:6379`：

```text
$ redis-cli
127.0.0.1:6379> PING
PONG
```

指定远程主机和端口：

```bash
$ redis-cli -h redis.example.internal -p 6380 PING
```

`-h` 指定主机，`-p` 指定端口。连接到 Unix socket 使用 `-s /path/to/redis.sock`。

客户端需要认证时，不要把密码直接写在命令历史中。使用环境变量传入：

```bash
$ REDISCLI_AUTH='your-password' redis-cli -h redis.example.internal PING
```

也可以交互连接后执行 `AUTH`，或使用 URI：

```bash
$ redis-cli -u "redis://app-user:${REDIS_PASSWORD}@redis.example.internal:6379/0" PING
```

TLS 连接的 URI 方案为 `rediss://`。命令行也可使用 `--tls`，配合 `--cacert`、`--cert` 和 `--key` 指定 CA、客户端证书和私钥。

## 数据库与连接切换

单机 Redis 默认提供 16 个逻辑数据库。用 `-n` 选择数据库：

```bash
$ redis-cli -n 1 DBSIZE
```

交互模式中用 `SELECT` 切换：

```text
127.0.0.1:6379> SELECT 2
OK
127.0.0.1:6379[2]> SET item "value"
OK
127.0.0.1:6379[2]> SELECT 0
OK
```

提示符方括号中显示当前数据库编号。逻辑数据库共享同一个进程、内存和持久化文件，不提供隔离配额；Redis Cluster 只支持数据库 0，因此应用应使用键名前缀区分业务。

交互模式中可以用 `CONNECT host port` 切换到另一个实例。连接断开时，客户端显示 `not connected>`；后续命令会尝试重连。重连后只自动恢复上次选择的数据库，事务和订阅状态不会恢复。

## 命令语法与参数

Redis 命令不区分大小写，键和值区分大小写。命令名和参数用空格分隔：

```text
SET key value [EX seconds] [NX]
```

方括号表示可选参数，竖线表示互斥选项，尖括号表示必填占位符。实际执行时不要输入这些符号。

交互模式中，包含空格的值用双引号或单引号包起来。双引号支持 `\n`、`\r`、`\t`、`\"`、`\\` 和 `\xhh` 等转义；单引号除 `\'` 和 `\\` 外按字面解析。

```text
127.0.0.1:6379> SET message "hello\nredis"
OK
127.0.0.1:6379> GET message
"hello\nredis"
```

在 shell 中直接执行 `redis-cli` 时，引号先由 shell 处理。复杂参数建议使用客户端库或交互模式，减少 shell 展开和转义错误。

## 返回类型

Redis 协议中的响应有明确类型。交互模式为了可读性添加标记：

| 类型 | 交互模式显示 | 说明 |
| --- | --- | --- |
| 简单字符串 | `OK`、`PONG` | 状态回复 |
| 批量字符串 | `"value"` | 二进制安全的字符串 |
| 整数 | `(integer) 12` | 长度、计数或操作结果 |
| 数组 | `1) "a"`、`2) "b"` | 有序结果集合 |
| 空值 | `(nil)` | 键不存在或没有结果 |
| 错误 | `(error) ERR ...` | 命令失败 |
| 布尔值、映射、集合等 | RESP3 对应显示 | 使用 `HELLO 3` 切换协议后出现 |

`redis-cli` 检测到标准输出不是终端时自动启用原始模式，去掉引号、序号和类型名：

```bash
$ redis-cli --raw GET message
hello
redis
```

强制可读格式使用 `--no-raw`，导出单条命令结果使用 `--csv`。CSV 输出只适合单条命令，不能直接导出整个数据库。

## 从标准输入读取数据

`-x` 把标准输入的最后一段内容作为命令的最后一个参数：

```bash
$ redis-cli -x SET config:app < ./config.json
OK
```

文件内容成为 `SET` 的值。`redis-cli` 也可以逐行读取命令文本：

```bash
$ redis-cli < commands.txt
```

文件中的每行是一条命令，支持引号和转义。不要把未知来源的文本直接送入客户端，执行前先检查命令内容。

## 重复执行与持续观察

`-r` 指定执行次数，`-i` 指定间隔秒数。下面的命令每秒读取一次服务器内存指标，共执行 5 次：

```bash
$ redis-cli -r 5 -i 1 INFO memory | grep used_memory_human
```

`-r -1` 表示持续执行，按 `Ctrl + C` 停止。观察瞬时值应控制频率，避免监控命令本身给实例带来压力。

## 在命令行执行 Lua 脚本

`--eval` 读取脚本文件，并用逗号分隔键和普通参数：

```bash
$ redis-cli --eval ./set-if.lua location:beijing , 23
```

逗号前的参数进入 `KEYS`，逗号后的参数进入 `ARGV`。`redis-cli` 会自动计算 `numkeys`，无需手动填写。完整规则见第十五章。

## 命令内省

服务器内置命令元数据，客户端和排错工具可以查询：

```text
127.0.0.1:6379> COMMAND COUNT
127.0.0.1:6379> COMMAND INFO GET SET HSET
127.0.0.1:6379> COMMAND DOCS SET
127.0.0.1:6379> COMMAND GETKEYS MSET a 1 b 2
```

`COMMAND COUNT` 返回命令数量，`COMMAND INFO` 返回参数和标志，`COMMAND DOCS` 返回命令文档，`COMMAND GETKEYS` 分析一条命令实际访问的键。`COMMAND LIST` 可按 ACL 类别、模块或模式过滤。

`CLUSTER KEYSLOT key` 返回键对应的哈希槽，`COMMAND GETKEYS` 可帮助排查 Cluster 下的跨槽访问。`COMMAND` 的返回会随已加载模块和 Redis 版本变化。

## Redis 8.12 命令分组

Redis 8.12 参考共列出 507 条命令，按功能分为 21 组：

| 分组 | 数量 | 主要用途 |
| --- | ---: | --- |
| String | 26 | 字符串、计数、条件写入和位串 |
| Hash | 33 | 哈希字段和字段过期 |
| List | 24 | 列表、移动和阻塞弹出 |
| Set | 29 | 集合、集合运算和成员过期 |
| Sorted set | 38 | 有序集合、排行榜和范围运算 |
| Stream | 26 | 消息流和消费组 |
| Bitmap | 10 | 位图操作 |
| Array | 18 | 稀疏数组 |
| HyperLogLog | 5 | 基数估算 |
| Geospatial | 10 | 地理空间索引 |
| JSON | 26 | JSON 文档 |
| Search | 26 | 搜索、索引和聚合 |
| Time series | 21 | 时间序列 |
| Vector set | 13 | 向量集合 |
| Pub/Sub | 13 | 频道发布订阅 |
| Transaction | 5 | 事务和乐观锁 |
| Scripting | 19 | Lua 脚本和 Functions |
| Connection | 24 | 连接、认证、协议和客户端管理 |
| Server | 73 | 配置、监控、持久化、ACL、模块和内存 |
| Cluster | 32 | 集群节点、槽位和迁移 |
| Generic | 36 | 键空间通用操作 |

其中 JSON、Search、Time series 和概率数据结构命令需要相应组件已加载；向量集合在 Redis 8.0 起提供。使用 `MODULE LIST` 和 `COMMAND LIST` 可以确认当前实例实际可用的命令。

## 常见错误

| 错误 | 原因 | 处理 |
| --- | --- | --- |
| `ERR unknown command` | 拼写错误、模块未加载或版本不支持 | 用 `COMMAND INFO` 检查命令，确认模块和版本 |
| `ERR wrong number of arguments` | 参数数量不匹配 | 查看命令语法和参数分组 |
| `WRONGTYPE` | 对键执行了错误的类型命令 | 用 `TYPE key` 查看类型，再换用命令 |
| `NOAUTH` | 未认证 | 执行 `AUTH` 或设置 `REDISCLI_AUTH` |
| `NOPERM` | ACL 用户没有命令或键权限 | 检查 `ACL GETUSER` 的权限规则 |
| `OOM command not allowed` | 达到 `maxmemory` 且不能淘汰 | 调整内存、淘汰策略或删除无用键 |
| `READONLY You can't write against a read only replica` | 连接到只读副本 | 把写入发往主节点 |
| `CROSSSLOT` | Cluster 多键命令的键不在同一槽 | 使用相同哈希标签，或拆分命令 |
| `BUSY` | Redis 正在执行阻塞脚本或模块操作 | 排查慢脚本或长命令 |

错误响应不会让连接失效，客户端可以继续发送命令。解析错误表示客户端发送的参数结构不对；执行错误表示命令语法正确但运行时失败。两种错误对事务的影响不同。

## 排查命令行为

先确认连接的是哪个实例、哪个数据库和哪个版本：

```text
127.0.0.1:6379> INFO server
127.0.0.1:6379> CLIENT INFO
127.0.0.1:6379> DBSIZE
```

`CLIENT INFO` 显示当前连接 ID、地址、用户名、数据库和协议版本。`INFO server` 显示运行模式和版本。`DBSIZE` 返回当前数据库键数量，不包含其他逻辑数据库。

排查键是否存在、类型和过期状态：

```text
127.0.0.1:6379> EXISTS user:1
127.0.0.1:6379> TYPE user:1
127.0.0.1:6379> TTL user:1
```

需要观察服务器实际执行的命令时使用 `MONITOR`，它会把后续命令流式打印出来。`MONITOR` 会降低吞吐，并可能包含敏感数据，只应在短时间排错时使用。
