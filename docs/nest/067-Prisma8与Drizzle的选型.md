# 07.09 Prisma 8 与 Drizzle 的选型

前面两节，两个项目都跑通了。

一个用 Prisma 8。

一个用 Drizzle。

都能建表、查询、关联、事务和迁移。

那真实项目该选哪个？

先看迁移。

数据库里有一张表记录迁移执行情况。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2bd55f80d3f94d628c951bc6fe56a356~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1268&h=160&s=61319&e=png&b=000000)

迁移决定项目能不能安全改表。

这一步比查询语法重要。

## 第一件事：迁移怎么审查

Prisma 8 的迁移来自 `migration plan`。

产物是一个目录。

```text
prisma/migrations/app/20261207T103000_add_user_bio/
├── migration.json
├── migration.ts
└── ops.json
```

这段目录结构说明迁移包不是单个 SQL 文件。

审查时先跑 `migration show`。

它会把操作和 SQL 预览打出来。

团队要理解 contract、emit、plan、契约签名四件事。

任何一步漏掉，问题都会拖到别处才出现。

如果数据库被手改，`db verify` 会返回退出码 `4`；这时先查漂移，不要直接重跑迁移。

Drizzle 的迁移是普通 SQL。

```sql
ALTER TABLE "users" ADD COLUMN "bio" text;
```

这段 SQL 只加一列，读起来没有额外语法。

打开文件就能读。

代码审查工具也能直接显示。

如果团队坚持逐行看 SQL，Drizzle 更省沟通。

如果团队更想要契约、生成物和校验命令连成一条链，Prisma 8 的边界更清楚。

先看两种查询入口的形状：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9b8bafec64a54cc6bb13548d5e74c060~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1108&h=596&s=108843&e=png&b=1f1f1f)

Prisma 的调用以模型为中心。
关系通过字段读取。

## 第二件事：查询贴着 SQL 还是贴着模型

同一个“按部门查员工”，两种写法都跑过。

Prisma 8 的查询以模型为中心。

下面两段来自不同项目，只做写法对照。

```ts
import { db } from './db.js';

const department = await db.orm.public.Department
  .where({ name: '技术部' })
  .include('employees', (employee) => employee.select('name', 'phone'))
  .first();
```

这段查询把关联读取交给模型层。

调用方看到的是部门和员工。

它不需要知道底下用了 JOIN，还是相关子查询。

普通 CRUD 和关系读取写起来快。

Drizzle 的查询以 SQL 为中心。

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

这段查询把表、连接条件和字段都写在同一处。

调用方直接看到 `select`、`from`、`leftJoin`、`where`。

查询形状完全可控。

写窗口函数、CTE、PostgreSQL 特有语法时，Drizzle 更直接。

代价是每个查询都要自己拼。

团队里的查询会散在不同文件里。

另一种入口直接写 SQL 形状：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d2d719a533be44b8968b41c74b03946d~tplv-k3u1fbpfcp-jj-mark:3024:0:0:0:q75.awebp#?w=890&h=702&s=91178&e=png&b=000000)

表、列和 join 都写在调用里。
类型从表定义推导，不依赖生成的客户端。

## 第三件事：类型从哪里来

Prisma 8 的类型来自契约生成物。

`contract.d.ts` 参与 TypeScript 检查。

`contract.json` 参与运行时查询。

改了契约，必须重新 emit。

忘了 emit，编辑器和运行时会一起骗你。

Drizzle 的类型来自 TypeScript 表定义。

```ts
import { departments } from './schema.js';

export type Department = typeof departments.$inferSelect;
export type NewDepartment = typeof departments.$inferInsert;
```

这段类型不需要额外生成步骤。

表定义就是类型来源。

没有额外生成步骤。

但表定义和 SQL 迁移是两份东西。

改了 schema 文件，还要生成并提交迁移 SQL。

两种方案都要维护“结构源”和“迁移”。

只是一个多一层生成物，一个少一层。

## 第四件事：升级谁来扛

Prisma 8 目前仍是 release candidate。

CLI 和运行时要求精确配对。

```json
{
  "dependencies": {
    "@prisma/orm-postgres": "8.0.0-rc.28"
  },
  "devDependencies": {
    "prisma": "8.0.0-rc.40"
  }
}
```

这段版本表说明两个 Prisma 包要一起升级。

升级要两个一起升。

先 emit，再跑迁移和业务。

这不是“装完就不管”的依赖。

Drizzle 的版本迭代也快。

但表定义就是 TypeScript。

出问题时可以直接看生成的 SQL。

它没有 contract emit 这一步。

也没有 Prisma 8 那套契约签名和迁移包。

维护成本落在 SQL 和 TypeScript 表定义上。

## 用一次改动做判断

给 `users` 加一列 `bio`。

Prisma 8 的步骤是：

```bash
pnpm prisma contract emit
pnpm prisma migration plan --name add_user_bio
MIGRATION=$(ls -dt prisma/migrations/app/*_add_user_bio | head -1)
pnpm prisma migration show "$MIGRATION"
pnpm prisma db migrate
pnpm prisma db verify
```

这段命令把契约、迁移和校验串成一条线。

Drizzle 的步骤是：

```bash
pnpm drizzle-kit generate
pnpm drizzle-kit migrate
```

这里只有两步：先生成 SQL，再执行迁移。

Prisma 8 多出 emit、plan、show、verify 这些步骤。

Drizzle 少几步，但生成的 SQL 要自己看。

谁更省事，不取决于命令条数。

取决于团队平时有没有人看迁移。

没人看迁移，Prisma 8 的多一步只是形式。

有人看迁移，Drizzle 的 SQL 文件更直接。

## 再看团队

团队主要写标准 CRUD。

关系查询多。

希望类型和运行时由一份契约统一。

愿意维护生成物和迁移包。

选 Prisma 8。

团队熟悉 SQL。

查询大量依赖 PostgreSQL 特性。

希望每次迁移都能逐行审 SQL。

愿意自己维护查询形状。

选 Drizzle。

不要只看 GitHub 星数。

也不要因为 Prisma 8 名字更熟就默认选它。

选型的成本在半年后改表、排错和交接。

不在第一次跑通。

## 这个项目怎么选

会议室项目的主线选 Prisma 8。

原因是它把契约、生成物、迁移和运行时串成了一条可检查的路径。

教程里每次改表，都能看到每一步产生什么文件。

这对学习有帮助。

Drizzle 保留一条最小路线。

它用来说明“SQL 优先”是什么样。

不要求项目同时维护两套 ORM。

一个模块只选一套。

两套混在一个业务里，类型、连接池和事务边界都会变复杂。

## 选错的代价

团队没人愿意读契约和迁移包，却选了 Prisma 8。

结果是每次改表都等一个人。

其他人只会改业务代码。

CI 一旦漏掉迁移检查，预发库和线上库会悄悄分叉。

团队主要写标准 CRUD，却选了 Drizzle。

每个查询都要自己拼 `select` 和 `leftJoin`。

同一个列表接口的 SQL 散在多个文件里。

业务涨得快时，重复查询比重型 ORM 更难统一。

判断办法很直接。

让最常改这段代码的两个人各做一次“新增字段并查询”。

记录他们卡在哪一步。

卡在 contract 和迁移包，选 Drizzle。

卡在 SQL 拼接，选 Prisma 8。

这比开会争“哪个框架更强”有用。

## 参考链接

- [Prisma ORM 8](https://www.prisma.io/docs/orm)
- [Prisma Migrate](https://www.prisma.io/docs/orm/migrations/how-migrations-work)
- [Drizzle PostgreSQL](https://orm.drizzle.team/docs/get-started-postgresql)
- [Drizzle Kit](https://orm.drizzle.team/docs/drizzle-config-file)
- [Nest 官方文档：Drizzle](https://docs.nestjs.com/data/drizzle)

<!-- chapter-nav:start -->
---

← [07.08 Drizzle 的最小工作流](./066-Drizzle快速入门SQL优先.md) · [返回教程目录](./README.md) · [08.01 Redis 入门](./068-Redis入门.md) →
<!-- chapter-nav:end -->
