# 第八章 Redis 哈希

哈希保存字段到值的映射。一个哈希键内可以有多个字段，每个字段单独读写、递增或删除，适合表示用户资料、商品属性、会话数据和配置项。

## 写入与读取字段

`HSET` 一次写入一个或多个字段：

```text
127.0.0.1:6379> HSET user:1001 name "Lin" age 28 city "Xiamen"
(integer) 3
127.0.0.1:6379> HGET user:1001 name
"Lin"
127.0.0.1:6379> HMGET user:1001 name age missing
1) "Lin"
2) "28"
3) (nil)
```

`HSET` 返回新增字段的数量。更新已经存在的字段返回 0，但仍会修改值。`HGET` 只读取一个字段，`HMGET` 按参数顺序返回多个字段，字段不存在时对应位置为 `(nil)`。

读取整个哈希：

```text
127.0.0.1:6379> HGETALL user:1001
1) "name"
2) "Lin"
3) "age"
4) "28"
5) "city"
6) "Xiamen"
```

`HKEYS` 只返回字段名，`HVALS` 只返回值，`HLEN` 返回字段数量，`HEXISTS` 判断字段是否存在，`HSTRLEN` 返回字段值的字节长度。

哈希的字段和值都按字符串保存。`age` 写入的是整数 28，读回仍是字符串 `"28"`；需要数值运算时用 `HINCRBY`。

## 批量更新与字段计数

`HSET` 可一次写入多个字段，减少网络往返：

```text
127.0.0.1:6379> HSET product:1001 name "Keyboard" stock 50 price "299.00"
(integer) 3
127.0.0.1:6379> HINCRBY product:1001 stock -1
(integer) 49
```

`HINCRBY key field increment` 按 64 位有符号整数递增或递减，字段不存在时从 0 开始。结果溢出会返回错误，不会回绕。

`HINCRBYFLOAT key field increment` 执行浮点加减，返回字符串形式的结果。浮点运算有二进制精度限制，金额仍建议以分或整数保存，或由数据库处理十进制精度。

`HSETNX key field value` 只在字段不存在时写入，适合初始化默认值。`HDEL key field [field ...]` 删除一个或多个字段，返回实际删除数量；删除最后一个字段后，Redis 会自动删除整个哈希键。

`HMSET` 已在 Redis 4.0 起废弃，语法由 `HSET key field value [field value ...]` 取代。旧代码迁移时把 `HMSET` 直接改为 `HSET`，字段和值顺序不变。

## 随机字段和遍历

`HRANDFIELD key [count [WITHVALUES]]` 随机返回字段。正数 `count` 返回不重复字段，负数 `count` 允许重复，最多返回该绝对值数量的字段。加 `WITHVALUES` 同时返回值。

```text
127.0.0.1:6379> HRANDFIELD product:1001 2 WITHVALUES
```

大哈希不要直接用 `HGETALL` 全量读取。`HSCAN key cursor [MATCH pattern] [COUNT count] [NOVALUES]` 分批遍历，`NOVALUES` 只返回字段名：

```text
127.0.0.1:6379> HSCAN user:1001 0 MATCH "*" COUNT 10
1) "0"
2) 1) "name"
   2) "Lin"
   3) "age"
   4) "28"
```

和 `SCAN` 一样，`HSCAN` 完整遍历期间可能重复返回字段，必须以游标回到 `"0"` 作为结束条件。

## 字段级过期

Redis 7.4 起，哈希中的每个字段可以单独设置过期时间。这与键级过期不同：键级过期会删除整个哈希，字段级过期只删除对应字段。

设置相对过期时间：

```text
127.0.0.1:6379> HSET session:1001 token "abc" last_seen 1735296000
(integer) 2
127.0.0.1:6379> HEXPIRE session:1001 60 FIELDS 1 token
1) (integer) 1
127.0.0.1:6379> HTTL session:1001 FIELDS 1 token
1) (integer) 60
```

`FIELDS numfields` 后面的数字是字段数量，不是秒数。一次可以给多个字段设置相同的过期策略。

字段过期命令：

| 命令 | 作用 |
| --- | --- |
| `HEXPIRE`、`HPEXPIRE` | 设置相对秒或毫秒 TTL |
| `HEXPIREAT`、`HPEXPIREAT` | 设置绝对时间戳 |
| `HTTL`、`HPTTL` | 查询剩余秒或毫秒 |
| `HEXPIRETIME`、`HPEXPIRETIME` | 查询过期时间戳 |
| `HPERSIST` | 移除字段过期时间 |

设置过期时间的命令支持 `NX`、`XX`、`GT`、`LT` 条件。返回数组按字段顺序逐个给出状态：

- `1`：成功设置或更新过期时间。
- `0`：条件不满足，未修改。
- `-2`：字段或键不存在。
- `2`：传入 0 秒或过去时间，字段被立即删除。

读取字段时可顺带设置过期时间。Redis 8.0 起提供 `HGETEX` 和 `HSETEX`：

```text
HGETEX key [EX seconds | PX milliseconds | EXAT ... | PXAT ... | PERSIST]
  FIELDS numfields field [field ...]

HSETEX key [FNX | FXX]
  [EX seconds | PX milliseconds | EXAT ... | PXAT ... | KEEPTTL]
  FIELDS numfields field value [field value ...]
```

`HGETEX` 读取一个或多个字段并更新它们的 TTL，适合每次访问会话都续期。`HSETEX` 写入字段并同时设置过期，`FNX` 只写不存在的字段，`FXX` 只更新已存在的字段。

Redis 8.0 还提供 `HGETDEL`，原子读取并删除指定字段。字段过期后，其他哈希命令将其视为不存在；过期字段的清理会在后台完成。

字段过期适合最近活跃会话、小时计数和临时标记。键级 TTL 仍用于控制整个哈希的生命周期。两者要分别设置，键过期时不会单独保留其中的字段。

## 紧凑哈希与 HIMPORT

Redis 8.10 引入紧凑哈希。大量哈希拥有相同字段布局时，例如每个用户都有 `name`、`email`、`age`，Redis 只保存一份共享字段名集合，每个键保存字段值和对集合的引用。现有 `HSET`、`HGET`、`HGETALL` 等命令行为不变。

紧凑哈希适合字段名稳定且大量键共用布局的对象。字段名频繁增删、每个键布局都不同，或单个哈希极大时，节省效果会下降甚至变成额外开销。字段名集合由多个键共享时收益更明显。

`HIMPORT` 是 8.10 起的批量导入接口。先声明共享字段集合，再按顺序发送每行值：

```text
127.0.0.1:6379> HIMPORT PREPARE user name email age
OK
127.0.0.1:6379> HIMPORT SET user:1 user "Alice" "alice@example.com" 34
OK
127.0.0.1:6379> HIMPORT SET user:2 user "Bob" "bob@example.com" 41
OK
```

`HIMPORT PREPARE` 的字段集合只在当前连接中有效。连接断开、连接池切换到另一条连接或访问集群另一节点后，需要重新声明。`HIMPORT SET` 替换同名键，不合并到旧哈希。`HIMPORT DISCARD fieldset-name` 删除单个集合，`HIMPORT DISCARDALL` 清除当前连接的全部集合。

客户端库对 `HIMPORT` 的支持仍属于实验性或较新功能。业务代码需要兼容旧服务器时，仍使用 `HSET` 和管道批量写入。

## 内部编码与性能

小哈希通常使用 listpack 编码，字段数量或单个字段值超过 `hash-max-listpack-entries`、`hash-max-listpack-value` 时转换为哈希表。编码转换不改变命令结果，但会影响单字段访问和内存占用。

`OBJECT ENCODING hash-key` 可以查看当前编码。`MEMORY USAGE hash-key` 估算单个哈希的内存。大哈希的 `HGETALL`、`HKEYS`、`HVALS` 和 `HDEL` 一次性删除大量字段可能长时间占用事件循环，数据量大时改用 `HSCAN` 分批读取、`HDEL` 分批删除，或用 `UNLINK` 删除整个键。

## 完整哈希命令索引

Redis 8.12 的哈希命令共 33 条：

| 命令 | 用途 |
| --- | --- |
| `HSET` | 设置一个或多个字段 |
| `HSETNX` | 字段不存在时设置 |
| `HGET`、`HMGET` | 读取一个或多个字段 |
| `HGETALL` | 读取全部字段和值 |
| `HKEYS`、`HVALS` | 读取全部字段名或值 |
| `HLEN` | 返回字段数量 |
| `HEXISTS` | 判断字段是否存在 |
| `HSTRLEN` | 返回字段值的字节长度 |
| `HDEL` | 删除字段 |
| `HINCRBY`、`HINCRBYFLOAT` | 增减字段数值 |
| `HRANDFIELD` | 随机读取字段 |
| `HSCAN` | 分批扫描字段 |
| `HMSET` | 旧批量写入命令，4.0 起废弃，使用 `HSET` |
| `HEXPIRE`、`HPEXPIRE`、`HEXPIREAT`、`HPEXPIREAT` | 7.4+，设置字段过期 |
| `HTTL`、`HPTTL`、`HEXPIRETIME`、`HPEXPIRETIME` | 7.4+，查询字段过期信息 |
| `HPERSIST` | 7.4+，移除字段过期 |
| `HGETEX`、`HSETEX` | 8.0+，读取或写入时设置字段过期 |
| `HGETDEL` | 8.0+，读取并删除字段 |
| `HIMPORT PREPARE`、`HIMPORT SET`、`HIMPORT DISCARD`、`HIMPORT DISCARDALL` | 8.10+，字段集合批量导入 |

## 常见错误

把整个对象序列化成字符串再按字段读取，需要每次反序列化全部内容。如果对象字段经常单独读取或更新，改用哈希更直接；如果对象包含深层嵌套或数组，JSON 更合适。

`HINCRBY` 返回 `ERR hash value is not an integer` 时，字段值不是合法 64 位整数。检查写入时是否带了单位、空格或小数，必要时把字段替换为数字字符串。

给哈希字段设置过期时间前先确认 Redis 版本。7.4 之前没有字段过期命令，只能拆成多个键并为每个键设置 TTL。升级客户端和服务器后，再迁移到字段过期。

`HGETALL` 在线上哈希很大时会返回巨量数据并占用网络和内存。使用 `HSCAN` 分批读取，或只读取需要的 `HMGET` 字段。
