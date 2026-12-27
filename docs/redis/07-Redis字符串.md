# 第七章 Redis 字符串

字符串是 Redis 最基础的值类型，保存一段二进制安全的字节。文本、JSON、图片、序列化对象和计数器都能写成字符串，单个值最大为 512 MB。

## 写入与读取

`SET` 写入键值，`GET` 读取：

```text
127.0.0.1:6379> SET page:title "Redis Guide"
OK
127.0.0.1:6379> GET page:title
"Redis Guide"
```

键不存在时 `GET` 返回 `(nil)`。`SET` 会覆盖旧值，不论旧值是字符串还是其他类型：

```text
127.0.0.1:6379> HSET object:1 name "Lin"
(integer) 1
127.0.0.1:6379> SET object:1 "serialized-value"
OK
127.0.0.1:6379> TYPE object:1
string
```

覆盖前应确认旧数据是否还需要保留。只想修改已有字符串的部分内容时，不要用 `SET`，改用 `SETRANGE` 或 `APPEND`。

## SET 的条件与过期选项

`SET` 的完整语法包含条件、返回旧值和过期时间三组选项：

```text
SET key value
  [NX | XX | IFEQ ifeq-value | IFNE ifne-value | IFDEQ ifdeq-digest | IFDNE ifdne-digest]
  [GET]
  [EX seconds | PX milliseconds | EXAT unix-time-seconds | PXAT unix-time-milliseconds | KEEPTTL]
```

条件选项：

| 选项 | 行为 |
| --- | --- |
| `NX` | 只在键不存在时写入 |
| `XX` | 只在键已存在时写入 |
| `IFEQ value` | 8.4+，只在当前值等于指定字符串时写入 |
| `IFNE value` | 8.4+，只在当前值不等于指定字符串时写入 |
| `IFDEQ digest` | 8.4+，只在当前值的摘要等于指定摘要时写入 |
| `IFDNE digest` | 8.4+，只在当前值的摘要不等于指定摘要时写入 |

`NX` 常用于创建互斥标志或实现简单锁令牌。`XX` 用于更新已经存在的缓存项，避免意外创建新键。

```text
127.0.0.1:6379> SET lock:order:1001 "token-a" NX EX 30
OK
127.0.0.1:6379> SET lock:order:1001 "token-b" NX EX 30
(nil)
```

第二次写入因为键已存在而返回 `(nil)`。写入失败不会改动原值，也不会刷新原来的过期时间。

`GET` 选项让 `SET` 在写入后返回旧值。键原本不存在时返回 `(nil)`：

```text
127.0.0.1:6379> SET counter "10" GET
(nil)
127.0.0.1:6379> SET counter "11" GET
"10"
```

`GETSET key value` 也返回旧值并写入新值，但它自 Redis 6.2 起已标记为废弃。新代码使用 `SET key value GET`，可以同时配合过期选项。

过期选项：

| 选项 | 行为 |
| --- | --- |
| `EX seconds` | 设置相对过期秒数 |
| `PX milliseconds` | 设置相对过期毫秒数 |
| `EXAT timestamp` | 设置绝对过期秒级时间戳 |
| `PXAT timestamp` | 设置绝对过期毫秒级时间戳 |
| `KEEPTTL` | 保留键原有的过期时间 |

```text
127.0.0.1:6379> SET session:abc "user:1001" EX 3600
OK
127.0.0.1:6379> TTL session:abc
(integer) 3600
```

`SET` 默认清除原有过期时间。更新缓存值后仍希望沿用旧 TTL 时，要明确加 `KEEPTTL`。

## 比较并交换

Redis 8.4 起，字符串支持在单条命令中比较当前值再写入或删除。读取值后，可以用原值作为比较条件，避免覆盖其他客户端的修改：

```text
127.0.0.1:6379> SET config:version "v1"
OK
127.0.0.1:6379> SET config:version "v2" IFEQ "v1"
OK
127.0.0.1:6379> SET config:version "v3" IFEQ "v1"
(nil)
```

第三次写入失败，因为当前值已经是 `v2`，不等于 `v1`。值较大时，可以先执行 `DIGEST key` 获取摘要，再用 `IFDEQ` 或 `IFDNE` 比较摘要，减少传输完整旧值的开销。

`DELEX key [IFEQ ... | IFNE ... | IFDEQ ... | IFDNE ...]` 使用相同的条件比较行为删除键；带比较条件时要求目标键为字符串：

```text
127.0.0.1:6379> DELEX config:version IFEQ "v2"
(integer) 1
```

返回 1 表示条件满足并删除，返回 0 表示条件不满足或键不存在。带 `IFEQ`、`IFNE`、`IFDEQ` 或 `IFDNE` 比较条件时，目标键必须是字符串；键存在但不是字符串会返回错误。不带比较条件时，`DELEX key` 可以删除任意类型的键。

## 多个字符串

一次读取多个键：

```text
127.0.0.1:6379> MSET user:1:name "Lin" user:2:name "Chen"
OK
127.0.0.1:6379> MGET user:1:name user:2:name missing:key
1) "Lin"
2) "Chen"
3) (nil)
```

`MSET` 依次覆盖所有键，`MGET` 按参数顺序返回，键不存在时对应位置返回 `(nil)`。存在非字符串键时，`MGET` 在该位置返回错误，其他位置仍返回结果。

`MSETNX` 仅在所有给定键都不存在时写入全部键；只要有一个键存在，就一个也不写。

Redis 8.4 起提供 `MSETEX`：

```text
MSETEX numkeys key value [key value ...]
  [NX | XX]
  [EX seconds | PX milliseconds | EXAT unix-time-seconds | PXAT unix-time-milliseconds | KEEPTTL]
```

它在一次命令里为多个键设置相同类型的过期策略。`numkeys` 是后面的键值对数量。执行前要数清键值对，`numkeys` 与实际数量不匹配会返回参数错误。命令返回整数：`0` 表示没有写入任何键，`1` 表示全部键都已写入。`NX` 要求所有给定键都不存在，`XX` 要求所有键都已存在。

## 读取后删除或修改过期时间

`GETDEL` 原子地读取并删除字符串键：

```text
127.0.0.1:6379> SET captcha:1 "839201"
OK
127.0.0.1:6379> GETDEL captcha:1
"839201"
127.0.0.1:6379> GET captcha:1
(nil)
```

它适合一次性验证码和只能消费一次的值。

`GETEX` 读取值，同时修改或移除过期时间：

```text
GETEX key [EX seconds | PX milliseconds | EXAT unix-time-seconds | PXAT unix-time-milliseconds | PERSIST]
```

不传过期选项时，`GETEX` 只读取，不改变 TTL。传 `PERSIST` 会移除过期时间，使键永久保存。

## 追加、长度和子串

`APPEND` 把内容追加到末尾，返回追加后的字节长度：

```text
127.0.0.1:6379> DEL log:line
(integer) 0
127.0.0.1:6379> APPEND log:line "hello"
(integer) 5
127.0.0.1:6379> APPEND log:line " redis"
(integer) 11
127.0.0.1:6379> GET log:line
"hello redis"
```

`STRLEN` 返回字节长度，不是 Unicode 字符数量。中文 UTF-8 字符通常占 3 个字节：

```text
127.0.0.1:6379> SET word "你好"
OK
127.0.0.1:6379> STRLEN word
(integer) 6
```

`GETRANGE key start end` 返回闭区间子串，下标从 0 开始，`-1` 表示最后一个字节。`SETRANGE key offset value` 从指定字节偏移覆盖，超出原长度时用零字节填充。`SUBSTR` 是旧别名，新代码使用 `GETRANGE`。

```text
127.0.0.1:6379> GETRANGE log:line 0 4
"hello"
127.0.0.1:6379> GETRANGE log:line -5 -1
"redis"
```

对很大的字符串执行 `GETRANGE`、`SETRANGE` 和 `SUBSTR` 可能是 O(N) 操作，并可能复制大量数据。大文本适合放对象存储，Redis 只保存索引或引用。

## 计数器

`INCR` 把字符串解析为 64 位有符号整数并加 1，键不存在时从 0 开始：

```text
127.0.0.1:6379> DEL visits
(integer) 0
127.0.0.1:6379> INCR visits
(integer) 1
127.0.0.1:6379> INCRBY visits 10
(integer) 11
127.0.0.1:6379> DECR visits
(integer) 10
127.0.0.1:6379> DECRBY visits 4
(integer) 6
```

如果值是 `"abc"`、带空格的数字或浮点数，`INCR` 返回 `ERR value is not an integer or out of range`。`INCRBYFLOAT` 用于浮点加减，但浮点运算存在二进制精度限制，金额通常使用整数分或数据库的十进制类型。

Redis 8.8 起提供 `INCREX`，可在一次原子操作中设置增减量、上下界、饱和行为和过期时间：

```text
INCREX key
  [BYFLOAT increment | BYINT increment]
  [LBOUND lowerbound] [UBOUND upperbound] [SATURATE]
  [EX seconds | PX milliseconds | EXAT unix-time-seconds | PXAT unix-time-milliseconds | PERSIST]
  [ENX]
```

`INCREX` 返回二元数组 `[新值, 实际增量]`。计算结果越过显式边界或类型范围且未加 `SATURATE` 时，操作跳过，保持原值和原 TTL，并返回 `[当前值, 0]`。加 `SATURATE` 后结果会截断到边界，第二个元素反映饱和后的实际增量。不传过期选项时保留现有 TTL；`ENX` 只在键当前没有 TTL 时设置过期，已有 TTL 时仍应用增量但不改 TTL。`ENX` 必须与 `EX`、`PX`、`EXAT` 或 `PXAT` 一起使用，不能与 `PERSIST` 共用。

`INCREX` 适合限流计数、配额和会过期的积分。

## 位图与位域

字符串按字节存储，也可以把每个二进制位当作独立位置。

```text
127.0.0.1:6379> SETBIT signin:2026-12-27 5 1
(integer) 0
127.0.0.1:6379> GETBIT signin:2026-12-27 5
(integer) 1
127.0.0.1:6379> BITCOUNT signin:2026-12-27
(integer) 1
```

`SETBIT` 返回原位的值，`GETBIT` 返回 0 或 1。`BITCOUNT` 统计 1 的位数，`BITPOS` 查找第一个 0 或 1，`BITOP` 对一个或多个位图执行 `AND`、`OR`、`XOR`、`NOT` 并把结果存到目标键。

`BITFIELD` 把字符串拆成多个任意位宽的整数段，支持 `GET`、`SET`、`INCRBY`，并可选择 `WRAP`、`SAT` 或 `FAIL` 溢出策略：

```text
127.0.0.1:6379> BITFIELD counters SET u4 0 7 INCRBY u4 0 2 GET u4 0
1) (integer) 0
2) (integer) 9
3) (integer) 9
```

上面的 `u4` 表示 4 位无符号整数。`BITFIELD_RO` 是只读版本。`BITCONVERT` 是 Redis 8.12 的内部命令，用于在复制和 AOF 重放时保留字符串到原生 Roaring 位图的转换；普通客户端不能直接调用，会收到未知命令错误，也不会在 `COMMAND INFO` 或 `COMMAND DOCS` 中显示。公开的 Roaring 位图相关内容是 `BITRANGEINTARRAY` 命令和 `bitmap-default-roaring` 配置。

## 最长公共子串

`LCS key1 key2 [LEN] [IDX] [MINMATCHLEN n] [WITHMATCHLEN]` 比较两个字符串的最长公共子串。加 `LEN` 只返回长度，加 `IDX` 返回匹配区间，`MINMATCHLEN` 过滤较短匹配，`WITHMATCHLEN` 带出每段长度。

`LCS` 适合小文本差异分析。Redis 会动态规划保存中间结果，两个大字符串可能消耗大量 CPU 和内存，不适合作为通用全文比较工具。

## 完整字符串命令索引

Redis 8.12 的字符串命令共 26 条：

| 命令 | 用途 |
| --- | --- |
| `SET` | 写入并支持条件、旧值和过期选项 |
| `GET` | 读取字符串 |
| `MGET`、`MSET` | 批量读取和写入 |
| `MSETNX` | 所有键都不存在时批量写入 |
| `MSETEX` | 8.4+，带条件与过期的批量写入 |
| `SETNX` | 键不存在时写入，等价于 `SET ... NX` |
| `SETEX`、`PSETEX` | 带秒或毫秒过期的写入，推荐改用 `SET ... EX/PX` |
| `GETSET` | 读取旧值并写入，6.2 起废弃，改用 `SET ... GET` |
| `GETDEL` | 读取并删除 |
| `GETEX` | 读取并设置、保留或清除过期时间 |
| `DELEX` | 8.4+，按条件比较并删除 |
| `DIGEST` | 8.4+，返回键值摘要 |
| `STRLEN` | 返回字节长度 |
| `APPEND` | 追加内容 |
| `GETRANGE` | 返回子串 |
| `SUBSTR` | `GETRANGE` 的旧别名 |
| `SETRANGE` | 从字节偏移覆盖 |
| `INCR`、`DECR` | 增减 1 |
| `INCRBY`、`DECRBY` | 按整数增减 |
| `INCRBYFLOAT` | 按浮点数增减 |
| `INCREX` | 8.8+，带范围、饱和和过期的原子增减 |
| `LCS` | 计算两个字符串的最长公共子串 |

位图相关命令在命令参考中单独分组，包括 `SETBIT`、`GETBIT`、`BITCOUNT`、`BITPOS`、`BITOP`、`BITFIELD`、`BITFIELD_RO` 等；内部命令 `BITCONVERT` 不对普通客户端开放。

## 使用建议

字符串适合缓存完整响应、保存短文本、计数和一次性令牌。对象需要按字段更新时用哈希，列表或集合语义用对应结构。不要在单个字符串中无限追加日志，也不要对超大值频繁执行 `APPEND`、`GETRANGE` 和 `SETRANGE`。

## 常见错误

对非字符串键执行字符串命令会返回 `WRONGTYPE`。先用 `TYPE key` 检查；需要覆盖时使用 `SET`，但要确认覆盖不会丢失需要保留的结构。

`INCR` 报 `value is not an integer or out of range` 时，检查值是否包含空格、前导非数字字符、浮点部分或超出 64 位整数范围。清空或替换该键后再执行计数。

设置过期时间后立即发现 `TTL` 为 `-1`，说明写入命令没有带过期选项，或后续 `SET` 覆盖时清除了 TTL。需要持续保留时在每次覆盖时加 `KEEPTTL`，或重新设置过期时间。

把密码、会话令牌和验证码写入 Redis 时，应限制键的 TTL、避免日志打印完整值，并限制 ACL 对该前缀的访问权限。
