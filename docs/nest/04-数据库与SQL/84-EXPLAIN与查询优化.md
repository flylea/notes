# 第 84 章 EXPLAIN、扫描方式、排序连接与分页优化

查询慢的时候，最危险的直觉是“加个索引就好了”。
索引可能没有被使用，可能用错了列顺序，也可能把写入变慢；真正该问的是数据库实际执行计划是什么、扫了多少行、在等什么。
`EXPLAIN` 把优化器选择的计划展示出来，`ANALYZE` 再给出执行后的统计。

本章先学会读一个最小计划，再认识扫描、连接、排序和深分页的边界。
图片只表达阅读顺序，真实计划必须结合你的数据量和 PostgreSQL 版本观察。

![从 SQL 到 EXPLAIN ANALYZE 计划节点的阅读路径](../assets/31-explain.png)

*图 1：先用 EXPLAIN 看计划形状，再用 ANALYZE、BUFFERS 对照实际行数和扫描成本；优化针对最耗时或放大最严重的节点。*

## EXPLAIN 和 EXPLAIN ANALYZE 的区别

`EXPLAIN` 只估计计划成本，不真正执行查询：

```sql
EXPLAIN
SELECT id, name, capacity
FROM rooms
WHERE status = 'AVAILABLE'
ORDER BY name
LIMIT 10;
```

它会显示 `Seq Scan`、`Index Scan`、`Sort`、`Limit` 等节点，以及预估的 `cost`、`rows`、`width`。
`EXPLAIN ANALYZE` 会真正执行查询并返回实际耗时和行数：

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, name, capacity
FROM rooms
WHERE status = 'AVAILABLE'
ORDER BY name
LIMIT 10;
```

`ANALYZE` 会执行查询。
对 `UPDATE`、`DELETE` 或会产生副作用的语句，先用事务包住并回滚：

```sql
BEGIN;
EXPLAIN (ANALYZE, BUFFERS)
DELETE FROM bookings WHERE status = 'REJECTED' AND created_at < now() - interval '90 days';
ROLLBACK;
```

这条语句并不会真正删除数据，但计划里的锁、触发器和耗时仍可能发生，必须在可回滚的练习环境中执行。

## 读计划先看估算行数和实际行数

计划中的 `rows=` 是优化器估计每个节点返回的行数；`EXPLAIN ANALYZE` 里的 `actual rows=` 是真实值，`loops=` 表示节点被循环执行次数。
估算严重偏离实际，可能来自统计信息不足、数据分布倾斜或条件相关性。

如果估算 10 行实际返回 100,000 行，优化器可能选了 Nested Loop 或 Index Scan，结果循环次数被放大。
更新统计信息：

```sql
ANALYZE rooms;
ANALYZE bookings;
```

`ANALYZE` 不是解决办法本身，但能让优化器重新了解列的选择性和相关性。
不要因为“想让索引生效”随意关闭 `seqscan` 或 `enable_seqscan`，那往往只是把成本估计错误藏起来。

`BUFFERS` 中的 `shared hit` 表示命中共享缓冲区，`shared read` 表示从磁盘读取，`temp read/write` 表示溢出到临时文件。
命中缓存不一定说明 SQL 没问题，磁盘读多也不一定说明必须加索引；结合查询频率、扫描行数和执行计划判断。

## 扫描方式：全表、索引和位图

常见的表扫描节点有：

- `Seq Scan`：顺序扫描表，适合返回表中大量行或表很小；
- `Index Scan`：沿索引找到行，再回表取其他列，适合高选择性的等值或范围查询；
- `Index Only Scan`：所需列都在索引里，尽量不回表；
- `Bitmap Heap Scan`：先根据索引构建位图，再批量访问堆表，常用于多个条件或返回中等比例行；
- `Tid Scan`、`Subquery Scan` 等特殊节点先知道名字即可。

“有索引就一定会用”是错误的。
查询返回表中 60% 的行时，顺序扫描大块连续页面往往比大量随机回表更便宜。
索引最适合选择性高、排序或连接键稳定的条件。
检查查询谓词是否能使用索引时，要注意对列做函数、隐式类型转换或 `LIKE '%前缀'` 都可能破坏普通 B-tree 的可用性。

## 连接与排序：算法不是越高级越好

连接节点常见：

- `Nested Loop`：外层每行去内层查一次，适合外层很小且内层有合适索引；`loops` 很大时要警惕放大；
- `Hash Join`：先为一边建哈希表再探测另一边的等值连接，适合大表等值连接，但哈希表占用内存；
- `Merge Join`：两边按连接键有序归并，适合已有排序或大范围连接。

排序节点 `Sort` 可能使用内存，也可能溢出到临时文件；`Limit` 在排序后取前 N 行。
优化 `ORDER BY ... LIMIT` 的关键是让索引顺序匹配查询顺序，并避免在排序前扩大行集。
`EXPLAIN ANALYZE` 只显示已返回的行数，不代表计划没有处理更多输入；看各个子节点的实际行数和循环次数。

索引列顺序要符合条件。
复合索引 `(room_id, start_time, end_time)` 可以帮助“某会议室 + 时间范围”的查询；如果只按 `start_time` 查询，最左列未提供，通常不能直接使用该索引。
覆盖索引可以用 `INCLUDE` 把需要的列带进来，代价是索引更大、写入维护更多，称为写放大。
唯一索引同时承担约束检查，部分索引只覆盖满足条件的行，适合稀疏数据。

## 分页优化：OFFSET 与 keyset

传统分页：

```sql
SELECT id, created_at
FROM bookings
ORDER BY created_at DESC, id DESC
LIMIT 20 OFFSET 10000;
```

要返回第 10001 条附近的数据，数据库仍要按顺序产生并丢弃前面 10,000 行。
数据增长后，OFFSET 成本和页码一起增长。
基于游标的 keyset 分页把上一页最后一条的排序键传回来：

```sql
SELECT id, created_at
FROM bookings
WHERE (created_at, id) < ($1, $2)
ORDER BY created_at DESC, id DESC
LIMIT 20;
```

其中 `$1`、`$2` 来自上一页最后一行。
它需要稳定的唯一排序键组合，索引也要按相同顺序建立。
响应里应返回下一页游标（通常编码排序键），客户端不能自己伪造任意游标。
第一次请求没有游标时不带 `WHERE` 那一段。

游标分页的边界是：用户可能希望在任意页码跳转，而 keyset 只适合“上一页/下一页/加载更多”；数据修改时游标结果也可能变化。
需要精确总页数的报表可以单独统计，不要把 `OFFSET` 当成唯一方案。

## 用实验闭环优化一条查询

优化前先保存输入数据量、实际耗时和计划摘要；改一项后重新测量：

1. 明确业务结果和过滤条件，避免为了快而改变语义；
2. 检查 `EXPLAIN (ANALYZE, BUFFERS)` 中最大的节点、实际行数与估值的差距；
3. 检查索引是否匹配过滤、连接和排序，必要时 `ANALYZE` 更新统计；
4. 观察索引带来的写入成本与磁盘占用，不要给每个列都建索引；
5. 在应用层记录慢查询阈值，但不要把 SQL 参数和密钥原样打进日志。

## 统计信息、缓存和真实瓶颈

优化器根据统计信息估算每个节点返回多少行，再比较扫描、连接和排序的代价。
统计信息不会自动实时更新到每一行，表刚批量导入后可能需要 `ANALYZE table`，让它知道列的选择性和数据分布。
`EXPLAIN ANALYZE` 会真正执行语句并给出实际时间，不适合直接对生产写操作运行；可以使用 `EXPLAIN (ANALYZE, BUFFERS, VERBOSE)` 在测试库或只读副本观察，`BUFFERS` 中的 shared hit/read 能区分数据是否在内存、是否产生大量磁盘读。

执行计划不是越短越好，嵌套循环在小结果集上可能非常快，哈希连接扫描大表但内存足够时也很稳定。
看计划时先找估算行数与实际行数偏差巨大的节点，再找最耗时的节点：全表扫描、重复扫描、排序溢出到磁盘、索引条件过滤丢掉了大量行。
增加索引前用 `EXPLAIN` 验证查询是否真的用得上，以及索引是否被表达式类型、函数包裹或隐式转换阻止；同一个查询在生产数据量下可能换计划，保留数据规模、统计信息和采样方法才能复现实验。

## 用 pg_stat_statements 找真正慢的 SQL

单条 SQL 优化完，还要知道系统整体把时间花在哪里。
启用 `pg_stat_statements` 后按总耗时、平均耗时、调用次数、共享块读取排序，优先处理高频且慢的查询和隐藏的 N+1。
ORM 生成的查询往往有固定模板但参数不同，统计时按规范化 SQL 聚合；同时检查连接池等待队列、锁等待和事务持有时间，不要把数据库 CPU 高都归因于 SQL 文本。
应用层设置 statement timeout、连接获取超时和请求截止时间，避免一个慢查询长期占用连接；修复后用相同数据和负载复测，并把索引、查询、统计信息变更记录在发布说明中。

## 一个执行计划应该怎样读

拿到 `EXPLAIN (ANALYZE, BUFFERS)` 的结果，从最内层或最底层节点往外读，再对照缩进看父子关系。
节点上的 `cost=0.00..12.34 rows=100 width=32` 是优化器估算的启动代价、总代价、输出行数和平均行宽，`actual time=0.012..0.345 rows=98 loops=1` 才是真实执行的时间和行数。
`loops` 大于 1 表示这个节点被重复执行，总耗时要把单次时间乘以循环次数，不能只看 `actual time` 的前一个数字。
估算 100 行实际 10 万行通常意味着统计信息缺失、过滤条件相关性高或表达式让选择率无法估计，下一步应检查 `ANALYZE`、表达式索引或重写查询。

扫描节点先看 `Seq Scan`、`Index Scan`、`Index Only Scan` 和 `Bitmap Heap Scan`。
小表全表扫描比索引更快是正常现象；索引扫描返回大量行、回表随机读多时，优化器也可能选择位图扫描或全表扫描。
`Rows Removed by Filter` 高表示索引返回了很多不满足条件的行，可能需要在更合适的列或组合列上建索引；`Heap Fetches` 高表示索引没有覆盖所需列，仍要回表。
`Buffers: shared hit=... read=...` 中 hit 是内存命中，read 是实际磁盘或操作系统缓存读取，大量 read 不一定是磁盘慢，也可能是首次访问；复测时要控制缓存和并发。

连接节点看嵌套循环、哈希和归并，排序节点看是否 `Sort Method: external merge Disk` 溢出到磁盘、`Rows` 是否远大于预期，聚合节点看哈希聚合还是排序聚合。
过滤条件位置也很关键：条件放在连接前的 `Filter` 可能先扫描大量行再丢弃，写成连接条件或子查询可能更早减少数据量，但优化器会自己重排谓词，最终以实际计划为准。
不要只因为计划里出现 `Seq Scan` 就盲目加索引，也不要因为加了索引但计划没变就不断加更多索引；先确认查询形状、返回比例和统计信息。

## 把一次优化做成可复现实验

先在测试库准备接近生产规模和分布的数据，记录查询文本、参数、执行计划、`EXPLAIN (ANALYZE, BUFFERS)` 和结果行数，保存修改前的指标。
一次只改一个变量：加索引、改 SQL、更新统计信息或调整连接池，改完用同一组参数重复多次，观察中位数和尾部延迟，而不是只跑一次最快的结果。
清理缓存可以验证冷启动，但不能把每次生产查询都当作冷缓存；应根据真实命中率评估。

优化后检查写路径是否变慢、索引是否占用大量磁盘、是否影响其他查询。
新增索引上线前评估并发创建 `CREATE INDEX CONCURRENTLY` 的锁和失败回滚，生产大表建索引可能耗时数小时并产生大量 IO；表达式索引要求查询写法完全匹配，先检查 ORM 实际生成的 SQL。
如果性能问题来自 N+1，优化单条 SQL 不会有太大作用，应从查询次数和接口聚合入手；如果来自锁等待，EXPLAIN 本身正常，需要看 `pg_locks` 和事务边界。
最终把结论写成可追踪的记录：问题、证据、改动、验证和回滚方法，避免下一个人重复猜测。

## 先只读执行计划

`EXPLAIN` 估算但不真正执行：

```sql
EXPLAIN
SELECT id, name
FROM booking.rooms
WHERE status = 'AVAILABLE'
ORDER BY capacity DESC;
```

计划树从最内层节点向根节点读取。

缩进表示子节点提供输入。

例如计划中可能出现：

```text
Sort
  Sort Key: capacity DESC
  ->  Seq Scan on rooms
        Filter: (status = 'AVAILABLE')
```

先看最内层 `Seq Scan`。

它扫描整张 `rooms`。

`Filter` 表示扫描后再按条件筛除。

外层 `Sort` 对结果排序。

这表示房间表较小或没有合适索引。

增加 `(status, capacity DESC)` 索引后重新查看。

不要只看到 `Seq Scan` 就判定性能差。

## 真正执行并观察行数

```sql
EXPLAIN (ANALYZE, BUFFERS, VERBOSE)
SELECT id, name
FROM booking.rooms
WHERE status = 'AVAILABLE'
ORDER BY capacity DESC;
```

`ANALYZE` 真正执行查询。

`BUFFERS` 显示共享块读取、命中与写入。

`VERBOSE` 输出更多列信息。

对写语句使用前要包在事务里：

```sql
BEGIN;
EXPLAIN (ANALYZE, BUFFERS)
DELETE FROM booking.bookings WHERE id = $1;
ROLLBACK;
```

这样能看执行过程又撤销修改。

`ANALYZE` 会执行函数和触发器。

不要把 DML 的 EXPLAIN ANALYZE 直接用于生产数据。

## 估算行数和实际行数

计划中的：

```text
(cost=0.00..12.50 rows=4 width=64)
(actual time=0.010..0.020 rows=100 loops=1)
```

`rows=` 是估算，括号里的 `actual ... rows=` 是实际。

差几个数量级通常表示统计信息不准确。

先运行：

```sql
ANALYZE booking.rooms;
```

然后重跑计划。

估算错误也可能来自字段之间相关性。

例如 `status` 和 `maintenance_reason` 强相关。

数据库默认独立估算会得出不现实的行数。

多次执行取热缓存后的计划，同时也要观察冷启动差异。

## 扫描节点

常见节点：

| 节点 | 含义 |
| --- | --- |
| `Seq Scan` | 顺序扫描表页 |
| `Index Scan` | 通过索引逐项访问表行 |
| `Index Only Scan` | 索引包含查询所需列 |
| `Bitmap Heap Scan` | 先用位图收集页，再访问表 |
| `Bitmap Index Scan` | 为位图生成索引匹配 |

对于大范围过滤，位图扫描可能优于大量随机行访问。

`Seq Scan` 在过滤掉大部分行时反而比索引随机读更便宜。

`Index Only Scan` 仍可能因可见性映射过期读取表。

执行 `VACUUM` 后可见性检查更可能跳过表页。

## 连接节点

| 节点 | 适合情况 |
| --- | --- |
| `Nested Loop` | 外表小且内表有索引 |
| `Hash Join` | 等值连接、中等或大表 |
| `Merge Join` | 两边已排序或适合排序 |

嵌套循环不一定差。

外层只有 3 行时，每次索引访问一次很快。

外层 10 万行时，同样的嵌套循环可能是灾难。

看 `loops=` 与 `actual time`。

节点总耗时约等于：

```text
actual time per loop * loops
```

不能只看单次值。

哈希连接可能读取较多内存。

出现 `Batches > 1` 说明工作内存不足，部分数据落盘。

## 排序节点

`Sort` 消耗内存。

出现外部排序与临时文件，说明 `work_mem` 不足。

不要立即全局增大 `work_mem`。

连接很多会话时，每个排序都可能占更多内存。

优先通过索引或缩小结果集消除不必要排序。

`Sort Method: quicksort` 常在内存完成。

`external merge Disk` 表示落盘。

排序本身不是错误。

错误是把所有明细取回应用后再排序分页。

数据库排序、索引排序和应用排序要按数据量与响应需求选择。

## 用 `EXPLAIN` 看 LIMIT

```sql
EXPLAIN ANALYZE
SELECT id, name
FROM booking.rooms
WHERE status = 'AVAILABLE'
ORDER BY capacity DESC
LIMIT 20;
```

有合适索引时，计划可能只读取前 20 项。

没有索引时，数据库仍可能扫描并排序全部再用 Limit 截断。

分页一定要和排序、索引一起看。

仅有过滤索引但没有排序匹配时，仍需排序。

复合索引 `(status, capacity DESC)` 同时服务过滤和排序。

## OFFSET 的成本

```sql
SELECT id, name
FROM booking.rooms
ORDER BY capacity DESC, id
LIMIT 20 OFFSET 20000;
```

前 20,000 行虽然不出现在响应里，数据库仍要定位并跳过。

数据增长后 OFFSET 成本上升。

游标分页：

```sql
SELECT id, name, capacity
FROM booking.rooms
WHERE (capacity, id) < ($1, $2)
ORDER BY capacity DESC, id
LIMIT 20;
```

利用排序键继续向后读。

游标分页不能随机跳到指定页码。

管理后台需要任意页码时可用 OFFSET，并限制最大页数。

公开列表更适合游标或加载更多。

## 用 `EXPLAIN` 验证索引候选

先创建：

```sql
CREATE INDEX rooms_status_capacity_idx
ON booking.rooms (status, capacity DESC, id);
```

再跑原查询计划。

确认：

1. 使用了新索引；
2. 扫描行数减少；
3. 没有额外排序；
4. 缓冲区读取没有不合理增加；
5. 写入延迟没有明显恶化。

测试后如果收益低，可以删除候选索引。

不要在多个查询之间共享同一个临时索引却不记录来源。

## 用 `pg_stat_statements`

启用扩展后：

```sql
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
```

查询最耗时语句：

```sql
SELECT
  calls,
  total_exec_time,
  mean_exec_time,
  rows,
  query
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 10;
```

字段包含总时间、平均时间和返回行数。

聚合值不代表单次最慢。

一个慢查询每天一次和普通查询每秒一次，总时间可能相同。

两类都要看。

不要粘贴含敏感字面量的 SQL 到共享报告。

## 统计信息与 `ANALYZE`

自动清理和分析进程通常会更新统计。

大批导入后，统计可能滞后。

手动执行：

```sql
ANALYZE booking.bookings;
```

统计包含行数、空值比例、不同值比例和常见值。

它帮助优化器估算选择率。

统计不是业务数据缓存。

它不改变查询结果。

## 优化实验记录

每次优化至少记录：

```text
查询目标：
数据集规模：
修改前计划：
修改前耗时和缓冲区：
索引或 SQL 改动：
修改后计划：
修改后耗时和缓冲区：
写入成本：
结论：
```

只记录“加了索引后快了”不够。

下次数据分布变化时无法复现判断。

为索引记录对应查询与 owner。

索引不是孤儿对象。

## 何时停止优化

查询延迟已满足 SLO。

写入成本没有变得不可接受。

索引数量和维护成本可控。

没有新的高收益计划。

再优化收益小于复杂度。

不要为了追求 EXPLAIN 中出现 Index Scan 而破坏正确性。

全表扫描在 100 行表上可能完全合理。

目标是业务响应稳定，不是让计划长得像教科书。

![计划先读成本估算，再用实际行数和缓冲区验证；索引只是候选路径之一](../assets/30-btree-index.png)

*图 03.40-2：执行计划由优化器选择；索引页顺序只决定候选路径，最终仍要比较扫描、连接和排序代价。*

## 优化后的回归范围

改变索引后，不只重测目标查询。

还要检查：

- 使用同一列的写入是否变慢；
- 其他列表查询的计划是否改变；
- 数据库磁盘占用增加多少；
- 备份和恢复时间是否受影响；
- 删除候选索引后能否恢复原计划。

保留优化前后的 SQL、计划和数据规模。

否则几周后无法判断索引是否仍然有价值。

## 本章小结

`EXPLAIN` 展示优化器选择的计划，`EXPLAIN ANALYZE` 给出实际执行耗时、行数和循环次数；`BUFFERS` 帮助判断缓存与磁盘访问。
扫描方式、连接算法和排序都要结合数据规模和选择率理解，不能只凭节点名字判断好坏。
深分页优先使用稳定排序键的 keyset，索引设计要兼顾查询形状和写放大，优化前后都要用计划和业务结果验证。

## 参考链接

- [PostgreSQL 17：EXPLAIN](https://www.postgresql.org/docs/17/sql-explain.html)
- [PostgreSQL 17：Using EXPLAIN](https://www.postgresql.org/docs/17/using-explain.html)
- [PostgreSQL 17：Indexes](https://www.postgresql.org/docs/17/indexes.html)
- [PostgreSQL 17：LIMIT and OFFSET](https://www.postgresql.org/docs/17/queries-limit.html)

---

← [第 83 章 索引、B-tree、复合索引与写放大](83-索引与B树.md) · [返回教程目录](../README.md) · [第 85 章 ORM 是什么、对象与关系模型的错位、连接与连接池](../05-ORM与Prisma8/85-ORM是什么.md) →
