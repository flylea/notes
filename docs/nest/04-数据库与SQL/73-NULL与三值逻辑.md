# 第 73 章 NULL、空字符串、三值逻辑、COALESCE 与 NULLIF

数据库中的空值并不只有“空文本框”一种。
`remark` 没填可能是 NULL，也可能是用户明确输入了一个空字符串；`approved_at` 还没有审批时必须是 NULL，不能用一个未来时间假装未知。
把“没有值”混成“长度为 0 的值”，会让过滤、统计和约束全部出现偏差。

这一章先把 NULL 的语义讲清楚，再学习 `IS NULL`、`COALESCE` 和 `NULLIF`。
这些规则不仅影响 SQL，也直接影响 Prisma 8 的过滤条件和接口返回值的区别。

![NULL、空字符串与三值逻辑的关键规则](../assets/20-null-logic.png)

*图 1：NULL 参与普通比较时得到 UNKNOWN；判断缺值要用 IS NULL，展示默认值和避免除零要用 COALESCE 与 NULLIF。*

## NULL 表示未知，空字符串是一个已知值

SQL 的 NULL 表示“没有值”或“值未知”。
它在关系模型中不是第四种普通文本，而是一个独立标记：

- `''` 是长度为 0 的已知字符串；
- `0` 是已知数值；
- `false` 是已知布尔值；
- `NULL` 表示当前没有提供值，或该值不适用。

例如 `bookings.remark` 可以有三种状态：没有填写（NULL）、用户填写了内容（`'需要投影仪'`）、用户主动清空（有些业务定义为 `''`）。
如果业务不区分“没填”和“清空”，可以在写入时把空字符串规范成 NULL，或反过来统一为空字符串；但必须在接口契约和数据库约束里明确，不能在不同层采用不同约定。

`COUNT(column)` 不计 NULL，`COUNT(*)` 计行数；`SUM`、`AVG`、`MIN`、`MAX` 忽略 NULL。
空集合的 `SUM` 返回 NULL，不是 0；需要显示 0 时用 `COALESCE(SUM(amount), 0)`。
这些行为让“没有数据”和“数据总和恰好为零”可以区分开。

## 三值逻辑：TRUE、FALSE、UNKNOWN

普通编程语言的布尔值只有 true 和 false；SQL 的比较可以把 NULL 带进来，因此有三种结果：TRUE、FALSE 和 UNKNOWN。
`WHERE` 只保留结果为 TRUE 的行，FALSE 和 UNKNOWN 都会被过滤掉。

典型比较：

```sql
SELECT
  NULL = NULL        AS eq,
  NULL <> NULL       AS ne,
  NULL IS NULL       AS is_null,
  NULL IS DISTINCT FROM NULL AS distinct_from;
```

前两列得到的是 UNKNOWN，而不是 TRUE；`NULL IS NULL` 是 TRUE。
PostgreSQL 的 `IS DISTINCT FROM` 把 NULL 当作可比较的值，判断两个值是否不同；对应的 `IS NOT DISTINCT FROM` 判断是否相同。
处理可空列时它们比直接写 `<>` 更符合业务直觉。

逻辑运算也有边界：

```text
UNKNOWN AND FALSE  → FALSE
UNKNOWN AND TRUE   → UNKNOWN
UNKNOWN OR TRUE    → TRUE
UNKNOWN OR FALSE   → UNKNOWN
NOT UNKNOWN        → UNKNOWN
```

这就是为什么 `WHERE status <> 'CANCELLED'` 不会自动包含 `status IS NULL` 的行：对 NULL 来说比较结果是 UNKNOWN，WHERE 不保留它。
要包含“未设置状态”的行，必须显式写 `WHERE status <> 'CANCELLED' OR status IS NULL`，或者先用 `COALESCE(status, 'UNKNOWN')` 统一分类。

### NOT IN 与 NULL 的陷阱

下面这条查询如果子查询返回了 NULL，结果可能一行都没有：

```sql
SELECT id
FROM rooms
WHERE id NOT IN (
  SELECT room_id FROM bookings WHERE status = 'APPROVED'
);
```

如果 `bookings.room_id` 在结果里有 NULL，`id NOT IN (..., NULL)` 的语义变成“id 与每个值都不相等且与 NULL 无法判断”，整体永远不会是 TRUE。
外键如果设置为 `NOT NULL` 可以避免，但更稳妥的写法是使用 `NOT EXISTS`：

```sql
SELECT r.id
FROM rooms r
WHERE NOT EXISTS (
  SELECT 1
  FROM bookings b
  WHERE b.room_id = r.id AND b.status = 'APPROVED'
);
```

`EXISTS` 只关心子查询有没有行，不受 NULL 比较的三值逻辑影响。
第 77 章会把 `EXISTS` 和子查询放到完整语境里讲。

## COALESCE：取第一个非 NULL

`COALESCE(a, b, c)` 从左到右返回第一个非 NULL 值。
它常用于展示默认值和聚合结果：

```sql
SELECT
  COALESCE(NULLIF(trim(remark), ''), '无备注') AS display_remark,
  count(*) FILTER (WHERE b.status = 'APPROVED') AS approved_count
FROM bookings b
GROUP BY b.room_id;
```

这里先用 `NULLIF(trim(remark), '')` 把纯空白的备注变成 NULL，再交给 `COALESCE` 显示默认文本。
这种组合只负责展示或查询整理，不会改变数据库里存的值；如果业务要求禁止空白备注，应在写入口校验或加检查约束。

不要在 `WHERE` 中把 `COALESCE` 当作万能过滤：

```sql
-- 不推荐：对字段套函数，索引可能无法按原字段使用
SELECT * FROM rooms WHERE COALESCE(status, '') = 'AVAILABLE';
-- 更清晰
SELECT * FROM rooms WHERE status = 'AVAILABLE';
```

如果 `status` 是 `NOT NULL`，就应直接比较，让语义简单且更容易利用索引。
`COALESCE` 的主要用途是处理确实允许 NULL 的业务字段，而不是掩盖模型设计不清。

## NULLIF：相等时变成 NULL

`NULLIF(a, b)` 在 `a = b` 时返回 NULL，否则返回 a。
最常见的用途是避免除零：

```sql
SELECT
  completed_count,
  total_count,
  completed_count::numeric / NULLIF(total_count, 0) AS completion_rate
FROM room_stats;
```

当分母 `total_count` 为 0 时，`NULLIF` 返回 NULL，除法结果也是 NULL，不会触发“division by zero”。
接口层如果希望显示 0%，再用 `COALESCE(..., 0)`；如果要表达“尚未有统计样本”，保留 NULL 反而更诚实。

`NULLIF` 也可以规范化空字符串。
它不会修改表里原数据，只是表达式结果。
若后续写入需要保证非空，请配合 `CHECK` 约束或在应用写入时统一处理。

## 唯一约束和 CHECK 中的 NULL

NULL 在约束中也有特殊行为：

- `UNIQUE` 约束默认允许多个 NULL，因为两个 NULL 不被视为相等；希望“每个用户最多一个空邮箱”时需要部分唯一索引或 `NOT NULL`；
- `CHECK (capacity > 0)` 对 NULL 的结果是 UNKNOWN，而 PostgreSQL 的约束检查接受 TRUE 或 UNKNOWN，不把 NULL 自动当作违规；
- 主键列隐式为 NOT NULL，不能用 NULL 作为主键。

所以“字段可空 + CHECK”不等于“只有合法非空值”。
如果字段必须存在，先写 `NOT NULL`，再写值域检查：

```sql
ALTER TABLE rooms
  ADD CONSTRAINT rooms_capacity_check CHECK (capacity > 0);
```

如果 `capacity` 已有 NOT NULL，这条约束才会把空值挡在外面。
设计接口时，可空字段要明确表示可选或尚未发生；不要用 `''` 或 `0` 代替所有未知状态。

## NULL 在比较、排序和聚合中的表现

`NULL` 的含义是“未知”或“不适用”，不是一个特殊字符串。
`NULL = NULL` 的结果是 UNKNOWN，不会进入 `WHERE` 的 TRUE 分支，所以判断必须使用 `IS NULL` 或 `IS NOT NULL`；`NULL <> 'x'` 同样是 UNKNOWN。
`IS DISTINCT FROM` 把 NULL 当作一个可比较的值：`NULL IS DISTINCT FROM NULL` 为 FALSE，`NULL IS DISTINCT FROM 'x'` 为 TRUE，适合需要把“未知”和“不同”统一处理的场景。

`ORDER BY` 默认把 NULL 当作比非 NULL 更大（`NULLS LAST` 升序时在后，降序时在前），可以用 `NULLS FIRST`/`NULLS LAST` 明确。
聚合函数通常忽略 NULL：`COUNT(*)` 统计行数，`COUNT(col)` 只统计非 NULL 值，`SUM`/`AVG` 忽略 NULL，`AVG` 的分母不包含 NULL 行。
没有匹配行时 `SUM` 可能返回 NULL，报表展示为 0 要用 `COALESCE(SUM(...), 0)`，但要先确认“没有数据”和“数据加起来是 0”的业务含义不同。

`GROUP BY` 会把所有 NULL 分到同一个组，`DISTINCT` 也把多个 NULL 视为相同；这与 `=` 的三值逻辑不同。
`NOT IN (子查询)` 在子查询包含 NULL 时可能整体不返回任何行，因为 `x = NULL` 是 UNKNOWN，否定仍是 UNKNOWN。
需要排除不存在的关联时优先使用 `NOT EXISTS`，它对 NULL 更稳健。
唯一约束一般允许多个 NULL，需要“非空且唯一”时显式加 `NOT NULL`，需要完全排除重复 NULL 时可用部分唯一索引或 `NULLS NOT DISTINCT`（PostgreSQL 15+ 支持）。
`CHECK (col IN (...))` 也会让 NULL 通过，因为 UNKNOWN 不被 CHECK 拒绝；若业务要求必填，应同时加 `NOT NULL`。

## 用一张小表观察 UNKNOWN

先准备可空列：

```sql
DROP TABLE IF EXISTS demo_nullable_rooms;

CREATE TABLE demo_nullable_rooms (
  id integer PRIMARY KEY,
  name text,
  capacity integer
);

INSERT INTO demo_nullable_rooms (id, name, capacity)
VALUES
  (1, '青松厅', 8),
  (2, '海风厅', NULL),
  (3, NULL, 6);
```

`capacity IS NULL` 能找到第二行：

```sql
SELECT id, name, capacity
FROM demo_nullable_rooms
WHERE capacity IS NULL;
```

不能用 `capacity = NULL`：

```sql
SELECT id
FROM demo_nullable_rooms
WHERE capacity = NULL;
```

这条查询不会返回结果。

`NULL = NULL` 的结果也是 `UNKNOWN`，不是 `TRUE`。

判断已知值：

```sql
SELECT id, capacity
FROM demo_nullable_rooms
WHERE capacity IS NOT NULL;
```

## AND、OR 与 NOT 遇到 UNKNOWN

三值逻辑真值表：

| A | B | A AND B | A OR B |
| --- | --- | --- | --- |
| TRUE | TRUE | TRUE | TRUE |
| TRUE | FALSE | FALSE | TRUE |
| TRUE | UNKNOWN | UNKNOWN | TRUE |
| FALSE | FALSE | FALSE | FALSE |
| FALSE | UNKNOWN | FALSE | UNKNOWN |
| UNKNOWN | UNKNOWN | UNKNOWN | UNKNOWN |

`TRUE OR UNKNOWN` 一定是 `TRUE`。

`FALSE AND UNKNOWN` 一定是 `FALSE`。

所以有些表达式可以提前确定结果。

`NOT UNKNOWN` 仍然是 `UNKNOWN`。

`WHERE` 只保留结果为 `TRUE` 的行。

结果为 `FALSE` 或 `UNKNOWN` 都排除。

这解释了一个常见错误：

```sql
SELECT id, capacity
FROM demo_nullable_rooms
WHERE capacity <> 8;
```

容量为 NULL 的行不会出现。

如果业务要“容量不是 8 或未填写”，应明确：

```sql
SELECT id, capacity
FROM demo_nullable_rooms
WHERE capacity <> 8 OR capacity IS NULL;
```

也可以：

```sql
WHERE capacity IS DISTINCT FROM 8;
```

`IS DISTINCT FROM` 把 NULL 当作可比较状态，两个 NULL 不视为不同。

需要与普通等号相同的 NULL 语义时：

```sql
WHERE capacity IS NOT DISTINCT FROM 8;
```

## `COUNT(*)` 与 `COUNT(列)`

```sql
SELECT
  COUNT(*) AS row_count,
  COUNT(capacity) AS known_capacity_count
FROM demo_nullable_rooms;
```

`COUNT(*)` 统计行数。

`COUNT(capacity)` 只统计 `capacity IS NOT NULL` 的行数。

结果分别是 3 和 2。

`SUM`、`AVG`、`MIN`、`MAX` 都忽略 NULL。

所有值都是 NULL 时：

```sql
SELECT SUM(capacity), AVG(capacity)
FROM demo_nullable_rooms
WHERE id = 2;
```

结果是 NULL。

不是 0。

统计接口要决定“没有值”显示 `null` 还是 0。

不要直接用 `COALESCE(SUM(...), 0)` 掩盖数据缺失和真实 0 的区别。

如果业务就是“没有就显示 0”，可以显式转换。

## `COALESCE` 的常见用途

取第一个非 NULL：

```sql
SELECT id, COALESCE(capacity, 0) AS capacity
FROM demo_nullable_rooms;
```

多个备用字段：

```sql
SELECT
  COALESCE(display_name, nickname, email, '匿名用户') AS label
FROM booking.users;
```

所有参数都为 NULL 结果是 NULL。

`COALESCE` 按顺序短路，不需要计算后面的表达式确定已找到值时，数据库可以避免不必要计算。

常见错误是：

```sql
COALESCE(capacity, '')
```

整数和空字符串不能混成同一类型。

要么转成文本，要么给整数默认值：

```sql
COALESCE(capacity, 0)
```

`COALESCE` 不会把空字符串 `''` 当 NULL。

如果需求同时处理 NULL 和空字符串：

```sql
COALESCE(NULLIF(trim(name), ''), '未命名')
```

这明确表达了“空白也视为没有值”。

## `NULLIF` 避免除零和表达“没有差异”

```sql
SELECT
  id,
  completed_count,
  total_count,
  completed_count * 100.0 / NULLIF(total_count, 0) AS percent
FROM demo_counts;
```

`total_count = 0` 时，`NULLIF(total_count, 0)` 变成 NULL。

除以 NULL 得到 NULL，不会抛除零错误。

调用方需要把 NULL 解释为“没有可计算比例”。

`NULLIF(a, b)` 在 `a = b` 时返回 NULL，否则返回 `a`。

常用于防止敏感值两边相同：

```sql
SELECT NULLIF(new_value, old_value) AS changed_value;
```

或者把默认占位值当成没有输入：

```sql
COALESCE(NULLIF(input.location, ''), stored.location)
```

这也说明 `COALESCE` 与 `NULLIF` 经常配合使用。

## NULL 在唯一约束里

```sql
CREATE TABLE demo_unique_email (
  id integer PRIMARY KEY,
  email text UNIQUE
);

INSERT INTO demo_unique_email VALUES (1, NULL);
INSERT INTO demo_unique_email VALUES (2, NULL);
```

两行都能插入。

普通唯一约束把 NULL 看作互不相等。

PostgreSQL 15 以后还支持：

```sql
UNIQUE NULLS NOT DISTINCT (email)
```

此时最多只允许一行 NULL。

业务规则是“可选，但最多一个用户没有邮箱”时，需要后者。

需求通常更可能是“未填写邮箱的人都允许”，因此默认行为反而合适。

但安全相关字段如刷新令牌的已使用时间，需要唯一约束时就要检查 NULL 语义。

## NULL 在排序和 JSON 中

`ORDER BY capacity` 默认 NULL 在升序最后。

需要固定位置时：

```sql
ORDER BY capacity ASC NULLS FIRST, id ASC;
```

接口返回 JSON 时，数据库 NULL 通常变成 JSON `null`。

这会影响 TypeScript 类型：

```ts
capacity: number | null
```

不要把数据库可空列声明成 `number` 然后靠 `!` 消除警告。

要么在 SQL 中用 `COALESCE` 明确默认值。

要么让 API 类型包含 `null`。

两种选择都要和前端约定。

## 三值逻辑与 CHECK 约束

`CHECK` 约束只有在表达式求值为 `FALSE` 时才拒绝。

求值为 `UNKNOWN` 时不会失败。

因此：

```sql
capacity integer CHECK (capacity > 0)
```

`capacity` 为 NULL 时可以插入。

如果列允许 NULL 且业务也允许未知容量，这没问题。

如果不允许，只需增加 `NOT NULL`：

```sql
capacity integer NOT NULL CHECK (capacity > 0)
```

不要把 `CHECK (capacity IS NULL OR capacity > 0)` 当成 `NOT NULL` 替代。

它允许 NULL。

## 应用层可选值怎样建模

三种状态要分清：

1. 字段没有提供；
2. 字段明确提供了值；
3. 字段明确要求清空。

创建会议室：

```text
未提供 equipment -> 使用默认空数组
提供 [] -> 空数组
```

更新备注：

```text
未提供 remark -> 不修改原值
提供 '' -> 明确写成空字符串
提供 null -> 清空为未知
```

如果业务不区分空字符串和未知，应统一规范成一种表示。

不要一半接口用 NULL、一半接口用 `''`，让查询到处写兼容逻辑。

## 用 CASE 处理跨类型显示

```sql
SELECT
  id,
  CASE
    WHEN capacity IS NULL THEN '容量未知'
    WHEN capacity < 6 THEN '小会议室'
    WHEN capacity < 12 THEN '中型会议室'
    ELSE '大型会议室'
  END AS size_label
FROM demo_nullable_rooms;
```

`CASE` 按顺序判断，第一个满足条件的分支生效。

它避免用嵌套 `COALESCE` 猜测业务显示。

注意 `WHEN` 条件遇到 NULL 同样需要显式 `IS NULL`。

## 排查 NULL 相关错误

条件明明写了却被排除：

```sql
WHERE capacity <> 100
```

先查 `capacity IS NULL`。

汇总结果比预期少，检查聚合函数是否忽略 NULL。

唯一约束允许多行 NULL，确认这是否符合业务。

接口返回 `null` 但前端类型只接受数字，修复 API 类型或定义业务默认值。

不要用 `COALESCE` 把所有 NULL 悄悄变成 0 后继续计算比例和平均值。

![WHERE 过滤会把 UNKNOWN 行排除，只有 TRUE 的行进入结果表](../assets/18-sql-select.png)

*图 03.29-2：SQL 的 WHERE 只保留 TRUE；NULL 比较结果为 UNKNOWN，因此必须使用 IS NULL 等明确判断。*

## 把可空语义写进 TypeScript 类型

数据库列允许 NULL，查询结果类型就必须允许 `null`：

```ts
interface RoomRow {
  id: string;
  capacity: number | null;
  remark: string | null;
}
```

过滤空值：

```ts
const knownCapacities = rooms
  .map((room) => room.capacity)
  .filter((value): value is number => value !== null);
```

不要用 `Number(room.capacity)` 把 NULL 转成 0。

这会把“容量未知”误写成“容量为零”。

接口需要无空值时，在 Service 中按业务决定是否拒绝、排除或提供默认值。

这个决定要写进响应 Schema 和接口文档。

## 核对条件中的逻辑关系

需求“容量至少 8，且状态可用”：

```sql
WHERE capacity >= 8
  AND status = 'AVAILABLE'
```

如果容量允许 NULL，第一条条件结果可能是 UNKNOWN。

整个 AND 只有在另一侧为 FALSE 时确定 FALSE，否则仍是 UNKNOWN。

WHERE 只接收 TRUE。

因此 NULL 容量不会返回。

需求如果允许未知容量，需要明确写：

```sql
WHERE (capacity >= 8 OR capacity IS NULL)
  AND status = 'AVAILABLE'
```

不要把业务判断隐藏在 `COALESCE(capacity, 8)` 中。

它会把未知值伪装成刚好满足条件。

## 空结果与 NULL 值

查询没有返回行，结果表为空。

查询返回一行但某列未知，列值是 NULL。

两者不是同一概念。

`SELECT capacity FROM rooms WHERE false` 是空结果。

`SELECT NULL::integer AS capacity` 是一行结果，列值为 NULL。

接口空数组和字段 `null` 要分别处理。

分页总数 0 与统计值未知也不同。

## 设计接口时要明确是否允许清空

更新请求只包含需要修改的字段。

没有出现的键与显式 `null` 必须区分：

```ts
const payload: {
  remark?: string | null;
} = {};

if (Object.hasOwn(input, 'remark')) {
  payload.remark = input.remark ?? null;
}
```

如果 `remark` 没出现，数据库列不更新。

如果出现且为 `null`，表示清空备注。

数据库更新时仍要使用动态构造的列清单。

不能把 `undefined` 当成 UPDATE 的值。

```sql
UPDATE booking.bookings
SET remark = $2
WHERE id = $1
RETURNING id, remark;
```

`$2` 是 NULL 时有意义。

没有要修改的字段时，不要执行空的 UPDATE。

接口文档要说明空字符串和 NULL 的差异。

否则前端会用空字符串清空，后端却按未知值解释。

## 汇总查询中的 NULL 检查

统计平均容量：

```sql
SELECT
  COUNT(*) AS all_rooms,
  COUNT(capacity) AS known_rooms,
  AVG(capacity) AS average_capacity
FROM booking.rooms;
```

如果业务要求未知容量不参与平均值，这条查询正好。

如果业务要求把未知值当 0，需要显式：

```sql
AVG(COALESCE(capacity, 0))
```

两种结果完全不同。

必须在报表说明中写清口径。

## 查询 JSON 字段时的空值

JSONB 中缺少键和显式 `null` 也不同：

```sql
SELECT
  payload ? 'remark' AS has_key,
  payload ->> 'remark' AS remark_text
FROM demo_json;
```

缺少键时 `remark_text` 是 NULL。

显式 JSON null 也返回 SQL NULL。

如果需要区分，要结合 `?` 或 `payload @> '{"remark": null}'`。

不要看到结果 NULL 就断言 JSON 里从未出现该键。

## 本章小结

NULL 表示缺值或未知，空字符串和 0 都是已知值；SQL 比较会产生 TRUE、FALSE、UNKNOWN 三值结果，WHERE 只保留 TRUE。
判断 NULL 使用 `IS NULL`、`IS DISTINCT FROM` 或 `EXISTS`，不要用 `= NULL` 和带 NULL 的 `NOT IN`。
`COALESCE` 选第一个非 NULL 值，`NULLIF` 在相等时制造 NULL；它们适合处理和展示，而数据的非空约束仍应交给数据库模式。

## 参考链接

- [PostgreSQL 17：Comparison Functions and Operators](https://www.postgresql.org/docs/17/functions-comparison.html)
- [PostgreSQL 17：Conditional Expressions](https://www.postgresql.org/docs/17/functions-conditional.html)
- [PostgreSQL 17：Constraints](https://www.postgresql.org/docs/17/ddl-constraints.html)
- [菜鸟教程：SQL NULL 值](https://www.runoob.com/sql/sql-null-values.html)

---

← [第 72 章 数据类型、默认值、建表、约束与外键删除行为](72-数据类型建表与约束.md) · [返回教程目录](../README.md) · [第 74 章 INSERT、UPDATE、DELETE、RETURNING 与 ON CONFLICT](74-增删改与RETURNING.md) →
