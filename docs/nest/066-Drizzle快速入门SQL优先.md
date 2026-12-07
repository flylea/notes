# 07.08 Drizzle 的最小工作流

上一节用 Prisma 8 完成了部门和员工。

Prisma 8 的表定义写在 `contract.prisma` 里。

先看一张图。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9b8bafec64a54cc6bb13548d5e74c060~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1108&h=596&s=108843&e=png&b=1f1f1f)

`model` 是 Prisma 的 DSL。

DSL 是一种专门给某个工具用的语言。

它不是数据库 SQL，也不是 TypeScript。

Drizzle 换了一条路。

表定义直接写在 TypeScript 里。

查询也按 SQL 的形状写。

这一节从空目录跑通一条最小链路。

建表。

生成迁移。

插入数据。

关联查询。

事务。

## 建项目并安装

```bash
mkdir drizzle-test
cd drizzle-test
pnpm init
```

这里先建一个空项目，再安装依赖。

安装运行时和迁移工具。

```bash
pnpm add drizzle-orm@0.45.4 pg@8.23.1
pnpm add -D drizzle-kit@0.31.11 @types/pg@8.15.5 typescript@~6.0.2 tsx@4.23.15 dotenv@17.2.3
```

这里把运行时和开发工具分开安装。

`drizzle-orm` 负责查询构造和类型。

`drizzle-kit` 负责生成、执行迁移。

`pg` 负责 PostgreSQL 连接池。

Drizzle 不自己实现 PostgreSQL 协议。

它最终仍通过 `pg` 发 SQL。

改 `package.json`。

```json
// package.json
{
  "name": "drizzle-test",
  "private": true,
  "type": "module",
  "scripts": {
    "generate": "drizzle-kit generate",
    "migrate": "drizzle-kit migrate",
    "dev": "tsx --env-file=.env src/index.ts"
  },
  "dependencies": {
    "drizzle-orm": "0.45.4",
    "pg": "8.23.1"
  },
  "devDependencies": {
    "@types/pg": "8.15.5",
    "dotenv": "17.2.3",
    "drizzle-kit": "0.31.11",
    "tsx": "4.23.15",
    "typescript": "~6.0.2"
  }
}
```

这段脚本把生成、迁移和本地运行固定成三条命令。

写 `tsconfig.json`。

```json
// tsconfig.json
{
  "compilerOptions": {
    "target": "ES2023",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "types": ["node"]
  }
}
```

这段配置让 Node 按 ESM 加载 TypeScript。

再写环境变量。

```env
# .env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/drizzle_test"
```

这里的数据库名要和 `createdb` 一致。

先建库。

```bash
createdb drizzle_test
```

如果库已经存在，这条命令会报错，可以跳过。

## 把表写进 TypeScript

新建 `src/db/schema.ts`。

```ts
// src/db/schema.ts
import {
  index,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const departments = pgTable('departments', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 80 }).notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const employees = pgTable(
  'employees',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 80 }).notNull(),
    phone: varchar('phone', { length: 30 }).notNull(),
    departmentId: uuid('department_id')
      .notNull()
      .references(() => departments.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('employees_department_id_idx').on(table.departmentId),
  ],
);

export type Department = typeof departments.$inferSelect;
export type NewDepartment = typeof departments.$inferInsert;
export type Employee = typeof employees.$inferSelect;
export type NewEmployee = typeof employees.$inferInsert;
```

这段表定义就是 Drizzle 的结构源，查询类型也从这里推导。

`pgTable` 的第一个参数是数据库表名。

每个字段的第一个参数是列名。

`references(() => departments.id)` 就是外键。

`onDelete: 'cascade'` 和 Prisma 契约里的 `onDelete: Cascade` 是同一件事。

`$inferSelect` 推导查询结果的类型。

`$inferInsert` 推导插入时的类型。

类型和表定义来自同一份代码。

不用再单独生成类型文件。

生成迁移前，先对照 Prisma 的入口：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9b8bafec64a54cc6bb13548d5e74c060~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1108&h=596&s=108843&e=png&b=1f1f1f)

Prisma 先读契约，再生成客户端。
Drizzle 不生成这层客户端，表定义和查询都留在 TypeScript 里。

## 生成迁移 SQL

新建 `drizzle.config.ts`。

```ts
// drizzle.config.ts
import 'dotenv/config';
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

这段配置告诉 Drizzle Kit 去哪读表定义、把 SQL 写到哪里。

生成迁移。

```bash
pnpm generate
```

【预期输出】

```text
Reading config file 'drizzle.config.ts'
2 tables
departments 3 columns 1 indexes 0 fks
employees 5 columns 2 indexes 1 fks
Your SQL migration file ➜ drizzle/0000_xxx.sql
```

打开生成的 SQL。

```sql
-- drizzle/0000_xxx.sql
CREATE TABLE "departments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" varchar(80) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "departments_name_unique" UNIQUE("name")
);

CREATE TABLE "employees" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" varchar(80) NOT NULL,
  "phone" varchar(30) NOT NULL,
  "department_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "employees"
ADD CONSTRAINT "employees_department_id_departments_id_fk"
FOREIGN KEY ("department_id") REFERENCES "departments"("id")
ON DELETE cascade;

CREATE INDEX "employees_department_id_idx"
ON "employees" ("department_id");
```

这段 SQL 可以直接进代码审查，不需要先理解一套 DSL。

这里生成的 SQL 可以直接读。

表名、列名、外键、索引都在文件里。

代码审查时，不用先学一套迁移 DSL。

Drizzle 也有 `push` 命令，可以跳过迁移文件直接改库。

原型期能用。

生产不要用。

没有迁移文件，换环境就重放不出来。

## 执行迁移

```bash
pnpm migrate
```

【预期输出】

```text
Reading config file 'drizzle.config.ts'
Applying migration 0000_xxx.sql
[✓] migrations applied successfully!
```

这里先写文件，再执行迁移，两步分开。

数据库里出现两张表。

```bash
psql drizzle_test -c '\dt'
```

【预期输出】

```text
 public | departments | table | postgres
 public | employees   | table | postgres
```

`generate` 只写文件。

`migrate` 才连库执行。

把两步分开，迁移文件才能进代码审查。

## 创建数据库客户端

新建 `src/db/client.ts`。

```ts
// src/db/client.ts
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.js';

const url = process.env.DATABASE_URL;

if (!url) {
  throw new Error('缺少 DATABASE_URL');
}

export const pool = new Pool({
  connectionString: url,
  max: 10,
  connectionTimeoutMillis: 2_000,
});

export const db = drizzle(pool, { schema });
```

这段客户端复用同一个连接池，业务代码只拿 `db`。

`Pool` 管理连接。

`drizzle()` 拿到池和 schema。

`schema` 让查询结果能带上表类型。

`max: 10` 是每个进程最多 10 条连接。

10 个副本就是 100 条。

要按数据库的总连接数反推，不是越大越好。

查询 API 也和 Prisma 不同：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d2d719a533be44b8968b41c74b03946d~tplv-k3u1fbpfcp-jj-mark:3024:0:0:0:q75.awebp#?w=890&h=702&s=91178&e=png&b=000000)

模型式写法先定义模型，再查数据库。
Drizzle 的写法更接近 SQL，后面用同一组数据对照。

## 插入和查询

先插入部门。

```ts
// src/insert.ts
import { eq } from 'drizzle-orm';
import { db, pool } from './db/client.js';
import { departments, employees } from './db/schema.js';

const [department] = await db
  .insert(departments)
  .values({ name: '技术部' })
  .returning();

console.log('department:', department);

const [employee] = await db
  .insert(employees)
  .values({
    name: '小张',
    phone: '13333333333',
    departmentId: department.id,
  })
  .returning();

console.log('employee:', employee);

const found = await db
  .select({
    id: departments.id,
    name: departments.name,
  })
  .from(departments)
  .where(eq(departments.name, '技术部'));

console.log('found:', found);

await pool.end();
```

这里 `.insert()` 对应 `INSERT`。

`.values()` 是要插入的数据。

`.returning()` 让 PostgreSQL 把插入后的行返回。

不写 `returning`，结果里没有插入行。

`.select()` 对应 `SELECT`。

`.from()` 指定表。

`.where(eq(...))` 指定条件。

跑一下。

```bash
pnpm dev
```

【预期输出】

```text
department: {
  id: '<uuid>',
  name: '技术部',
  createdAt: 2026-12-07T11:00:00.000Z
}
employee: {
  id: '<uuid>',
  name: '小张',
  phone: '13333333333',
  departmentId: '<uuid>',
  createdAt: 2026-12-07T11:00:00.000Z
}
found: [ { id: '<uuid>', name: '技术部' } ]
```

这段脚本先插部门，再用部门 `id` 插员工，最后查回来。

## 关联查询用 join

Drizzle 不会自动把员工挂到部门对象上。

要写 `leftJoin`。

```ts
// src/join.ts
import { eq } from 'drizzle-orm';
import { db, pool } from './db/client.js';
import { departments, employees } from './db/schema.js';

const rows = await db
  .select({
    departmentName: departments.name,
    employeeName: employees.name,
    phone: employees.phone,
  })
  .from(departments)
  .leftJoin(employees, eq(employees.departmentId, departments.id))
  .where(eq(departments.name, '技术部'));

console.log(rows);

await pool.end();
```

这段代码和手写 SQL 一一对应。

先选部门。

再左连接员工。

连接条件写在 `eq` 里。

结果是一行一个员工。

如果部门没有员工，员工字段是 `null`。

跑一下。

```bash
pnpm tsx --env-file=.env src/join.ts
```

【预期输出】

```text
[
  {
    departmentName: '技术部',
    employeeName: '小张',
    phone: '13333333333'
  }
]
```

这段查询把部门名和员工名放在同一行结果里。

## 更新和删除

更新员工电话。

```ts
// src/update.ts
import { eq } from 'drizzle-orm';
import { db, pool } from './db/client.js';
import { employees } from './db/schema.js';

const updated = await db
  .update(employees)
  .set({ phone: '13200000000' })
  .where(eq(employees.name, '小张'))
  .returning();

console.log(updated);

await pool.end();
```

这里用员工姓名做条件，返回更新后的行。

`update` 必须带 `where`。

漏掉会改整张表。

Drizzle 不会替你补条件。

删除也一样。

```ts
// src/delete.ts
import { eq } from 'drizzle-orm';
import { db, pool } from './db/client.js';
import { departments } from './db/schema.js';

const deleted = await db
  .delete(departments)
  .where(eq(departments.name, '技术部'))
  .returning();

console.log(deleted);

await pool.end();
```

这里删部门，外键会把员工一起带走。

外键是 `onDelete: 'cascade'`。

删除部门时，员工会一起删。

## 事务

创建部门和员工，用 `db.transaction()`。

```ts
// src/transaction.ts
import { db, pool } from './db/client.js';
import { departments, employees } from './db/schema.js';

const result = await db.transaction(async (tx) => {
  const [department] = await tx
    .insert(departments)
    .values({ name: '销售部' })
    .returning();

  const [employee] = await tx
    .insert(employees)
    .values({
      name: '小李',
      phone: '13222222222',
      departmentId: department.id,
    })
    .returning();

  return { department, employee };
});

console.log(result);

await pool.end();
```

这段事务里，部门和员工要么一起写入，要么一起回滚。

事务里的查询必须用 `tx`。

用外层 `db` 再写一条，会另借连接。

那条写入不会跟着回滚。

## 和 Prisma 8 对照

同一件“按部门查员工”，两边写法不同。

Prisma 8 用 `include`。

下面两段来自不同项目，只做写法对照。

```ts
import { db } from './db.js';

const department = await db.orm.public.Department
  .where({ name: '技术部' })
  .include('employees', (employee) => employee.select('name', 'phone'))
  .first();
```

这段是 07.03 的 Prisma 写法，用来对照。

Drizzle 用 `leftJoin`。

```ts
import { eq } from 'drizzle-orm';
import { db } from './db/client.js';
import { departments, employees } from './db/schema.js';

const rows = await db
  .select({
    departmentName: departments.name,
    employeeName: employees.name,
    phone: employees.phone,
  })
  .from(departments)
  .leftJoin(employees, eq(employees.departmentId, departments.id))
  .where(eq(departments.name, '技术部'));
```

这段和上面的 Prisma 查询做同一件事，只是把 JOIN 写出来。

Prisma 8 把关系查询藏在模型里。

Drizzle 把 SQL 形状摊开。

两种方式都能完成任务。

区别在于团队更愿意维护契约，还是更愿意维护 SQL。

下一节把这个判断展开，用同一组需求做一次选型。

## 参考链接

- [Drizzle PostgreSQL 入门](https://orm.drizzle.team/docs/get-started-postgresql)
- [Drizzle Kit 配置](https://orm.drizzle.team/docs/drizzle-config-file)
- [Drizzle 查询](https://orm.drizzle.team/docs/select)
- [Nest 官方文档：Drizzle](https://docs.nestjs.com/data/drizzle)

<!-- chapter-nav:start -->
---

← [07.07 在 Nest 里集成 Prisma 8](./065-在Nest里集成Prisma8.md) · [返回教程目录](./README.md) · [07.09 Prisma 8 与 Drizzle 的选型](./067-Prisma8与Drizzle的选型.md) →
<!-- chapter-nav:end -->
