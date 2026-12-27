# 第十一章 Redis 有序集合

有序集合保存唯一的字符串成员，每个成员关联一个双精度浮点分数。Redis 按分数升序排序；分数相同时，按成员的字节字典序排列。

## 添加与更新成员

`ZADD key [NX|XX] [GT|LT] [CH] [INCR] score member [score member ...]` 添加或更新成员：

```text
127.0.0.1:6379> DEL leaderboard
(integer) 0
127.0.0.1:6379> ZADD leaderboard 120 alice 90 bob 150 carol
(integer) 3
127.0.0.1:6379> ZADD leaderboard 180 bob
(integer) 0
```

`ZADD` 默认返回新增成员数量。更新已有成员返回 0，但分数已经改变。

条件选项：

| 选项 | 作用 |
| --- | --- |
| `NX` | 只添加不存在的成员 |
| `XX` | 只更新已经存在的成员 |
| `GT` | 只在新分数大于当前分数时更新 |
| `LT` | 只在新分数小于当前分数时更新 |
| `CH` | 返回值改为新增或分数发生变化的成员数量 |
| `INCR` | 把新分数当作增量，返回更新后的分数；只接受一个成员 |

`GT`、`LT` 和 `NX` 不能同时使用。`ZINCRBY key increment member` 是原子增加分数的简写：

```text
127.0.0.1:6379> ZINCRBY leaderboard 30 alice
"150"
```

分数可以相同，成员不能重复。分数使用双精度浮点数，极大整数会出现精度限制；需要精确大整数排序时，应使用数据库或自行编码并验证范围。

## 读取排行与分数

`ZRANGE key start stop [WITHSCORES]` 按索引范围升序返回：

```text
127.0.0.1:6379> ZRANGE leaderboard 0 -1 WITHSCORES
1) "carol"
2) "150"
3) "alice"
4) "150"
5) "bob"
6) "180"
```

`alice` 和 `carol` 分数相同，按字典序排列，因此 `carol` 在 `alice` 前面。索引从 0 开始，`-1` 表示最后一个。

`ZREVRANGE key start stop [WITHSCORES]` 按分数降序返回，自 Redis 6.2 起已不推荐使用。新代码改为：

```text
ZRANGE leaderboard 0 -1 REV WITHSCORES
```

排行榜取前 10 名：

```text
127.0.0.1:6379> ZRANGE leaderboard 0 9 REV WITHSCORES
```

`ZRANK key member [WITHSCORE]` 返回升序排名，`ZREVRANK` 返回降序排名。成员不存在时返回 `(nil)`。排名从 0 开始，展示给用户时需要加 1。

`ZSCORE key member` 读取一个分数，`ZMSCORE key member [member ...]` 一次读取多个分数，`ZCARD` 返回成员数量，`ZCOUNT key min max` 统计分数范围内的成员数，`ZLEXCOUNT` 统计字典序范围内的成员数。

## 按分数和字典序查范围

`ZRANGE` 统一了范围和方向的参数：

```text
ZRANGE key min max
  [BYSCORE | BYLEX]
  [REV]
  [LIMIT offset count]
  [WITHSCORES]
```

按分数查询，分数区间是闭区间：

```text
127.0.0.1:6379> ZRANGE leaderboard 100 160 BYSCORE WITHSCORES
1) "carol"
2) "150"
3) "alice"
4) "150"
```

分数前加 `(` 表示排除边界：

```text
127.0.0.1:6379> ZRANGE leaderboard "(150" 200 BYSCORE WITHSCORES
1) "bob"
2) "180"
```

`-inf` 和 `+inf` 分别表示负无穷和正无穷。按分数降序查询时，`REV` 会让最小值参数和最大值参数的顺序也反转：第一个参数是上限，第二个参数是下限。

`LIMIT offset count` 只适用于 `BYSCORE` 和 `BYLEX`，不能用于按索引的普通 `ZRANGE`。

按字典序查询：

```text
ZRANGE key min max BYLEX [REV] [LIMIT offset count]
```

`[` 表示包含边界，`(` 表示排除边界，`-` 和 `+` 表示负无穷和正无穷。`BYLEX` 要求成员的比较顺序有明确定义；当成员分数相同时，Redis 使用字节字典序，因此常见的索引模式把所有成员设为相同分数 0。

`ZRANGEBYSCORE` 和 `ZRANGEBYLEX` 仍可使用，但新代码优先统一语法。`ZRANGESTORE destination source min max [BYSCORE|BYLEX] [REV] [LIMIT]` 把范围结果保存到新键。

## 删除、裁剪与弹出

`ZREM key member [member ...]` 删除指定成员。`ZREMRANGEBYRANK`、`ZREMRANGEBYSCORE` 和 `ZREMRANGEBYLEX` 按排名、分数或字典序范围删除，返回删除数量。

`ZPOPMIN key [count]` 和 `ZPOPMAX key [count]` 弹出最低或最高分的成员。`BZPOPMIN`、`BZPOPMAX` 在没有元素时阻塞。Redis 7.0 起还提供 `ZMPOP` 和 `BZMPOP`，可以从多个有序集合中弹出：

```text
127.0.0.1:6379> ZMPOP 2 queue:high queue:low MIN COUNT 2
```

`ZRANDMEMBER key [count [WITHSCORES]]` 随机读取成员。正数返回不重复成员，负数允许重复，`WITHSCORES` 同时返回分数。

## 集合运算

`ZINTER`、`ZUNION` 和 `ZDIFF` 计算多个有序集合的交集、并集和差集：

```text
127.0.0.1:6379> ZADD group:a 10 alice 20 bob
(integer) 2
127.0.0.1:6379> ZADD group:b 5 bob 30 carol
(integer) 2
127.0.0.1:6379> ZUNION 2 group:a group:b WEIGHTS 1 2 AGGREGATE SUM WITHSCORES
1) "alice"
2) "10"
3) "bob"
4) "30"
5) "carol"
6) "60"
```

`WEIGHTS` 按输入集合顺序给每个分数乘权重，`AGGREGATE` 决定相同成员的分如何合并：

| 聚合 | 结果 |
| --- | --- |
| `SUM` | 相加，默认值 |
| `MIN` | 取最小 |
| `MAX` | 取最大 |
| `COUNT` | 统计参与合并的集合数量 |

`ZINTERCARD numkeys key [key ...] [LIMIT limit]` 只返回交集大小，`ZINTERSTORE`、`ZUNIONSTORE`、`ZDIFFSTORE` 把结果保存到目标键。目标键会被覆盖，结果为空时删除目标键。

这些运算要求输入键位于同一哈希槽（在 Cluster 中），并且输入可以是集合或有序集合，但带有成员过期的集合不能参与 `ZUNION` 等运算。

## Redis 8.12 的原子移动

Redis 8.12 新增三个移动命令，在保留分数的同时把成员从一个有序集合移到另一个：

```text
ZMOVE source destination <MIN|MAX|BYSCORE score-min score-max>
  [COUNT count]

ZMOVEMEMBER source destination [NX|XX]
  MEMBERS num-members member [member ...]

BZMOVE source destination <MIN|MAX> timeout [COUNT count]
```

- `ZMOVE MIN` 或 `MAX` 按最低或最高分移动成员，默认移动一个。
- `ZMOVE BYSCORE` 移动分数范围内的成员，不限制数量时移动全部匹配项。
- `ZMOVEMEMBER` 通过 `MEMBERS num-members member [member ...]` 按成员名移动，按请求顺序返回结果并跳过重复名称；`NX` 只移动目标中不存在的成员，`XX` 只移动目标中已存在的成员。
- `BZMOVE` 的 `timeout` 是非负双精度秒数，可以带小数，`0` 表示无限等待；`COUNT` 必须是正整数，默认移动一个。源集合为空时阻塞等待。

三个命令都返回嵌套的成员与分数数组，即使只移动一个成员也保持嵌套结构。源集合不存在、没有成员符合条件，或源与目标是同一个键时，返回 `(nil)`。目标中已有同名成员时，源分数会覆盖目标分数，除非用 `ZMOVEMEMBER NX` 跳过。

移动不是消费确认机制。它不提供确认、重试或删除目标成员的自动流程，应用需要为每批任务创建独立目标键，在业务成功后删除目标键。Cluster 中源和目标键必须共享同一个哈希槽。

## 内部编码

较小的有序集合使用 listpack，达到 `zset-max-listpack-entries` 或成员长度超过 `zset-max-listpack-value` 后转换为跳表和哈希表组合。

```text
127.0.0.1:6379> OBJECT ENCODING leaderboard
listpack
```

跳表支持按分数和排名范围的高效查询，哈希表保存成员到分数的映射。编码变化对命令语义无影响。

## 完整有序集合命令索引

Redis 8.12 的有序集合命令共 38 条：

| 命令 | 用途 |
| --- | --- |
| `ZADD` | 添加或更新成员分数 |
| `ZCARD` | 返回成员数量 |
| `ZCOUNT` | 统计分数范围 |
| `ZLEXCOUNT` | 统计字典序范围 |
| `ZINCRBY` | 增加成员分数 |
| `ZMSCORE`、`ZSCORE` | 读取一个或多个成员分数 |
| `ZRANK`、`ZREVRANK` | 升序或降序排名 |
| `ZRANGE` | 按索引、分数或字典序查询，支持 `REV` |
| `ZRANGEBYSCORE`、`ZREVRANGEBYSCORE` | 旧分数范围命令 |
| `ZRANGEBYLEX`、`ZREVRANGEBYLEX` | 旧字典序范围命令 |
| `ZREVRANGE` | 旧降序索引命令，使用 `ZRANGE ... REV` |
| `ZRANGESTORE` | 保存范围结果 |
| `ZRANDMEMBER` | 随机读取成员 |
| `ZREM` | 删除成员 |
| `ZREMRANGEBYRANK`、`ZREMRANGEBYSCORE`、`ZREMRANGEBYLEX` | 按范围删除 |
| `ZPOPMIN`、`ZPOPMAX` | 弹出最低或最高分成员 |
| `BZPOPMIN`、`BZPOPMAX` | 阻塞弹出 |
| `ZMPOP`、`BZMPOP` | 从多个有序集合弹出 |
| `ZINTER`、`ZINTERCARD`、`ZINTERSTORE` | 交集、计数和保存 |
| `ZUNION`、`ZUNIONSTORE` | 并集和保存 |
| `ZDIFF`、`ZDIFFSTORE` | 差集和保存 |
| `ZMOVE`、`ZMOVEMEMBER`、`BZMOVE` | 8.12+，移动成员 |
| `ZSCAN` | 游标分批遍历 |

## 使用场景与边界

排行榜用 `ZINCRBY` 更新分数、用 `ZRANGE ... REV` 读取前 N 名。延迟队列把到期时间戳当分数，用 `ZRANGEBYSCORE` 取出到期任务，再用 `ZREM` 确认删除。多个工作进程同时领取任务时，需要把“取出”和“删除”做成原子操作，例如使用 Lua 脚本或 `ZPOPMIN`。

文档说也常用于“最新消息”，但如果需要精确历史或消费组，应使用 Stream。成员数量极大且一次返回很多成员时，`ZRANGE` 的时间和网络成本会随返回数量增长，应按页读取。

## 常见错误

把分数当成整数并写入超出双精度精确范围的大整数，排序可能因浮点舍入而不符合预期。需要精确 ID 排序时，使用数据库或字典序索引。

`BYLEX` 只对分数相同或比较规则一致的数据有意义。成员分数不同时，字典序查询结果会受分数排序干扰。

`ZADD` 更新已有成员返回 0，容易被误判为未修改。检查更新是否成功应比较分数或使用 `ZADD ... CH`。
