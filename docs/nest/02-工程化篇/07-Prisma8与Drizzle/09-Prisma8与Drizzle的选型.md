# 07.09 Prisma 8 与 Drizzle 的选型

两套 ORM 都能完成会议室项目的查询、关联和迁移。真正要决定的是：表结构由谁定义，迁移由谁生成，类型和 SQL 之间隔了几层。

这一节不讲 API，只给出四个判断点和一条默认路线。

![图 07.09-1 按迁移审查、SQL 依赖和团队成本依次判断](../../assets/0709-1-orm-decision.svg)

> **图 07.09-1** 先命中的条件决定结果：前两问任一为“是”选 Drizzle，第三问为“是”才选 Prisma 8。

## 先看表结构放在哪里

Prisma 8 把表结构放在 `contract.prisma`，再执行 `contract emit` 生成 `contract.json` 和 `contract.d.ts`。运行时读取生成物，类型也从生成物来。

Drizzle 把表结构直接写在 TypeScript 里，`rooms`、`bookings` 这些对象既是查询入口，也是类型来源。`drizzle-kit` 再从 schema 生成 SQL 迁移。

两者都能做到“先改结构，再迁移”，区别在额外产物。Prisma 8 多一份 contract 文件、两个生成物和一条 emit 命令；Drizzle 少一层生成，但表定义和 SQL 迁移要分别维护。

## 再看迁移怎么审查

Prisma 8 的迁移是 `plan` 生成的迁移包，里面有 `migration.json`、`migration.ts` 和 `ops.json`。审查时看 operation 和 SQL 预览，完整性由 hash 和 marker 保证。

Drizzle 的迁移是普通 `.sql` 文件。打开文件就能读，代码审查工具也直接显示。需要手写数据回填时，可以在 SQL 文件里补语句，但同样要接受“迁移一旦应用就不要再改”的规则。

团队里如果有人坚持逐行看 SQL，Drizzle 的审查成本更低。团队更想要统一契约、生成物和校验命令，Prisma 8 的边界更清楚。

## 然后看查询能否表达业务

会议室的常见查询有：按时间范围找冲突、按容量筛可用房间、取每个用户最近三条预订、统计每间房的使用时长。

Prisma 8 的 `include`、`where`、`orderBy`、`aggregate` 能覆盖这些场景，复杂聚合仍要落到原生 SQL。Drizzle 的 `select`、`leftJoin`、`groupBy` 更接近 SQL，写窗口函数和 CTE 时更直接。

判断方法看两件事：这段查询半年后还能不能改，团队里谁来改。如果查询大量依赖 PostgreSQL 特性，Drizzle 的 SQL 形状更省沟通；如果查询主要是标准 CRUD 和关系读取，Prisma 8 的回调更集中。

## 最后看团队成本

Prisma 8 当前仍是 rc，CLI 和运行时要求精确配对。升级时要同时改两个版本，先 emit，再跑迁移和业务。这个成本必须写进维护计划。

Drizzle 的版本迭代也快，但表定义就是 TypeScript，出问题时可以直接看生成的 SQL。它没有 Prisma 8 那样的 contract 生成步骤，也没有 `PrismaClient` 的旧入口。

新人上手时，Prisma 8 需要先理解 contract、emit、plan、marker 四个概念；Drizzle 需要先理解 `pgTable`、查询构造器和 `drizzle-kit` 三件事。两者都不是“装完就会”，差别在概念数量和调试路径。

## 这个项目怎么选

会议室项目的主线选 Prisma 8，因为它把契约、迁移和运行时产物串成了一条可检查的链路，适合教程里反复验证“类型从哪来、表从哪来”。Drizzle 作为对照路线，保留最小可运行示例，不要求两套代码同时维护。

如果换成一个 PostgreSQL 特性用得多、团队又熟悉 SQL 的项目，可以把默认路线换成 Drizzle。选型结论要跟着项目走，不要跟着框架热度走。

## 选错的代价

两种选型失败都很常见，代价不在“跑不起来”，在维护阶段。

团队里没人愿意读 contract 和迁移包，却选了 Prisma 8。结果是每次改表都等同一个人执行 emit、plan 和 migrate，其他人只会改业务代码。CI 里一旦漏掉 `migration check`，测试库和线上库会悄悄分叉。

团队主要写标准 CRUD，却选了 Drizzle。每个查询都要自己拼 `select`、`leftJoin` 和 `groupBy`，同一个列表接口的 SQL 散在多个文件里。业务涨得快时，重复的查询构造比重型 ORM 更难统一。

判断办法很直接：让最常改这段代码的两个人各写一次“新增字段并查询”，记录他们卡在哪一步。卡在 contract 和迁移包，说明团队更适合 Drizzle；卡在 SQL 拼接，说明 Prisma 8 更合适。

<!-- chapter-nav:start -->
---

← [07.08 Drizzle 的最小工作流](08-Drizzle快速入门SQL优先.md) · [返回教程目录](../../README.md) · [08.01 Redis 入门](../08-Redis与缓存/01-Redis入门.md) →
<!-- chapter-nav:end -->
