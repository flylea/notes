# 第 86 章 Prisma 8 是什么、安装与配置

数据库里已经有三张表，应用还需要用 TypeScript 查询它们。
Prisma 8 把结构写在 `contract.prisma`，运行 `prisma contract emit` 生成契约 JSON 和类型声明，再用 `postgres()` 创建客户端。

## Prisma 8 是什么、和手写 SQL 的分工

Prisma 8 是面向 TypeScript 的数据访问工具，使用契约优先的工作流：你声明数据模型和数据库能力，CLI 生成运行时契约与类型，应用通过 `@prisma/orm-postgres` 的客户端执行带类型的查询。
它负责把常见的 CRUD、过滤、关联和事务写成类型安全的方法，并在底层生成 SQL；PostgreSQL 仍负责真正执行 SQL、约束、索引、隔离级别和并发控制。

它和直接使用 `pg` 驱动的区别在于抽象层级：`pg` 把 SQL 字符串和结果直接交给你，自由但容易在字段名、类型和字符串拼装上出错；Prisma 8 把模型字段、选择形状和值绑定放进契约，让错误更早出现在类型检查阶段。
它和“数据库只是对象缓存”的计划相反：ORM 不会自动解决慢查询、N+1、重复预订或索引选择，复杂统计仍可以回到 SQL builder/raw SQL。

Prisma 8 的版本基线是 `prisma@8.0.1` 与 `@prisma/orm-postgres@8.0.1`。
安装前先确认 Node.js 满足契约要求，并锁定 pnpm lockfile；两个包版本必须匹配，CLI 生成的契约 JSON 才能被运行时客户端正确读取。
教程不展开 Prisma 7 的旧 API，也不引入 Drizzle 或 TypeORM。

## 安装与目录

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

## 配置契约和生成器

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

![Prisma 8 从契约文件到生成物和运行时客户端的流程](../assets/16-prisma-workflow.png)

*图 1：契约是唯一手写源文件；`contract.json` 和 `contract.d.ts` 由工具生成，运行时读取它们构建类型安全的客户端。*

生成物 `contract.json` 记录模型和字段，`contract.d.ts` 提供 TypeScript 类型。
不要手改这两个文件，契约修改后重新执行 `db:emit`。

## 创建客户端并执行查询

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

## Prisma 8 的写操作和聚合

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
分页和查询形状会在第 92 章展开。

## 本地练习库如何同步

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

现在客户端已经能创建并执行一次最小查询，但本章的查询示例只是验证客户端装配；完整的契约字段、过滤、排序、关联、写入和分页会在第 87–92 章逐步展开，错误转换放在第 93 章。
生产同步、迁移历史和团队发布流程不在主线内，练习环境同步也只对空的本地数据库使用。

## 本章小结

Prisma 8 以 `contract.prisma` 为手写源文件，`contract emit` 生成契约 JSON 和类型声明，`contractFromJson` 与 `postgres()` 在运行时创建客户端。
它把模型访问变成类型安全的方法，但数据库仍负责约束、索引、执行计划和事务。
安装时锁定 `prisma` 与 `@prisma/orm-postgres` 的 8.0.1 版本，配置 `prisma.config.ts`、生成物和显示连接环境；练习库同步只用于本地空库，生成物不要手改。

## 参考链接

- [Prisma ORM Documentation](https://www.prisma.io/docs/orm)
- [Prisma 8 Contract Authoring](https://github.com/prisma/orm/blob/main/docs/reference/contracts.md)
- [Prisma 8 ORM Client](https://github.com/prisma/orm)
- [PostgreSQL 17 Documentation](https://www.postgresql.org/docs/17/)

---

← [第 85 章 ORM 是什么、对象与关系模型的错位、连接与连接池](85-ORM是什么.md) · [返回教程目录](../README.md) · [第 87 章 Prisma 8 契约模型、字段与关系](87-Prisma契约模型与关系.md) →
