# 排序、去重、分页：深分页为什么越来越慢

后台的订单列表，第一页打开很快，翻到后面越来越慢。同一句 SQL，只改 `OFFSET`：

```text
LIMIT 10 OFFSET 0        0.01 ms
LIMIT 10 OFFSET 500000   3.53 ms
LIMIT 10 OFFSET 990000   6.99 ms
keyset (id > 990000)     0.01 ms
```

【实测】100 万行 SQLite，本机页缓存命中，取 7 次最小值。

返回的都是 10 行，最后一种却快了近 700 倍。区别不在 `LIMIT`，在数据库为了找到这 10 行，前面做了多少无用功。

这一章讲四件事：怎么排序、怎么去重、怎么分页，以及 `NULL` 在这三件事里怎么捣乱。它们经常一起出现，也经常一起出错。

## ORDER BY：排序是最后一步，也是最贵的一步

`ORDER BY` 在 `SELECT` 之后执行，可以用列名、别名，甚至用序号：

```sql
SELECT id, name, created_at
FROM customers
ORDER BY created_at DESC, id DESC
LIMIT 10;
```

【实测】演示库返回最近注册的 10 个客户。

`ORDER BY` 也能用 `SELECT` 里起的别名，还能用序号，比如 `ORDER BY 3 DESC` 表示按第 3 个选出来的列排。序号写法短，但加一列、调一次顺序就可能指错，生产 SQL 里不建议用，老老实实写列名。

不写 `ASC` 或 `DESC`，默认升序。多列排序时，每个列后面可以单独跟方向：`ORDER BY city ASC, created_at DESC` 表示先按城市升序，同城市内再按时间降序。`DESC` 只作用于紧挨着它的那一列，不会影响前面的列。

排序贵不贵，看有没有索引。索引本身就是按某个顺序排好的，`ORDER BY` 的列和索引顺序一致时，数据库直接顺着索引读，不需要额外排序：

```text
ORDER BY created_at   0.00 ms   SCAN ... USING COVERING INDEX idx_created
ORDER BY code        29.52 ms   SCAN ... | USE TEMP B-TREE FOR ORDER BY
```

【实测】同样 100 万行，`created_at` 有索引，`code` 没有。`0.00 ms` 表示耗时低于计时器精度，仍在花时间。

执行计划里出现 `USE TEMP B-TREE FOR ORDER BY`，就说明数据库把结果先塞进临时结构排序，再取前 10 条。数据量大、内存放不下时，还会落到磁盘。看到这行，要么给排序列建索引，要么确认数据量真的小。

## 多列排序与“顺序不稳定”

排序有一个容易被忽略的前提：**排序键必须能唯一确定顺序**。

按 `status` 排序，15 条 `paid` 之间的先后是不确定的。数据库没有义务保持它们原来的顺序，两次查询可能给出不同的排列。分页时这会直接出事：第 1 页看到订单 A，第 2 页又看到订单 A，或者干脆漏掉一条。

修法是加一个唯一的兜底列：

```sql
ORDER BY status ASC, created_at DESC, id DESC
```

`id` 唯一，前两列都相同时，靠它把顺序钉死。分页场景必须这么做。

## NULL 排在哪：三个数据库三个答案

`NULL` 不是值，没有大小，但排序时总得给它一个位置。三个数据库的默认选择不一样：

| 数据库 | `ASC` 时 NULL 在哪 | `DESC` 时 NULL 在哪 | 控制语法 |
| --- | --- | --- | --- |
| SQLite | 最前 | 最后 | 支持 `NULLS FIRST/LAST` |
| MySQL | 最前 | 最后 | 不支持，用 `IS NULL` 变通 |
| PostgreSQL | 最后 | 最前 | 支持 `NULLS FIRST/LAST` |

SQLite 把 `NULL` 当成比任何值都小，所以升序排在最前、降序排在最后。PostgreSQL 反过来，把 `NULL` 当成比任何值都大。

```sql
CREATE TABLE demo_sort (id INTEGER PRIMARY KEY, score INTEGER);
INSERT INTO demo_sort (score) VALUES (10), (NULL), (5), (NULL);

SELECT id, score FROM demo_sort ORDER BY score ASC;
-- 2 | NULL
-- 4 | NULL
-- 3 | 5
-- 1 | 10
```

【实测】SQLite 的升序把两条 `NULL` 放在最前面。

如果业务要求“没分数的排最后”，SQLite 和 PostgreSQL 可以直接写 `ORDER BY score ASC NULLS LAST`。MySQL 没有这个语法，用 `ORDER BY score IS NULL, score`：`score IS NULL` 为真时是 1，排在后面，为假时是 0，排在前面。

【实测】`ORDER BY score IS NULL, score` 在 SQLite 上和 `NULLS LAST` 结果一致。这个写法三个库都能跑，跨库时更省心。

## DISTINCT：去重的是整行

`DISTINCT` 放在 `SELECT` 后面，对**选出来的整行**去重，不是对某一列去重：

```sql
SELECT DISTINCT city FROM customers;          -- 6 行，6 个城市
SELECT DISTINCT city, level FROM customers;   -- 城市 + 等级的每一种组合
```

【实测】演示库 12 个客户分布在 6 个城市。

第二条容易误会：它返回的是“城市和等级都相同”的去重组合，并不等于 6 个城市。想只按城市去重，就别把 `level` 选进来。

`DISTINCT` 对 `NULL` 的处理和 `=` 相反：去重时把所有 `NULL` 当成同一个值，只保留一条；`=` 比较时 `NULL = NULL` 却是未知。

```sql
SELECT COUNT(*) AS rows, COUNT(DISTINCT score) AS distinct_scores
FROM demo_sort;
-- rows = 4, distinct_scores = 2
```

【实测】4 行里有 2 条 `NULL`、1 条 10、1 条 5。`COUNT(DISTINCT score)` 是 2，不是 3，因为聚合函数会把 `NULL` 整个跳过。**去重时 NULL 算一类，计数时 NULL 不算一个值**，这两句话不矛盾，但经常被混着记。

`DISTINCT` 和 `GROUP BY` 在很多场景下结果一样，优化器也经常把它们归约成同一种执行方式：扫一遍、用临时结构记录见过哪些值。区别在语义，`DISTINCT` 只表达“去重”，`GROUP BY` 表达“分组”，分组之后还能接聚合函数。本机 100 万行测下来，`SELECT DISTINCT city` 17.59 ms，`SELECT city ... GROUP BY city` 20.54 ms，同一量级。选哪个看语义：只是去重就用 `DISTINCT`，要配合聚合就用 `GROUP BY`，别为了几毫秒纠结。

## COUNT(*) 与 COUNT(列)：NULL 的分叉

这是最容易写错的一对：

| 写法 | 数什么 | 遇到 NULL |
| --- | --- | --- |
| `COUNT(*)` | 行数 | 照数 |
| `COUNT(col)` | 这一列有值的行数 | 跳过 |
| `COUNT(DISTINCT col)` | 这一列不重复的值个数 | 跳过 |

```sql
SELECT COUNT(*) AS all_rows,
       COUNT(score) AS scored,
       AVG(score) AS avg_score
FROM demo_sort;
-- all_rows = 4, scored = 2, avg_score = 7.5
```

【实测】`AVG` 也只对 2 条有值的行求平均，`(10 + 5) / 2 = 7.5`，不是 `15 / 4`。“平均分看起来偏高”的 bug，十有八九是分母里混进了 `NULL`。

顺带说一句 `COUNT(1)`：它和 `COUNT(*)` 在主流数据库里执行计划一样，没有谁更快。`COUNT(*)` 语义最清楚，写它就够了，不用为了“优化”改成 `COUNT(1)`。

还有一个空集的坑：`SUM` 对空集返回 `NULL`，不是 `0`。

```sql
SELECT SUM(score) AS total FROM demo_sort WHERE score > 100;
-- total = NULL
```

【实测】前端拿到 `null` 直接渲染，页面上就会出现一个空白，而不是 `0`。需要 0 就写 `COALESCE(SUM(score), 0)`。

## LIMIT 与 OFFSET：翻到后面为什么慢

![OFFSET 要先读过并丢弃前面的行，keyset 直接在索引上定位起点](assets/06-1-offset-vs-keyset.svg)

> **图 06-1** `OFFSET` 与 keyset 的成本差，在“前面跳过了多少行”。

分页的写法各库略有差别：

```sql
-- SQLite / PostgreSQL
SELECT * FROM orders ORDER BY id LIMIT 10 OFFSET 20;

-- MySQL 两种都行
SELECT * FROM orders ORDER BY id LIMIT 20, 10;
SELECT * FROM orders ORDER BY id LIMIT 10 OFFSET 20;
```

`LIMIT 20, 10` 里的 20 是偏移量，10 是条数，顺序和 `LIMIT 10 OFFSET 20` 相反，看漏一个数字就分错页。

`OFFSET` 慢的原因很直白：数据库要先按顺序走过前 99 万行，一行行丢掉，再返回第 99 万零 1 到 99 万零 10 行。它不会“跳到”第 99 万行，因为偏移量本身不包含任何定位信息。

本机 100 万行的实测，成本基本随偏移量线性增长：

| OFFSET | 耗时 |
| --- | --- |
| 0 | 0.01 ms |
| 100000 | 0.76 ms |
| 300000 | 2.19 ms |
| 500000 | 3.53 ms |
| 900000 | 6.40 ms |
| 990000 | 6.99 ms |

【实测】SQLite 本机、数据在页缓存里，所以绝对值不大。换成磁盘冷读或跨网络的 MySQL，这个差距会被放大到秒级。

如果暂时不能改成 keyset，还有一个折中办法，叫延迟关联：先用覆盖索引只查出这一页的主键，再拿主键回表取整行。`SELECT * FROM orders ORDER BY id LIMIT 10 OFFSET 990000` 里，`*` 让每一行都要回表读一次；改成先 `SELECT id ... LIMIT 10 OFFSET 990000`，再 `WHERE id IN (...)` 取详情，前 99 万行只需要读索引，不用读整行。它没有消除扫描，但把“扫描成本”从读整行降到了读索引，宽表上差别很明显。

这个办法也有边界：主键必须有序，`ORDER BY` 的列必须能被索引覆盖，否则子查询自己就要排序，省不下来。

还有一个更常见的错误：`LIMIT` 不配 `ORDER BY`。`SELECT * FROM orders LIMIT 10` 返回哪 10 行，数据库不承诺。今天返回最新的 10 条，明天可能返回最旧的 10 条，取决于执行计划和存储顺序。**只要用了 `LIMIT`，就必须有 `ORDER BY`。**

## Keyset 分页：拿上一页的最后一条当下一次起点

既然 `OFFSET` 的问题是“数一遍再丢掉”，那就别数。下一页的起点可以直接写成条件：

```sql
SELECT id, created_at, status
FROM orders
WHERE (created_at, id) < ('2026-05-01', 100)
ORDER BY created_at DESC, id DESC
LIMIT 5;
```

```text
id | created_at | status
---+------------+---------
13 | 2026-04-24 | cancelled
12 | 2026-04-19 | shipped
11 | 2026-04-11 | paid
10 | 2026-04-06 | shipped
9  | 2026-03-30 | paid
```

【实测】演示库上的结果。把上一页最后一行的 `(created_at, id)` 传回来，就是下一页的起点。

这叫 keyset 分页，也叫游标分页。它把“跳过 N 行”换成了“从某个位置往后取”，数据库可以在 `(created_at, id)` 的索引上直接定位，不用数前面的行。本机 100 万行，`OFFSET 400000` 要 1.57 ms，keyset 是 0.00 ms。

可以把它想成从一叠牌里发下一页：`OFFSET` 是一张张数到第 99 万张再发，keyset 是看一眼牌角编号，直接抽。类比的边界是，牌必须有一列唯一且稳定的编号；如果排序键会变（比如 `updated_at` 在翻页过程中被改），起点就会漂移，可能重复也可能漏。

keyset 的代价也要说清楚：

- 不能直接跳到第 N 页。用户要“跳到最后一页”，得另算。
- 排序键必须是唯一的，或者像上面这样补一个 `id` 兜底。
- 索引要建对。`(created_at, id)` 的复合索引，才能让条件加排序一起走索引。

后台管理系统那种“页码 + 跳页”的界面，该用 `OFFSET` 还是得用，但要把每页条数限制住，别让用户翻到第 10 万页。总数也别每次都跑 `COUNT(*)`，可以单独缓存或近似估算。面向用户的无限滚动、消息流、订单流水，keyset 更合适。这是产品交互和技术成本的取舍，没有统一的对错。

## 验收题

1. `ORDER BY status` 分页时，为什么可能重复或漏数据？怎么修？
2. `COUNT(*)`、`COUNT(score)`、`COUNT(DISTINCT score)` 在 4 行、其中 2 行 `score` 为 `NULL` 时分别是多少？
3. `LIMIT 10 OFFSET 990000` 为什么慢？keyset 分页为什么快？

<details>
<summary>参考答案</summary>

1. `status` 有大量重复值，相同值的行之间顺序不固定，两次查询的排列可能不同，分页边界就会重复或跳过。加唯一兜底列，如 `ORDER BY status, id`。
2. 分别是 4、2、2。`COUNT(*)` 数行；`COUNT(score)` 跳过 `NULL`；`COUNT(DISTINCT score)` 先跳过 `NULL` 再去重。
3. `OFFSET` 要先按顺序走过并丢弃前 99 万行，成本随偏移量线性增长。keyset 用“上一页最后一条”作条件，在索引上直接定位起点，跳过了数行的过程。

</details>

跑一遍本章的验收题：

```bash
cd apps/sql_lab
pnpm check 06
```
