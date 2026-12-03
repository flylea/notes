# 聚合、分组与 HAVING：报表为什么少了两个城市

运营要一张“每个城市有多少客户”的表。SQL 交上去，只有 4 个城市，客户表里明明有 6 个。

```sql
-- 交上去的版本
SELECT city, COUNT(*) AS customers
FROM customers
GROUP BY city
HAVING COUNT(*) > 1;
-- 厦门 4、福州 2、杭州 2、上海 2

-- 去掉 HAVING 之后
SELECT city, COUNT(*) AS customers
FROM customers
GROUP BY city;
-- 厦门 4、福州 2、杭州 2、上海 2、深圳 1、北京 1
```

【实测】`HAVING COUNT(*) > 1` 把只有 1 个客户的城市整组删掉了。这个条件多半是调试时加上去的，忘了删。

聚合这件事，难点不在函数怎么写，在“什么时候筛行、什么时候筛组”。`WHERE` 筛行，`HAVING` 筛组，顺序一反，结果就少一块。这一章把分组、聚合、筛选、空组和百分比一次讲清楚。

## GROUP BY 到底在做什么

`GROUP BY` 按你给的列，把行分成若干堆，每堆叫一个组。同一组里的行，在结果里只出现一次，其他列必须用聚合函数压成一个值。

![12 行客户按城市分成 6 组，每组输出一行](assets/08-1-group-by-funnel.svg)

> **图 08-1** `GROUP BY` 先把行分堆，聚合函数再给每堆算一个值。

```sql
SELECT city, COUNT(*) AS customers
FROM customers
GROUP BY city
ORDER BY customers DESC;
```

| city | customers |
| --- | --- |
| 厦门 | 4 |
| 福州 | 2 |
| 杭州 | 2 |
| 上海 | 2 |
| 深圳 | 1 |
| 北京 | 1 |

【实测】12 个客户分成 6 组，每组一行。

可以把 `GROUP BY` 想成把散落的卡片按城市分堆，聚合函数是给每堆贴一张汇总标签。类比的边界是：分堆不会改变卡片本身，但分组之后你只能看到“堆”和“标签”，看不到某一张具体的卡片，除非再用聚合或窗口函数把它取出来。

分组键可以是多列：

```sql
SELECT city, level, COUNT(*) AS n
FROM customers c
JOIN customer_profiles p ON p.customer_id = c.id
GROUP BY city, level;
```

这时“城市 + 等级”的每一种组合是一组。只按城市分组是 6 组，加上等级可能变成十几组，组数变多、每组变小，这是正常的。

理论上限是各分组键基数的乘积：6 个城市 × 3 个等级 = 18 组。实际组数取决于数据，某个城市没有 gold 客户，这一组就不存在。做容量评估时按上限算，做报表时按实际算，别把两者混了。

`GROUP BY` 不保证结果的顺序。想要按客户数从多到少，就显式写 `ORDER BY`。MySQL 8.0 已经移除了 `GROUP BY` 的隐式排序，老代码里“不写 ORDER BY 也按分组键排”的假设，升级后会直接失效。

`GROUP BY` 后面写的是表达式，不是 `SELECT` 里起的别名。MySQL 和 SQLite 允许用别名，PostgreSQL 只允许在 `ORDER BY` 里用，`GROUP BY` 里不认。想让 SQL 跨库，分组键就写原始列名或表达式。

分组键里的 `NULL` 会被归成同一组，这和连接时的行为相反。连接时 `NULL` 谁也不匹配，分组时所有 `NULL` 抱成一团：

```sql
CREATE TABLE demo_group (city TEXT, v INTEGER);
INSERT INTO demo_group VALUES (NULL, 1), (NULL, 2), ('厦门', 3);

SELECT city, SUM(v) AS s FROM demo_group GROUP BY city;
-- NULL | 3
-- 厦门 | 3
```

【实测】两条 `NULL` 合成一组，`SUM` 是 3。做“未知城市”统计时，这一组要单独处理，别把它当成空结果。

分组经常和连接一起用，这时要先想清楚“分组前一行代表什么”：

```sql
SELECT c.city,
       COUNT(*) AS rows,
       COUNT(DISTINCT c.id) AS customers,
       COUNT(DISTINCT o.id) AS orders
FROM customers c
JOIN orders o ON o.customer_id = c.id
GROUP BY c.city;
```

| city | rows | customers | orders |
| --- | --- | --- | --- |
| 厦门 | 12 | 4 | 12 |
| 福州 | 3 | 2 | 3 |
| 杭州 | 3 | 2 | 3 |
| 上海 | 3 | 2 | 3 |
| 深圳 | 2 | 1 | 2 |
| 北京 | 1 | 1 | 1 |

【实测】厦门 4 个客户一共 12 张订单，连接后是 12 行。`COUNT(*)` 数的是连接后的行，不是客户数；要数客户得用 `COUNT(DISTINCT c.id)`。

先确定“结果一行代表什么”，再选聚合函数，顺序不能反。这一行代表一个城市，那客户数、订单数都要各自去重；如果这一行代表一张订单，`COUNT(*)` 才是对的。

分组也要看索引。本机 100 万行、`city` 上有索引时，按 `city` 分组约二十毫秒；同一份数据改成 `GROUP BY city || ''`，组数一样是 6，却升到一百多毫秒，执行计划多了一行 `USE TEMP B-TREE FOR GROUP BY`。因为表达式让数据库没法顺着索引的顺序读，只能先把结果塞进临时结构再分。分组键上建索引，或者至少别在分组键上套函数，能省掉这次排序。

## 五个聚合函数与 NULL

SQL 的聚合函数不多，常用的就五个：

| 函数 | 作用 | 遇到 NULL |
| --- | --- | --- |
| `COUNT(*)` | 数行数 | 照数 |
| `COUNT(col)` | 数这一列有值的行 | 跳过 |
| `SUM(col)` | 求和 | 跳过 |
| `AVG(col)` | 求平均 | 跳过，分母也跳过 |
| `MIN` / `MAX` | 最小 / 最大 | 跳过 |

`AVG` 的分母最容易错。10 条订单，3 条 `amount` 是 `NULL`，`AVG(amount)` 除的是 7，不是 10。业务说“按全部订单算平均”，你得写 `SUM(amount) / COUNT(*)`，并且处理 `NULL`：

```sql
SELECT COUNT(*) AS all_rows,
       COUNT(amount) AS valued_rows,
       AVG(amount) AS avg_valued,
       SUM(amount) / COUNT(*) AS avg_all
FROM orders;
```

【实测】演示库的 `orders` 没有金额列，这条语句只用来演示四个值的差异；在 `demo_sort` 那张 4 行、2 行空值的小表上，`COUNT(*)` 是 4，`COUNT(score)` 是 2，`AVG(score)` 是 7.5。

`SUM` 和 `AVG` 对空集返回 `NULL`，不是 `0`。报表页拿到 `null` 直接渲染就是一片空白，需要 0 就写 `COALESCE(SUM(x), 0)`。

`MIN`/`MAX` 也跳过 `NULL`。如果整列都是 `NULL`，结果是 `NULL`，不是 0。

它们不只能用在数字上。`MIN(created_at)` 拿最早的时间，`MAX(name)` 按排序规则拿“最大”的字符串。ISO 8601 的日期字符串补了零，字典序就是时间序，`MIN`/`MAX` 直接能用；没补零就会错，第 4 章讲过原因。

聚合函数不能嵌套。`SUM(COUNT(*))` 会报 `misuse of aggregate function COUNT()`，因为 `COUNT(*)` 已经是分组级的值，不能再按行累加。真要再汇总一层，就套子查询：`SELECT SUM(n) FROM (SELECT city, COUNT(*) AS n FROM customers GROUP BY city)`。外层把内层的结果当成普通表，问题就消失了。

`COUNT(DISTINCT col)` 比 `COUNT(col)` 贵，因为它要额外去重，通常要排序或建哈希表。100 万行 `COUNT(DISTINCT city)` 本机 18.1 ms。偶发报表无所谓，高频接口里对高基数文本列做 `COUNT(DISTINCT)` 要谨慎。

## 空组：COUNT(*) 和 COUNT(列) 差在哪

左连接之后做聚合，是最容易出“差一”的地方。

拿标签和商品标签举例。“新品”这个标签没有任何商品使用，左连接会给它补一行右表全 `NULL` 的记录：

```sql
SELECT t.name,
       COUNT(*) AS star,
       COUNT(pt.product_id) AS col
FROM tags t
LEFT JOIN product_tags pt ON pt.tag_id = t.id
GROUP BY t.id
HAVING col = 0;
```

```text
name | star | col
-----+------+----
新品 | 1    | 0
```

【实测】同一组，“新品”的 `COUNT(*)` 是 1，`COUNT(pt.product_id)` 是 0。

原因很直接：左连接为了保住左表这一行，补了一条右表列全空的行。`COUNT(*)` 数的是“有几行”，这条补出来的行也算一行；`COUNT(列)` 数的是“这一列有几个非空值”，补出来的 `NULL` 不算。

所以规则是：**统计关联表有多少条记录，用 `COUNT(右表主键)`；数结果集有多少行，才用 `COUNT(*)`。** 在左连接 + 分组的场景里，这两个数经常不一样，写错就会把“0 条”写成“1 条”。

空组的聚合值也要注意：`SUM`、`AVG`、`MIN`、`MAX` 在没有非空值时都返回 `NULL`，只有 `COUNT` 返回 0。左边连接右边、右边一条都没有时，`SUM(右表金额)` 是 `NULL` 而不是 0，直接参与后续加减会把整列变成 `NULL`。要么 `COALESCE(SUM(x), 0)`，要么在应用层兜底，别指望数据库自动补零。

“整组消失”有三种常见来源，排查时分开看：

- 左连接没匹配上：右表列全是 `NULL`，`COUNT(*)` 会把它算成 1。
- `WHERE` 过滤掉了整组：比如 `WHERE o.status = 'paid'` 把没付款的客户删了，左连接退化成内连接。
- `HAVING` 过滤掉了整组：比如 `HAVING COUNT(*) > 1` 把只有一个人的城市删了。

第一种是“数字算错”，后两种是“行不见了”。三种情况的共同点是：SQL 都没报错，结果看起来也像那么回事。
报表少几个分组，先看有没有 `HAVING`；数字普遍大 1，先看是不是 `COUNT(*)` 用在了左连接上。

## 分组后的筛选：HAVING

`WHERE` 在分组前执行，筛的是行；`HAVING` 在分组后执行，筛的是组。聚合函数不能出现在 `WHERE` 里，因为那时还没有组。

![WHERE 在分组前筛行，HAVING 在分组后筛组](assets/08-2-where-vs-having.svg)

> **图 08-2** 一条查询里，`WHERE` 和 `HAVING` 各管一段，不能互换。

```sql
-- 错：WHERE 里不能用聚合
SELECT city, COUNT(*) FROM customers WHERE COUNT(*) > 1 GROUP BY city;

-- 对：分组之后再筛
SELECT city, COUNT(*) AS n FROM customers GROUP BY city HAVING COUNT(*) > 1;
```

【实测】第一条报 `misuse of aggregate`。数据库不知道 `WHERE` 阶段的 `COUNT(*)` 该数哪些行。

`HAVING` 里可以直接写聚合，也可以引用分组键。它还能用 `SELECT` 的别名，但这是方言差异：

- MySQL、SQLite：`HAVING n > 1` 可以。
- PostgreSQL：`HAVING` 里不认 `SELECT` 的别名，要把表达式再写一遍。

跨库时最稳的写法是重复表达式：`HAVING COUNT(*) > 1`，不依赖别名。

`HAVING` 里也不该写与分组无关的常量条件，比如 `HAVING 1 = 1`，优化器多半直接忽略，写了只是噪音。过滤行的事交给 `WHERE`，`HAVING` 只负责“哪一组要不要”。

`HAVING` 不带 `GROUP BY` 时，整张表被当成一个组，用来做“全表级别的过滤”，比如 `SELECT SUM(amount) FROM orders HAVING SUM(amount) > 100000`。这种写法少见，知道它能跑就行。

报表还常常要“小计”和“总计”。MySQL 用 `GROUP BY city WITH ROLLUP`，会多出一行 `NULL` 表示总计；PostgreSQL 用 `GROUP BY ROLLUP(city)`；SQLite 3.54 不支持，直接报语法错误，只能在应用层再查一次总计，或者用 `UNION ALL` 拼。跨库项目里，这段逻辑最好放到应用层，别绑死在某个方言上。

性能上，只涉及分组键的 `HAVING` 条件，优化器通常能下推到扫描阶段。本机 100 万行实测：`WHERE city = '厦门' GROUP BY city` 4.6 ms，`HAVING city = '厦门'` 4.2 ms，执行计划都是走 `idx_city` 的 `SEARCH`，差别在噪声里。

但涉及聚合的条件没法下推。`HAVING COUNT(*) > 1` 必须先把所有行分完组、算完计数，才知道哪一组该留。别把 `HAVING` 当成一定慢，也别指望优化器每次都帮你下推。能写 `WHERE` 就写 `WHERE`，语义更清楚，换一个数据库也不至于翻车。

## 只选分组列：ONLY_FULL_GROUP_BY 与 SQLite 的放纵

标准 SQL 规定：`SELECT` 里出现的列，要么在 `GROUP BY` 里，要么被聚合函数包着。原因不难理解：一个城市有 4 个客户，`GROUP BY city` 之后只剩一行，`name` 该取谁？取第一个、最后一个、还是随机一个，都没有业务依据。标准干脆禁止这种写法，逼你说清楚要哪一个。

MySQL 默认的 `sql_mode` 里有 `ONLY_FULL_GROUP_BY`，违反就报错：

```sql
SELECT city, name, COUNT(*)
FROM customers
GROUP BY city;
-- ERROR 1055 (42000): 'shop.customers.name' isn't in GROUP BY
```

【示例，未验证】本机没有 MySQL 服务，错误码按 MySQL 9.7 写。PostgreSQL 同样会拒绝。

SQLite 不拦。实测 `SELECT city, name, COUNT(*) FROM customers GROUP BY city`，厦门那组返回的是“张伟”，恰好是插入的第一行。换一个执行计划、加一个索引，返回的可能就是别人。**这是 SQLite 的放纵，不是标准行为。** 同一句 SQL 在 SQLite 上能跑、在 MySQL 上报错，迁库时就会卡住；更糟的是，它在 SQLite 上给出的 `name` 没有业务含义，只是“组里碰巧第一行”的那个。

想让每个城市带一个代表客户，正确写法是先聚合再连接，或者用窗口函数排名（第 10 章）。不要依赖“随便挑一行”。

## 百分比与整数除法

报表里最常见的第二个坑：占比全是 0。

```sql
SELECT 1251900 / 3633800 AS int_div,
       1251900 * 1.0 / 3633800 AS real_div,
       ROUND(1251900 * 100.0 / 3633800, 2) AS pct;
-- int_div = 0
-- real_div = 0.3445153833452584
-- pct = 34.45
```

【实测】SQLite 的两个整数相除，结果还是整数，0.34 被截成 0。乘一个 `1.0` 或 `100.0`，把运算提升成浮点，才有小数。

MySQL 的 `/` 默认按小数算，`1/2` 是 `0.5`，和 SQLite 不同；但 `DIV` 是整数除法。跨库时别赌默认行为，显式写 `* 1.0` 或 `CAST(... AS REAL)`。

把占比算进分组报表，分母通常是全表汇总：

```sql
SELECT c.city,
       SUM(i.qty * i.unit_price_cents) AS gmv,
       ROUND(SUM(i.qty * i.unit_price_cents) * 100.0 /
             (SELECT SUM(i2.qty * i2.unit_price_cents)
              FROM order_items i2
              JOIN orders o2 ON o2.id = i2.order_id
              WHERE o2.status <> 'cancelled'), 2) AS pct
FROM customers c
JOIN orders o ON o.customer_id = c.id
JOIN order_items i ON i.order_id = o.id
WHERE o.status <> 'cancelled'
GROUP BY c.city
ORDER BY gmv DESC;
```

| city | gmv（分） | pct |
| --- | --- | --- |
| 厦门 | 1251900 | 34.45 |
| 深圳 | 835300 | 22.99 |
| 上海 | 527400 | 14.51 |
| 杭州 | 389500 | 10.72 |
| 北京 | 357600 | 9.84 |
| 福州 | 272100 | 7.49 |

【实测】六个城市占比加起来 100.00，分母是同一套过滤条件下的全表 GMV。

分母是 0 时，SQLite 返回 `NULL`，MySQL 严格模式会报除零错误。稳妥写法是 `分母 + NULLIF(分母, 0)` 或者先判断，别让一张空表把整个报表接口打挂。

这个子查询在数据量大时会被执行两次（一次算分组，一次算分母）。第 10 章的窗口函数可以写成 `SUM(...) OVER ()`，一次扫描同时算出分组值和总数，到时候再优化。

展示层的四舍五入放到最后做，别在存储或中间计算时就 `ROUND`。每一步都四舍五入，误差会累积；先算全精度，最后只对输出的一列 `ROUND(..., 2)`。百分比保留两位还是整数，是产品决定，不是 SQL 决定。

分母还有“口径”问题。同一个“占比”，可以指“占全部城市”“占当前筛选条件下的城市”“占本月”三种，分子分母必须用同一套 `WHERE`。产品说“厦门占比 34%”时，最好追问一句分母是什么，否则两个人算出的数字都对，却对不上。

比性能更先要保证的是口径一致：分子和分母的过滤条件必须一模一样，`status <> 'cancelled'` 两边都有，或者两边都没有。少写一个条件，占比加起来就不是 100%，而且很难一眼看出来。条件多了，就抽成 CTE 或视图，让分子分母引用同一份过滤结果，别复制粘贴。

## 分组取每组最新一条：聚合做不到的事

聚合能回答“每组多少人、多少钱”，回答不了“每组最新那条记录是谁”。`MAX(created_at)` 只给时间，给不了那一行的人。

最直接的是相关子查询，再加一个行值比较的版本：

```sql
-- 写法一：相关子查询
SELECT c.city, c.name, c.created_at
FROM customers c
WHERE c.created_at = (
  SELECT MAX(c2.created_at) FROM customers c2 WHERE c2.city = c.city
)
ORDER BY c.city;

-- 写法二：行值比较 + LIMIT 1
SELECT c.city, c.name, c.created_at
FROM customers c
WHERE (c.created_at, c.id) = (
  SELECT c2.created_at, c2.id
  FROM customers c2
  WHERE c2.city = c.city
  ORDER BY c2.created_at DESC, c2.id DESC
  LIMIT 1
)
ORDER BY c.city;
```

【实测】两条都返回 6 个城市各一位最近注册的客户。区别在并列：同一个城市有两个人同一天注册，写法一会把两个人都返回，报表多行；写法二用 `id` 兜底，每个城市最多一行。

这两种写法都是“每行一次子查询”。12 行感觉不到，100 万行就可能是 100 万次查找，除非 `(city, created_at)` 上有索引。

第三种写法是先分组求时间，再连接回原表：

```sql
SELECT c.city, c.name, c.created_at
FROM customers c
JOIN (
  SELECT city, MAX(created_at) AS latest
  FROM customers
  GROUP BY city
) m ON m.city = c.city AND m.latest = c.created_at
ORDER BY c.city;
```

【实测】结果同样一致。它只扫两遍表，比逐行子查询稳，但并列问题还在：同一个城市两个人同一天注册，仍然返回两行。

这里有一个特别常见的错误写法：`SELECT city, name, MAX(created_at) FROM customers GROUP BY city`。它确实能给每个城市最大的时间，但 `name` 不是聚合，数据库会随便挑一行——挑中的很可能是最早的客户，不是最新的那个。时间对了、人对不上，比直接报错更难发现。要拿最新那条的完整信息，就得用上面三种写法之一，或者窗口函数。

第 10 章的窗口函数可以一次扫描解决，而且天然支持并列编号：

```sql
SELECT city, name, created_at
FROM (
  SELECT *, ROW_NUMBER() OVER (
    PARTITION BY city ORDER BY created_at DESC, id DESC
  ) AS rn
  FROM customers
)
WHERE rn = 1;
```

【实测】输出和行值比较版完全一致。`PARTITION BY` 就是分组，`ROW_NUMBER` 给组内每行编号，外层只取 1 号。第 10 章会把 `ROW_NUMBER`、`RANK`、`DENSE_RANK` 的区别讲透。

选哪种写法，看数据量和并列要求：一次性报表用相关子查询就够；接口里要稳定返回“每组一条”，窗口函数更合适，也更容易加“每组前三条”这类需求。先保证结果对，再谈优化。

## 验收题

1. `WHERE` 和 `HAVING` 的区别是什么？聚合函数为什么不能放 `WHERE`？
2. 左连接后统计右表记录数，为什么用 `COUNT(右表主键)` 而不是 `COUNT(*)`？
3. `SELECT 1/2` 在 SQLite 和 MySQL 上分别是多少？报表占比怎么写才稳？

<details>
<summary>参考答案</summary>

1. `WHERE` 在分组前筛行，`HAVING` 在分组后筛组。聚合函数依赖分组结果，`WHERE` 阶段还没有组，所以不能用。
2. 左连接会给没匹配的左表行补一条右表全 `NULL` 的记录，`COUNT(*)` 会把这行算进去，`COUNT(右表主键)` 跳过 `NULL`，才是真实的关联记录数。
3. SQLite 是 0（整数除法），MySQL 是 0.5（小数除法）。占比显式乘 `1.0` 或 `100.0`，并保证分子分母过滤条件一致。

</details>

跑一遍本章的验收题：

```bash
cd apps/sql_lab
pnpm check 08
```
