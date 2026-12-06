# 07.08 Drizzle 的最小工作流

上一节用 Prisma 8 完成了会议室查询。Drizzle 解决同一类问题，但入口不同：表结构直接写在 TypeScript 里，查询 API 贴着 SQL，生成的迁移文件是可以逐行审查的 SQL。

这一节只跑通一条最小链路：定义 `rooms` 表，生成迁移，连接 PostgreSQL，完成一次查询和一次写入。读完你能判断 Drizzle 和 Prisma 8 的差别，不需要同时维护两套业务代码。

![图 07.08-1 Drizzle 的 schema、迁移与查询共用同一份 TypeScript 定义](../../assets/0708-1-drizzle-flow.svg)

> **图 07.08-1** `schema.ts` 同时给 `drizzle-kit` 和运行时查询提供来源；迁移是独立 SQL 文件，查询由 `pg` 连接池执行。

版本基线：`drizzle-orm@0.45.4`、`drizzle-kit@0.31.11`、`pg@8.23.1`。Drizzle 仍在快速迭代，安装时把版本写死，升级前先看官方迁移说明。

官方文档：

- [Drizzle：PostgreSQL 入门](https://orm.drizzle.team/docs/get-started-postgresql)
- [Drizzle Kit：配置](https://orm.drizzle.team/docs/drizzle-config-file)
- [Drizzle：查询](https://orm.drizzle.team/docs/select)

## 先装四个包

```bash
pnpm add drizzle-orm@0.45.4 pg@8.23.1
pnpm add -D drizzle-kit@0.31.11 @types/pg
```

`drizzle-orm` 负责类型和查询构造，`drizzle-kit` 只负责生成、应用迁移和查看数据库差异。运行时仍然需要 `pg`，Drizzle 不自己实现 PostgreSQL 协议。

## 把表写进 TypeScript

新建 `src/db/schema.ts`：

```ts
import {
  index,
  integer,
  pgEnum,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const roomStatus = pgEnum('room_status', [
  'AVAILABLE',
  'MAINTENANCE',
]);

export const rooms = pgTable(
  'rooms',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 80 }).notNull().unique(),
    capacity: integer('capacity').notNull(),
    location: varchar('location', { length: 120 }).notNull(),
    status: roomStatus('status').notNull().default('AVAILABLE'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('idx_rooms_capacity').on(table.capacity),
  ],
);

export type Room = typeof rooms.$inferSelect;
export type NewRoom = typeof rooms.$inferInsert;
```

`pgTable` 的第一个参数是数据库表名，字段名单独写在每一列的第一个参数里。`$inferSelect` 是查询结果的类型，`$inferInsert` 是插入时的类型；两者都由同一份定义推导，不需要再手写 interface。

`rooms` 和 `room_status` 是数据库对象名。改了 TypeScript 变量名，不会自动改数据库名；迁移比较的是这里的字符串。

## 生成迁移，不直接改库

新建 `drizzle.config.ts`：

```ts
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
```

`dialect` 决定生成哪种数据库的 SQL，`schema` 指向表定义，`out` 是迁移文件的输出目录。`dbCredentials.url` 只在 `generate` 之外的连库命令里用到；这里直接从环境变量取，避免把连接串写进仓库。

生成迁移文件：

```bash
pnpm drizzle-kit generate
```

【预期输出】

```text
Reading config file 'drizzle.config.ts'
1 tables
rooms 5 columns 1 indexes 0 fks
Your SQL migration file ➜ drizzle/0000_xxx.sql
```

Drizzle Kit 生成的是普通 SQL，不是框架私有格式。打开 `drizzle/0000_xxx.sql`，先看清楚它准备建哪些表、加哪些约束，再执行：

```bash
pnpm drizzle-kit migrate
```

【预期输出】

```text
Reading config file 'drizzle.config.ts'
Applying migration 0000_xxx.sql
[✓] migrations applied successfully!
```

`generate` 只写文件，`migrate` 才连库执行。把这两步分开，迁移文件可以进代码审查，也能在 CI 里先检查再应用。`drizzle-kit push` 会跳过迁移文件直接改库，只适合本地临时试验，不要放进生产发布脚本。

## 查询贴着 SQL 写

新建 `src/db/client.ts`：

```ts
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.js';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
});

export const db = drizzle(pool, { schema });
```

`drizzle()` 接收一个已经创建好的 `pg.Pool`。连接池仍由 `pg` 管理，Drizzle 只把 TypeScript 查询翻译成 SQL，再把结果映射回对象。

插入一行：

```ts
import { db } from './db/client.js';
import { rooms } from './db/schema.js';

const [created] = await db
  .insert(rooms)
  .values({
    name: 'A301',
    capacity: 8,
    location: 'A 座 3 层',
  })
  .returning();

console.log(created);
```

`.values()` 接收 `NewRoom` 形状的对象，`.returning()` 让 PostgreSQL 把插入后的行返回。没有 `.returning()` 时，`created` 是 `undefined`，后面再读 `created.id` 就会报错。

按容量筛选并排序：

```ts
import { and, desc, eq, gte } from 'drizzle-orm';
import { db } from './db/client.js';
import { rooms } from './db/schema.js';

const rows = await db
  .select({
    id: rooms.id,
    name: rooms.name,
    capacity: rooms.capacity,
  })
  .from(rooms)
  .where(and(eq(rooms.status, 'AVAILABLE'), gte(rooms.capacity, 8)))
  .orderBy(desc(rooms.capacity))
  .limit(20);

console.log(rows);
```

这段查询和手写 SQL 的结构一一对应：`select`、`from`、`where`、`orderBy`、`limit`。`eq`、`gte`、`and` 都来自 `drizzle-orm`，字段来自 `rooms`，拼错列名会在编译时报错。

写入和删除同样直接：

```ts
await db.update(rooms)
  .set({ capacity: 12 })
  .where(eq(rooms.name, 'A301'));

await db.delete(rooms).where(eq(rooms.name, 'A301'));
```

`update` 和 `delete` 都必须带 `where`。漏掉 `where` 会改掉或删掉整张表，Drizzle 不会替你补默认条件。

需要多条语句一起成功时，用 `db.transaction()`：

```ts
await db.transaction(async (tx) => {
  const [room] = await tx.insert(rooms).values({
    name: 'A302',
    capacity: 12,
    location: 'A 座 3 层',
  }).returning();

  await tx.insert(rooms).values({
    name: `${room.name}-备用`,
    capacity: 6,
    location: room.location,
  });
});
```

事务回调里的所有语句都必须走 `tx`。用外层的 `db` 再写一条，会另借一条连接，不在这笔事务里。

## 和 Prisma 8 的边界

Drizzle 的类型来自 TypeScript 表定义，迁移来自 `drizzle-kit generate` 生成的 SQL；Prisma 8 的类型和运行时来自 `contract emit`，迁移走 `plan` 和 `migrate`。两套方案都能表达一对多、多对多和事务，差别在入口和可控性：

| 关注点 | Prisma 8 | Drizzle |
| --- | --- | --- |
| 表结构来源 | `contract.prisma` | TypeScript schema |
| 查询风格 | 契约生成的链式 API | SQL 形状的链式 API |
| 迁移产物 | plan 生成的迁移包 | 可读的 SQL 文件 |
| 关系查询 | `include` 回调 | `select` + `leftJoin` 或关系查询 |
| 适合的团队 | 想要统一契约和工具链 | 想贴近 SQL、自己掌控查询形状 |

选择时不要只看 GitHub 星数。先问团队能不能接受契约文件、迁移审查要做到多细、有没有人愿意维护 SQL 和 TypeScript 两套表定义。

## 常见失败

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `relation "rooms" does not exist` | 只跑了 `generate`，没跑 `migrate` | 先检查迁移文件，再执行 `drizzle-kit migrate` |
| `password must be a string` | `.env` 没加载，`DATABASE_URL` 为空 | 启动命令加 `--env-file=.env`，或由部署平台注入 |
| 查询结果类型是 `unknown` | 没有把 `schema` 传给 `drizzle()` | `drizzle(pool, { schema })` |
| 迁移在本地成功，CI 失败 | 本地用了 `push`，没有提交迁移文件 | CI 只执行已提交的 `migrate` |
| 两个请求互相等待 | 事务里锁顺序不一致 | 固定先锁会议室，再写预订 |

这一节只建立了 Drizzle 的最小闭环。下一节把两套方案放回会议室项目，按类型来源、迁移方式、SQL 可控性和团队成本做一次选型，不再重复 CRUD 语法。

<!-- chapter-nav:start -->
---

← [07.07 在 Nest 里集成 Prisma 8](07-在Nest里集成Prisma8.md) · [返回教程目录](../../README.md) · [07.09 Prisma 8 与 Drizzle 的选型](09-Prisma8与Drizzle的选型.md) →
<!-- chapter-nav:end -->
