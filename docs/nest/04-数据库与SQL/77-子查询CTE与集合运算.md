# 第 77 章 子查询、EXISTS、CTE 与集合运算

一个查询往往不能只靠一张表完成。
你需要“找有预订的会议室”“找没有预订的会议室”“取每个用户最近一次的预订”“把两张结果表合并去重”。
这些需求可以用子查询、EXISTS、CTE 和集合运算表达，但它们的语义和性能边界不同。

子查询可以输出一个值、一组行或一张临时结果表。
CTE 给多步查询命名，集合运算合并结果集。
先保证查询可读且结果正确，再根据连接、索引和执行计划优化。

![UNION 会把两个 SELECT 的结果合成一个结果集并去重](../assets/24-sql-union.jpg)

*图 1：菜鸟教程公开的 UNION 示例截图，展示两个查询的列形状必须兼容、最终结果只有一个列集合。*
*来源：runoob.com。*

## 标量、行和表三种子查询

子查询就是包在括号里的 SELECT。
按返回结果可以分为：

- 标量查询返回一行一列，可以当作一个值使用；
- 行查询返回一行多列，常用于比较或 `IN`；
- 表查询返回多行多列，可以放在 `FROM` 中当派生表。

```sql
SELECT
  name,
  capacity
FROM rooms
WHERE capacity > (
  SELECT avg(capacity)
  FROM rooms
);
```

括号里的 `SELECT avg(capacity)` 返回一个数值，外部查询再拿它比较。
子查询不能随便写成多行：如果内层返回多行，PostgreSQL 会报“more than one row returned by a subquery used as an expression”。
需要多行时用 `IN`、`EXISTS` 或 `ANY`，不要假设数据库会替你取第一行。

派生表必须起别名：

```sql
SELECT summary.room_id, summary.total_count
FROM (
  SELECT room_id, count(*) AS total_count
  FROM bookings
  GROUP BY room_id
) AS summary
WHERE summary.total_count >= 3;
```

派生表让外层可以按聚合结果过滤，相当于把“先 GROUP BY，再 HAVING/筛选”拆成两步。
它可读性高，但嵌套太深时，CTE 通常更容易命名和复用。

## IN、EXISTS 与 NULL

`IN` 适合“值属于一个列表”的场景，但右侧含 NULL 时可能让 `NOT IN` 结果为空。
`EXISTS` 判断子查询是否至少返回一行，通常与外部查询做相关条件：

```sql
SELECT r.id, r.name
FROM rooms r
WHERE EXISTS (
  SELECT 1
  FROM bookings b
  WHERE b.room_id = r.id
    AND b.status = 'APPROVED'
);
```

这里 `SELECT 1` 只为了表达“存在”，不需要真的取出某列；优化器只关心这个常数表达式不计算什么。
`EXISTS` 在子查询第一行满足时就停止，语义是布尔值，不容易受到 NULL 的三值逻辑影响。

找“没有任何预订的会议室”使用 `NOT EXISTS`：

```sql
SELECT r.id, r.name
FROM rooms r
WHERE NOT EXISTS (
  SELECT 1
  FROM bookings b
  WHERE b.room_id = r.id
);
```

这不是因为 `NOT IN` 永远不能用，而是 `NOT EXISTS` 在可空列上更稳、意图更清楚。
无论使用哪种写法，都要在外层和内层关联列上建立合适索引，否则相关子查询可能对每行反复扫描。

### 相关子查询与性能

相关子查询会引用外层当前行，例如上面 `WHERE b.room_id = r.id`。
它不一定等于“慢”，现代 PostgreSQL 优化器有时会把 `EXISTS` 重写成连接或半连接；但如果每行的子查询都扫整张表，成本会迅速放大。
判断是否慢，应查看 `EXPLAIN (ANALYZE, BUFFERS)` 的总耗时、返回行数和扫描方式，而不是凭嵌套层数判断。

## CTE：给中间结果起名字

公用表表达式 CTE 使用 `WITH` 在主查询前定义一个或多个临时查询结果：

```sql
WITH active_bookings AS (
  SELECT room_id, count(*) AS active_count
  FROM bookings
  WHERE status <> 'CANCELLED'
  GROUP BY room_id
),
room_summary AS (
  SELECT r.id, r.name, coalesce(a.active_count, 0) AS active_count
  FROM rooms r
  LEFT JOIN active_bookings a ON a.room_id = r.id
)
SELECT id, name, active_count
FROM room_summary
ORDER BY active_count DESC, id;
```

每个 CTE 只写一次查询形状，后面的语句可以引用它。
CTE 不是临时表：它不会自动持久化到磁盘，也不意味着一定物化。
PostgreSQL 优化器可以内联简单 CTE，让连接条件继续下推；需要强制物化时可以使用 `MATERIALIZED`，但要理解它会影响过滤下推和统计。

递归 CTE 使用 `UNION ALL` 反复引用自己，适合组织结构或树形分类。
预订业务如果没有层级数据，不需要为了“SQL 高级”硬引入递归。
普通 CTE 已能解决多数“先算中间结果再连接”的可读性问题。

## UNION、INTERSECT、EXCEPT 与 UNION ALL

集合运算把两个查询的结果按行合并或比较，要求两侧列数相同、对应列类型可比较。
结果列名通常取第一个查询的列名。

```sql
SELECT room_id
FROM bookings
WHERE status = 'APPROVED'
UNION
SELECT room_id
FROM bookings
WHERE status = 'PENDING';
```

`UNION` 默认去重，通常需要排序/哈希来消除重复；`UNION ALL` 保留重复行，成本通常更低。
选择哪一个取决于业务：如果要“每个参与过的会议室”，应去重；如果要“所有事件记录的总和”，不能为了省事把重复事实合掉。

`INTERSECT` 返回两个结果集的交集并去重，`EXCEPT` 返回左侧有、右侧没有的行。
PostgreSQL 支持 `ALL` 修饰（如 `UNION ALL`、`INTERSECT ALL`、`EXCEPT ALL`），会按出现次数保留重复。
排序和限制应写在最后一个查询之后，只对整体结果生效：

```sql
SELECT email FROM users
WHERE role = 'ADMIN'
UNION ALL
SELECT email FROM users
WHERE role = 'USER'
ORDER BY email;
```

这里的 `ORDER BY` 作用于整个 UNION 结果。
别把 `ORDER BY` 写在第一个分支内部后就以为最终结果有顺序，更不要依赖数据库默认的返回顺序。

### 子查询、连接和 CTE 怎么选

如果只需判断存在，优先考虑 `EXISTS`；需要合并同形状结果用集合运算；需要把中间结果复用多次或给复杂查询分段，使用 CTE；需要按多个表列取明细并做过滤，使用 JOIN。
写法不是优劣排名，真正的判断标准是语义清楚、可验证，并能通过索引和执行计划控制成本。

## 相关子查询、LATERAL 与递归 CTE

相关子查询会引用外层查询的当前行，数据库对外层每一行执行一次或由优化器改写为连接；`EXISTS (SELECT 1 FROM booking b WHERE b.room_id = r.id AND ...)` 通常只关心是否存在，遇到第一条匹配就可以停止，比把全部结果拉回应用更合适。
`IN` 与 `NOT IN` 在子查询含 NULL 时要特别小心，`NOT IN` 的 UNKNOWN 语义可能让结果为空，排除场景优先写成 `NOT EXISTS`。
标量子查询返回多于一行会报错，返回零行则是 NULL，要确保子查询真的只返回一行。

`LATERAL` 允许子查询引用前面 `FROM` 项的行，适合“每个会议室取最近一条预订”这类 top-N per group 查询；它是对相关子查询的显式写法，配合 `ORDER BY ... LIMIT 1` 时能表达清楚的边界，但要注意外层行数和大表排序成本。
递归 CTE 用 `WITH RECURSIVE` 表示树形结构：组织树、分类层级、从一个节点沿外键向下查找；必须有终止条件，否则会无限递归。
PostgreSQL 的 CTE 默认可以被内联优化，使用多次的复杂计算可以加 `MATERIALIZED` 让结果物化，但物化会失去和外层过滤一起下推的机会。
集合运算 `UNION` 去重、`UNION ALL` 不去重、`INTERSECT` 和 `EXCEPT` 按集合语义处理，列数和类型要匹配，排序只写在最终查询上。

## 标量子查询必须返回一行一列

找出容量高于平均值的房间：

```sql
SELECT id, name, capacity
FROM booking.rooms
WHERE capacity > (
  SELECT AVG(capacity)
  FROM booking.rooms
)
ORDER BY capacity DESC;
```

括号中的查询只返回一个数字。

如果它返回多列：

```sql
SELECT id, name
FROM booking.rooms
WHERE capacity > (SELECT capacity, name FROM booking.rooms);
```

数据库报“子查询必须返回一列”。

如果它返回多行：

```sql
SELECT id, name
FROM booking.rooms
WHERE capacity > (SELECT capacity FROM booking.rooms);
```

数据库报“子查询返回多行”。

标量子查询需要严格一行一列。

聚合函数在没有 GROUP BY 时即使输入为零行也返回一行，例如 `AVG` 返回 NULL。

空结果配 `>` 时，条件结果为 UNKNOWN，外层查询返回零行。

## `IN` 子查询

找出至少有一条有效预订的会议室：

```sql
SELECT r.id, r.name
FROM booking.rooms AS r
WHERE r.id IN (
  SELECT b.room_id
  FROM booking.bookings AS b
  WHERE b.status IN ('PENDING', 'APPROVED')
);
```

子查询返回一列房间 ID。

外层测试每个房间 ID 是否在这个集合里。

子查询结果出现 NULL 时，普通 `IN` 仍能匹配非 NULL 值。

真正危险的是 `NOT IN`。

## `NOT IN` 和 NULL 的陷阱

下面查询想找没有预订的用户：

```sql
SELECT u.id, u.name
FROM booking.users AS u
WHERE u.id NOT IN (
  SELECT b.user_id
  FROM booking.bookings AS b
);
```

如果外层 `u.id` 不允许 NULL，而子查询结果也没有 NULL，这条语句可以工作。

如果子查询结果混入一个 NULL：

```text
u.id NOT IN (u1, u2, NULL)
```

等价于 `u.id <> u1 AND u.id <> u2 AND u.id <> NULL`。

最后一项永远是 UNKNOWN。

任何行都无法稳定得到 TRUE，查询返回空结果。

外键里 `user_id` 通常 NOT NULL，因此这里可能不会出问题。

但其他可为空的列做 `NOT IN` 时很容易踩坑。

使用 `NOT EXISTS` 表达了“不存在匹配行”，不受该 NULL 语义影响：

```sql
SELECT u.id, u.name
FROM booking.users AS u
WHERE NOT EXISTS (
  SELECT 1
  FROM booking.bookings AS b
  WHERE b.user_id = u.id
);
```

## `EXISTS` 什么时候短路

查询有已批准预订的房间：

```sql
SELECT r.id, r.name
FROM booking.rooms AS r
WHERE EXISTS (
  SELECT 1
  FROM booking.bookings AS b
  WHERE b.room_id = r.id
    AND b.status = 'APPROVED'
);
```

`EXISTS` 只关心子查询是否至少返回一行。

找到第一条匹配后无需继续找。

子查询的 SELECT 列表通常写 `1` 或 `*`，因为列内容不会被使用。

相关子查询引用外层的 `r.id`。

外层每个候选房间会带着自己的 ID 进入子查询条件。

实际执行不一定逐行嵌套。

优化器可能把 EXISTS 改写为半连接。

具体计划由 EXPLAIN 判断。

## 用 EXISTS 比较两个值

相关子查询也能比较同一房间：

```sql
SELECT b.id
FROM booking.bookings AS b
WHERE EXISTS (
  SELECT 1
  FROM booking.bookings AS other
  WHERE other.room_id = b.room_id
    AND other.id <> b.id
    AND other.status IN ('PENDING', 'APPROVED')
    AND b.status IN ('PENDING', 'APPROVED')
    AND b.start_time < other.end_time
    AND b.end_time > other.start_time
);
```

这相当于反向自连接。

它的结果可能重复同一个 `b.id`。

因为 EXISTS 对外层每一行只返回 true/false，不会把匹配的其他行展开。

外层一个预订只出现一次。

这就是“半连接”与普通 JOIN 的差别。

需要返回冲突另一条记录的 ID 时才用 JOIN。

## CTE 让步骤有名字

CTE 使用 `WITH` 定义临时命名查询：

```sql
WITH approved AS (
  SELECT *
  FROM booking.bookings
  WHERE status = 'APPROVED'
)
SELECT room_id, COUNT(*) AS approved_count
FROM approved
GROUP BY room_id;
```

`approved` 只在整条语句中有效。

它不是创建永久视图。

语句结束后名字消失。

PostgreSQL 优化器可以把简单 CTE 内联到主查询。

也可能因为引用了多次而物化。

CTE 首先解决可读性。

不要为了“看起来高级”把所有过滤都包一层。

## 多步 CTE

统计每个房间已批准预订的小时数：

```sql
WITH approved AS (
  SELECT
    room_id,
    EXTRACT(EPOCH FROM (end_time - start_time)) / 3600 AS hours
  FROM booking.bookings
  WHERE status = 'APPROVED'
),
per_room AS (
  SELECT
    room_id,
    SUM(hours) AS booked_hours
  FROM approved
  GROUP BY room_id
)
SELECT
  r.id,
  r.name,
  COALESCE(p.booked_hours, 0) AS booked_hours
FROM booking.rooms AS r
LEFT JOIN per_room AS p ON p.room_id = r.id
ORDER BY r.name;
```

每一步只做一件事：

1. `approved` 计算每条预订的小时数；
2. `per_room` 按房间汇总；
3. 主查询连接房间并补零。

中间步骤的列名清楚，调试时可以把每个 CTE 单独查询。

半开时间区间下，`end_time - start_time` 就是本条预订实际占用时长。

按统计窗口裁剪时再使用 LEAST/GREATEST。

## CTE 作用域

```sql
WITH first_step AS (
  SELECT id FROM booking.rooms
),
second_step AS (
  SELECT id FROM first_step
)
SELECT *
FROM second_step;
```

后面的 CTE 可以引用前面的 CTE。

前面的 CTE 不能引用后面的名字。

每个 CTE 可被后续查询多次引用。

名称只在当前 SELECT 语句可见。

同名 CTE 会遮蔽外层或基表名称。

取简洁但不容易混淆的名字。

例如 `room_stats` 比 `tmp` 说明更多信息。

## 递归 CTE

如果组织架构有父子关系：

```sql
WITH RECURSIVE employee_tree AS (
  SELECT
    id,
    name,
    manager_id,
    1 AS depth
  FROM hr.employees
  WHERE id = $1

  UNION ALL

  SELECT
    e.id,
    e.name,
    e.manager_id,
    t.depth + 1
  FROM hr.employees AS e
  JOIN employee_tree AS t
    ON e.manager_id = t.id
)
SELECT id, name, depth
FROM employee_tree
ORDER BY depth, id;
```

锚点查询给出起点。

`UNION ALL` 后递归部分引用自己并向下查找。

没有终止条件或数据出现环时会无限递归。

PostgreSQL 最终会因资源限制失败。

实际数据应在写入时禁止父子环，或增加路径和循环检测。

会议室关系一般不需要递归 CTE。

它是理解递归查询的最小例子。

## 集合运算的列规则

`UNION`、`INTERSECT`、`EXCEPT` 把两个结果表按行组合或求差。

两边必须满足：

- 列数相同；
- 对应列类型兼容；
- 最终列名来自第一个查询。

```sql
SELECT name FROM booking.rooms
UNION
SELECT name FROM booking.equipment
ORDER BY name;
```

这里只适合两边都表示“名称集合”的场景。

把房间 ID 和用户名直接 UNION 即使都是 UUID 也不一定有业务意义。

## `UNION` 与 `UNION ALL`

`UNION` 会去除完整结果行的重复。

```sql
SELECT room_id FROM booking.bookings
UNION
SELECT room_id FROM booking.favorites;
```

`UNION ALL` 保留重复并保留来源行数：

```sql
SELECT 'booking' AS source, room_id
FROM booking.bookings
UNION ALL
SELECT 'favorite' AS source, room_id
FROM booking.favorites;
```

增加来源列后，即使 room_id 相同，两行也不重复。

如果业务要统计两种事件总数，`UNION ALL` 更合适。

`UNION` 需要排序或哈希去重，可能比 UNION ALL 慢。

需要去重才用 UNION。

## `INTERSECT` 和 `EXCEPT`

两个条件都满足的房间：

```sql
SELECT room_id FROM booking.bookings WHERE status = 'APPROVED'
INTERSECT
SELECT room_id FROM booking.favorites;
```

只出现在第一个结果中的行：

```sql
SELECT room_id FROM booking.favorites
EXCEPT
SELECT room_id FROM booking.bookings WHERE status = 'APPROVED';
```

`EXCEPT` 默认也去重。

它比较完整行，不是按某一列“排除”。

两个结果都只有 `room_id` 一列时，才等价于按房间 ID 做集合差。

如果加了其他列，去重和差集都按整行判断。

## `LATERAL` 与普通子查询

普通子查询通常不能引用同级 FROM 的其他表。

`LATERAL` 可以引用左侧当前行。

例如每个会议室取最近一条预订：

```sql
SELECT
  r.id,
  r.name,
  latest.id AS latest_booking_id
FROM booking.rooms AS r
LEFT JOIN LATERAL (
  SELECT b.id
  FROM booking.bookings AS b
  WHERE b.room_id = r.id
  ORDER BY b.created_at DESC
  LIMIT 1
) AS latest ON true;
```

和自连接相比，LATERAL 能在每个外行内执行排序加 LIMIT。

没有索引时，它可能为每个房间扫描一遍预订。

`booking(room_id, created_at DESC)` 复合索引可能支持这种访问。

是否使用 LATERAL 要看数据规模和计划。

## 把子查询结果变成列

相关标量子查询：

```sql
SELECT
  r.id,
  r.name,
  (
    SELECT COUNT(*)
    FROM booking.bookings AS b
    WHERE b.room_id = r.id
      AND b.status = 'APPROVED'
  ) AS approved_count
FROM booking.rooms AS r;
```

这对小数据量直观。

数据量大时，外层每行执行一次子查询可能变成 N+1 型访问。

更常见的是先按房间聚合，再 LEFT JOIN。

两种写法语义可以相同，性能不同。

不要在 SQL 里制造应用层 N+1。

## 子查询、CTE 与 JOIN 的选择

| 需求 | 首选结构 |
| --- | --- |
| 判断是否存在匹配 | `EXISTS` / `NOT EXISTS` |
| 返回关联列 | JOIN |
| 计算一个聚合值再比较 | 聚合子查询或 CTE |
| 多步统计处理 | CTE |
| 每个父行取前 N 条 | LATERAL 或窗口函数 |
| 合并多个同结构结果 | UNION / UNION ALL |
| 排除一组键 | NOT EXISTS 或 NOT IN（确认 NULL 语义） |

先按结果形状选结构，再用 EXPLAIN 验证。

不要只凭语法短长决定。

## 子查询常见错误检查顺序

标量子查询报返回多行，确认是否需要 LIMIT 或改成 IN/EXISTS。

`NOT IN` 返回空，先查子查询结果是否含 NULL。

CTE 报列不存在，确认 CTE 名称和引用顺序。

UNION 报列数不一致，检查两边 SELECT 列表。

UNION 顺序不稳定，只在最外层写 ORDER BY。

递归查询无限运行，检查锚点和终止条件。

查询很慢，检查相关子查询是否可改成聚合加连接。

![子查询生成一个结果表或条件，外层查询再使用它](../assets/18-sql-select.png)

*图 03.33-2：SELECT 的结果模型同样适用于子查询和 CTE；理解每一步产生哪些列、哪些行，比记住语法更重要。*

## 先看中间结果的形状

写复杂 CTE 时，在每个步骤旁写出输出粒度：

```text
approved       一条预订一行
per_room       一个房间一行
final          一个房间一行
```

粒度发生变化的步骤通常是聚合或 DISTINCT。

后续 JOIN 前确认连接键是否唯一。

一边多行匹配另一边一行时，结果仍按多边行数。

两边都多行时可能产生乘积。

把粒度写在注释里，比给 CTE 起十个模糊短名更有用。

## 用 CTE 执行受控写入

```sql
WITH expired AS (
  SELECT id
  FROM booking.bookings
  WHERE status = 'PENDING'
    AND start_time < now()
  FOR UPDATE SKIP LOCKED
)
UPDATE booking.bookings AS b
SET status = 'CANCELLED'
FROM expired
WHERE b.id = expired.id
RETURNING b.id;
```

CTE 选中待处理行并锁定。

外层更新同一批行。

`SKIP LOCKED` 避免多个 Worker 抢同一行。

这条语句具有原子性。

执行前仍要确认状态迁移规则和通知策略。

## 相关子查询与参数顺序

相关子查询会引用外层行。

调试时先把外层查询缩小到一条：

```sql
SELECT 1
WHERE EXISTS (
  SELECT 1
  FROM booking.bookings AS b
  WHERE b.user_id = '<specific-user>'
);
```

确认单条结果后再扩大到整表。

子查询里的 `$1` 和外部参数共享同一参数列表。

参数编号按整条顶层语句统一计算。

不要以为子查询会重置编号。

## 本章小结

标量子查询返回一行一列，`IN` 返回一列集合，`EXISTS` 只判断有没有行。
`NOT IN` 遇到 NULL 会产生三值逻辑陷阱，查找“没有任何关联”优先写 `NOT EXISTS`。
CTE 给查询步骤命名，递归 CTE 适合树形结构。
集合运算要求两边列数和类型兼容，`UNION ALL` 保留重复，`UNION`、`INTERSECT`、`EXCEPT` 会按完整行做集合处理。

## 参考链接

- [PostgreSQL Subquery Expressions](https://www.postgresql.org/docs/17/functions-subquery.html)
- [PostgreSQL WITH Queries](https://www.postgresql.org/docs/17/queries-with.html)
- [PostgreSQL UNION/INTERSECT/EXCEPT](https://www.postgresql.org/docs/17/queries-union.html)
- [菜鸟教程：SQL UNION](https://www.runoob.com/sql/sql-union.html)

---

← [第 76 章 各类 JOIN 与自连接](76-JOIN与自连接.md) · [返回教程目录](../README.md) · [第 78 章 窗口函数与分组排名](78-窗口函数.md) →
