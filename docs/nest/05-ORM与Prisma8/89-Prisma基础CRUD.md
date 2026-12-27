# 第 89 章 Prisma 8 基础 CRUD 与查询

Prisma 8 的模型集合把 SQL 操作表达成类型安全的链式调用。
先掌握读取一行、读取多行、创建、更新、删除和聚合这几个基本动作，再处理关联和事务。

![开发代码里的对象查询、SQL 语句与数据库行](../assets/15-orm-mapping.png)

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

← [第 88 章 契约生成物、运行时客户端与 db.orm](88-Prisma生成物与客户端.md) · [返回教程目录](../README.md) · [第 90 章 关联查询、include、关系字段选择与 N+1](90-关联查询与N加1.md) →
