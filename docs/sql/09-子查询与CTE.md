# 子查询与 CTE：一条 SQL 套一条 SQL

运营要“厦门所有客户的订单数”，SQL 写出来只有 4 条。厦门明明有 4 个客户、12 张订单。

```sql
SELECT COUNT(*) FROM orders
WHERE customer_id = (SELECT id FROM customers WHERE city = '厦门');
-- 4
```

问题出在括号里：子查询返回了 4 行，外层却按一个值来用。

```sql
SELECT id FROM customers WHERE city = '厦门';
-- 1、3、6、12
```

【实测】SQLite 不报错，它悄悄取第一行 `1`，于是只统计了张伟一个人的 4 张订单。换成 MySQL，同样的 SQL 会报 `ERROR 1242 (21000): Subquery returns more than 1 row`；PostgreSQL 也报错。

这就是子查询最容易踩的坑：**它出现在哪个位置，就决定了它必须返回几行。** 位置放错，有的数据库报错，有的数据库给你一个看起来合理的错答案。

## 标量子查询：只能返回一个值

标量子查询返回一行一列，可以当普通值用：放在 `SELECT` 里、`WHERE` 的比较右边、`UPDATE` 的赋值里。

```sql
SELECT name,
       (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) AS order_count
FROM customers c
WHERE c.id = 1;
```

【实测】返回“张伟 | 4”。括号里的子查询对每一行客户算一次订单数，返回单个数字。

合法的标量子查询有三种典型来源：

- 聚合：`(SELECT MAX(created_at) FROM orders)`，天然一行。
- 主键或唯一键查询：`(SELECT name FROM customers WHERE id = 1)`，最多一行。
- 加了 `LIMIT 1` 的查询：`(SELECT id FROM customers WHERE city = '厦门' ORDER BY id LIMIT 1)`，明确只取一条。

如果子查询可能返回多行，又确实只想要一个值，就加 `ORDER BY ... LIMIT 1`，把“取哪一条”写清楚。不要依赖数据库“碰巧取第一行”，SQLite 会这么做，MySQL 和 PostgreSQL 会直接报错，同一句 SQL 在三个库上三种命运。

标量子查询也会出现在 `UPDATE` 的 `SET` 里，比如把客户等级同步成最近一笔订单的等级。写之前先单独跑一遍括号里的 `SELECT`，确认它真的只返回一行；否则 SQLite 会悄悄取第一行，MySQL 会直接报错，同一段代码换库就炸。

标量子查询没有返回行时，结果是 `NULL`，不会变成 0，也不会报错。`WHERE customer_id = (SELECT ...)` 遇到 `NULL`，比较结果是未知，一行都查不到。聚合除外：`SELECT COUNT(*)` 在空表上返回 0，`SELECT MAX(x)` 返回 `NULL`。

## IN 与 EXISTS：判断“在不在”

需要跟一组值比较时，用 `IN`：

```sql
SELECT id, name
FROM customers
WHERE id IN (SELECT customer_id FROM orders WHERE status = 'paid');
```

【实测】返回有过已付款订单的客户。子查询返回一列多行，`IN` 逐个比对。

`EXISTS` 判断的是“子查询有没有返回行”，不关心返回什么：

```sql
SELECT c.id, c.name
FROM customers c
WHERE EXISTS (
  SELECT 1 FROM orders o
  WHERE o.customer_id = c.id AND o.status = 'paid'
);
```

【实测】结果和上面一样。`EXISTS` 的子查询只写 `SELECT 1` 就行，因为值不会被用到；找到第一条匹配就停，不用把整组查完。

`NOT IN` 和 `NOT EXISTS` 的区别只在 `NULL`：

```sql
-- 子查询里有 NULL 时，永远查不到
SELECT 1 WHERE 1 NOT IN (SELECT NULL);   -- 0 行
SELECT 1 WHERE NOT EXISTS (SELECT 1 WHERE NULL = 1);  -- 1 行
```

【实测】`NOT IN` 遇到 `NULL` 返回空集，`NOT EXISTS` 不受影响。

所以选型很简单：**子查询结果可能有 `NULL`，用 `NOT EXISTS`；能保证没有 `NULL`，两个都行。** 判断“不存在”比判断“不在一个集合里”更贴近业务语义，也更不容易被 `NULL` 坑。

## 相关子查询：每行都要算一次

子查询里引用了外层的列（比如上面的 `c.id`），就叫相关子查询。它不能先独立算出一个结果，必须跟着外层每一行跑一次。

```sql
SELECT c.id, c.name,
       (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) AS orders
FROM customers c
ORDER BY orders DESC;
```

【实测】12 个客户各算一次，张伟和王强各 4 单，刘洋 3 单，其余更少。

概念上是“每行一次”，实际执行时数据库可能改写成连接再聚合，也可能真的循环。差别取决于 `orders.customer_id` 有没有索引：

- 有索引：每次是一次索引查找，12 行、1 万行都能接受。
- 没有索引：每次扫一遍订单表，复杂度是“客户数 × 订单数”，几万行就会卡住。

同样的结果可以写成左连接加分组：

```sql
SELECT c.id, c.name, COUNT(o.id) AS orders
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
GROUP BY c.id;
```

【实测】结果一致。`COUNT(o.id)` 而不是 `COUNT(*)`，是因为要保住没订单的客户，这一点第 8 章讲过。

两种写法没有绝对优劣。相关子查询读起来更贴近问题本身，连接加分组通常更容易被优化器处理。数据量大时看 `EXPLAIN`，别凭感觉选。

还要注意，相关子查询放在 `SELECT` 列表里，和外层行数是乘法关系。外层 1 万行、每行子查询 1 ms，接口就要 10 秒；同样的逻辑改成连接加分组，通常是一次扫描加一次分组。列表接口里看到 `SELECT` 列表中有子查询，先把它当成性能信号。

## 子查询放在 FROM 里：派生表

子查询也可以当成一张临时表来用，放在 `FROM` 后面，这叫派生表：

```sql
SELECT city, AVG(amount) AS avg_amount
FROM (
  SELECT c.city, o.id, SUM(i.qty * i.unit_price_cents) AS amount
  FROM customers c
  JOIN orders o ON o.customer_id = c.id
  JOIN order_items i ON i.order_id = o.id
  WHERE o.status <> 'cancelled'
  GROUP BY c.city, o.id
) AS order_amounts
GROUP BY city;
```

【实测】内层先算出“每张订单一行”的金额，外层再按城市求平均。如果不分两层，直接把 `SUM` 和 `AVG` 写在一起，就会变成“先按城市汇总，再对汇总值求平均”，口径完全不同。

派生表必须起别名，MySQL 和 PostgreSQL 都强制要求，SQLite 宽松一些，但建议一律写 `AS xxx`。别名不是装饰，外层要靠它引用列。

派生表有一个限制：它不能引用外层的列。`FROM (SELECT ... WHERE x = c.id) d` 这种写法在标准 SQL 里不成立，因为 `FROM` 先于外层执行。需要“派生表里用到外层当前行”时，要用 `LATERAL`（MySQL 8.0.14+、PostgreSQL 支持），SQLite 不支持，只能改成相关子查询或窗口函数。

嵌套两层还能读，三层以上就该考虑 CTE 了。

## CTE：给一段查询起名字

`WITH` 把子查询提到前面，起一个名字，后面当表用：

```sql
WITH paid_orders AS (
  SELECT id, customer_id
  FROM orders
  WHERE status = 'paid'
)
SELECT c.city, COUNT(*) AS paid_count
FROM customers c
JOIN paid_orders p ON p.customer_id = c.id
GROUP BY c.city;
```

【实测】按城市统计已付款订单数。`paid_orders` 就是一个 CTE。

可以把 CTE 想成菜谱里先把“炒糖色”单独写成一步，后面直接引用这一步。类比的边界是：菜谱里糖色只炒一次，CTE 不一定只算一次，优化器可能把它展开到每个引用它的地方，也可能物化一次复用，具体看执行计划。

多个 CTE 用逗号隔开，后面的可以引用前面的：

```sql
WITH order_totals AS (
  SELECT o.id, o.customer_id,
         SUM(i.qty * i.unit_price_cents) AS amount_cents
  FROM orders o
  JOIN order_items i ON i.order_id = o.id
  GROUP BY o.id, o.customer_id
),
customer_totals AS (
  SELECT customer_id,
         COUNT(*) AS orders,
         SUM(amount_cents) AS amount_cents
  FROM order_totals
  GROUP BY customer_id
)
SELECT c.id, c.name, t.orders, t.amount_cents
FROM customers c
LEFT JOIN customer_totals t ON t.customer_id = c.id
ORDER BY c.id;
```

这是第 7 章“先聚合再连接”的另一版：先把每张订单压成一行，再按客户汇总，最后接回客户表。后面的 CTE 可以引用前面的结果，读起来像一段有名字的步骤。

CTE 不是真的建了一张临时表。多数优化器会把它展开进主查询，也可能物化一次、复用结果，具体看数据库和版本。**不要假设 CTE 只算一次**，也不要因为它叫“公用表表达式”就以为它自带缓存。要确认，还是看 `EXPLAIN`。

MySQL 8.0 起支持 CTE，5.7 没有；SQLite 和 PostgreSQL 都支持。迁库时留意版本。

## 递归 CTE：把组织树一层层展开

普通 CTE 不能引用自己，递归 CTE 可以，用来处理树形结构。常见的四类场景：组织架构的上下级、商品分类的多级目录、评论的盖楼回复、制造业的物料清单。它们的共同点是“每一行都指向同表的另一行”，用普通连接要预先知道有几层，递归 CTE 不用。

```sql
WITH RECURSIVE tree AS (
  -- 起点：没有上级的人
  SELECT id, name, manager_id, 1 AS depth, name AS path
  FROM employees
  WHERE manager_id IS NULL

  UNION ALL

  -- 递归：把每个人的下级接上来
  SELECT e.id, e.name, e.manager_id, t.depth + 1, t.path || ' > ' || e.name
  FROM employees e
  JOIN tree t ON e.manager_id = t.id
)
SELECT id, depth, path FROM tree ORDER BY path;
```

```text
id | depth | path
---+-------+------------------------------------------
1  | 1     | 林建国
3  | 2     | 林建国 > 王莉
2  | 2     | 林建国 > 陈晓东
4  | 3     | 林建国 > 陈晓东 > 张一鸣
7  | 4     | 林建国 > 陈晓东 > 张一鸣 > 周航
5  | 3     | 林建国 > 陈晓东 > 李思远
8  | 4     | 林建国 > 陈晓东 > 李思远 > 吴敏
6  | 3     | 林建国 > 陈晓东 > 赵可
```

【实测】8 个员工展开成 8 行，`depth` 是层级，`path` 是从根到当前节点的路径。

递归 CTE 由三部分组成：

1. 锚点查询：选出起点，这里是没有上级的总经理。
2. `UNION ALL`：把锚点结果放进结果集。
3. 递归查询：拿上一轮的结果去连接原表，找下一层，直到没有新行。

终止条件是“这一轮查不到新行”。如果数据里有环（A 的上级是 B，B 的上级又是 A），递归永远不会停。生产表要在写入时保证不成环，或者用深度上限兜底：`WHERE t.depth < 10`。PostgreSQL 有 `CYCLE` 子句专门处理环，SQLite 没有，只能自己加保护。

![递归 CTE 从总经理开始，一层层展开组织树](assets/09-1-recursive-tree.svg)

> **图 09-1** 锚点选出根节点，递归部分每轮多展开一层。

## 子查询的性能与取舍

子查询写得对，性能不一定差；写得不对，优化器也救不回来。三条实用判断：

- `IN`、`EXISTS` 这类半连接，优化器通常能改写成连接，性能接近手写 `JOIN`。真正决定速度的是子查询里有没有走索引。
- 放在 `SELECT` 列表里的相关子查询，如果外层有几万行，就是几万次子查询。能改成连接加聚合就改，尤其是接口里的列表查询。
- 嵌套超过三层，先别管性能，先管可读性。用 CTE 把每一步命名，比在括号里迷宫式嵌套强得多。

还有一个常见误区：`IN (SELECT ...)` 一定比 `JOIN` 慢。不一定。优化器会把它们改写成同一种执行方式，`EXPLAIN` 出来可能一模一样。先写清楚语义，再看计划，最后才谈优化。

## 验收题

下面三道题都能在 `apps/sql_lab` 的 `pnpm shell` 里复现，先自己写一遍，再对照答案，别急着抄。

1. 标量子查询返回了多行，SQLite、MySQL、PostgreSQL 分别会怎样？
2. `NOT IN` 和 `NOT EXISTS` 在子查询含 `NULL` 时有什么区别？
3. 递归 CTE 由哪三部分组成？数据有环会怎样？

<details>
<summary>参考答案</summary>

1. SQLite 取第一行，不报错；MySQL 报 1242，PostgreSQL 报错。都可能得到错误结果或直接失败。
2. 子查询只要有一行 `NULL`，`NOT IN` 整体不成立，返回空集；`NOT EXISTS` 按“有没有行”判断，不受 `NULL` 影响。
3. 锚点查询、`UNION ALL`、引用自身的递归查询。数据有环时递归不会自然终止，需要用深度上限或数据库的环检测机制兜底。

</details>

跑一遍本章的验收题：

```bash
cd apps/sql_lab
pnpm check 09
```
