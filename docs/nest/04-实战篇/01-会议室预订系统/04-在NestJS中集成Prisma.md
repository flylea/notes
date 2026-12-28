# 在 NestJS 中集成 Prisma

## Prisma 8 是什么、安装与配置

数据库里已经有三张表，应用还需要用 TypeScript 查询它们。

Prisma 8 把结构写在 `contract.prisma`，运行 `prisma contract emit` 生成契约 JSON 和类型声明，再用 `postgres()` 创建客户端。

### Prisma 8 是什么、和手写 SQL 的分工

Prisma 8 是面向 TypeScript 的数据访问工具，使用契约优先的工作流：你声明数据模型和数据库能力，CLI 生成运行时契约与类型，应用通过 `@prisma/orm-postgres` 的客户端执行带类型的查询。

它负责把常见的 CRUD、过滤、关联和事务写成类型安全的方法，并在底层生成 SQL；PostgreSQL 仍负责真正执行 SQL、约束、索引、隔离级别和并发控制。

它和直接使用 `pg` 驱动的区别在于抽象层级：`pg` 把 SQL 字符串和结果直接交给你，自由但容易在字段名、类型和字符串拼装上出错；Prisma 8 把模型字段、选择形状和值绑定放进契约，让错误更早出现在类型检查阶段。

它和“数据库只是对象缓存”的计划相反：ORM 不会自动解决慢查询、N+1、重复预订或索引选择，复杂统计仍可以回到 SQL builder/raw SQL。

Prisma 8 的版本基线是 `prisma@8.0.1` 与 `@prisma/orm-postgres@8.0.1`。

安装前先确认 Node.js 满足契约要求，并锁定 pnpm lockfile；两个包版本必须匹配，CLI 生成的契约 JSON 才能被运行时客户端正确读取。

教程不展开 Prisma 7 的旧 API，也不引入 Drizzle 或 TypeORM。

### 安装与目录

在示例工程目录安装两个 8.0.1 包和命令行工具：

```bash
pnpm add @prisma/orm-postgres@8.0.1
pnpm add -D prisma@8.0.1
```

契约文件放在 `prisma/contract.prisma`，配置放在项目根目录的 `prisma.config.ts`，生成物放在 `src/generated/prisma8/`。

契约文件第一行必须是：

```prisma
// use prisma-8
```

下面是一段简化后的契约，保留用户、会议室和预订：

```prisma
model User {
  id           Uuid    @id @onCreate(uuid())
  name         String
  email        String  @unique
  passwordHash String  @map("password_hash")
  role         Role    @default(USER)
  createdAt    TimestamptzString       @default(now()) @map("created_at")
  updatedAt    DateTime(as: string) @onCreate(now()) @onUpdate(now()) @map("updated_at")

  bookings Booking[]

  @@map("users")
}

model Room {
  id        Uuid       @id @onCreate(uuid())
  name      String
  capacity  Int
  location  String
  equipment String[]   @default([])
  status    RoomStatus @default(AVAILABLE)

  bookings Booking[]

  @@index([status])
  @@map("rooms")
}

model Booking {
  id        Uuid            @id @onCreate(uuid())
  userId    Uuid            @map("user_id")
  roomId    Uuid            @map("room_id")
  startTime TimestamptzString @map("start_time")
  endTime   TimestamptzString @map("end_time")
  status    BookingStatus   @default(PENDING)

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  room Room @relation(fields: [roomId], references: [id], onDelete: Restrict)

  @@index([roomId, startTime, endTime], map: "idx_bookings_room_time")
  @@map("bookings")
}

enum Role       { ADMIN USER @@type("pg/text@1") }
enum RoomStatus { AVAILABLE MAINTENANCE @@type("pg/text@1") }
enum BookingStatus { PENDING APPROVED REJECTED CANCELLED @@type("pg/text@1") }
```

`@map` 把模型字段映射到数据库列名，`@@map` 把模型映射到表名。

时间字段使用 `TimestamptzString` 或 `DateTime(as: string)`，让 API 层拿到 ISO 字符串，避免时区展示随运行环境变化。

`@@index` 描述查询索引，`@relation` 声明外键和删除行为。

### 配置契约和生成器

`prisma.config.ts` 让 CLI 找到契约文件、生成目录和数据库连接串：

```ts
import {
  defineConfig as definePostgresConfig,
  postgres17,
  postgresDriver,
} from '@prisma/orm-postgres/config';
import { definePrismaConfig } from 'prisma/config';
import { loadEnvFiles } from './src/config/load-env.js';

loadEnvFiles();

export default definePrismaConfig({
  orm: definePostgresConfig({
    contract: {
      path: 'prisma/contract.prisma',
      requiredCapabilities: [...postgres17, ...postgresDriver],
    },
    output: 'src/generated/prisma8',
    db: { connection: process.env.DATABASE_URL ?? '' },
  }),
});
```

`postgres17` 告诉契约目标数据库版本，`postgresDriver` 提供交互事务等驱动能力。

`loadEnvFiles` 是工程里的辅助函数，用来让 CLI 和 NestJS 一样读取 `.env.local` 与 `.env`；不加载真实配置时，`DATABASE_URL` 会是空字符串。

生成契约产物：

```bash
pnpm db:emit
```

生成命令完成后会报告产物目录：

```text
Prisma contract emitted to src/generated/prisma8
```

![Prisma 8 从契约文件到生成物和运行时客户端的流程](../../assets/16-prisma-workflow.png)

*图 1：契约是唯一手写源文件；`contract.json` 和 `contract.d.ts` 由工具生成，运行时读取它们构建类型安全的客户端。*

生成物 `contract.json` 记录模型和字段，`contract.d.ts` 提供 TypeScript 类型。

不要手改这两个文件，契约修改后重新执行 `db:emit`。

### 创建客户端并执行查询

创建 `src/database/prisma.ts`：

```ts
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from '../generated/prisma8/contract.js';
import contractJson from '../generated/prisma8/contract.json' with { type: 'json' };

export const contract = contractFromJson<Contract>(contractJson);

export const createDatabase = (url: string) =>
  postgres({ contract, url });

export type Database = ReturnType<typeof createDatabase>;
```

这里使用 `contractFromJson` 读取生成物，`postgres()` 创建客户端。

客户端初始化时不会立刻打开连接，第一次查询才使用连接池，因此构建和类型检查不要求数据库在线。

在项目根目录写一个查询脚本：

```ts
import { createDatabase } from '../src/database/prisma.js';

const db = createDatabase(process.env.DATABASE_URL!);

const user = await db.orm.public.User
  .where({ email: 'admin@example.com' })
  .select('id', 'name', 'email', 'role')
  .first();

console.log(user);
await db.close();
```

查询会返回一条用户记录：

```text
{ id: '...', name: '管理员', email: 'admin@example.com', role: 'ADMIN' }
```

`db.orm.public.User` 对应 `public` 命名空间里的 `User` 模型。

`.where()` 过滤，`.select()` 决定返回字段，`.first()` 取一行，没有匹配时返回 `null`。

`.all()` 返回数组，`.firstOrThrow()` 在没有匹配时抛出错误。

### Prisma 8 的写操作和聚合

Prisma 8 的写方法名称和 Prisma 7 不同。

记住这几个：

```ts
// 新建一条或批量新建
const room = await db.orm.public.Room.create({
  name: '星河厅',
  capacity: 6,
  location: '二层',
});

await db.orm.public.Room.createAll([
  { name: '松涛厅', capacity: 10, location: '四层' },
  { name: '远山厅', capacity: 4, location: '一层' },
]);

// 更新第一条匹配记录，删除第一条匹配记录
await db.orm.public.Room.where({ id: room.id }).updateFirst({
  capacity: 8,
});
await db.orm.public.Room.where({ id: room.id }).deleteFirst();

// 批量更新、删除时必须明确过滤条件；where(all()) 表示有意匹配全部
await db.orm.public.Room.where({ status: 'MAINTENANCE' }).updateAll({
  status: 'AVAILABLE',
});
await db.orm.public.Room.where(all()).deleteAll();
```

写操作必须有过滤条件。

误用 `.update()` 或 `.delete()` 时，TypeScript 会提示方法不存在；这不是编辑器问题，Prisma 8 用 `updateFirst`、`updateAll`、`deleteFirst`、`deleteAll` 区分操作范围。

需要统计行数时使用 `.aggregate()`：

```ts
import { all } from '@prisma/orm-postgres/orm-client';

const result = await db.orm.public.Room
  .where(all())
  .aggregate((aggregate) => ({ total: aggregate.count() }));

console.log(result.total);
```

条件组合通过回调里的 `fns` 完成；可选过滤条件用 `optionalFilters` 添加，不要把 `undefined` 直接传给比较运算符：

```ts
import { optionalFilters } from '@prisma/orm-postgres/orm-client';

type RoomStatusFilter = 'AVAILABLE' | 'MAINTENANCE';
const query: { status?: RoomStatusFilter } = {};

const rooms = await db.orm.public.Room
  .where((room, { fns }) =>
    fns.and(
      room.capacity.gte(6),
      room.name.ilike('%厅%'),
    ),
  )
  .with(optionalFilters({ status: query.status }))
  .all();
```

`optionalFilters` 会跳过值为 `undefined` 的字段，保留 `null`、`0`、`false` 和空字符串。

必填的租户或用户过滤条件要留在 `.where()` 里，只把可选字段交给 `optionalFilters`；不要把整个 `req.query` 直接传进去。

分页和查询形状会在 [用 Prisma 替换会议室 Service](./05-用Prisma替换会议室Service.md) 展开。

### 本地练习库如何同步

练习阶段可以先创建空库，再用 Prisma 8 的声明式同步命令让表结构追上契约：

```bash
pnpm db:init
pnpm db:update
```

`db:init` 用于首次引导空练习库，`db:update` 把当前契约同步到练习库。

正式项目应使用团队批准的数据库变更流程，不在应用启动时自动修改生产表结构。

同步后若查询提示字段不存在，先确认是否重新执行过 `db:emit`，再确认数据库是否真的应用了契约。

配置文件中的 `postgres17` 和 `postgresDriver` 声明目标能力和驱动能力，而不是可选的装饰。

CLI 读取 `loadEnvFiles()` 后才拿到 `DATABASE_URL`；如果脚本不在项目根目录运行，环境变量加载失败会让配置变成空连接串。

把配置读取集中到 `prisma.config.ts` 和 Nest `ConfigModule`，不要把连接串分散写进多个脚本。

现在客户端已经能创建并执行一次最小查询，但本章的查询示例只是验证客户端装配；完整的契约字段、过滤、排序和关联在本章后半段展开，写入和分页见 [用 Prisma 替换会议室 Service](./05-用Prisma替换会议室Service.md)，错误转换见 [异常过滤器作用域与业务错误码](../../02-进阶篇/03-输入输出与错误处理/07-异常过滤器作用域与业务错误码.md)。

生产同步、迁移历史和团队发布流程不在主线内，练习环境同步也只对空的本地数据库使用。

## 补充：Prisma 8 契约模型、字段与关系

Prisma 8 把数据库结构写在一份契约文件 `prisma/contract.prisma` 中。

契约不是迁移记录，它描述当前应用需要哪些模型、字段类型、枚举和关系；`prisma contract emit` 根据它生成类型和运行时元数据。

![对象模型与关系模型在 Prisma 契约中的映射](../../assets/15-orm-mapping.png)

*图 1：契约中的模型、字段和关系决定数据库对象，也决定生成的 TypeScript 类型。*

### 契约描述当前结构，不替代 SQL 建模

Prisma 8 的契约文件是应用声明的数据形状：它把表、列、枚举、外键和索引写成可生成的模型。

运行 `prisma contract emit` 后，CLI 解析契约并输出运行时 JSON 与 TypeScript 类型；运行时客户端不再直接读取 `.prisma` 文本。

因此契约和你实际数据库结构是否一致，需要由开发流程或同步命令保证。

本教程不在正文展开生产迁移流程，本地练习通过明确的同步命令更新空练习库。

Prisma 8 的模型不是 Drizzle 那种“直接写数据库 DDL 的 TypeScript 对象”，也不等于领域模型。

它更接近数据访问层的 schema：一个 `Room` 模型的字段首先对应存储和查询类型，不应把请求 DTO、页面 ViewModel 或临时统计结果都塞进去。

Service 接收 Zod 校验后的输入，再把它转换成契约允许的写入形状。

### 一个模型由什么组成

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

#### 标量、枚举、数组和可选字段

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

类型后加 `?

` 是可空，不加 `?

` 通常表示查询结果中的必需字段；列表 `[]` 表示一对多的反向集合或 PostgreSQL 数组，具体含义取决于定义位置。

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

### 字段类型和空值

`String`、`Int`、`Boolean`、`DateTime`、`Json`、`Uuid`、数组和枚举是契约中的常见类型。

类型后加 `?

` 表示可空，例如 `avatarUrl String?

@map("avatar_url")`；可空字段在生成类型里是 `string | null`。

时间字段要明确输出形状：`TimestamptzString` 或 `DateTime(as: string)` 让应用拿到 ISO 字符串，避免不同机器时区不同导致比较结果变化。

不要用普通字符串保存时间。

### 关系和反向字段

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

### 契约设计检查

新增模型前先问：这是什么业务实体、主键是什么、哪些字段必填、哪些字段可空、谁引用谁、删除父行时子行怎么办、哪些查询需要索引。

契约中的外键删除动作要与业务一致：`Cascade` 不是“方便级联删除”的默认选项，`Restrict` 也不意味着永远不能删除父行，管理员可以先处理依赖关系。

契约修改后必须重新执行 `pnpm db:emit`，否则生成类型和运行时客户端会落后于契约；数据库实际结构也不能因为改了 `.prisma` 就自动变化的幻觉。

生产结构变更需要团队审批、备份和可回滚方案，本教程只在练习环境演示同步命令。

不要把纯展示字段、缓存结果或一次性表单字段塞进契约，除非它们确实是需要持久化的业务事实。

契约越干净，Prisma 8 生成的类型越好用。

## 补充：契约生成物、运行时客户端与 db.orm

契约不是运行时客户端。

`prisma contract emit` 把 `.prisma` 文件编译成 `contract.json` 和 `contract.d.ts`，再通过 `@prisma/orm-postgres` 的 `createDatabase` 创建带类型的客户端。

![Prisma 8 从契约到生成物和运行时客户端的流程](../../assets/16-prisma-workflow.png)

*图 1：契约源文件生成 JSON 和类型声明，运行时客户端加载后提供 `db.orm`、SQL builder 与 raw 查询接口。*

### 生成物在哪里

示例工程的契约位于 `apps/nest_example/prisma/contract.prisma`，生成物位于 `src/generated/prisma8/`：

```text
prisma/contract.prisma          契约源文件
src/generated/prisma8/contract.json   运行时可读的契约
src/generated/prisma8/contract.d.ts   类型声明
```

```bash
pnpm db:emit
```

生成物由工具产生，不要手改。

改了契约忘记 emit，类型检查和运行时看到的仍是旧结构，常见症状是新增字段在编辑器里不存在，或启动时提示契约不一致。

### 创建客户端

`src/database/prisma.ts` 把生成物装配起来：

```ts
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from '../generated/prisma8/contract.js';
import contractJson from '../generated/prisma8/contract.json' with { type: 'json' };

export const contract = contractFromJson<Contract>(contractJson);
export const createDatabase = (url: string) => postgres({ contract, url });
export type Database = ReturnType<typeof createDatabase>;
```

`postgres({ contract, url })` 是惰性初始化，第一次查询才建立连接池。

`Database` 类型从 `createDatabase` 推导，Service 注入这个类型即可，不需要在业务代码里重新加载契约。

生成物分两类：`contract.json` 是运行时读取的序列化契约，`contract.d.ts` 是编译阶段看得到的类型声明。

两者都来自同一次 `db:emit`，因此不要在生成后手改其中一个再期待另一个同步。

ESM 导入 JSON 要写带类型的 import attribute（如 `with { type: 'json' }`），并保证 TypeScript 配置允许 JSON 模块；这只是读取生成物，不是业务逻辑。

把 `contractFromJson` 与 `postgres` 拆开的好处是：配置阶段能先验证契约可解析，运行时再按连接串建立连接池；脚本可以创建临时客户端并在结束时 `await db.close()`，NestJS 则通过生命周期钩子关闭共享客户端。

不要在每次请求创建客户端，也不要忘记关闭临时脚本的客户端。

### db.orm 的寻址方式

```ts
const user = await db.orm.public.User.where({ email: 'user@example.com' }).first();
const rooms = await db.orm.public.Room.orderBy((room) => room.name.asc()).all();
```

`db.orm` 下的 `public` 是 PostgreSQL schema，`User`、`Room` 是契约模型。

模型集合提供 `.where()`、`.select()`、`.include()`、`.orderBy()`、`.limit()`、`.offset()`、`.first()`、`.all()`、`.create()`、`.updateFirst()`、`.deleteFirst()` 等方法。

不同 lane 的入口不要混淆：ORM 是 `db.orm.public.Model`，SQL builder 是 `db.sql`，raw SQL 是 `db.raw.sql`，执行查询用 `db.query(plan)`，写操作可以用 `db.execute(plan)`。

事务里的客户端参数名通常写作 `tx`，所有操作必须使用同一个 `tx`。

把这三条路径理解成选择复杂度：简单模型 CRUD 用 ORM；需要显式连接或聚合但不想拼完整 SQL 时用 SQL builder；PostgreSQL 特有表达式或窗口函数需要 raw SQL。

它们在同一个 `Database` 上共享连接池、事务和关闭生命周期，因此不要为了使用 raw SQL 再创建一个客户端。

`db.query(plan)` 返回结果行，`db.execute(plan)` 返回受影响计数；把写操作误交给 `query` 或把查询交给 `execute` 会导致结果形状错误。

生成计划时，表名、列名和 codec 由契约或显式声明决定；字符串插值只用于值绑定，不能把用户输入当作表名或 SQL 片段拼进去。

### 类型和查询结果

不写 `include` 时，关联字段不会出现在结果类型里；写了 `.select('id', 'name')`，结果类型只包含选中的列。

这是 Prisma 8 的显式查询形状：编辑器会提示你缺少哪些字段，运行时也会按契约解码。

类型安全不等于运行时一定成功。

比如接口拿到字符串 `roomId`，类型检查只保证它是 `string`，不会自动证明它是 UUID 或对应的行存在；`.first()` 仍可能返回 `null`。

Service 需要在类型的基础上处理不存在、权限不足和约束冲突，异常过滤器只负责把已知异常转换成 HTTP 响应，不负责补业务判断。

如果出现“契约里明明有字段，运行时说没有”，先检查是否执行了 `pnpm db:emit`、是否导入了最新生成物、运行中的进程是否用了旧构建产物；错误顺序通常是编译产物过期、数据库结构未同步、最后才是客户端代码问题。

不要把生成物提交成手工维护的第二份 schema。

## 把 Prisma 客户端接入 NestJS

Prisma 客户端已经能查询数据库，下一步是把它放进 NestJS。

一个进程应该共享一个客户端，配置从 `ConfigService` 读取，应用关闭时释放连接，业务 Service 通过依赖注入取得数据库对象。

![NestJS 与数据库、缓存和外部服务的整体边界](../../assets/31-system-architecture.png)

*图 1：NestJS 模块负责业务编排，Prisma 8 是共享数据库边界，数据库连接池随应用进程一起创建和关闭。*

## 用一个全局模块提供客户端

创建 `src/database/database.constants.ts`：

```ts
export const PRISMA = Symbol('PRISMA');
```

创建 `src/database/database.module.ts`：

```ts
import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PRISMA } from './database.constants.js';
import { createDatabase, type Database } from './prisma.js';

@Injectable()
class DatabaseLifecycle implements OnApplicationShutdown {
  constructor(@Inject(PRISMA) private readonly db: Database) {}

  async onApplicationShutdown(): Promise<void> {
    await this.db.close();
  }
}

@Global()
@Module({
  providers: [
    {
      provide: PRISMA,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        createDatabase(config.getOrThrow<string>('database.url')),
    },
    DatabaseLifecycle,
  ],
  exports: [PRISMA],
})
export class DatabaseModule {}
```

`useFactory` 只执行一次，创建的客户端被整个应用共享。

`@Global()` 让业务模块不需要在每个 `imports` 里重复导入数据库模块，适合这种基础设施。

`DatabaseLifecycle` 实现 `OnApplicationShutdown`，在应用收到关闭信号时关闭连接池。

业务 Service 通过 token 注入：

```ts
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PRISMA } from '../../database/database.constants.js';
import type { Database } from '../../database/prisma.js';

@Injectable()
export class RoomsService {
  constructor(@Inject(PRISMA) private readonly db: Database) {}

  async findOne(id: string) {
    const room = await this.db.orm.public.Room.where({ id }).first();
    if (!room) {
      throw new NotFoundException('会议室不存在');
    }
    return room;
  }
}
```

`Database` 是从 `createDatabase` 推导出的类型，Service 不需要知道底层契约路径。

测试或本地脚本可以注入另一个实现，只要它的类型满足接口；正式代码不要在每个 Service 里调用 `postgres()`。

这里统一使用 `PRISMA` token，而不是让每个 Service 自己 `new` 一个客户端。

客户端内部维护连接池，进程内共享一个实例才能复用连接；每个请求一个新客户端会把数据库连接数放大到请求数。

Service 仍然可以按业务拆成 `UsersRepository` 或 `RoomsService`，但底层注入的是同一个 `Database`。

不要通过全局变量绕过依赖注入：全局变量在测试、脚本和多进程环境下难以替换，也掩盖了模块依赖关系。

若某个模块只读或需要独立查询接口，定义一个明确的 Repository 类并注入同一个客户端；不要为了“解耦”建立一套与 Prisma 8 平行的 ORM。

## 配置和启动顺序

`AppModule` 先导入 `ConfigModule.forRoot({ isGlobal: true, load: [configuration], validate: validateEnv })`，再导入 `DatabaseModule`。

`DatabaseModule` 的工厂依赖 `ConfigService`，配置校验必须先完成。

在 `main.ts` 打开关闭钩子：

```ts
app.enableShutdownHooks();
```

没有这一行，进程收到 `SIGTERM` 时 NestJS 不会等待生命周期钩子，数据库连接可能在请求收尾前被系统终止。

打开钩子后，容器应给应用留出关闭时间；容器里的进程与信号见 [Compose 编排 API、PostgreSQL 与 Redis](../07-部署与运维/02-Compose编排API、PostgreSQL与Redis.md)，优雅退出见 [优雅退出、在途请求与资源关闭](../07-部署与运维/05-优雅退出、在途请求与资源关闭.md)。

应用启动时 `postgres()` 只创建客户端，不立即连接数据库。

因此 `pnpm build` 和 `pnpm typecheck` 在没有数据库的 CI 机器上仍能通过。

第一次查询失败时，检查 `DATABASE_URL`、数据库是否启动、角色权限和表结构是否同步。

`enableShutdownHooks()` 让 NestJS 监听进程信号并依次调用 `onModuleDestroy`、`onApplicationShutdown` 等钩子。

若容器在 `SIGTERM` 后立即被 kill，HTTP 连接还没排空，数据库客户端也没来得及关闭，事务可能停在半提交或连接被硬切断的状态。

给容器设置合理的 stop grace period，并让应用在关停期间停止接收新请求，是部署章节会接上的边界。

启动时配置校验比运行时才报错更好：用 `ConfigService.getOrThrow` 读取 `database.url`，缺少变量直接失败；密码和连接串不要出现在日志里。

数据库不可用时是否让整个应用启动失败，取决于就绪策略：进程可以启动并在 `/health/ready` 返回 503，也可以在前置检查失败时退出。

选择一种并保持一致，不要让半可用实例被负载均衡持续送流量。

## Service 负责事务边界

数据库模块只提供连接。

事务属于业务用例，应该写在 Service 中：

```ts
@Injectable()
export class RefreshTokenStore {
  constructor(@Inject(PRISMA) private readonly db: Database) {}

  async save(record: RefreshTokenRecord): Promise<void> {
    await this.db.transaction(async (tx) => {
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
  }
}
```

事务内所有查询都使用 `tx`。

把多个 Service 调用放进事务时，需要把 `tx` 作为参数传下去，不能让子 Service 偷偷使用全局 `db`，否则原子性会断开。

## 错误转换和边界

数据库抛出的错误不应原样返回。

唯一约束冲突可以检查 PostgreSQL 错误对象的 `sqlState === '23505'`，转换成 409；外键约束冲突对应 `23503`，可以转换成 400 或 409；连接失败属于基础设施错误，记录日志后返回 503 或 500。

业务层不要靠匹配完整错误字符串判断，错误码和约束名更稳定。

建议只在一个边界层读取驱动错误的 `code`/`sqlState` 和约束名，并把它们转换成 NestJS 的 `HttpException` 子类或领域错误。

不要把驱动对象、SQL 文本、参数值整个放进响应。

死锁 `40P01`、序列化失败 `40001` 可以按用例决定是否有界重试；`23505` 唯一冲突是否重试，要看是否会变成幂等成功，不能盲目循环。

### Service 边界

Controller 只把 HTTP 输入映射成参数，Service 负责校验后的业务判断、事务边界和错误语义。

一次“确认预订”可以跨多个表，但不要跨网络请求。

若需要写数据库后再发通知，先在事务内写数据库和 Outbox 记录，提交后由后台任务投递；不要先发邮件再提交事务，否则事务回滚会留下无法撤回的通知。

缓存是数据库之外的加速层，读取缓存失败时要能回到 Service 查数据库；写入数据库成功后再删除或更新缓存。

不要把 Prisma 客户端放进请求级 Provider，也不要为一次事务创建第二个客户端。

应用关闭时释放连接，事务失败时让异常向上抛出，由统一过滤器处理响应。

现在 Prisma 8 已经成为 NestJS 的共享数据层。

下一部分会进入认证和授权，先建立身份、密码、令牌、会话和常见攻击的基础概念，再用 NestJS 12 官方包实现。

## 本章小结

数据库模块用全局 Provider 提供一个 Prisma 8 客户端，工厂从 `ConfigService` 读取连接串，进程内共享连接池。

业务 Service 通过 `PRISMA` token 注入，事务边界写在业务用例中，事务内统一使用 `tx`。

应用开启 shutdown hooks 并关闭连接池，数据库错误在边界转换成稳定的 HTTP 状态码，外部副作用通过 Outbox/任务与事务分离。

## 参考链接

- [NestJS Modules](https://docs.nestjs.com/modules)

- [NestJS Lifecycle Events](https://docs.nestjs.com/fundamentals/lifecycle-events)

- [NestJS Configuration](https://docs.nestjs.com/techniques/configuration)

- [Prisma ORM Documentation](https://www.prisma.io/docs/orm)

---
