# 第十章 Redis 集合

集合保存不重复的字符串成员，不保证成员显示顺序。它适合去重、标签、成员判断、共同关注以及交集、并集和差集计算。

## 添加、判断和统计

`SADD` 添加成员并返回新增数量：

```text
127.0.0.1:6379> DEL tags:article:1
(integer) 0
127.0.0.1:6379> SADD tags:article:1 redis cache database
(integer) 3
127.0.0.1:6379> SADD tags:article:1 redis
(integer) 0
```

重复成员不会再次加入。`SMEMBERS` 返回全部成员，顺序由内部编码和哈希布局决定，调用方不能依赖顺序。

```text
127.0.0.1:6379> SMEMBERS tags:article:1
1) "redis"
2) "cache"
3) "database"
```

`SCARD` 返回成员数量，`SISMEMBER key member` 判断一个成员是否存在，`SMISMEMBER key member [member ...]` 一次判断多个成员并按顺序返回 `0` 或 `1` 数组。

```text
127.0.0.1:6379> SISMEMBER tags:article:1 redis
(integer) 1
127.0.0.1:6379> SMISMEMBER tags:article:1 redis rust
1) (integer) 1
2) (integer) 0
```

集合的单个成员判断平均为 O(1)，与成员总数基本无关。成员很多时，`SMEMBERS` 仍会一次返回全部数据，应改用 `SSCAN` 分批读取。

## 删除与移动

`SREM key member [member ...]` 删除成员并返回实际删除数量。删除最后一个成员后，键自动消失。

`SMOVE source destination member` 原子地把成员从源集合移动到目标集合。成员不在源集合时返回 0，不会创建目标集合。源和目标相同时，成员若存在则返回 1，集合内容不变。

`SPOP key [count]` 随机移除并返回一个或多个成员，适合抽奖和随机派发任务。`SRANDMEMBER key [count]` 只读取随机成员，不删除：

- 正数 `count` 返回不重复成员，最多为集合大小。
- 负数 `count` 允许重复，返回恰好 `|count|` 个成员，不受集合大小限制。
- `SPOP key count` 返回最多 `count` 个不重复成员，实际数量受集合大小限制。

## 随机抽样与遍历

```text
127.0.0.1:6379> SRANDMEMBER tags:article:1 2
127.0.0.1:6379> SPOP tags:article:1 1
```

`SSCAN key cursor [MATCH pattern] [COUNT count]` 分批遍历。和 `SCAN` 相同，`COUNT` 是提示值，完整遍历可能重复返回成员，必须在游标返回 `"0"` 时结束。

## 交集、并集和差集

集合运算可以对多个键执行：

```text
127.0.0.1:6379> SADD group:a alice bob carol
(integer) 3
127.0.0.1:6379> SADD group:b bob carol dave
(integer) 3
127.0.0.1:6379> SINTER group:a group:b
1) "bob"
2) "carol"
127.0.0.1:6379> SUNION group:a group:b
1) "alice"
2) "bob"
3) "carol"
4) "dave"
127.0.0.1:6379> SDIFF group:a group:b
1) "alice"
```

- `SINTER` 返回同时存在于所有集合中的成员。
- `SUNION` 返回所有集合的并集。
- `SDIFF` 返回第一个集合中存在、后续所有集合中都不存在的成员，参数顺序会影响结果。

`SINTERSTORE`、`SUNIONSTORE` 和 `SDIFFSTORE` 把结果保存到目标键，并返回结果数量。目标键已有数据时会被覆盖；结果为空时目标键会被删除。

只需要结果数量时使用：

| 命令 | 作用 |
| --- | --- |
| `SINTERCARD numkeys key [key ...] [LIMIT limit]` | 统计交集数量，可设置计算上限 |
| `SDIFFCARD` | 8.10+，统计差集数量 |
| `SUNIONCARD` | 8.10+，统计并集数量，支持 `APPROX` 和 `LIMIT` |

`LIMIT` 达到阈值后可以提前停止，实际返回数是达到限制时的结果，不等同于完整数量。`SUNIONCARD` 的 `APPROX` 使用近似计数算法，适合超大集合且能接受误差的场景。

## 集合成员过期

Redis 8.12 起，集合成员可以单独设置过期时间。键级过期删除整个集合，成员过期只让对应成员消失。

添加成员并设置 TTL：

```text
127.0.0.1:6379> SADDEX sessions:active EX 300 MEMBERS 2 session:1 session:2
(integer) 1
127.0.0.1:6379> STTL sessions:active MEMBERS 2 session:1 session:2
1) (integer) 300
2) (integer) 300
```

`SADDEX` 的语法为：

```text
SADDEX key [MNX | MXX]
  [EX seconds | PX milliseconds | EXAT unix-time-seconds | PXAT unix-time-milliseconds | KEEPTTL]
  MEMBERS nummembers member [member ...]
```

- `MNX` 要求所有列出的成员都不存在；任一成员已存在时整体不修改。
- `MXX` 要求所有列出的成员都已存在；任一成员缺失时整体不修改。
- `EX`、`PX`、`EXAT`、`PXAT` 设置新增或更新成员的过期时间。
- `KEEPTTL` 为已有成员保留 TTL，新成员没有过期时间。
- 不传过期选项会清除成员的 TTL。
- 过期时间为 0 或早于当前时间时，会移除这些成员。

`SADDEX` 的返回值不是成员数量。没有新增、更新或删除任何成员时返回 `0`，包括 `MNX` 或 `MXX` 条件不满足的情况；至少新增、更新或删除一个成员时返回 `1`。

其他成员过期命令：

| 命令 | 作用 |
| --- | --- |
| `SEXPIRE`、`SPEXPIRE` | 设置相对秒或毫秒 TTL |
| `SEXPIREAT`、`SPEXPIREAT` | 设置绝对时间戳 |
| `STTL`、`SPTTL` | 查询剩余 TTL |
| `SEXPIRETIME`、`SPEXPIRETIME` | 查询过期时间戳 |
| `SPERSIST` | 移除成员过期时间 |

成员到期后，普通集合命令把该成员视为不存在。`SCARD` 是例外，在后台尚未清理时可能把已过期成员计入数量。`SINTERSTORE`、`SUNIONSTORE`、`SDIFFSTORE` 会把成员过期时间复制到目标集合，`SMOVE` 会连同过期时间一起移动成员。对带有成员过期的集合执行 `ZUNION` 等有序集合运算会返回错误。

成员过期适合活跃会话、时间窗口去重和短时标签。例如每次请求用 `SADDEX ... EX 900 ...` 更新会话，集合中只保留窗口内活跃的成员。

## 内部编码

集合根据内容使用 intset、listpack 或哈希表。成员全是整数且数量不超过 `set-max-intset-entries` 时使用 intset；较小的字符串集合使用 listpack；达到 `set-max-listpack-entries` 或成员长度超过 `set-max-listpack-value` 后转换为哈希表。

```text
127.0.0.1:6379> OBJECT ENCODING tags:article:1
listpack
```

编码转换对顺序、唯一性和命令结果没有影响，只改变内存占用和性能特性。

## 完整集合命令索引

Redis 8.12 的集合命令共 29 条：

| 命令 | 用途 |
| --- | --- |
| `SADD` | 添加成员 |
| `SREM` | 删除成员 |
| `SCARD` | 返回成员数量 |
| `SMEMBERS` | 返回全部成员 |
| `SISMEMBER`、`SMISMEMBER` | 判断一个或多个成员是否存在 |
| `SRANDMEMBER` | 随机读取成员 |
| `SPOP` | 随机移除成员 |
| `SMOVE` | 在集合间移动成员 |
| `SINTER`、`SUNION`、`SDIFF` | 交集、并集、差集 |
| `SINTERSTORE`、`SUNIONSTORE`、`SDIFFSTORE` | 保存交集、并集、差集 |
| `SINTERCARD` | 7.0+，交集计数 |
| `SDIFFCARD`、`SUNIONCARD` | 8.10+，差集和并集计数 |
| `SSCAN` | 游标分批遍历 |
| `SADDEX` | 8.12+，添加并设置成员过期 |
| `SEXPIRE`、`SPEXPIRE`、`SEXPIREAT`、`SPEXPIREAT` | 8.12+，设置成员过期 |
| `STTL`、`SPTTL`、`SEXPIRETIME`、`SPEXPIRETIME` | 8.12+，查询成员过期 |
| `SPERSIST` | 8.12+，移除成员过期 |

## 常见错误

把集合当成有序列表读取，会得到与添加顺序不同的结果。需要保持顺序时用列表，需要按分数排序时用有序集合。

执行 `SINTER`、`SUNION`、`SDIFF` 时误以为会修改原集合。不带 `STORE` 的版本只返回结果，不写入数据库；需要保存时使用带 `STORE` 的命令。

在 Cluster 中，多键集合运算要求所有键位于同一哈希槽。键名使用相同哈希标签，例如 `{user:1001}:followers` 和 `{user:1001}:following`，才能在同一条命令中计算。

成员过期功能需要 Redis 8.12 或更高版本。旧版本只能为整个集合设置 TTL，或把每个成员保存成单独的键。
