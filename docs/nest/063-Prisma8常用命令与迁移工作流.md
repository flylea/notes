# 07.05 Prisma 8 常用命令与迁移工作流

前面几节都在本地改契约，然后用 `db update` 直接改库。

本地可以这样。

项目上线后就不行了。

线上库里有真实数据，不能每次改表都“按当前契约重建”。

你需要一组能审查、能重放的步骤。

这就是迁移。

迁移记录“从旧结构走到新结构”的过程。

契约记录“现在应该长什么样”。

两者一起用，才能知道数据库是怎么变成现在这样的。

先看 Prisma 8 的命令入口。

```bash
pnpm prisma -h
```

这里先只看命令入口，不连接数据库。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8d4303e562914ed4b5a96c870236f787~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1074&h=678&s=89326&e=png&b=181818)

Prisma 8 不再用旧版的 `prisma migrate dev` 一条命令包办。

主线拆成四步。

第一，`contract emit` 编译契约。

第二，`migration plan` 生成迁移包。

第三，`migration show` 审查迁移包。

第四，`db migrate` 执行迁移。

每一步都留下文件，都能在 CI 里检查。

## 先改一个字段

打开契约，给 `User` 加一个简介。

```prisma
// prisma/contract.prisma（节选）
model User {
  id        Uuid    @id @onCreate(uuid())
  email     String  @unique
  name      String?
  bio       String?
  createdAt TimestamptzString @default(now()) @map("created_at")

  @@map("users")
}
```

这里只加一列，不删数据。

这段契约改动只增加字段，适合拿来观察一次完整迁移。

这是最适合练习迁移的改动。

先编译契约。

```bash
pnpm db:emit
```

【预期输出】

```text
✔ Emitted contract.json and contract.d.ts
```

不跑这一步，后面的 plan 读到的还是旧契约。

结果常常是 `Planned 0 operation(s)`。

你以为迁移生成了，其实什么都没发生。

命令入口会列出当前版本支持的操作：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8d4303e562914ed4b5a96c870236f787~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1074&h=678&s=89326&e=png&b=181818)

平时最常用的是 `migration plan`、`migrate` 和 `db`。
先看命令，再看每一步生成什么文件。

## 生成迁移包

给这次改动起一个名字。

```bash
pnpm prisma migration plan --name add_user_bio
```

【预期输出】

```text
✔ Planned 1 operation(s)
  prisma/migrations/app/20261207T103000_add_user_bio
```

目录名里的时间会变，以你本机输出为准。

迁移包里通常有三个文件。

```text
prisma/migrations/app/20261207T103000_add_user_bio/
├── migration.json
├── migration.ts
└── ops.json
```

`migration.json` 是元数据，记录起点、终点和哈希。

`migration.ts` 是生成出来的 TypeScript。

`ops.json` 是真正会执行的 SQL 操作清单。

先别执行。

打开包看一眼。

```bash
MIGRATION=$(ls -dt prisma/migrations/app/*_add_user_bio | head -1)
pnpm prisma migration show "$MIGRATION"
```

【预期输出】

```text
AddColumn
  table: users
  column: bio
  type: text
  nullable: true

SQL preview:
ALTER TABLE "users" ADD COLUMN "bio" text;
```

确认它只加列，没有删表，也没有改类型。

再执行。

```bash
pnpm prisma db migrate --advance-ref db
```

【预期输出】

```text
✔ Applied 1 migration(s) (1 operation(s)) across 1 contract space(s)
```

数据库里多出 `bio` 列。

```bash
psql prisma_test -c '\d users'
```

【预期输出】

```text
 bio | text |
```

迁移成功以后，Prisma 会更新契约签名。

契约签名记录数据库已经走到哪一版契约。

它和代码里的 `migrations/app/refs/db.json` 不是一回事。

ref 在 Git 里，跟着分支走。

契约签名在数据库里，跟着环境走。

两个都要对上，后续 plan 才不会算错起点。

迁移目录是给人和机器一起看的：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/141cc568db0b4429983749d95b566e7e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=826&h=652&s=134319&e=png&b=000000)

人负责审查 SQL。
机器负责按顺序执行，并记录哪一版已经跑过。

## 检查数据库有没有被手改

有人可能在 `psql` 里直接加了一列。

代码不知道，契约也不知道。

跑一次 verify。

```bash
pnpm prisma db verify
```

【预期输出】

```text
✔ Database matches the contract
```

如果数据库结构和契约不一致，退出码是 `4`。

这时先别急着改契约。

先用 `--schema-only` 看是哪张表漂移。

```bash
pnpm prisma db verify --schema-only
```

这里只看实际表结构，不检查契约签名。

要只检查契约签名，把参数换成 `--signature-only`。

CI 发布门禁里，通常用 `--strict`。

它会把数据库里多出来的表或列也判成失败。

## 本地快速同步

原型阶段不想生成迁移包，可以用 `db update`。

```bash
pnpm prisma db update
```

这里会直接改库，适合本地临时同步。

它直接比较数据库和当前契约。

有差异就改库。

不写迁移文件，也不留历史。

本地临时试验很方便。

但它不能重放。

换一台机器，没有迁移文件，数据库还是旧的。

生产环境不要把它放进发布脚本。

## 初始化一个空库

新环境第一次建表，用 `db init`。

```bash
pnpm prisma db init
```

这里用于空库第一次建表，执行完会写入契约签名。

它只做增量操作，不会删已有结构。

已经有数据、又和契约差异很大时，它会停下。

不要拿它修一个正在使用的生产库。

接管已有库，用 `db sign`。

前提是数据库结构已经和契约一致。

```bash
pnpm prisma db sign
```

这里先验证结构，再写契约签名。

结构不一致，它不会强行签字。

CI 里通常加 `--no-advance-ref`，只签名，不动 ref。

## 迁移包里哪些能改

`migration.json` 不能改。

改了哈希就对不上。

`ops.json` 也不能手改。

它按内容寻址，是 `db migrate` 真正执行的东西。

需要补数据时，改 `migration.ts`。

例如给旧用户补默认简介。

改完重新生成操作清单。

```bash
MIGRATION=$(ls -dt prisma/migrations/app/*_add_user_bio | head -1)
node "$MIGRATION/migration.ts"
```

这条命令会重新生成同目录的 `ops.json` 和 `migration.json`。

只改 `migration.ts`、不重跑，执行的还是旧操作。

提交前再检查一次。

```bash
pnpm prisma migration check
```

【预期输出】

```text
✔ Migration package is valid
```

退出码 `2` 和 `4` 要分开看。

`2` 是命令没跑起来，常见原因是路径或参数错误。

`4` 是跑起来了，但完整性或漂移检查没过。

排查方向不一样。

## 提交时带哪些文件

一次迁移要提交四样东西。

契约文件。

`src/generated/prisma8/` 下的两个生成物。

新的迁移包。

迁移包对应的快照目录。

```text
prisma/contract.prisma
src/generated/prisma8/contract.json
src/generated/prisma8/contract.d.ts
prisma/migrations/app/20261207T103000_add_user_bio/
prisma/migrations/snapshots/<contract-hash>/
```

只提交迁移，不提交生成物，别人拉下来类型对不上。

只提交生成物，不提交迁移，数据库永远追不上代码。

快照也不能漏。

plan 要拿它和当前契约做差异比较。

删掉快照，历史节点就断了。

## 常用命令放在一起

| 命令 | 什么时候用 |
| --- | --- |
| `prisma contract emit` | 每次改完契约 |
| `prisma migration plan --name <name>` | 生成迁移包 |
| `prisma migration show <dir>` | 提交前审查 |
| `prisma db migrate` | 应用未执行的迁移 |
| `prisma db verify` | 检查数据库有没有漂移 |
| `prisma db init` | 空库第一次建表 |
| `prisma db update` | 本地临时同步，不留历史 |
| `prisma db sign` | 接管结构一致的已有库 |
| `prisma migration check` | 检查迁移包完整性 |

把这些命令固定成脚本，谁执行结果都一样。

出问题时先看退出码，再看 ref 和契约签名，最后才怀疑 SQL。

下一节回到查询，补分页、关联读取和事务这些常用写法。

## 参考链接

- [Prisma Migrate](https://www.prisma.io/docs/orm/migrations/how-migrations-work)
- [生成迁移](https://www.prisma.io/docs/orm/migrations/generating-a-migration)
- [Prisma CLI](https://www.prisma.io/docs/orm/reference/prisma-cli-reference)
- [Nest 官方文档：Prisma](https://docs.nestjs.com/data/prisma)

<!-- chapter-nav:start -->
---

← [07.04 Prisma 8 多对多映射与关联 CRUD](./062-Prisma8多对多映射与关联CRUD.md) · [返回教程目录](./README.md) · [07.06 Prisma 8 查询的补充用法](./064-Prisma8查询的补充用法.md) →
<!-- chapter-nav:end -->
