# 第 76 章 各类 JOIN 与自连接

预订表只保存 `user_id` 和 `room_id`。

前端需要用户名、会议室名和预订状态，这些列分散在三张表中。

JOIN 根据两张表之间的关联条件，把匹配的行组合成一个结果表。

它不会改变原表，也不会自动保证结果没有重复。

![SQL 中不同 JOIN 的集合范围](../assets/23-sql-joins.png)

*图 03.32-1：内连接只保留匹配部分，左连接保留左表，右连接保留右表；反连接用于找一边没有匹配的行。*
*来源：runoob.com。*

## 先准备关联示例

```sql
DROP TABLE IF EXISTS demo_users CASCADE;
DROP TABLE IF EXISTS demo_rooms CASCADE;
DROP TABLE IF EXISTS demo_join_bookings CASCADE;

CREATE TABLE demo_users (
  id integer PRIMARY KEY,
  name text NOT NULL
);

CREATE TABLE demo_rooms (
  id integer PRIMARY KEY,
  name text NOT NULL
);

CREATE TABLE demo_join_bookings (
  id integer PRIMARY KEY,
  user_id integer NOT NULL REFERENCES demo_users(id),
  room_id integer NOT NULL REFERENCES demo_rooms(id),
  status text NOT NULL
);

INSERT INTO demo_users (id, name)
VALUES (1, '张三'), (2, '李四'), (3, '王五');

INSERT INTO demo_rooms (id, name)
VALUES (1, '青松厅'), (2, '海风厅'), (3, '星光厅');

INSERT INTO demo_join_bookings
  (id, user_id, room_id, status)
VALUES
  (1, 1, 1, 'APPROVED'),
  (2, 1, 1, 'CANCELLED'),
  (3, 2, 1, 'PENDING'),
  (4, 2, 2, 'APPROVED');
```

王五没有预订。

星光厅没有预订。

所有外键都合法，所以表本身没有冲突。

## 内连接：只保留两边都匹配的行

查询预订及用户、房间名称：

```sql
SELECT
  b.id,
  u.name AS user_name,
  r.name AS room_name,
  b.status
FROM demo_join_bookings AS b
INNER JOIN demo_users AS u ON u.id = b.user_id
INNER JOIN demo_rooms AS r ON r.id = b.room_id
ORDER BY b.id;
```

`INNER JOIN` 可以简写为 `JOIN`。

每条预订都同时匹配一个用户和一个房间。

结果有四行。

包含取消状态的预订，因为这里只展示明细，没有过滤状态。

`ON u.id = b.user_id` 是连接条件。

两边列的类型应保持一致。

连接条件并不是“随便写一个相等关系”。

它必须来自表之间的业务关系。

## 左连接：保留左表全部行

查询每个会议室的预订数量，包括没有预订的星光厅：

```sql
SELECT
  r.id,
  r.name,
  COUNT(b.id) AS booking_count
FROM demo_rooms AS r
LEFT JOIN demo_join_bookings AS b
  ON b.room_id = r.id
GROUP BY r.id, r.name
ORDER BY r.id;
```

`LEFT JOIN` 把 `demo_rooms` 的每行都保留。

星光厅没有预订，右侧 `b.id` 是 NULL。

`COUNT(b.id)` 忽略 NULL，所以数量是 0。

如果写成 `COUNT(*)`，星光厅仍然会得到 1，因为它统计的是 LEFT JOIN 生成的那一行。

统计关联行数时，`COUNT(b.id)` 与 `COUNT(*)` 的选择很重要。

分组时要包含用于选择的房间列：

```text
GROUP BY r.id, r.name
```

PostgreSQL 允许通过主键依赖推导部分列，但显式列出更清楚。

## 右连接与前连接的方向

把两个表交换位置，左连接可以表达很多右连接需求。

```sql
SELECT
  u.id,
  u.name,
  b.id AS booking_id
FROM demo_join_bookings AS b
RIGHT JOIN demo_users AS u ON u.id = b.user_id
ORDER BY u.id, b.id;
```

右连接保留右侧 `demo_users` 的全部行。

王五没有预订，`booking_id` 为 NULL。

团队统一使用 `LEFT JOIN` 并让“要保留的主表”放在左边，通常更易读。

`RIGHT JOIN` 没有错。

只是交换表名和连接方向后，阅读者需要多一次反向思考。

## 全外连接

```sql
SELECT
  u.id AS user_id,
  u.name,
  b.id AS booking_id
FROM demo_users AS u
FULL OUTER JOIN demo_join_bookings AS b
  ON b.user_id = u.id
ORDER BY u.id, b.id;
```

`FULL JOIN` 保留左右两边全部行。

没有用户对应的预订和没有预订的用户都会显示，另一侧列补 NULL。

由于 `demo_join_bookings.user_id` 有 NOT NULL 和外键，这里不会出现“有预订但用户不存在”的行。

全外连接常用于核对两份来源的数据差异。

普通业务列表很少需要返回两边没有关系的所有孤立行。

## 交叉连接

```sql
SELECT u.name, r.name
FROM demo_users AS u
CROSS JOIN demo_rooms AS r;
```

结果是三用户乘三房间，共九行。

每个用户与每个房间都组合一次。

它适合生成候选矩阵，例如“计算每个房间的每个可用时段”。

如果连接条件漏写，实际执行的会是交叉积，行数会迅速膨胀。

两张 10 万行的表无条件下组合就是 100 亿行。

看到 JOIN 结果异常多时，先检查 ON 条件是否正确。

## 条件应该放在 ON 还是 WHERE

查询每个会议室已批准的预订数。

这样写：

```sql
SELECT
  r.id,
  r.name,
  COUNT(b.id) AS approved_count
FROM demo_rooms AS r
LEFT JOIN demo_join_bookings AS b
  ON b.room_id = r.id
 AND b.status = 'APPROVED'
GROUP BY r.id, r.name;
```

`b.status = 'APPROVED'` 放在 ON 中。

没有预订或没有已批准预订的房间仍会保留，计数为 0。

下面这样则不同：

```sql
SELECT
  r.id,
  r.name,
  COUNT(b.id) AS approved_count
FROM demo_rooms AS r
LEFT JOIN demo_join_bookings AS b
  ON b.room_id = r.id
WHERE b.status = 'APPROVED'
GROUP BY r.id, r.name;
```

WHERE 在 LEFT JOIN 之后过滤。

没有预订的房间，其 `b.status` 为 NULL。

`NULL = 'APPROVED'` 是 UNKNOWN，不满足 WHERE。

于是没有批准预订的房间也被排除，LEFT JOIN 效果变成了内连接。

需要额外保留条件时，把过滤右表的条件写进 ON。

需要过滤最终结果时，写 WHERE。

## 用 `IS NULL` 找反连接

找出没有任何预订的用户：

```sql
SELECT
  u.id,
  u.name
FROM demo_users AS u
LEFT JOIN demo_join_bookings AS b
  ON b.user_id = u.id
WHERE b.user_id IS NULL;
```

没有匹配时，右侧整行列为 NULL。

必须检查右表主键或外键列：

```sql
WHERE b.id IS NULL
```

不要检查可能本身可空的普通列，否则本来有预订但列值 NULL 也会被误判。

外键列通常 NOT NULL，用哪一侧主键都可以。

等价的 `NOT EXISTS` 写法：

```sql
SELECT u.id, u.name
FROM demo_users AS u
WHERE NOT EXISTS (
  SELECT 1
  FROM demo_join_bookings AS b
  WHERE b.user_id = u.id
);
```

当只需要判断有没有关联时，`NOT EXISTS` 往往更直接表达语义。

这一写法会在第 77 章与 `NOT IN` 对比。

## 连接后行数为什么变多

用户与预订是一对多。

```text
用户张三 -> 预订 1、2
```

查询用户及预订时，张三会出现在两行。

这不是重复错误。

连接后的行粒度已经变成“用户与预订的组合”。

如果再连接用户的标签表，且张三有三个标签：

```text
2 条预订 × 3 个标签 = 6 行
```

预订和标签互相组合，统计预订数量就会重复。

同样，用 `SUM` 统计标签权重也会被重复。

多个一对多关系不能直接串联后聚合。

应该分别聚合，再与主表连接。

## 多对多连接

如果预订有多个参与人，需要中间表：

```sql
CREATE TABLE demo_booking_participants (
  booking_id integer NOT NULL,
  user_id integer NOT NULL,
  PRIMARY KEY (booking_id, user_id),
  FOREIGN KEY (booking_id)
    REFERENCES demo_join_bookings(id)
    ON DELETE CASCADE,
  FOREIGN KEY (user_id)
    REFERENCES demo_users(id)
    ON DELETE CASCADE
);
```

插入：

```sql
INSERT INTO demo_booking_participants
  (booking_id, user_id)
VALUES
  (1, 1),
  (1, 2),
  (4, 2);
```

查询每条预订的参与人：

```sql
SELECT
  b.id AS booking_id,
  u.name AS participant_name
FROM demo_join_bookings AS b
JOIN demo_booking_participants AS p
  ON p.booking_id = b.id
JOIN demo_users AS u
  ON u.id = p.user_id
ORDER BY b.id, u.name;
```

结果粒度是一条预订加一个参与人。

预订有三人时会出现三行。

接口如果要嵌套返回：

```json
{
  "id": 1,
  "participants": []
}
```

应在应用层分组，或在数据库用 JSON 聚合。

不要让前端根据重复的预订字段自己猜测分组边界。

## 自连接：同一张表的两个角色

找出时间可能重叠的活跃预订：

```sql
SELECT
  a.id AS first_booking,
  b.id AS second_booking,
  a.room_id
FROM demo_join_bookings AS a
JOIN demo_join_bookings AS b
  ON a.room_id = b.room_id
 AND a.id < b.id
 AND a.status IN ('PENDING', 'APPROVED')
 AND b.status IN ('PENDING', 'APPROVED')
 AND a.start_time < b.end_time
 AND b.start_time < a.end_time;
```

`demo_join_bookings` 示例没有时间列时，这条 SQL 需要教学表先补上 `start_time`、`end_time`。

自连接把同一张表起两个别名。

`a` 和 `b` 代表两个逻辑角色。

`a.id < b.id` 防止一对重叠被报告两次。

时间重叠使用：

```text
a.start_time < b.end_time
AND b.start_time > a.start_time
```

半开区间让 10:00 结束与 10:00 开始的预订不相交。

查找前后相邻记录也可以自连接：

```sql
SELECT
  current_booking.id,
  previous_booking.end_time AS previous_end
FROM demo_join_bookings AS current_booking
LEFT JOIN demo_join_bookings AS previous_booking
  ON previous_booking.room_id = current_booking.room_id
 AND previous_booking.end_time = current_booking.start_time;
```

`LEFT JOIN` 保留第一条记录。

自连接不代表数据库扫描了两份表文件。

它只是 SQL 中两次引用同一对象。

## USING 与 NATURAL JOIN

两边列名完全相同且连接列仅有一组时：

```sql
SELECT id, name, status
FROM demo_users
JOIN demo_join_bookings USING (id);
```

但这里 `id` 同时代表用户主键和预订主键，语义完全不同。

按同名列连接几乎一定是错误。

`USING (user_id)` 需要两边都有同名的 `user_id`。

`NATURAL JOIN` 会自动连接所有同名列：

```sql
SELECT *
FROM demo_users
NATURAL JOIN demo_join_bookings;
```

它很危险。

未来给用户表增加一个同名的 created_at 或其他列，连接条件会悄悄改变。

业务 SQL 应明确写 `ON`。

显式条件比依赖隐式列名稳定。

## 用 LATERAL 组合一组查询

需要每个用户最近的预订：

```sql
SELECT
  u.id,
  u.name,
  latest.id AS latest_booking_id
FROM demo_users AS u
LEFT JOIN LATERAL (
  SELECT b.id
  FROM demo_join_bookings AS b
  WHERE b.user_id = u.id
  ORDER BY b.id DESC
  LIMIT 1
) AS latest ON true;
```

`LATERAL` 子查询可以引用左边当前用户。

每个用户可以各自执行一次 `LIMIT 1`。

没有预订时 LEFT JOIN 保留用户并给 NULL。

它适合“每个父行取前 N 条”。

如果没有合适索引，它可能变成 N 次查询。

还需要用 EXPLAIN 查计划。

## 连接键类型与索引

连接列类型应一致：

```text
bookings.user_id uuid = users.id uuid
bookings.room_id bigint = rooms.id bigint
```

一边是文本数字、一边是整数时，即使隐式转换看起来成功，也可能无法使用索引。

外键列经常参与连接和过滤：

```sql
CREATE INDEX demo_join_bookings_user_id_idx
ON demo_join_bookings (user_id);

CREATE INDEX demo_join_bookings_room_id_idx
ON demo_join_bookings (room_id);
```

是否保留所有外键索引要看查询模式。

写入频繁的中间表索引太多会增加写放大。

先用 EXPLAIN 看实际访问路径，再决定删改。

## 连接查询的结果粒度检查

写 JOIN 前先回答：

- 左表一行代表什么？
- 右表一行代表什么？
- 关联后一行代表什么？
- 关联会不会一对多放大？
- 最终接口需要哪些列？

一个预订连接一个用户时，如果不限制用户关联，仍是一行一条预订。

一个用户连接多条预订时，结果是一行一条预订。

把用户和会议室信息作为筛选条件时，使用 EXISTS 或连接都可以。

选择哪种写法要看是否需要返回关联列。

需要展示名称就用 JOIN。

只判断存在就考虑 EXISTS。

## JOIN 常见错误检查顺序

结果行数比预期多，检查一对多关系和连接键是否遗漏。

结果行数比预期少，检查 INNER JOIN 是否排除了无匹配行。

LEFT JOIN 没保留左表，检查 WHERE 是否过滤了右表列。

计数偏大，检查 `COUNT(*)` 是否应该改成右表主键。

多个聚合互相影响，拆成独立子查询。

查询慢，检查连接键类型、索引和统计信息。

连接列同名但不是同一含义，改成显式别名和 ON。

连接条件包含 NULL 时，确认是否应该用 `IS NOT DISTINCT FROM`。

![两个表通过连接键组合，一对多关系会把结果展开成多行](../assets/23-sql-join-tables.jpg)

*图 03.32-2：用户、房间、预订之间通过外键连接；理解每张表的一行代表什么，才能正确解释 JOIN 结果。*

## 把 JOIN 问题拆成小步骤

复杂查询先写主表：

```sql
SELECT id, user_id, room_id, status
FROM demo_join_bookings;
```

加入用户名称：

```sql
SELECT
  b.id,
  b.status,
  u.name AS user_name
FROM demo_join_bookings AS b
LEFT JOIN demo_users AS u ON u.id = b.user_id
ORDER BY b.id;
```

确认用户全部匹配，再连接房间：

```sql
SELECT
  b.id,
  b.status,
  u.name AS user_name,
  r.name AS room_name
FROM demo_join_bookings AS b
JOIN demo_users AS u ON u.id = b.user_id
JOIN demo_rooms AS r ON r.id = b.room_id
ORDER BY b.id;
```

每一步都检查行数和空值。

如果行数在加入房间后增加，说明你认为的一对一并不存在。

## 用连接做筛选

查询使用过青松厅的用户：

```sql
SELECT DISTINCT u.id, u.name
FROM demo_users AS u
JOIN demo_join_bookings AS b ON b.user_id = u.id
JOIN demo_rooms AS r ON r.id = b.room_id
WHERE r.name = '青松厅';
```

同一用户有两条青松厅预订时，JOIN 结果有两行。

`DISTINCT` 只保留用户一次。

如果不需要预订列，也可以：

```sql
SELECT u.id, u.name
FROM demo_users AS u
WHERE EXISTS (
  SELECT 1
  FROM demo_join_bookings AS b
  JOIN demo_rooms AS r ON r.id = b.room_id
  WHERE b.user_id = u.id
    AND r.name = '青松厅'
);
```

EXISTS 不会复制用户行，也不需要事后 DISTINCT。

这是“存在性筛选”与“明细展开”的区别。

## 用 LEFT JOIN 补零

每个房间的总预订和已批准数：

```sql
SELECT
  r.id,
  r.name,
  COUNT(b.id) AS total,
  COUNT(b.id) FILTER (WHERE b.status = 'APPROVED') AS approved
FROM demo_rooms AS r
LEFT JOIN demo_join_bookings AS b ON b.room_id = r.id
GROUP BY r.id, r.name
ORDER BY r.id;
```

`FILTER` 对右侧行计数。

没有右侧行时 `COUNT` 返回 0。

不要用 `SUM(CASE WHEN ... THEN 1 ELSE 0 END)` 得到 0 后又在 LEFT JOIN 缺失行上误判。

两种写法都能表达，选择更一致的语法。

## 连接三张以上的表

预订、用户、房间、参与人：

```sql
SELECT
  b.id,
  owner.name AS owner_name,
  r.name AS room_name,
  participant.name AS participant_name
FROM demo_join_bookings AS b
JOIN demo_users AS owner ON owner.id = b.user_id
JOIN demo_rooms AS r ON r.id = b.room_id
LEFT JOIN demo_booking_participants AS bp ON bp.booking_id = b.id
LEFT JOIN demo_users AS participant ON participant.id = bp.user_id
ORDER BY b.id, participant.name;
```

参与人是 LEFT JOIN，因此没有参与人的预订仍保留。

同一预订有多名参与人时会展开为多行。

`owner` 和 `participant` 都来自 `demo_users`，通过不同别名承担不同关系。

不要把两个角色写成同一别名，否则 SQL 无法区分。

## 避免重复计算

直接连接两个一对多子表：

```sql
SELECT
  b.id,
  COUNT(bp.user_id) AS participant_count,
  COUNT(bl.label_id) AS label_count
FROM demo_join_bookings AS b
LEFT JOIN demo_booking_participants AS bp ON bp.booking_id = b.id
LEFT JOIN demo_booking_labels AS bl ON bl.booking_id = b.id
GROUP BY b.id;
```

如果一条预订有 2 个参与人和 3 个标签：

中间结果会变成 6 行。

两个 COUNT 都会变成 6。

正确方法先分别聚合：

```sql
WITH participants AS (
  SELECT booking_id, COUNT(*) AS participant_count
  FROM demo_booking_participants
  GROUP BY booking_id
),
labels AS (
  SELECT booking_id, COUNT(*) AS label_count
  FROM demo_booking_labels
  GROUP BY booking_id
)
SELECT
  b.id,
  COALESCE(p.participant_count, 0) AS participant_count,
  COALESCE(l.label_count, 0) AS label_count
FROM demo_join_bookings AS b
LEFT JOIN participants AS p ON p.booking_id = b.id
LEFT JOIN labels AS l ON l.booking_id = b.id
ORDER BY b.id;
```

每个子查询一个预订一行，连接不会互相放大。

## 连接 NULL 键

普通 `=` 比较中 NULL 不等于 NULL。

如果业务确实需要把 NULL 当作同一值：

```sql
JOIN other_table AS o
  ON a.optional_key IS NOT DISTINCT FROM o.optional_key
```

这会阻止普通 B-tree 索引直接使用。

能避免连接可空业务键时，优先补充稳定非空键。

外键通常 NOT NULL，连接条件更明确。

## 连接与删除

查询“没有预订的房间”后要删除，需要重新确认。

查询结果到删除之间可能有新预订插入。

删除仍受外键 RESTRICT 约束。

外键存在时，即使应用检查漏掉，数据库也会拒绝。

应用再把数据库拒绝转换为 409。

不要为了删除方便直接移除外键。

## 用三种写法回答同一个问题

问题：列出没有预订的用户。

LEFT JOIN：

```sql
SELECT u.id, u.name
FROM demo_users AS u
LEFT JOIN demo_join_bookings AS b ON b.user_id = u.id
WHERE b.id IS NULL;
```

NOT EXISTS：

```sql
SELECT u.id, u.name
FROM demo_users AS u
WHERE NOT EXISTS (
  SELECT 1
  FROM demo_join_bookings AS b
  WHERE b.user_id = u.id
);
```

集合差：

```sql
SELECT id, name FROM demo_users
EXCEPT
SELECT u.id, u.name
FROM demo_users AS u
JOIN demo_join_bookings AS b ON b.user_id = u.id;
```

三种结果应一致。

LEFT JOIN 版要检查右表主键。

NOT EXISTS 版不受 NULL 影响。

EXCEPT 版对完整行去重。

选择最符合意图的一种，不要混着写两层过滤。

## 连接空结果与保留行

INNER JOIN 没有匹配时返回空结果。

LEFT JOIN 保留左表，右表列补 NULL。

接口需要区分：

```text
没有会议室 -> []
有会议室但没有预订 -> 每行 bookingCount = 0
```

不要用 `COUNT(*)` 把所有空匹配都变成 1。

选择右表非空主键做计数。

响应 Schema 把统计字段声明为非负整数。

## 连接结果的接口形状

明细列表每条预订一行，适合直接返回预订对象。

每个房间加预订数量时，结果每房间一行，字段要包含 `bookingCount`。

把预订嵌套进房间时，需要在应用层按房间 ID 分组。

不要既返回展开行，又声称结果是房间列表。

接口 Schema 先定义一行代表什么，再用 JOIN 构造数据。

## 本章小结

JOIN 按关联条件把行组合成结果表。
`INNER JOIN` 只保留两边匹配，`LEFT JOIN` 保留左表，`FULL JOIN` 保留两边全部行。
右表过滤条件写在 `ON` 或 `WHERE` 会产生不同语义。
连接后行粒度可能放大，聚合前要先确认一行代表什么。
只判断存在关系时，`EXISTS`、`NOT EXISTS` 往往比复杂连接更清楚；自连接则让同一张表同时承担两个逻辑角色。

## 参考链接

- [PostgreSQL Joins](https://www.postgresql.org/docs/17/queries-table-expressions.html#QUERIES-JOIN)
- [PostgreSQL LATERAL Subqueries](https://www.postgresql.org/docs/17/queries-table-expressions.html#QUERIES-LATERAL)
- [PostgreSQL CREATE INDEX](https://www.postgresql.org/docs/17/sql-createindex.html)
- [菜鸟教程：SQL JOIN](https://www.runoob.com/sql/sql-join.html)

---

← [第 75 章 函数、CASE、GROUP BY、HAVING 与聚合](75-函数分组与聚合.md) · [返回教程目录](../README.md) · [第 77 章 子查询、EXISTS、CTE 与集合运算](77-子查询CTE与集合运算.md) →
