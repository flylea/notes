# 第 92 章 分页、聚合、SQL Builder、原生 SQL 与预处理语句

列表接口刚上线时返回 20 条会议室很快。
数据增加到几万条后，同样的接口开始变慢，有时是一次取回全部字段，有时是每个父行都补查一次子表。
Prisma 8 提供显式投影、分页、聚合和 SQL builder，性能问题仍要回到查询形状和数据库计划。

![ORM 与手写 SQL 共同映射到关系数据库](../assets/15-orm-mapping.png)

*图 1：ORM、SQL builder 和原始 SQL 只是表达查询的不同入口，最终仍由 PostgreSQL 执行连接、排序和聚合。*

## 控制返回字段和分页

只选择接口真正需要的字段：

```ts
const rooms = await db.orm.public.Room
  .where({ status: 'AVAILABLE' })
  .select('id', 'name', 'capacity', 'location')
  .orderBy((room) => room.name.asc())
  .limit(20)
  .offset(0)
  .all();
```

分页接口同时取列表和总数：

```ts
const filtered = db.orm.public.Room.where({ status: 'AVAILABLE' });

const [items, total] = await Promise.all([
  filtered
    .select('id', 'name', 'capacity')
    .orderBy((room) => room.name.asc())
    .limit(pageSize)
    .offset((page - 1) * pageSize)
    .all(),
  filtered.aggregate((aggregate) => ({ total: aggregate.count() })),
]);
```

`filtered` 是一个不可变的查询描述，可以安全地复用到列表和计数。
排序要有唯一列兜底，例如 `orderBy([room => room.name.asc(), room => room.id.asc()])`，否则同名记录在分页时可能重复或遗漏。
`OFFSET` 很深时，数据库仍要跳过前面的行，后台管理页面要限制最大页数，前台无限滚动适合用 `cursor` 和稳定排序。

## 关联查询与 N+1

N+1 指先查 20 个父行，再为每个父行执行一次子查询，总共 21 次。
SQL 日志里会看到相同的查询重复出现，只是参数不同。
ORM 不会自动判断某个循环访问需要关联加载。

在 Prisma 8 中，提前把关联写进查询：

```ts
const bookings = await db.orm.public.Booking
  .select('id', 'startTime', 'endTime', 'status')
  .include('room', (room) => room.select('id', 'name'))
  .include('user', (user) => user.select('id', 'name'))
  .orderBy((booking) => booking.startTime.desc())
  .limit(20)
  .all();
```

PostgreSQL 上的 `include` 会合并成关联查询，减少往返。
关联分支仍然可以限制字段和数量。
如果只需要“每个房间的预订数量”，不要加载全部预订到内存再 `length`，使用数据库聚合。

## 聚合、分组和复杂 SQL

简单总数使用 `.aggregate()`：

```ts
const summary = await db.orm.public.Booking
  .where({ status: 'APPROVED' })
  .aggregate((aggregate) => ({
    total: aggregate.count(),
    earliestStart: aggregate.min('startTime'),
    latestEnd: aggregate.max('endTime'),
  }));
```

`count()` 在空结果上返回 0，`min()` 和 `max()` 在没有匹配行时返回 `null`。
预订表不保存“时长”列，计算总时长需要先写 SQL 表达式或带回起止时间处理，不能对契约里不存在的字段调用 `sum()`。

### SQL Builder 与 raw SQL 的选择

ORM 适合围绕单个模型或简单关联的 CRUD；SQL builder 适合需要显式选择列、JOIN、分组和计算但仍想保留结构化 API 的查询；raw SQL 适合窗口函数、CTE、PostgreSQL 特有语法或需要精确控制结果 codec 的复杂报表。
三者不是互斥技术栈，而是同一个客户端上的不同表达层级。

无论使用哪一层，值都必须走参数绑定。
`db.raw.sql\`... ${from} ...\`` 的模板插值会生成参数占位符，不要把 `from` 用字符串拼接写成 `WHERE start_time >= '${from}'`；表名、列名和排序方向无法作为值参数绑定，必须来自固定白名单。`returnsRow` 的 codec 要与真实列类型一致，数据库返回 `int4` 就不能声称为文本，否则解码和类型提示都会不可靠。

示例工程的统计服务先用 ORM 查询区间内的预订，再在 JavaScript 里计算使用率。
这个写法便于理解，但在预订量很大时会把过多行传回应用。
可以把时间区间聚合下推到数据库：

```ts
const plan = db.raw.sql`
  SELECT r.name,
         COALESCE(SUM(
           EXTRACT(EPOCH FROM (b.end_time - b.start_time)) / 60
         ), 0)::int AS booked_minutes
  FROM rooms r
  LEFT JOIN bookings b
    ON b.room_id = r.id
   AND b.status = 'APPROVED'
   AND b.start_time >= ${from}
   AND b.end_time <= ${to}
  GROUP BY r.id, r.name
  ORDER BY booked_minutes DESC
`
  .returnsRow({
    name: { codecId: 'pg/text@1', nullable: false },
    booked_minutes: { codecId: 'pg/int4@1', nullable: false },
  })
  .build();

const rows = await db.query(plan);
```

模板插值会把 `${from}` 和 `${to}` 变成绑定参数，不在 JavaScript 中拼 SQL 字符串。
`.returnsRow()` 声明结果列的类型和可否为 `NULL`，`.build()` 生成可执行计划，`db.query(plan)` 返回行。
写入没有 `RETURNING` 时用 `db.execute(plan)`，它返回受影响行数，不返回结果集。

需要显式连接、计算列或 PostgreSQL 特有操作时，也可以使用 `db.sql.public.table` builder。
它生成计划后同样通过 `db.query` 或 `db.execute` 执行。

Prisma 8 不提供 `.stream()`、TypedSQL 和自动 N+1 检测，复杂查询要明确选择 ORM、SQL builder 或原始 SQL，并接受返回类型的显式声明。

### 预处理语句与事务连接

参数绑定把 SQL 文本和值分开发送，既避免字符串注入，也让数据库更容易复用解析结果。
即便使用 raw SQL，也不能把用户输入拼成 `ORDER BY ${sort}` 或 `LIMIT ${size}`；排序字段用枚举白名单映射，分页参数用整数校验并限制范围。
预处理语句不会自动替你做所有权限检查，查询仍要带租户/用户过滤。

复杂查询放在事务里时，应使用回调参数 `tx` 的 `raw`/`sql` 接口，而不是外层 `db`；否则它与事务内的写入不在同一个连接和原子边界。
只读报表不需要事务，但也可以利用同一连接池。
读取缓存或分页游标时，别把数据库返回的排序值重新格式化后再比较，保持类型一致才能利用索引。

## 分页、索引和失败恢复

分页查询的过滤列、排序列要和索引顺序对应。
`WHERE room_id = ? AND start_time < ? ORDER BY start_time DESC` 可以受益于 `(room_id, start_time)` 索引；只按非首列过滤时，复合索引可能帮不上忙。
先执行数据库 `EXPLAIN (ANALYZE, BUFFERS)`，再决定加索引。

常见边界有四个。
第一，`OFFSET` 深分页会越来越慢，改用游标分页。
第二，把完整关联数据集读到内存再过滤，浪费带宽和内存，过滤条件应尽量下推。
第三，`returnsRow` 的 codec 写错会导致解码失败或类型误导，核对真实列类型。
第四，用 `db.execute` 执行返回行的计划，拿不到结果集；行查询使用 `db.query`。

如果查询报 `column does not exist`，先运行 `pnpm db:emit` 并确认数据库结构已同步；如果查询很慢，先用 SQL 和 `EXPLAIN` 确认问题，不要直接在 ORM 上叠加缓存。
索引和缓存会在数据层解决问题，错误的分页逻辑不会因为缓存而变正确。

下一章会把 Prisma 8 客户端接进 NestJS 的模块、配置和生命周期，让每个请求共享同一个连接池。

## 本章小结

查询要显式选择字段、限制数量并使用稳定排序。
关联查询用 `include` 避免 N+1，统计和复杂连接可以下推到 SQL builder 或原始 SQL；raw SQL 使用模板参数绑定和 `.returnsRow()` 声明类型，查询与写操作分别使用 `db.query` 和 `db.execute`。
预处理语句不会替代权限过滤，事务内使用同一个 `tx`，性能优化以执行计划和数据量为依据。

## 参考链接

- [Prisma ORM Queries](https://www.prisma.io/docs/orm/prisma-client/queries)
- [Prisma 8 ORM Repository](https://github.com/prisma/orm)
- [PostgreSQL Using EXPLAIN](https://www.postgresql.org/docs/17/using-explain.html)
- [PostgreSQL Indexes](https://www.postgresql.org/docs/17/indexes.html)

---

← [第 91 章 嵌套写入、connect、事务与预订冲突](91-嵌套写入与事务.md) · [返回教程目录](../README.md) · [第 93 章 在 NestJS 中集成 Prisma 8、生命周期、错误转换与 Service 边界](93-在NestJS中集成Prisma8.md) →
