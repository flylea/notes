# 多表连接：一张订单怎么变成 49 行

运营要做“所有客户 + 每位客户的已付款订单数”。SQL 写完，导出来 10 行，客户表里明明有 12 个人。

```sql
-- 写法一：过滤条件放在 WHERE
SELECT c.id, c.name, COUNT(o.id) AS paid
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
WHERE o.status = 'paid'
GROUP BY c.id;
-- 10 行

-- 写法二：过滤条件放在 ON
SELECT c.id, c.name, COUNT(o.id) AS paid
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id AND o.status = 'paid'
GROUP BY c.id;
-- 12 行，其中 2 人 paid = 0
```

【实测】演示库 12 个客户，两种写法差 2 行。

差的这两个人，恰好是一单都没付过的客户。`LEFT JOIN` 本来会把它们保留下来，但 `WHERE o.status = 'paid'` 在连接之后执行，这些行的 `o.status` 是 `NULL`，条件不成立，于是被过滤掉了。左连接悄悄退化成了内连接。

多表连接是 SQL 里信息量最大的一块：四种连接、两种条件位置、行数放大、聚合重复计算，每一个都能单独让结果错掉。这一章按“结果对不对”到“跑得快不快”的顺序讲。

## 四种连接：留下哪边的行

![INNER、LEFT、RIGHT、FULL 四种连接分别保留哪些行](assets/07-1-join-types.svg)

> **图 07-1** 四种连接的区别只有一个：哪一边没匹配上的行，要不要留下来。

| 类型 | 保留左表未匹配 | 保留右表未匹配 | 典型用途 |
| --- | --- | --- | --- |
| `INNER JOIN` | 否 | 否 | 只要两边都有的数据 |
| `LEFT JOIN` | 是 | 否 | 主表全要，关联表可有可无 |
| `RIGHT JOIN` | 否 | 是 | 少见，通常改写成 `LEFT JOIN` |
| `FULL JOIN` | 是 | 是 | 两边都要，找“只在一边”的数据 |

SQLite 3.39 起四种都支持，本机的 3.54.1 可以直接跑 `FULL JOIN`。MySQL 支持 `INNER`、`LEFT`、`RIGHT`，没有 `FULL OUTER JOIN`，要用 `LEFT JOIN ... UNION ... RIGHT JOIN` 拼出来。PostgreSQL 四种都支持。

`INNER JOIN` 写成 `JOIN` 就行，`INNER` 是默认值，加不加都一样。

`RIGHT JOIN` 大多可以调换两张表的顺序，改成 `LEFT JOIN`。团队里统一用 `LEFT JOIN`，读的时候不用每次反应“这次保留的是哪边”。

前面那种用逗号把表列在 `FROM` 里的写法，叫隐式连接，本质上也是内连接。它能跑，但连接条件和过滤条件混在 `WHERE` 里，表一多就分不清哪句是连接、哪句是筛选。显式写 `JOIN ... ON`，是给下一个读代码的人省事。

还有一个不带 `ON` 的写法：

`SELECT COUNT(*) FROM customers, orders` 会返回 288 行。

【实测】12 个客户 × 24 张订单 = 288 行。这叫笛卡尔积，每张表的每一行都和另一张表的每一行组合一次。它偶尔有用（生成日期和商品的组合），但绝大多数时候是漏写连接条件的事故。看到结果行数等于两张表行数相乘，先回去检查 `ON`。

连接键里如果有 `NULL`，还要多留一个心眼：**`NULL` 不匹配任何值，包括另一个 `NULL`。**

拿两张只有 `k` 一列的表试一下：两张都插入 `1` 和 `NULL`，按 `k` 连接，结果只剩 `k = 1` 这一行。

【实测】两条 `NULL` 谁也没配上。`NULL = NULL` 是未知，不是真，所以空值永远配不上空值。外键列如果有空值，左连接之后这些行会以“右表全 `NULL`”的形式保留，看起来像没匹配上，其实是连接键本身就是空。这种行要不要，得看业务，不能靠连接自己判断。

## ON 和 WHERE 不是一回事

内连接里，优化器最终会把 `ON` 的条件和 `WHERE` 的条件合并，写在哪结果都一样。外连接里，两者完全不同。

- `ON`：决定“右表哪一行能配上左表”。配不上，左表这行仍然保留，右表列补 `NULL`。
- `WHERE`：连接完成之后，对结果行做过滤。右表列是 `NULL` 的行，条件通常不成立，直接删掉。

所以有一条实用规则：**外连接里，针对右表的过滤条件写 `ON`，针对最终结果的过滤写 `WHERE`。**

还有一个可以拿来自检的性质：左连接的结果行数不会少于左表行数。如果连完之后比左表还少，`WHERE` 里一定有条件把补 `NULL` 的行干掉了。

开头的例子，本意是“右表只取已付款订单”，属于连接条件，应该写 `ON`。如果本意是“先连起来，再只要已付款的那些行”，那写 `WHERE` 也合理，但这时左连接已经没有意义，不如直接写 `INNER JOIN`，让读代码的人一眼看明白。

有时候你确实想保留没匹配上的客户，同时又想过滤右表。这时得在 `WHERE` 里显式放行 `NULL`，把条件写成 `WHERE o.status = 'paid' OR o.id IS NULL`。

【实测】这样既保留了两个从没付过款的客户，也留下了已付款订单。能跑，但语义绕：读的人要在脑子里把“`OR o.id IS NULL`”翻译成“左连接别退化”，而且 `OR` 会让优化器更难选索引。条件能放 `ON` 就放 `ON`，这类补丁越少越好。

再看一个容易混的：`WHERE o.id IS NULL`。它没有过滤右表，只找“左表有、右表没有”的行。这是有意利用 `NULL`，属于反连接，后面会讲。

## JOIN 之后行数会变：一对多与扇出

把两张表想成两份名单，`JOIN` 按共同字段把两份名单拼在一起。类比的边界是：名单拼接不会自动去重，SQL 也不会；重复行是连接结果的一部分，不是错误。

主表一行，关联表有多行，连接后主表这行会复制出多份。这叫扇出（fan-out）。

```sql
SELECT COUNT(*) AS joined_rows,
       COUNT(DISTINCT o.id) AS orders
FROM orders o
JOIN order_items i ON i.order_id = o.id;
-- joined_rows = 49, orders = 24
```

【实测】24 张订单，49 条明细。连接后是 49 行，订单 1 出现 3 次，订单 10 出现 2 次。

这就是第 1 章那个 49 行结果的现实版本。前端 `list.map` 按行渲染，拿到 49 行就渲染 49 张卡片。修法有三种：

- 用 `COUNT(DISTINCT o.id)`，只数订单。
- 在应用层按订单 id 分组，再拼明细。
- 分两次查：先查订单，再用 `IN` 批量查明细。

哪种都行，前提是你知道“连接会放大行数”这件事。不知道的人，会以为数据库返回了重复数据。

还有一种掩耳盗铃的修法：在 `SELECT` 前面加 `DISTINCT`。它确实能把重复行压掉，但也会把“两条明细恰好内容相同”这种正常数据压掉，而且排序、分页、聚合都会跟着变形。**扇出要用聚合或分组解决，不要用 `DISTINCT` 盖住。**

## 聚合被放大：一笔订单的金额算了两遍

一行复制成多份，`SUM` 也会跟着重复加。这不是理论问题，加上第二张一对多的表就会出现。

假设订单有收款记录，一笔订单可能分定金和尾款两次付。订单 1 有 3 条明细、2 条收款，把收款表建出来，三张表连起来：

```sql
CREATE TEMP TABLE payments (
  id INTEGER PRIMARY KEY,
  order_id INTEGER,
  kind TEXT,
  amount_cents INTEGER
);

INSERT INTO payments (order_id, kind, amount_cents) VALUES
  (1, 'deposit', 50000),
  (1, 'balance', 28600);

SELECT COUNT(*) AS rows,
       SUM(i.qty * i.unit_price_cents) AS item_sum,
       SUM(p.amount_cents) AS paid_sum
FROM order_items i
JOIN payments p ON p.order_id = i.order_id
WHERE i.order_id = 1;
-- rows = 6, item_sum = 157200, paid_sum = 235800
```

【实测】明细真实合计是 78600 分，收款真实合计也是 78600 分，连接后分别变成 157200 和 235800：明细被 2 条收款复制了 2 倍，收款被 3 条明细复制了 3 倍。

![三张表连接后，明细被收款复制、收款被明细复制，SUM 双双放大](assets/07-2-fanout-double-count.svg)

> **图 07-2** 3 条明细和 2 条收款交叉组合成 6 行；两边真实合计都是 78600，连接后分别放大 2 倍和 3 倍。

正确的做法是先把每一侧聚合到“一订单一行”，再连接：

```sql
WITH item_sum AS (
  SELECT order_id, SUM(qty * unit_price_cents) AS items_cents
  FROM order_items
  GROUP BY order_id
),
pay_sum AS (
  SELECT order_id, SUM(amount_cents) AS paid_cents
  FROM payments
  GROUP BY order_id
)
SELECT o.id, i.items_cents, p.paid_cents
FROM orders o
LEFT JOIN item_sum i ON i.order_id = o.id
LEFT JOIN pay_sum p ON p.order_id = o.id
WHERE o.id = 1;
-- 1 | 78600 | 78600
```

【实测】两边都回到一订单一行，再连接就不会互相复制。`WITH` 是公用表表达式，第 9 章细讲，这里先把它当成“先算好一张临时表”。

判断有没有扇出，先看两个数：`COUNT(*)` 和 `COUNT(DISTINCT 主键)`。两者相等，说明这一层没有放大；差整数倍，说明有分支在复制。这个检查比事后核对金额便宜得多，写完连接先跑一遍。

判断标准很简单：**`SUM` 的数字比预期大整数倍，先数一数连接后行数放大了几倍。**

## USING、NATURAL JOIN 与三表连接

两张表的连接列如果同名，可以用 `USING` 省掉 `ON`。比如 `order_items` 和本章前面的 `payments` 都有 `order_id`，`JOIN payments p USING (order_id)` 等价于 `ON i.order_id = p.order_id`，结果里 `order_id` 只出现一次。`USING` 的局限也很明显：两张表的列名必须完全一样，列名一改，SQL 就得跟着改。团队里用不用统一，但别混着写。

比 `USING` 更省事、也更危险的是 `NATURAL JOIN`：它自动按“所有同名的列”连接。两张表都有 `id`、`created_at` 时，它会拿这些列一起做连接条件，结果往往不是你想要的，而且不会报错。它不会提醒你“条件可能错了”，只会安静地给出一个能跑的结果。**生产 SQL 不要用 `NATURAL JOIN`。**

三表连接是同样的道理，只是多接一次：

```sql
SELECT c.id, c.name, SUM(i.qty) AS items
FROM customers c
JOIN orders o ON o.customer_id = c.id
JOIN order_items i ON i.order_id = o.id
WHERE o.status = 'paid'
GROUP BY c.id
ORDER BY items DESC
LIMIT 3;
```

| id | name | items |
| --- | --- | --- |
| 6 | 刘洋 | 16 |
| 1 | 张伟 | 9 |
| 3 | 王强 | 7 |

【实测】先连客户和订单，再把结果连到明细，最后按客户分组求和。逻辑上是一步一步连的，不是三张表同时比对；内连接时优化器可以调整顺序，但结果不变。

写三表连接时，别名别省。`c`、`o`、`i` 一眼能看出是哪张表，列名冲突时也不会歧义。表一多，最怕的就是 `id`、`status` 这种每张表都有的列没写前缀。

连接顺序不影响内连接的结果，但会影响性能。三张表先连哪两张，中间结果可能差几个数量级。这件事交给优化器，你要做的是把索引建对、把过滤条件写清楚，然后用 `EXPLAIN` 看它实际选了谁当驱动表。

## 自连接与反连接

自连接就是一张表和自己连，用来处理“行与行之间有上下级关系”的结构。

查询本身不长：`SELECT e.name, m.name FROM employees e LEFT JOIN employees m ON m.id = e.manager_id`，`e` 是员工，`m` 是上级。
【实测】8 个员工，7 个能查到上级，总经理的 `manager` 是 `NULL`，因为他的 `manager_id` 本来就是空。

必须给两张表起不同别名，否则 `e.id` 和 `m.id` 分不清。自连接在性能上和连接两张不同的表没有区别，`manager_id` 上有索引，查上级就是一次索引查找；没有索引，每一行都要扫一遍员工表。演示库只有 8 个人，感觉不出来，几百人的组织表就会明显变慢。

层级再深（三级、四级），自连接就要连更多次，SQL 会迅速变得没法读，这时候改用递归 CTE，第 9 章会写。

反连接是另一类需求：找出“左表有、右表没有”的行。

```sql
-- 写法一：LEFT JOIN
SELECT t.id, t.name
FROM tags t
LEFT JOIN product_tags pt ON pt.tag_id = t.id
WHERE pt.tag_id IS NULL;

-- 写法二：NOT EXISTS
SELECT t.id, t.name
FROM tags t
WHERE NOT EXISTS (
  SELECT 1 FROM product_tags pt WHERE pt.tag_id = t.id
);
```

【实测】两个查询都返回“新品”，8 个标签里只有它没有任何商品使用。

`WHERE pt.tag_id IS NULL` 能成立，是因为左连接给没匹配上的行补了 `NULL`。换成 `INNER JOIN` 就永远查不到。

`NOT IN` 要小心：子查询结果里只要有一条 `NULL`，整个条件就永远不成立，`SELECT 1 WHERE 1 NOT IN (SELECT NULL)` 返回 0 行。

【实测】`NOT IN` 的子查询要么加 `WHERE col IS NOT NULL`，要么改用 `NOT EXISTS`。这个坑第 5 章提过一次，在多表场景里出现得更频繁。

三种反连接写法放一起对比：

| 写法 | 子查询有 NULL 时 | 适合 |
| --- | --- | --- |
| `LEFT JOIN ... WHERE 右表.id IS NULL` | 安全 | 需要同时取左表的多列 |
| `NOT EXISTS` | 安全 | 相关子查询，逻辑最直白 |
| `NOT IN` | 结果为空 | 简单常量列表，且确定没有 NULL |

性能上三者通常差不多，优化器会把它们改写成类似的执行计划。先选语义正确的，再用 `EXPLAIN` 确认走的是索引，不要一上来就凭“听说 `NOT EXISTS` 更快”下结论。反连接在业务里非常常见：没有下单的用户、没有评论的商品、没有绑卡的账户，都是同一个形状。

## JOIN 怎么写才不慢

连接的性能取决于三件事：连接列有没有索引、优化器选了谁当驱动表、连接条件两侧的类型是否一致。

先看执行计划：

```sql
EXPLAIN QUERY PLAN
SELECT c.id, COUNT(o.id)
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
GROUP BY c.id;

-- SCAN c
-- BLOOM FILTER ON o (customer_id=?)
-- SEARCH o USING AUTOMATIC COVERING INDEX (customer_id=?) LEFT-JOIN
```

`BLOOM FILTER` 是 SQLite 在连接前做的运行时过滤，版本不同可能不显示，不影响结论。

【实测】演示库的 `orders.customer_id` 没有索引，SQLite 在运行时自动建了一个临时索引。24 行无所谓，几十万行时，建这个索引本身就是一笔开销。

`AUTOMATIC` 是个信号：这次帮你建了，下次不一定。生产表应该显式写 `CREATE INDEX idx_orders_customer ON orders(customer_id)`。

再跑一次，`AUTOMATIC` 就会消失，变成 `USING COVERING INDEX idx_orders_customer`。

本机 10 万客户、50 万订单的测试里，`customer_id` 建索引后，连接计数在十几毫秒。加上 `o.status = 'paid'` 的过滤后升到几十毫秒，因为 `status` 不在索引里，每一行都要回表。再建一个复合索引 `(customer_id, status)`，同样的查询回到十几毫秒。

【实测】环境是 Node 26.14.0 的 `node:sqlite`。具体毫秒数会随机器、缓存和数据分布变化，稳定的结论是顺序：先定位、再回表、最后靠复合索引把过滤也放进索引。

连接不是免费的，中间结果可能很大。两张表各 1 万行，最坏情况连接出 1 亿行，再由 `WHERE` 过滤掉。优化器会尽量把过滤条件往前推，先缩小每一侧再连接，但前提是条件写得清楚。把 `o.status = 'paid'` 放进子查询先过滤，或者直接写在 `WHERE` 里让优化器下推，通常比“先全连再筛”便宜。

索引不是白来的：`orders` 每插入一行，`customer_id` 的索引就要多维护一条，写入会慢一点，占的空间也更多。读多写少的表，这个代价通常值得；高频写入的日志表，就要先算清楚再建。

索引之外，还有两件事值得知道：

- 连接顺序由优化器决定，不一定按你写的顺序。内连接它可以随意调换驱动表；左连接受“保留左表”的约束，可调整的空间小很多。所谓“小表驱动大表”只是经验，真正决定成本的是过滤之后的行数、连接列的选择性、以及每次查找是走索引还是扫表。过滤后只剩 10 行的“大表”，照样适合当驱动表。
- 连接条件两侧的类型要一致。`ON o.customer_id = c.id` 两边都是整数，索引能用；如果一边是字符串，数据库可能要做转换，索引就用不上了。第 5 章讲过的隐式转换，在连接里同样成立。

如果只是判断“右表有没有符合条件的行”，并不需要右表的列，就不一定要 `JOIN`。`EXISTS` 子查询表达的是存在性，语义更准，也不会因为右表有多行而放大结果。需要右表的列、需要排序或聚合右表的数据时，才用 `JOIN`；`EXISTS` 只回答“有没有”，拿不到右表的字段。这个取舍在列表页的“有没有评论”“有没有退款”这类标记上很常见，数据量越大越值得注意。

各家数据库会选择嵌套循环、哈希、排序合并等算法，具体用哪种看优化器和执行计划。与其背算法名字，不如先确保连接列有合适的索引，然后看 `EXPLAIN` 里到底是 `SEARCH` 还是 `SCAN`。

## 验收题

1. `LEFT JOIN` 后把右表的过滤条件写在 `WHERE` 里，会发生什么？
2. 订单 24 行、明细 49 行，连接后 `COUNT(*)` 和 `COUNT(DISTINCT o.id)` 分别是多少？
3. 一条订单有 3 条明细、2 条收款，三表连接后 `SUM` 会放大几倍？怎么修？

<details>
<summary>参考答案</summary>

1. 右表没匹配上的行会补上 `NULL`，`WHERE` 里的条件对 `NULL` 不成立，`WHERE` 会把它们滤掉，左连接退化成内连接。
2. 分别是 49 和 24。连接会按明细行数放大。
3. 明细被 2 条收款复制 2 倍，收款被 3 条明细复制 3 倍。先把每一侧按订单聚合成一行，再连接。

</details>

跑一遍本章的验收题：

```bash
cd apps/sql_lab
pnpm check 07
```
