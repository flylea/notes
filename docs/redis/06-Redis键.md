# 第六章 Redis 键

键是访问值的入口。Redis 不对键做模式约束，键名只是二进制安全的字符串。键空间操作负责判断、删除、改名、复制、设置过期时间、扫描和序列化。

## 键的命名与生命周期

推荐用冒号组成层级前缀，例如 `user:1001:profile`、`order:2026:12:27:1001`。冒号不会创建目录，但方便按业务查找和批量清理。

键名区分大小写，可以包含空格和二进制字节。为了让命令行、日志和监控可读，通常使用可打印字符。键名越短，内存占用越小；键数量很多时，前缀设计也会影响 `SCAN` 和运维工具的效率。

## 判断、查看和删除

`EXISTS` 返回给定键中存在的数量：

```text
127.0.0.1:6379> SET session:1 "active"
OK
127.0.0.1:6379> EXISTS session:1 session:2
(integer) 1
```

`TYPE` 返回键的值类型，键不存在时返回 `none`。`DEL` 同步删除一个或多个键，返回实际删除的数量。`UNLINK` 逻辑上删除键，把释放内存的工作交给后台线程，适合删除大键。

```text
127.0.0.1:6379> DEL session:1 missing-key
(integer) 1
127.0.0.1:6379> TYPE session:1
none
```

删除大集合、大哈希或大列表时，`DEL` 可能在释放内存期间阻塞；生产环境优先考虑 `UNLINK`。删除操作不能撤销，确认键名后再执行。

## 过期时间

Redis 支持为整个键设置生存时间或到期时间：

| 命令 | 时间单位 | 语义 |
| --- | --- | --- |
| `EXPIRE key seconds` | 秒 | 从现在起经过多少秒后过期 |
| `PEXPIRE key milliseconds` | 毫秒 | 相对过期时间 |
| `EXPIREAT key timestamp` | 秒 | 在指定 Unix 时间戳过期 |
| `PEXPIREAT key timestamp` | 毫秒 | 在指定毫秒时间戳过期 |
| `TTL key` | 秒 | 查看剩余秒数 |
| `PTTL key` | 毫秒 | 查看剩余毫秒数 |
| `EXPIRETIME key` | 秒 | 查看到期 Unix 时间戳 |
| `PEXPIRETIME key` | 毫秒 | 查看毫秒时间戳 |
| `PERSIST key` | 无 | 移除过期时间，使键永久保存 |

示例：

```text
127.0.0.1:6379> SET captcha:13800000000 "4821"
OK
127.0.0.1:6379> EXPIRE captcha:13800000000 300
(integer) 1
127.0.0.1:6379> TTL captcha:13800000000
(integer) 300
```

`EXPIRE`、`PEXPIRE`、`EXPIREAT`、`PEXPIREAT` 支持条件选项：

| 选项 | 含义 |
| --- | --- |
| `NX` | 只在键没有过期时间时设置 |
| `XX` | 只在键已有过期时间时设置 |
| `GT` | 只在新的到期时间晚于当前到期时间时设置 |
| `LT` | 只在新的到期时间早于当前到期时间时设置 |

没有过期时间的键被视为无限期，比较 `GT` 或 `LT` 时按无限大处理。`TTL` 返回 `-2` 表示键不存在，返回 `-1` 表示键存在但无过期时间。

设置过去的到期时间或 `EXPIRE key 0` 会立即让键不可访问。键过期后，命令按不存在处理；后台会异步回收其内存，因此过期键占用的内存在回收前仍可能计入 `INFO memory`。

Redis 使用惰性删除和定期抽样删除。访问键时先检查是否过期，后台任务再抽样清理未访问的过期键。过期精度受 `hz` 等参数影响，不能把 TTL 当成精确定时器。

## 改名、复制和移动

`RENAME old new` 把旧键改名为新键；新键已存在时会被覆盖。`RENAMENX old new` 只在新键不存在时改名，成功返回 1。

```text
127.0.0.1:6379> SET draft:1 "v1"
OK
127.0.0.1:6379> RENAME draft:1 published:1
OK
```

改名会自动删除同名目标键。`COPY source destination [DB destination-db] [REPLACE]` 保留源键并复制到目标键，可以跨逻辑数据库复制。目标键存在时默认失败，指定 `REPLACE` 才覆盖。

`MOVE key db` 把键从当前数据库移动到另一个逻辑数据库。Cluster 不支持多数据库，`MOVE` 不能跨节点迁移。`RANDOMKEY` 随机返回当前数据库的一个键。

## 扫描键空间

`KEYS pattern` 返回所有匹配的键。它需要遍历整个键空间，在键数多时会阻塞服务器，生产环境禁止直接使用 `KEYS *`。

`SCAN` 通过游标分批遍历：

```text
127.0.0.1:6379> SCAN 0 MATCH user:* COUNT 100
1) "17"
2) 1) "user:1001"
   2) "user:1002"
```

第一个返回值是下一次使用的游标，返回 `"0"` 表示遍历结束。第一次从游标 `0` 开始。`MATCH` 在服务器返回批次后过滤，`COUNT` 只是每次扫描的大致工作量提示，不保证返回数量等于 `COUNT`。

一次完整迭代可能返回重复键，因为键可能在遍历过程中被创建、删除或移动。从开始到结束一直存在的键，在完整遍历中至少返回一次。应用端按需去重即可。`SCAN` 支持 `TYPE type` 过滤类型。

对应结构的遍历使用 `HSCAN`、`SSCAN` 和 `ZSCAN`，返回值仍包含游标和批次。遍历哈希、集合或有序集合时，同样可能存在重复项，需要完整迭代直到游标为 0。

## 序列化、恢复与迁移

`DUMP key` 返回键值的序列化字节，`RESTORE key ttl serialized [REPLACE]` 把字节恢复成键。`RESTORE` 的 TTL 为 0 表示永不过期；`ABSTTL` 表示传入的是绝对时间戳。

`DUMP` 的字节格式与 Redis 版本相关。跨版本恢复前要验证兼容性，不要手工拼接序列化数据。`MIGRATE` 用于把键原子地迁移到另一个 Redis 实例，`COPY` 用于同一实例或同一集群中的复制，二者用途不同。

## 排序

`SORT key` 对列表、集合或有序集合排序。默认按数值升序，字符串排序使用 `ALPHA`。它支持 `LIMIT offset count`、`BY pattern`、`GET pattern`、`DESC` 和 `STORE destination`。

```text
127.0.0.1:6379> RPUSH scores 30 10 20
(integer) 3
127.0.0.1:6379> SORT scores
1) "10"
2) "20"
3) "30"
```

`SORT` 可能对较大集合执行 O(N log N) 或更复杂的操作，在线使用前要评估数据规模和 `BY`、`GET` 模式访问的键数量。只读场景优先使用 `SORT_RO`，避免误用 `STORE`。

## 内存与访问信息

`OBJECT ENCODING key` 查看当前内部编码，`OBJECT IDLETIME key` 查看空闲时间，`OBJECT FREQ key` 查看 LFU 访问频率，`OBJECT REFCOUNT key` 查看引用计数。`MEMORY USAGE key [SAMPLES count]` 估算单个键占用的内存。

```text
127.0.0.1:6379> OBJECT ENCODING user:1001
hashtable
127.0.0.1:6379> MEMORY USAGE user:1001
```

这些信息用于诊断编码转换和大键，不是业务数据。编码会随数据大小和配置阈值变化，升级版本后也可能变化。

## 等待复制与持久化

`WAIT numreplicas timeout` 等待指定数量的副本确认此前的写入，超时返回已确认的副本数。它不能保证故障转移后数据绝对保留，因为 Sentinel 或 Cluster 的选主仍可能在特定故障下选择较旧的副本。

`WAITAOF numlocal numreplicas timeout` 等待本地 AOF 和副本 AOF 同步。它需要 AOF 开启，并分别等待本地和远程确认数。两者都会增加写入延迟，只应在确有同步需求的操作中使用。

## 键空间通用命令索引

Redis 8.12 的键空间通用命令共有 36 条：

| 命令 | 语法或用途 |
| --- | --- |
| `DEL` | `DEL key [key ...]`，同步删除 |
| `UNLINK` | `UNLINK key [key ...]`，后台释放内存 |
| `EXISTS` | `EXISTS key [key ...]`，统计存在的键 |
| `TYPE` | 返回键的值类型 |
| `TTL`、`PTTL` | 返回剩余秒数或毫秒数 |
| `EXPIRETIME`、`PEXPIRETIME` | 返回到期时间戳 |
| `EXPIRE`、`PEXPIRE` | 设置相对过期时间 |
| `EXPIREAT`、`PEXPIREAT` | 设置绝对过期时间 |
| `PERSIST` | 移除过期时间 |
| `KEYS` | 按模式遍历全部键，线上慎用 |
| `SCAN` | 游标分批扫描 |
| `RENAME`、`RENAMENX` | 改名并可选要求目标不存在 |
| `COPY` | 复制键，支持目标数据库和覆盖 |
| `MOVE` | 在当前实例的数据库间移动 |
| `RANDOMKEY` | 随机取一个键 |
| `DUMP`、`RESTORE` | 序列化与恢复 |
| `MIGRATE` | 跨实例迁移 |
| `SORT`、`SORT_RO` | 排序与只读排序 |
| `OBJECT ENCODING`、`OBJECT FREQ`、`OBJECT IDLETIME`、`OBJECT REFCOUNT` | 查看内部编码和访问统计 |
| `MEMORY USAGE` | 估算键内存 |
| `TOUCH` | 更新键的最后访问时间 |
| `WAIT`、`WAITAOF` | 等待副本或 AOF 确认 |
| `BLESS CLEAR`、`BLESS GET`、`BLESS SCAN`、`BLESS SET` | Redis 8.12 的键保护标记命令 |

`BLESS` 是 Redis 8.12 的容器命令，用于管理键的淘汰保护标志，子命令包括 `BLESS SET`、`BLESS GET`、`BLESS CLEAR` 和 `BLESS SCAN`。`BLESS SET key NO-EVICT` 要求键已存在；首次添加标志返回 `1`，重复添加返回 `0`。所有 `maxmemory-policy` 下都会跳过带 `NO-EVICT` 标志的键。该标志会随重启持久化并随复制传播。

`DUMP` 不包含保护标志，`RESTORE` 也不会恢复它；如果 `RESTORE ... REPLACE` 覆盖一个已受保护的键，目标键会保留原有保护。`BLESS SET` 和其他写命令一样可能被 OOM 阻止，`BLESS CLEAR` 不受 OOM 阻止，因此内存紧张时仍可解除保护。普通业务读写通常不需要调用这些命令。

## 常见错误

为键设置过期时间时键不存在，`EXPIRE` 返回 0。先用 `EXISTS` 或 `TYPE` 确认键是否存在，并检查当前数据库编号。

`RESTORE` 报 `BUSYKEY Target key name already exists` 时，目标键已存在。确认可以覆盖后加 `REPLACE`，否则换一个目标键名。

扫描过程中只拿到部分结果，通常是循环在游标非 0 时提前停止。完整遍历必须持续传回上一个游标，直到返回 `"0"`。结果有重复时按成员或键名去重，不要假设每批数量和顺序固定。

把 `EXPIRE` 的秒数单位误用成毫秒会导致键提前或延后很久才过期。需要毫秒精度时使用 `PEXPIRE`，并检查 `PTTL`。
