# 07.06 Prisma 8 查询的补充用法

主线跑通以后，列表接口最先暴露问题。翻到第一百页时突然变慢，或者响应里只有 20 条预订，数据库却收到了 21 条 SQL。另一类问题更隐蔽：两个请求同时检查“这个时间段没人订”，然后一起写入，数据库里留下两条重叠预订。

这一节只处理三个坑：深翻页、N+1、查重和写入之间的窗口。每个坑都按“先复现，再改，最后验证”的顺序走，不铺 Prisma API 清单。

![图 07.06-1 列表查询和写请求各自发了几条 SQL](../../assets/0706-1-query-transaction.svg)

> **图 07.06-1** 读请求先看总数查询和分页查询的扫描量，写请求先看事务边界和行锁范围；两者都能在同一张连接池图上定位。

## 深翻页：先让排序稳定，再换定位方式

先看一个能复现问题的写法：


```ts
const rows = await db.orm.public.Booking
  .orderBy((booking) => booking.createdAt.desc())
  .offset(100_000)
  .limit(20)
  .all();
```

`offset` 不是免费的。数据库要先找到并跳过前十万行，再返回 20 行；页码越深，扫描量越大。更麻烦的是，如果排序键不唯一，同一页可能重复或漏掉记录。

假设两条预订的 `createdAt` 完全相同，数据库没有义务保证每次把它们排成同一个顺序。第一页最后一条是 A，第二页的起点可能又出现 B，用户就会看到重复数据。

解决顺序是先让排序确定，再考虑游标。排序键至少要有 `createdAt` 和 `id` 两个字段：

```ts
// 示意：排序键由业务时间和唯一 id 共同组成
const rows = await db.orm.public.Booking
  .orderBy((booking) => booking.createdAt.desc())
  .orderBy((booking) => booking.id.desc())
  .limit(20)
  .all();
```

具体能不能连续写两个 `orderBy`，以当前 contract 生成的 API 为准。核心是排序必须稳定，方法链怎么写在其次；只按 `createdAt` 排序，就不是一个可靠的游标。

下一页不要传页码，传上一页最后一条的排序值：


```ts
const rows = await db.orm.public.Booking
  .where((booking, { fns }) =>
    fns.or(
      booking.createdAt.lt(lastCreatedAt),
      fns.and(
        booking.createdAt.eq(lastCreatedAt),
        booking.id.lt(lastId),
      ),
    ),
  )
  .orderBy((booking) => booking.createdAt.desc())
  .limit(20)
  .all();
```

这段条件是“时间更早，或者时间相同但 id 更小”。它要求前端把上一页最后一条的 `createdAt` 和 `id` 一起带回来，不能只传一个页码。

游标分页适合“加载更多”和无限滚动。后台管理页仍然可以用 `offset`，因为页码通常不深，按页码跳转也更符合使用习惯。不要为了显得高级，把每个列表都改成游标。

改完要验证两件事：同一页不会重复，翻到最后一页能正常结束。用两条 `createdAt` 相同的测试数据跑一遍，比只看接口返回 200 更有意义。

## N+1：先数 SQL，再改查询

下面的代码看起来很正常，先取 20 条预订，再补每条预订的会议室：


```ts
const bookings = await db.orm.public.Booking.limit(20).all();

for (const booking of bookings) {
  booking.room = await db.orm.public.Room
    .where({ id: booking.roomId })
    .first();
}
```

它实际发出 1 条预订查询，再加 20 条会议室查询。数据量一大，查询次数随行数线性增长，这就是 N+1。

先确认问题，不要凭感觉改。打开数据库日志，或者用 Prisma 的 SQL 日志数一下一次请求的语句条数。看到“1 条列表 + N 条相同形状的子查询”，才是 N+1。

能用关系查询时，让 ORM 一次取回：


```ts
const bookings = await db.orm.public.Booking
  .select('id', 'roomId', 'startTime', 'endTime')
  .include('room', (room) => room.select('id', 'name', 'location'))
  .limit(20)
  .all();
```

这时每条预订的 `room` 已经一起返回，循环里不应再查数据库。`select` 只取页面要展示的列，`include` 只带需要的关系字段，两者一起控制结果宽度。

关系查询不适合所有场景。需要按一批 id 查另一张表，或者要带连接表上的业务字段时，先收集 id，再批量查：

```ts
const roomIds = [...new Set(bookings.map((booking) => booking.roomId))];
const rooms = await db.orm.public.Room.where((room, { fns }) =>
  room.id.in(roomIds),
).all();

const roomById = new Map(rooms.map((room) => [room.id, room]));
```

一次 `in` 查询把 20 次往返压成 1 次。`Map` 负责把结果按 id 找回，不要在循环里再做一次 `find` 全表扫描。

验证方式同样看 SQL 条数。【预期输出】改完后一次列表请求只有固定几条查询，不随返回行数增加。

## 查重和写入：事务不是万能锁

最简单的冲突检查是先查再写：


```ts
const conflict = await db.orm.public.Booking
  .where((booking, { fns }) =>
    fns.and(
      booking.roomId.eq(input.roomId),
      booking.status.in(['PENDING', 'APPROVED']),
      booking.startTime.lt(input.endTime),
      booking.endTime.gt(input.startTime),
    ),
  )
  .first();

if (conflict) {
  throw new ConflictException('时间冲突');
}

await db.orm.public.Booking.create(input);
```

查的时候没有冲突，不代表写入时还没有。另一个请求可能刚好在两步之间插入。应用层的“先查后写”只能改善提示，不能保证并发正确。

把两条语句放进同一个事务，能保证它们看到同一个数据库快照，但默认隔离级别下仍然可能发生幻读。事务本身不是防重复的锁，隔离级别、锁和约束要一起看。

更可靠的做法是让数据库约束兜底。对于会议室时间段，可以在迁移 SQL 里加排他约束，让“同一会议室、时间范围重叠”的两行无法同时存在。下面只是 PostgreSQL 约束的形状，Prisma 8 的契约是否直接表达它，要以当前迁移工具为准：

```sql
ALTER TABLE bookings
ADD CONSTRAINT bookings_no_overlap
EXCLUDE USING gist (
  room_id WITH =,
  tstzrange(start_time, end_time, '[)') WITH &&
)
WHERE (status IN ('PENDING', 'APPROVED'));
```

这条约束把判断交给数据库，两个并发请求最终只有一个能提交。应用仍然需要捕获约束错误，把它翻译成 409，而不是把底层 SQL 报错直接返回给前端。

如果业务不允许加排他约束，可以在事务里锁住对应的会议室行，再检查冲突：

```ts
await db.transaction(async (tx) => {
  await tx.orm.public.Room
    .where({ id: input.roomId })
    .forUpdate()
    .first();

  const conflict = await findConflict(tx, input);
  if (conflict) {
    throw new ConflictException('时间冲突');
  }

  await tx.orm.public.Booking.create(input);
});
```

锁的粒度是会议室，不是整张预订表。不同会议室的请求可以并行，同一会议室的冲突请求排队。锁的顺序也要固定，两个事务都先锁会议室再写预订，能减少死锁。

死锁发生时，数据库会回滚其中一个事务。应用要捕获这类错误并重试整个事务，不能只重试失败的那条语句；同时检查两个事务是否按同一顺序访问资源。

## 原生 SQL 什么时候用

报表、复杂聚合、窗口函数、PostgreSQL 特有语法，ORM 表达不清楚时用原生 SQL。参数仍然要绑定，不能把用户输入拼进字符串。

原生 SQL 的代价是类型和迁移要自己维护。用它之前先问：这段查询是否会频繁变化？如果会，ORM 的查询构造更容易跟着 contract 演进；如果不会，原生 SQL 往往更直接。

## 常见故障与恢复

| 现象 | 原因 | 恢复办法 |
| --- | --- | --- |
| 翻页出现重复或漏数据 | 排序键不唯一，或用了不稳定的 offset | 加唯一第二排序键，改游标分页 |
| 列表响应慢，SQL 条数随行数增长 | 循环里查关联表 | 用 `include` 或一次 `in` 批量查 |
| 并发请求写出两条重叠预订 | 只在应用层先查后写 | 加数据库约束，或在事务里锁会议室 |
| 捕获到约束错误但接口返回 500 | 没把底层 SQL 错误翻译成业务错误 | 按 SQLSTATE 和约束名映射成 409 |
| 事务里一个请求一直等待 | 两个事务锁顺序相反，或锁范围过大 | 固定加锁顺序，缩小锁的粒度 |
| 报表查询在 ORM 里越写越绕 | 查询本身是数据库擅长的聚合 | 用参数绑定的原生 SQL |

## 你现在能做什么

- 判断列表慢是 offset 深，还是排序不稳定
- 用 SQL 条数确认 N+1，再用 `include` 或批量查询消掉
- 知道事务不能代替唯一约束和排他约束
- 在约束、行锁和重试之间做取舍
- 判断一段查询该留在 ORM 里，还是下沉到原生 SQL

下一节把 Prisma client 接进 Nest，处理配置、生命周期和健康检查。

<!-- chapter-nav:start -->
---

← [07.05 Prisma 8 常用命令与迁移工作流](05-Prisma8常用命令与迁移工作流.md) · [返回教程目录](../../README.md) · [07.07 在 Nest 里集成 Prisma 8](07-在Nest里集成Prisma8.md) →
<!-- chapter-nav:end -->
