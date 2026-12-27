# 第 87 章 Prisma 8 契约模型、字段与关系

Prisma 8 把数据库结构写在一份契约文件 `prisma/contract.prisma` 中。
契约不是迁移记录，它描述当前应用需要哪些模型、字段类型、枚举和关系；`prisma contract emit` 根据它生成类型和运行时元数据。

![对象模型与关系模型在 Prisma 契约中的映射](../assets/15-orm-mapping.png)

*图 1：契约中的模型、字段和关系决定数据库对象，也决定生成的 TypeScript 类型。*

## 契约描述当前结构，不替代 SQL 建模

Prisma 8 的契约文件是应用声明的数据形状：它把表、列、枚举、外键和索引写成可生成的模型。
运行 `prisma contract emit` 后，CLI 解析契约并输出运行时 JSON 与 TypeScript 类型；运行时客户端不再直接读取 `.prisma` 文本。
因此契约和你实际数据库结构是否一致，需要由开发流程或同步命令保证。
本教程不在正文展开生产迁移流程，本地练习通过明确的同步命令更新空练习库。

Prisma 8 的模型不是 Drizzle 那种“直接写数据库 DDL 的 TypeScript 对象”，也不等于领域模型。
它更接近数据访问层的 schema：一个 `Room` 模型的字段首先对应存储和查询类型，不应把请求 DTO、页面 ViewModel 或临时统计结果都塞进去。
Service 接收 Zod 校验后的输入，再把它转换成契约允许的写入形状。

## 一个模型由什么组成

```prisma
// use prisma-8

model Room {
  id        Uuid       @id @onCreate(uuid())
  name      String
  capacity  Int
  location  String
  equipment String[]   @default([])
  status    RoomStatus @default(AVAILABLE)
  createdAt DateTime(as: string) @onCreate(now()) @map("created_at")
  updatedAt DateTime(as: string) @onCreate(now()) @onUpdate(now()) @map("updated_at")
  bookings  Booking[]

  @@index([status])
  @@map("rooms")
}
```

`Room` 是模型名，`RoomStatus` 是枚举类型。
`@id` 声明主键，`@default` 给默认值，`@map("created_at")` 把 TypeScript 字段 `createdAt` 映射到数据库列 `created_at`，`@@map("rooms")` 映射表名。
`@onCreate`、`@onUpdate` 由 Prisma 8 在创建和更新时写入时间。

### 标量、枚举、数组和可选字段

契约字段类型决定生成值和数据库 codec：

| 契约类型 | 典型用途 | 注意点 |
| --- | --- | --- |
| `Uuid` | 主键、外键 | 需要 `@onCreate(uuid())` 或应用传入合法 UUID |
| `String` | 名称、邮箱、文本 | 长度和格式规则可在应用校验，必要时补数据库约束 |
| `Int` | 容量、计数 | 范围由数据库类型决定，避免在前端承诺无限大 |
| `Boolean` | 开关 | PostgreSQL boolean 是真正的三态之外的两值类型 |
| `DateTime(as: string)` / `TimestamptzString` | 预订开始、结束、创建时间 | 保留时区语义，API 用 ISO 字符串交换 |
| `Json(storage: jsonb)?` | 不固定结构的小型附加信息 | 不要用它代替明确字段和关系 |
| `String[]` | 简单标签或设备展示 | 需要单独查询、授权时应拆关联表 |

类型后加 `?` 是可空，不加 `?` 通常表示查询结果中的必需字段；列表 `[]` 表示一对多的反向集合或 PostgreSQL 数组，具体含义取决于定义位置。
枚举用 `enum` 定义，并声明数据库类型，例如：

```prisma
enum BookingStatus {
  PENDING
  APPROVED
  REJECTED
  CANCELLED

  @@type("pg/text@1")
}
```

枚举值比随意字符串更容易在类型上约束，但数据库同步和旧数据兼容仍要考虑：新增枚举值应先确认旧客户端能理解，删除已有值前确认没有历史记录引用。

## 字段类型和空值

`String`、`Int`、`Boolean`、`DateTime`、`Json`、`Uuid`、数组和枚举是契约中的常见类型。
类型后加 `?` 表示可空，例如 `avatarUrl String? @map("avatar_url")`；可空字段在生成类型里是 `string | null`。

时间字段要明确输出形状：`TimestamptzString` 或 `DateTime(as: string)` 让应用拿到 ISO 字符串，避免不同机器时区不同导致比较结果变化。
不要用普通字符串保存时间。

## 关系和反向字段

一对多关系两边都要声明：

```prisma
model User {
  id       Uuid      @id @onCreate(uuid())
  email    String    @unique
  bookings Booking[]

  @@map("users")
}

model Booking {
  id       Uuid      @id @onCreate(uuid())
  userId   Uuid      @map("user_id")
  roomId   Uuid      @map("room_id")
  user     User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  room     Room      @relation(fields: [roomId], references: [id], onDelete: Restrict)

  @@index([roomId, startTime], map: "idx_bookings_room_time")
  @@map("bookings")
}
```

`Booking.user` 和 `Booking.room` 是多对一关系，`User.bookings`、`Room.bookings` 是对应的反向集合。
`fields` 指定本表外键列，`references` 指定父表主键。
`@@index` 声明数据库索引，`@@unique` 声明联合唯一约束。

一对多关系必须在两侧都写关系字段，外键放在“多”的一侧。
若一条用户头像记录最多对应一个用户，可以在头像表给 `userId` 加 `@unique` 形成一对一；多对多通常拆成显式关联模型，方便在关系上保存创建时间、角色或排序值。
不要依赖数组字段自动产生连接表，除非契约明确支持并且业务确实不需要关系属性。

映射和索引名应保持可预测：

```prisma
model Booking {
  id        Uuid            @id @onCreate(uuid())
  roomId    Uuid            @map("room_id")
  userId    Uuid            @map("user_id")
  startTime TimestamptzString @map("start_time")
  endTime   TimestamptzString @map("end_time")
  status    BookingStatus   @default(PENDING)
  room      Room            @relation(fields: [roomId], references: [id], onDelete: Restrict)
  user      User            @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([roomId, startTime, endTime], map: "idx_bookings_room_time")
  @@index([userId], map: "idx_bookings_user")
  @@map("bookings")
}
```

`@map` 只改数据库列名，`@@map` 改表名，模型字段仍可在 TypeScript 里用 camelCase；`map` 写在索引上让数据库管理员和 SQL 计划里的名字稳定可读。
索引列顺序对应查询形状，不要只因为“看起来会用到”就加一串索引，第 83、84 章已经讲过写放大和 EXPLAIN 验证。

## 契约设计检查

新增模型前先问：这是什么业务实体、主键是什么、哪些字段必填、哪些字段可空、谁引用谁、删除父行时子行怎么办、哪些查询需要索引。
契约中的外键删除动作要与业务一致：`Cascade` 不是“方便级联删除”的默认选项，`Restrict` 也不意味着永远不能删除父行，管理员可以先处理依赖关系。

契约修改后必须重新执行 `pnpm db:emit`，否则生成类型和运行时客户端会落后于契约；数据库实际结构也不能因为改了 `.prisma` 就自动变化的幻觉。
生产结构变更需要团队审批、备份和可回滚方案，本教程只在练习环境演示同步命令。

不要把纯展示字段、缓存结果或一次性表单字段塞进契约，除非它们确实是需要持久化的业务事实。
契约越干净，Prisma 8 生成的类型越好用。

## 本章小结

Prisma 8 契约用模型描述表，用字段类型和修饰符描述列，用 `?` 描述可空，用 `@map`/`@@map` 映射数据库命名，用枚举限制取值，用 `@relation` 和反向集合描述关系，用 `@@index`/`@@unique` 声明索引和联合约束。
契约不是 DTO 或领域模型，也不是迁移记录；修改契约后必须重新生成，新增字段前先想清楚类型、空值、删除动作和索引。

## 参考链接

- [Prisma ORM Repository](https://github.com/prisma/orm)
- [Prisma 8: Contract reference](https://github.com/prisma/orm)
- [PostgreSQL: Data Types](https://www.postgresql.org/docs/17/datatype.html)
- [菜鸟教程：PostgreSQL 数据类型](https://www.runoob.com/postgresql/postgresql-data-type.html)

---

← [第 86 章 Prisma 8 是什么、安装与配置](86-Prisma8是什么与安装.md) · [返回教程目录](../README.md) · [第 88 章 契约生成物、运行时客户端与 db.orm](88-Prisma生成物与客户端.md) →
