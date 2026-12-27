# 第 88 章 契约生成物、运行时客户端与 db.orm

契约不是运行时客户端。
`prisma contract emit` 把 `.prisma` 文件编译成 `contract.json` 和 `contract.d.ts`，再通过 `@prisma/orm-postgres` 的 `createDatabase` 创建带类型的客户端。

![Prisma 8 从契约到生成物和运行时客户端的流程](../assets/16-prisma-workflow.png)

*图 1：契约源文件生成 JSON 和类型声明，运行时客户端加载后提供 `db.orm`、SQL builder 与 raw 查询接口。*

## 生成物在哪里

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

## 创建客户端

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

## db.orm 的寻址方式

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

## 类型和查询结果

不写 `include` 时，关联字段不会出现在结果类型里；写了 `.select('id', 'name')`，结果类型只包含选中的列。
这是 Prisma 8 的显式查询形状：编辑器会提示你缺少哪些字段，运行时也会按契约解码。

类型安全不等于运行时一定成功。
比如接口拿到字符串 `roomId`，类型检查只保证它是 `string`，不会自动证明它是 UUID 或对应的行存在；`.first()` 仍可能返回 `null`。
Service 需要在类型的基础上处理不存在、权限不足和约束冲突，异常过滤器只负责把已知异常转换成 HTTP 响应，不负责补业务判断。

如果出现“契约里明明有字段，运行时说没有”，先检查是否执行了 `pnpm db:emit`、是否导入了最新生成物、运行中的进程是否用了旧构建产物；错误顺序通常是编译产物过期、数据库结构未同步、最后才是客户端代码问题。
不要把生成物提交成手工维护的第二份 schema。

## 本章小结

契约源文件经过 `pnpm db:emit` 生成 `contract.json` 和 `contract.d.ts`，运行时用 `contractFromJson` 和 `postgres({ contract, url })` 创建客户端。
模型从 `db.orm.public.<Model>` 访问，查询方法显式声明选择的字段和关联；`db.orm`、`db.sql`、`db.raw.sql` 共享连接与事务，但必须按返回形状选择 `db.query` 或 `db.execute`。
生成物不要手改，临时客户端要关闭，事务内统一使用 `tx`。

## 参考链接

- [Prisma ORM Repository](https://github.com/prisma/orm)
- [Prisma 8 ORM client](https://github.com/prisma/orm)
- [NestJS Providers](https://docs.nestjs.com/providers)
- [菜鸟教程：PostgreSQL 教程](https://www.runoob.com/postgresql/postgresql-tutorial.html)

---

← [第 87 章 Prisma 8 契约模型、字段与关系](87-Prisma契约模型与关系.md) · [返回教程目录](../README.md) · [第 89 章 Prisma 8 基础 CRUD 与查询](89-Prisma基础CRUD.md) →
