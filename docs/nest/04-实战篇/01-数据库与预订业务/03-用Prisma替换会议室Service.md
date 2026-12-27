# 用Prisma替换会议室Service

Prisma 8 的模型集合把 SQL 操作表达成类型安全的链式调用。
先掌握读取一行、读取多行、创建、更新、删除和聚合这几个基本动作，再处理关联和事务。

![开发代码里的对象查询、SQL 语句与数据库行](../../assets/15-orm-mapping.png)

*图 1：每个 ORM 方法最终生成一条 SQL 语句，返回值是契约模型形状的对象。*

## 读取

```ts
const user = await db.orm.public.User.where({ email: 'user@example.com' }).first();
const room = await db.orm.public.Room.where({ id: roomId }).first();
const rooms = await db.orm.public.Room
  .where((row) => row.status.eq('AVAILABLE'))
  .select('id', 'name', 'capacity')
  .orderBy((row) => row.capacity.desc())
  .limit(20)
  .all();
```

`.first()` 找不到时返回 `null`，需要抛 404 时由 Service 判断。
`.all()` 返回数组，常用 `.select()` 只取需要的字段。
条件回调里的 `row.status.eq()`、`row.capacity.gte()` 是字段过滤表达式；简单相等可以直接传对象 `{ id }`。

### 过滤运算符和组合条件

常见表达式包括 `eq`、`ne`、`gt`、`gte`、`lt`、`lte`、`in`、`notIn`、`isNull`、`isNotNull` 和 `ilike`。
组合用 `fns.and`、`fns.or`、`fns.not`，每个条件仍由契约字段生成，不能把未经过白名单的字符串塞进字段路径：

```ts
const bookings = await db.orm.public.Booking
  .where((booking, { fns }) =>
    fns.and(
      booking.roomId.eq(roomId),
      booking.status.in(['PENDING', 'APPROVED']),
      fns.not(booking.endTime.lte(startTime)),
    ),
  )
  .select('id', 'startTime', 'endTime', 'status')
  .orderBy((booking) => booking.startTime.desc())
  .limit(50)
  .all();
```

这里 `fns.not(booking.endTime.lte(startTime))` 表达“结束时间晚于开始时间”的反面条件，但涉及 nullable 字段时要检查 NULL 语义；更清楚的写法通常是 `booking.endTime.gt(startTime)`。
`ilike` 做大小写不敏感的模式匹配，用户输入中的 `%` 和 `_` 需要转义，否则会被当成通配符。

### 可选过滤条件

搜索接口经常只有部分查询参数存在。
`optionalFilters` 用来跳过值为 `undefined` 的字段，保留 `null`、`0`、`false` 和空字符串；必填的用户隔离条件不能放进可选过滤器：

```ts
import { optionalFilters } from '@prisma/orm-postgres/orm-client';

const filters = { status: query.status };
const rooms = await db.orm.public.Room
  .where((room) => room.capacity.gte(1))
  .with(optionalFilters({ status: filters.status }))
  .orderBy((room) => room.name.asc())
  .all();
```

可选条件不是权限边界。
用户只能看自己可访问的会议室或预订，必须在 `.where()` 中用当前身份固定过滤，不能让前端传一个可选 `userId` 来改变范围。

## 创建和批量创建

```ts
const room = await db.orm.public.Room.create({
  name: '星河会议室',
  capacity: 12,
  location: 'A 座 3 层',
  equipment: ['投影仪', '白板'],
  status: 'AVAILABLE',
});

const created = await db.orm.public.Room.createAll([...]);
```

创建后可链式 `.select(...)` 控制返回字段。
数据库默认值和 `@onCreate` 由数据库或 Prisma 运行时填充；不在契约里的字段会导致类型检查失败。

批量创建 `createAll` 通常对应一条或多条 INSERT，适用于同一父实体下的小批量数据。
不要一次把十万条数组交给它：参数数量、内存和锁都会增加。
真正的大批量导入要分批、限制事务大小并考虑重复；批量写入中也必须检查每一行的输入，不能假设类型正确就等于业务合法。

## 更新和删除

```ts
const updated = await db.orm.public.Booking
  .where({ id })
  .updateFirst({ status: 'APPROVED' });

const deleted = await db.orm.public.Attachment.where({ id }).deleteFirst();
```

`updateFirst` 更新第一行并返回更新后的行，没有匹配行时返回 `null`；`updateAll` 更新全部匹配行。
删除前先查存在性和权限，不能把用户传入的 ID 直接交给 `deleteFirst`。
批量删除需要明确过滤条件，空条件可能影响整张表。

更新前先把临时状态和最终状态写清楚。
例如审批接口只允许从 `PENDING` 流转到 `APPROVED` 或 `REJECTED`：

```ts
const updated = await db.orm.public.Booking
  .where({ id: bookingId, status: 'PENDING' })
  .updateFirst({ status: 'APPROVED' });

if (!updated) {
  throw new ConflictException('预订不存在或状态已变化');
}
```

这条更新把状态检查和写入合成一条 SQL 的条件，减少“先查后改”的竞态窗口。
`updatedAt` 在这里由应用显式传入，若契约已经用 `@onUpdate` 自动维护，就不要重复写入导致两端规则不一致。
删除也同理，先用授权和存在性确认业务归属，再执行 `deleteFirst`，不要把 404 与 403 混在一起。

## 聚合与计数

```ts
const result = await db.orm.public.Booking.aggregate((aggregate) => ({
  total: aggregate.count(),
}));
console.log(result.total);
```

聚合返回一个对象，不会把所有行读到内存再计算。
按条件计数的统计接口应该把过滤条件下推到 `.where(...)`，不要 `all()` 后手动 `filter().length`。

字段选择决定传输成本。
列表页只返回 `id/name/capacity`，详情页才加载长文本和关联；`select('*')` 或默认取全字段会让前端收到不需要的数据，也可能泄露密码哈希。
排序要有唯一列兜底，分页使用 `limit` 和 `offset` 时必须限制最大值；`firstOrThrow` 适合内部必须存在的校验，公开接口更常先查再抛 `NotFoundException`，错误信息才不会泄露内部细节。

## 让条件可选

查询列表经常有可选筛选参数。
不要拼接字符串，使用 `fns` 组合条件或 `optionalFilters`：

```ts
import { optionalFilters } from '@prisma/orm-postgres/orm-client';

const bookings = await db.orm.public.Booking
  .where((row, { fns }) => fns.and(
    row.userId.eq(user.id),
    row.status.in(['PENDING', 'APPROVED']),
  ))
  .orderBy((row) => row.createdAt.desc())
  .all();
```

示例重点在于所有查询都由 `fns` 组合并明确过滤；如使用上一节的 `optionalFilters`，只把可空搜索字段放进去，不要跳过身份约束。
不要把用户输入直接用于排序字段，排序列必须来自后端白名单或契约字段的方法；也不能把 SQL 字符串拼进 ORM 调用。

## 本章小结

Prisma 8 用 `.where()`、`.first()`、`.all()` 读取，用 `.create()`、`createAll()`、`updateFirst()`、`updateAll()`、`deleteFirst()` 写入，用 `.aggregate()` 计算统计。
查询要显式选择字段、排序、限制数量，条件通过 `fns`、`optionalFilters` 和契约字段组合；可选过滤条件不能绕过权限。
写操作要确认返回 `null`、影响行数和约束错误，再把它们转换成稳定业务响应。

## 参考链接

- [Prisma ORM Repository](https://github.com/prisma/orm)
- [Prisma 8 queries](https://github.com/prisma/orm)
- [NestJS Providers](https://docs.nestjs.com/providers)
- [菜鸟教程：SQL 教程](https://www.runoob.com/sql/sql-tutorial.html)

---

← [第 88 章 契约生成物、运行时客户端与 db.orm](./02-在NestJS中集成Prisma.md) · [返回教程目录](../../README.md) · [第 90 章 关联查询、include、关系字段选择与 N+1](./03-用Prisma替换会议室Service.md) →

## 补充：关联查询、include、关系字段选择与 N+1

一条预订需要用户和会议室，显示列表时要同时返回用户名称和房间名称；创建用户并同时创建预订时，两条写入必须一起成功。
关联查询、嵌套写入和事务解决的是“多张表怎样作为一次业务操作出现”。

![对象关系通过 Prisma 查询显式加载为结果形状](../../assets/15-orm-mapping.png)

*图 1：数据库用外键连接行，查询时用 `include` 指定要带回哪些关联；不写就不会自动填充关联对象。*

#### 用 include 加载关联

在契约中，`Booking` 通过 `@relation` 关联 `User` 和 `Room`。
查询时用 `.include()` 显式加载关联：

```ts
const bookings = await db.orm.public.Booking
  .where({ userId: '...' })
  .include('room')
  .include('user', (user) =>
    user.select('id', 'name', 'email', 'role'),
  )
  .orderBy((booking) => booking.createdAt.desc())
  .all();
```

`include('room')` 会带回房间行，`include('user', ...)` 的第二个参数是关联分支，可以继续写 `select`、`orderBy`、`limit`。
关联分支的控制很重要：用户表往往保存密码哈希，查询返回时应显式挑选公开字段，不能把整行直接返回客户端。

Prisma 8 的关联字段在类型上需要显式 `include` 才出现。
没有写 `include` 时，结果里没有 `room`，Codex 或 TypeScript 会提示属性不存在。

这能减少隐式查询，代价是代码需要明确表达查询形状。
对于一对多关系，先在父集合使用 `.include('children', child => child.select(...).orderBy(...).limit(...))`，不要为每个父行再发一次查询。

##### N+1 是怎样发生的

若先查 20 个会议室，再在循环里对每个会议室调用一次 `Booking.where({ roomId }).all()`，总查询数是 1 + 20 = 21，这就是 N+1。
单条查询很快时，网络往返和连接占用仍会叠加；N 从 20 变成 200 时，接口延迟会线性恶化。
ORM 不会读心，循环里的查询都会真实发到数据库。

把关联通过 `include` 放进一次查询，或按业务需要先批量取出 ID，再用一次 `where(...in(ids))` 聚合，都能减少往返。
`include` 不是越大越好：如果父列表只需要关联的数量，用聚合或 `GROUP BY`；如果关联行很多，限制字段、排序和数量，避免把整个历史表装进一次响应。
观察 SQL 日志或 APM 查询次数，确认结果是预期形状，而不是凭代码主观判断。

##### 选择关联字段与返回边界

关联分支里默认可能返回该表全部普通列。
用户表往往包含密码哈希、刷新令牌等敏感字段，因此需要：

```ts
.include('user', (user) =>
  user.select('id', 'name', 'email', 'role'),
)
```

如果只需要判断关联是否存在，不要加载完整父对象或子集合；若关联条件很复杂，使用子查询/`EXISTS` 的数据库表达能力通常更清晰。
类型系统要求显式字段本身是一种保护：它让泄漏字段必须先写出来，而不是默认发生。

#### 嵌套写入与连接已有记录

如果两个模型都声明了关联，Prisma 8 可以在一次创建中写入关联行。
以用户创建预订为例，先确保契约里 `User` 有 `bookings Booking[]`，`Booking` 有 `user` 和 `room` 关联：

```ts
const user = await db.orm.public.User.create({
  name: '李四',
  email: 'lisi@example.com',
  passwordHash: 'scrypt-demo-hash',
  bookings: (bookings) =>
    bookings.create([
      {
        roomId: 'room-uuid',
        startTime: '2026-12-26T01:00:00.000Z',
        endTime: '2026-12-26T02:00:00.000Z',
        status: 'PENDING',
        remark: '周会',
      },
    ]),
});
```

`bookings.create([...])` 是关系回调。
Prisma 8 的关联回调暴露 `create` 和 `connect`：`create` 新建子行，`connect` 连接已有行；`disconnect` 只在嵌套的 `updateFirst` 中支持。
连接已有会议室：

```ts
const booking = await db.orm.public.Booking.create({
  startTime: '2026-12-26T03:00:00.000Z',
  endTime: '2026-12-26T04:00:00.000Z',
  user: (user) => user.connect({ id: 'user-uuid' }),
  room: (room) => room.connect({ id: 'room-uuid' }),
});
```

嵌套写入适合创建“父行和子行必须一起出现”的形状。
它不代表事务边界消失。
涉及业务检查、唯一约束、并发冲突或多个 Service 的写入时，仍要在 Service 层明确使用事务。

#### 用事务把多次写入打包

Prisma 8 的事务 API 接受一个回调，回调里的 `tx` 提供和客户端相同的 ORM、SQL builder、raw 和 query 能力：

```ts
const demoHash = 'demo-only-not-a-real-hash';

await db.transaction(async (tx) => {
  const user = await tx.orm.public.User.create({
    name: '王五',
    email: 'wangwu@example.com',
    passwordHash: demoHash,
  });

  await tx.orm.public.RefreshTokenFamily.create({
    id: familyId,
    userId: user.id,
    expiresAt: familyExpiresAt,
  });
});
```

事务内所有数据库操作必须使用 `tx`。
如果回调里仍使用外层的 `db`，那一步会在事务外执行，前面失败时它不会回滚。
回调抛错会自动回滚；需要只回滚局部步骤时，可以在事务里调用 `tx.transaction(...)` 创建保存点。

示例工程的刷新令牌存储把 `RefreshTokenFamily` 的 `upsert` 和 `RefreshToken` 的 `create` 放在同一个事务中：

```ts
await db.transaction(async (tx) => {
  await tx.orm.public.RefreshTokenFamily.upsert({
    create: {
      id: record.familyId,
      userId: record.userId,
      expiresAt: record.familyExpiresAt,
    },
    update: {
      userId: record.userId,
      expiresAt: record.familyExpiresAt,
    },
  });

  await tx.orm.public.RefreshToken.create({
    id: record.id,
    familyId: record.familyId,
    userId: record.userId,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
    familyExpiresAt: record.familyExpiresAt,
    usedAt: record.usedAt ?? null,
    claims: record.claims ?? null,
  });
});
```

如果第二张表写入失败，第一张表的族记录也会回滚，调用方收到错误。
事务里的数据对象要提前计算好，避免在回调内执行外部网络请求。

#### 预订冲突的事务边界

只把“查冲突”和“插入预订”放进同一个 `db.transaction` 仍不够。
PostgreSQL 默认的读已提交隔离级别下，两个事务可能都读到“没有冲突”，然后各自插入。
需要锁住同一个房间，让同房间的请求在数据库里排队：

```ts
await db.transaction(async (tx) => {
  const room = await tx.orm.public.Room
    .where({ id: roomId })
    .forNoKeyUpdate()
    .first();

  if (!room) {
    throw new NotFoundException('会议室不存在');
  }

  const conflict = await tx.orm.public.Booking.where((booking, { fns }) =>
    fns.and(
      booking.roomId.eq(roomId),
      booking.status.in(['PENDING', 'APPROVED']),
      booking.startTime.lt(endTime),
      booking.endTime.gt(startTime),
    ),
  ).first();

  if (conflict) {
    throw new ConflictException('该时间段已有预订');
  }

  await tx.orm.public.Booking.create({
    userId,
    roomId,
    startTime,
    endTime,
    status: 'PENDING',
  });
});
```

`forNoKeyUpdate()` 锁住房间行直到事务结束。
第二个请求会在同一行等待，第一个提交后重新执行冲突查询。
不同房间使用不同的行锁，不会互相阻塞。
审批通过时也要再次检查冲突，避免等待审批期间时间段被占用。

#### 失败时检查事务和关联

事务没有回滚，通常是因为回调里混用了外层 `db`，或者把查询放进了 `Promise.all` 而没有等待其中一部分。
先检查所有写操作是否都使用 `tx`。
关联字段没有出现在结果中，检查是否写了 `include` 和关系名。
连接已有行时报外键错误，确认 `connect` 的 ID 是否存在。

事务失败时不要把整个错误对象返回客户端。
业务冲突转换成 409，资源不存在转换成 404，其他未知错误由异常过滤器记录并返回 500。
事务重试只针对可重试的并发错误，不能重复提交外部副作用。

下一章会处理列表分页、统计聚合和需要复杂 SQL 的查询，避免 ORM 写法在数据增长后变成性能问题。

## 补充：分页、聚合、SQL Builder、原生 SQL 与预处理语句

列表接口刚上线时返回 20 条会议室很快。
数据增加到几万条后，同样的接口开始变慢，有时是一次取回全部字段，有时是每个父行都补查一次子表。
Prisma 8 提供显式投影、分页、聚合和 SQL builder，性能问题仍要回到查询形状和数据库计划。

![ORM 与手写 SQL 共同映射到关系数据库](../../assets/15-orm-mapping.png)

*图 1：ORM、SQL builder 和原始 SQL 只是表达查询的不同入口，最终仍由 PostgreSQL 执行连接、排序和聚合。*

#### 控制返回字段和分页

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

#### 关联查询与 N+1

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

#### 聚合、分组和复杂 SQL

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

##### SQL Builder 与 raw SQL 的选择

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

##### 预处理语句与事务连接

参数绑定把 SQL 文本和值分开发送，既避免字符串注入，也让数据库更容易复用解析结果。
即便使用 raw SQL，也不能把用户输入拼成 `ORDER BY ${sort}` 或 `LIMIT ${size}`；排序字段用枚举白名单映射，分页参数用整数校验并限制范围。
预处理语句不会自动替你做所有权限检查，查询仍要带租户/用户过滤。

复杂查询放在事务里时，应使用回调参数 `tx` 的 `raw`/`sql` 接口，而不是外层 `db`；否则它与事务内的写入不在同一个连接和原子边界。
只读报表不需要事务，但也可以利用同一连接池。
读取缓存或分页游标时，别把数据库返回的排序值重新格式化后再比较，保持类型一致才能利用索引。

#### 分页、索引和失败恢复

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
