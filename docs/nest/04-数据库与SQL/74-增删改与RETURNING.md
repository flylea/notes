# 第 74 章 INSERT、UPDATE、DELETE、RETURNING 与 ON CONFLICT

表建好后，最常见的操作是写入一条记录、查一组符合条件的行、修改状态、删除不再需要的行。
CRUD 语句本身不难，真正容易出错的是漏写 `WHERE`、忘记 `NULL` 的比较规则，以及把“影响零行”误当成“执行成功”。

![INSERT、UPDATE、DELETE 的安全边界与 RETURNING](../assets/21-dml-returning.png)

*图 1：写操作先限定影响范围，再用 RETURNING 取回数据库生成的值；ON CONFLICT 必须依赖已有唯一约束。*

## INSERT：写入并取回结果

插入用户和会议室：

```sql
INSERT INTO users (name, email, password_hash, role)
VALUES
  ('管理员', 'admin@example.com', 'scrypt-demo-hash', 'ADMIN'),
  ('张三', 'zhangsan@example.com', 'scrypt-demo-hash', 'USER');

INSERT INTO rooms (name, capacity, location, equipment)
VALUES
  ('青松厅', 8, '三层东侧', ARRAY['电视', '白板']),
  ('海风厅', 12, '五层南侧', ARRAY['投影']);
```

没有列出的字段使用默认值，例如 `id` 由 `gen_random_uuid()` 生成，`status` 使用 `AVAILABLE`，`created_at` 使用 `now()`。
如果要拿到数据库生成的值，使用 `RETURNING`：

```sql
INSERT INTO rooms (name, capacity, location)
VALUES ('星河厅', 6, '二层')
RETURNING id, name, created_at;
```

插入成功后会返回新记录的字段：

```text
                  id                  |  name  |          created_at
--------------------------------------+--------+-------------------------------
 8b31...                              | 星河厅 | 2026-12-25 10:05:00+08
```

插入预订时，外键值用子查询取出现有的用户和房间 ID：

```sql
INSERT INTO bookings (user_id, room_id, start_time, end_time, remark)
SELECT u.id, r.id, '2026-12-26 09:00+08', '2026-12-26 10:00+08', '周会'
FROM users u, rooms r
WHERE u.email = 'zhangsan@example.com'
  AND r.name = '青松厅'
RETURNING id, status, start_time, end_time;
```

这条插入同时检查了外键、时间区间和状态默认值。
如果用户或房间不存在，`SELECT` 返回零行，`INSERT` 也写入零行；接口层面需要判断是否写入成功并返回 404，不能把零行当成创建成功。

## SELECT：只取需要的列

读取可用会议室：

```sql
SELECT id, name, capacity, location
FROM rooms
WHERE status = 'AVAILABLE'
ORDER BY capacity DESC, name ASC
LIMIT 10 OFFSET 0;
```

`WHERE` 在分组之前筛选行，`ORDER BY` 决定结果顺序，`LIMIT` 和 `OFFSET` 控制分页。
分页要有稳定的次级排序，例如 `ORDER BY created_at DESC, id DESC`，否则同一时间创建的两行在不同页可能重复或遗漏。

`SELECT *` 方便临时观察，不适合接口查询。
它会把未来新增的列、密码哈希或大字段一起带出来，也会让数据库无法利用只覆盖必要列的索引。
接口需要哪些字段，就显式列出哪些字段。

## UPDATE 和 DELETE：先确认影响范围

修改一条预订的状态：

```sql
UPDATE bookings
SET status = 'APPROVED', updated_at = now()
WHERE id = '...'
RETURNING id, status, updated_at;
```

删除一条没有关联数据的会议室：

```sql
DELETE FROM rooms
WHERE id = '...'
RETURNING id, name;
```

`UPDATE` 和 `DELETE` 的 `WHERE` 决定影响哪些行。
漏写 `WHERE` 会修改或删除整张表，这是危险操作。
执行前可以先在事务里确认影响范围：

```sql
BEGIN;
UPDATE rooms SET status = 'MAINTENANCE' WHERE name = '星河厅';
SELECT name, status FROM rooms WHERE name = '星河厅';
-- 确认无误后 COMMIT；发现不对就 ROLLBACK。
ROLLBACK;
```

`ROLLBACK` 会撤销事务中尚未提交的修改。
生产数据没有“撤销键”，批量修改前应备份并确认 `WHERE` 条件。
接口收到零行更新或零行删除时，通常应返回 404，而不是返回 200 和空对象。

## NULL：未知值不等于空字符串

`avatar_url` 和 `remark` 允许为空。
SQL 中的 `NULL` 表示未知或缺失，它和空字符串 `''` 不同。
比较 `remark = NULL` 不会得到真，结果仍是未知；必须使用 `IS NULL` 或 `IS NOT NULL`。

```sql
SELECT COUNT(*) AS total,
       COUNT(remark) AS with_remark
FROM bookings;
```

`COUNT(*)` 统计行数，`COUNT(remark)` 只统计非 `NULL` 值。
需要给缺失值一个展示默认值时，用 `COALESCE`：

```sql
SELECT id, COALESCE(remark, '未填写备注') AS remark
FROM bookings;
```

`NULLIF(value, '')` 可以把空字符串转换成 `NULL`。
`NOT IN` 子查询里如果包含 `NULL`，比较结果会变成未知，查询常常得到零行；需要排除缺失值时加 `WHERE ... IS NOT NULL`，或者改用 `NOT EXISTS`。

排序时 PostgreSQL 默认把 `NULL` 放在升序结果末尾、降序结果开头。
需要固定位置时写 `ORDER BY remark NULLS LAST`。
接口返回可选字段前，明确它是 `null`、空字符串还是不返回，避免前端分别处理三种“没有”。

如果更新后查询不到刚写入的行，先检查 `WHERE` 中的时间是否因时区发生偏移，再检查外键关联是否真的匹配。
两条插入语句之间要确认目标行存在；`RETURNING` 没有返回行时，不要继续假设写入成功。

现在你可以完成基本的增删改查，并正确处理缺失值。
下一章会把多张表连接起来，计算每个房间的预订数量和用户的预订明细。

## RETURNING 与 ON CONFLICT

`RETURNING` 让写语句把数据库生成的值返回给调用方，不必写一条语句后再 SELECT：

```sql
INSERT INTO rooms (id, name, capacity, location)
VALUES (gen_random_uuid(), '青松厅', 8, '二层')
RETURNING id, name, capacity, created_at;
```

UPDATE 和 DELETE 也可以使用 `RETURNING`。
例如取消一条预订并返回修改后的状态：

```sql
UPDATE bookings
SET status = 'CANCELLED'
WHERE id = '<booking-id>' AND status IN ('PENDING', 'APPROVED')
RETURNING id, status, updated_at;
```

如果查询返回零行，Service 应判断是没有匹配还是已经处于目标状态，不要把“数据库没有报错”当作“更新成功”。
批量更新前先用相同 `WHERE` 执行 SELECT 预览，并在事务中确认影响行数。

`ON CONFLICT` 只对已经存在的唯一约束或排他约束生效。
按邮箱注册时：

```sql
INSERT INTO users (id, name, email, password_hash)
VALUES (gen_random_uuid(), '林岚', 'lin@example.com', '<hash>')
ON CONFLICT (email) DO NOTHING
RETURNING id, email;
```

如果邮箱不存在，返回新行；如果已经存在，`DO NOTHING` 不返回行，Service 可据此转换成 409。
`ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name` 可以更新冲突行，但必须先确认业务确实允许覆盖，不能把任意用户提交都当作 upsert。
PostgreSQL 还支持按部分索引或约束名指定冲突目标，具体名称要与建表时的约束一致。

## 写入操作要和事务、影响行数一起看

`INSERT`、`UPDATE`、`DELETE` 默认在自动提交事务中执行，多条语句需要原子性时显式 `BEGIN` 和 `COMMIT`。
PostgreSQL 的 `UPDATE` 返回受影响行数，应用要根据行数判断记录是否存在或状态是否仍可变更：更新一条已被取消的预订 `WHERE id = $1 AND status = 'PENDING'` 如果影响 0 行，就不能当成成功。
`RETURNING` 在更新或删除后直接返回列值，适合把新状态、ID 或时间戳交给后续逻辑，但返回的数据仍然要经过权限和 DTO 处理，不能把整行敏感字段直接暴露给客户端。

批量更新不要忘记 `WHERE`，在生产执行前先用相同条件 `SELECT COUNT(*)` 或 `LIMIT` 预览影响范围。
`UPDATE ... FROM` 和 `DELETE ... USING` 可以从其他表取得条件，但要注意多表匹配导致同一行被更新多次的不确定性。
需要幂等插入时，`INSERT ... ON CONFLICT (email) DO NOTHING RETURNING id` 能返回冲突时无结果，应用再查询已有记录；`DO UPDATE` 更新 `updated_at` 或计数时要避免覆盖并发写入的字段。
冲突目标必须有匹配的唯一索引或约束，不是任意列都能写进 `ON CONFLICT`。

## 迁移式写入也遵循先约束后数据

数据修复脚本往往要求可回滚、可审计、可重复。
先把要修改的行和旧值保存到备份表或日志，再在一个事务中执行更新，最后核对影响行数；脚本带固定条件或批次边界，避免一次锁住全表。
不要用 `TRUNCATE` 清空仍被外键引用的表，也不要为了重置开发数据直接删除生产卷。
ORM 中的 `create`、`update`、`delete` 只是这些 SQL 的封装，事务、约束、影响行数和错误映射仍要由业务代码显式处理。

## INSERT 的完整写法

单行写入：

```sql
INSERT INTO booking.rooms
  (name, capacity, location, equipment, status)
VALUES
  ('青松厅', 8, '三层东侧', ARRAY['投影仪', '白板'], 'AVAILABLE')
RETURNING
  id,
  name,
  capacity,
  location,
  equipment,
  status,
  created_at;
```

列清单决定值的顺序。

不要依赖表定义中的物理列顺序。

表以后新增列时，没有列清单的 INSERT 可能立刻失败或把值写错位置。

`RETURNING` 返回数据库实际写入后的值。

包括默认生成的 `id`、`status` 和时间戳。

应用不需要再发一条 SELECT 才能知道新行 ID。

这个组合在同一个 SQL 中完成，返回值与本次插入对应。

### 多行写入

```sql
INSERT INTO booking.rooms
  (name, capacity, location)
VALUES
  ('青松厅', 8, '三层东侧'),
  ('海风厅', 12, '五层南侧'),
  ('星光厅', 6, '三层西侧')
RETURNING id, name;
```

任何一行违反约束时，整条语句默认失败。

不会留下“成功的前两行”。

如果业务需要逐行保留成功结果，就拆成多个语句并逐条处理错误。

同时要在应用层决定这是批量原子操作还是部分成功操作。

### `DEFAULT VALUES`

表所有列都有默认值时：

```sql
INSERT INTO booking.rooms
DEFAULT VALUES
RETURNING *;
```

实际业务很少整行默认。

更常见的是省略部分列：

```sql
INSERT INTO booking.rooms (name, capacity, location)
VALUES ('远山厅', 20, '一层大厅')
RETURNING id, status, equipment;
```

`status`、`equipment` 等列使用默认值。

## 批量写入要限制规模

一次插入几百条比发几千次单行 INSERT 少很多网络往返。

但批次不能无限大。

它会影响：

- 单个 SQL 文本长度；
- 参数个数；
- 事务持锁时间；
- 一条失败时整批回滚的范围。

通常以可预测的大小分批，例如每批 500 行。

批次边界由应用配置决定，不是数据库固定数字。

大批量导入还要考虑临时关闭非必要触发的风险。

本教程主业务不通过关闭约束换取导入速度。

## `UPDATE` 必须写 WHERE

```sql
UPDATE booking.rooms
SET
  capacity = 10,
  updated_at = now()
WHERE id = 1
RETURNING id, capacity, updated_at;
```

`WHERE id = 1` 把影响范围限定到一行。

没有 WHERE 会更新整张表。

`RETURNING` 可以确认实际更新后的值。

如果 `id` 不存在，`RETURNING` 不会返回行。

应用可以据影响行数或返回行判断是否为 404。

### 更新表达式读取旧值

```sql
UPDATE booking.rooms
SET capacity = capacity + 1
WHERE id = 1
RETURNING capacity;
```

右侧 `capacity` 是当前行的旧值。

结果是原子加一。

应用先 SELECT 再写回：

```text
读 8 -> 应用计算 9 -> UPDATE SET capacity = 9
```

两个并发请求可能都读到 8 然后都写 9，结果少加一次。

直接在数据库表达式里 `capacity + 1` 可以减少这类丢失更新。

业务状态迁移也应在 WHERE 中带当前状态：

```sql
UPDATE booking.bookings
SET
  status = 'APPROVED',
  approved_at = now()
WHERE id = $1
  AND status = 'PENDING'
RETURNING id, status, approved_at;
```

返回零行表示预订不存在，或者状态已经不是 PENDING。

应用不能只看“语句没报错”就认为审批成功。

## `DELETE` 与软删除

物理删除：

```sql
DELETE FROM booking.rooms
WHERE id = $1
RETURNING id, name;
```

返回行说明删除发生。

零行说明没有匹配记录。

外键 `ON DELETE RESTRICT` 仍会阻止删除有预订的房间。

如果业务要保留历史，物理删除不合适。

可以增加 `deleted_at timestamptz`：

```sql
UPDATE booking.rooms
SET deleted_at = now()
WHERE id = $1
  AND deleted_at IS NULL
RETURNING id, deleted_at;
```

查询列表默认过滤：

```sql
WHERE deleted_at IS NULL
```

软删除会让唯一约束、关联查询和索引变复杂。

必须在建模时统一决定，不要一半接口物理删除，一半接口软删除。

## `UPDATE ... FROM` 批量修正

```sql
UPDATE booking.bookings AS b
SET status = 'CANCELLED'
FROM booking.users AS u
WHERE u.id = b.user_id
  AND u.deleted_at IS NOT NULL
  AND b.status IN ('PENDING', 'APPROVED')
RETURNING b.id;
```

`FROM` 提供额外关系表。

`WHERE` 将目标行与来源行关联。

执行前先用同条件 SELECT 检查影响范围：

```sql
SELECT b.id, b.status
FROM booking.bookings AS b
JOIN booking.users AS u ON u.id = b.user_id
WHERE u.deleted_at IS NOT NULL
  AND b.status IN ('PENDING', 'APPROVED');
```

确认数量与抽样结果后再执行 UPDATE。

批量修改生产数据应在受控事务中完成并保留操作记录。

## `ON CONFLICT` 的两种动作

忽略冲突：

```sql
INSERT INTO booking.rooms
  (id, name, capacity, location)
VALUES
  (1, '青松厅', 8, '三层东侧')
ON CONFLICT (id) DO NOTHING
RETURNING id;
```

如果冲突，不返回行。

需要区分“插入成功”和“已存在”。

更新冲突行：

```sql
INSERT INTO booking.rooms
  (id, name, capacity, location)
VALUES
  (1, '青松厅', 10, '三层东侧')
ON CONFLICT (id)
DO UPDATE SET
  name = EXCLUDED.name,
  capacity = EXCLUDED.capacity,
  location = EXCLUDED.location,
  updated_at = now()
RETURNING id, name, capacity;
```

`EXCLUDED` 指本次尝试插入的行。

`DO UPDATE` 仍然必须遵守 CHECK、外键和唯一约束。

不要对业务唯一键做无条件覆盖。

先确认当前值允许被新请求替换。

并发 upsert 可能锁定同一行。

竞争激烈时要评估等待和重试。

## `RETURNING` 不是 SELECT 触发器

`RETURNING` 只返回当前语句影响的行。

它不会返回未被更新或删除的行。

`UPDATE` 没有匹配行时不会返回旧行。

如果应用需要判断“不存在”还是“值未变化”，要另外设计：

- 值确实变化时返回一行；
- WHERE 匹配但 SET 值相同，某些数据库仍可返回行；
- 不存在时返回零行；
- 当前用户无权看到该行时返回零行。

不要仅凭零行区分所有情况。

先查询当前行状态，或在事务中使用正确的锁和条件更新。

## DML 与事务的边界

一次创建预订可能包含：

1. 锁定会议室；
2. 检查时间冲撞；
3. 插入预订；
4. 插入审计；
5. 返回创建结果。

只有全部提交才算创建成功。

在 `psql` 中：

```sql
BEGIN;

-- 在事务里执行检查与写入

COMMIT;
```

发生约束冲突后：

```text
ERROR: ...
```

当前事务进入中止状态。

需要：

```sql
ROLLBACK;
```

应用层的 `db.transaction()` 会自动处理回滚和释放连接。

不要把 `BEGIN`、`COMMIT` 写在多个不相关的 HTTP 请求处理函数中。

事务必须和一次业务调用栈对齐。

## DML 返回结果怎样映射到 Service

创建成功时返回新行。

更新成功返回更新后的行。

删除成功可以返回删除摘要。

Service 的统一形状：

```ts
type MutationResult<T> =
  | { found: true; value: T }
  | { found: false };
```

数据库层把零行映射为 `found: false`。

Service 再决定这个操作应该抛 404 还是 409。

Controller 不直接检查数据库影响行数。

这样换成 Prisma 8 时，业务方法签名可以保持。

## 写操作失败排查顺序

违反唯一约束，先检查业务键和现有记录。

违反外键，确认目标父记录存在且没有删除。

违反 CHECK，检查列规则和输入转换。

更新影响 0 行，检查 WHERE 是否太窄、行是否不存在或并发修改了状态。

删除被阻止，先查子表引用。

大量误更新，先回滚整笔事务，不要继续逐条修复。

写操作先限定范围、再观察返回、再提交。

![应用把数据库写入表达式、约束结果和返回行转换为业务结果](../assets/31-system-architecture.png)

*图 03.30-2：SQL 执行发生在 PostgreSQL；应用服务负责组织业务事务并把返回行或约束错误转换成 API 结果。*

## 把返回行交给 Service 判断

创建方法拿到的就是新行：

```ts
const booking = await insertBooking(input);
return toBookingResponse(booking);
```

更新方法根据返回结果决定业务结果：

```ts
const updated = await approvePending(db, bookingId, adminId);
if (!updated) {
  const current = await findBooking(db, bookingId);
  if (!current) {
    throw new NotFoundException('预订不存在');
  }
  throw new ConflictException('当前状态不能审批');
}
return updated;
```

两条查询最好仍在同一个事务或一致性快照里。

否则“先更新零行，再查询时又不存在”可能来自并发删除。

响应字段只映射安全列。

## 写入接口的参数边界

INSERT 的参数数量、列类型和最大批次都要限制：

```text
name: text，最大 50
capacity: integer，1 到 200
equipment: 数组最多 20 项
每批写入: 最多 500 行
```

数据库约束是最终保护。

应用 Schema 负责提前给出字段错误。

批量导入任务在调用 SQL 前先完成整批验证。

任何一条格式错误都应在写入前被发现。

数据库约束错误则作为最后防线记录日志。

## 在事务中观察影响行数

```sql
BEGIN;

UPDATE booking.bookings
SET status = 'APPROVED'
WHERE id = $1
  AND status = 'PENDING'
RETURNING id, status;

COMMIT;
```

如果返回一行，审批成功。

如果返回零行，不要继续写审计。

先在同一事务中查询：

```sql
SELECT id, status
FROM booking.bookings
WHERE id = $1;
```

没有记录映射为 404。

有记录但状态不符合映射为 409。

不要用“更新语句没有报错”判断业务成功。

## 写入前后的对照

批量状态修正前：

```sql
SELECT status, COUNT(*)
FROM booking.bookings
GROUP BY status
ORDER BY status;
```

执行受控更新后再次统计。

确认总数不变，只是目标状态之间转移。

如果总数减少，检查是否误用 DELETE。

如果状态不符合业务，回滚并缩小 WHERE。

## 批量导入失败时的范围

一条多行 INSERT 是单条语句。

任何一行失败，整条语句撤销。

这样能保证一个批次的一致性。

应用若要报告具体失败行，需要拆成逐行事务或先把错误映射到行号。

不要为了知道哪行出错就自动改成部分成功。

批量导入接口要提前声明原子性或部分成功策略。

前端提示也要与策略一致。

## 本章小结

`INSERT` 可以配合 `RETURNING` 取回数据库生成的值，`SELECT` 应显式选择需要的列并设置稳定排序。
`UPDATE` 和 `DELETE` 必须先确认 `WHERE` 的影响范围，接口要区分影响零行和成功。
`NULL` 使用 `IS NULL` 判断，`COUNT(列)` 会跳过空值，`NOT IN` 遇到 `NULL` 时要特别小心。

## 参考链接

- [PostgreSQL INSERT](https://www.postgresql.org/docs/17/sql-insert.html)
- [PostgreSQL SELECT](https://www.postgresql.org/docs/17/sql-select.html)
- [PostgreSQL UPDATE](https://www.postgresql.org/docs/17/sql-update.html)
- [PostgreSQL DELETE](https://www.postgresql.org/docs/17/sql-delete.html)
- [PostgreSQL NULL Values](https://www.postgresql.org/docs/17/functions-comparisons.html)

---

← [第 73 章 NULL、空字符串、三值逻辑、COALESCE 与 NULLIF](73-NULL与三值逻辑.md) · [返回教程目录](../README.md) · [第 75 章 函数、CASE、GROUP BY、HAVING 与聚合](75-函数分组与聚合.md) →
