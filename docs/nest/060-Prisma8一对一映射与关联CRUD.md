# 07.02 Prisma 8 一对一映射与关联 CRUD

数据库里的表和表可以有关系。

用户和身份证是一对一。

部门和员工是一对多。

文章和标签是多对多。

关系靠外键保存。

多对多还要多一张中间表。

这一节只处理一对一。

先看一个最简单的例子：一个用户只有一张身份证，一张身份证只属于一个用户。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/289f4e8f06344612b44eb5b1ea5da799~tplv-k3u1fbpfcp-watermark.image?)

## 一对一在数据库里怎么存

关系数据库没有专门的“一对一类型”。

它就是外键加唯一约束。

在 `id_cards` 表里放一列 `user_id`。

这一列指向 `users.id`。

再给 `user_id` 加唯一约束。

这样同一个用户就不能挂两张身份证。

Prisma 8 把这层结构写进契约。

外键放在哪张表，就由哪张表声明 `@relation`。

另一侧只写反向字段，不增加数据库列。

接着动手。

项目继续用 07.01 的 `prisma-test`。

打开契约，增加 `IdCard`。

```prisma
// prisma/contract.prisma
// use prisma-8

model User {
  id        Uuid     @id @onCreate(uuid())
  email     String   @unique
  name      String?
  idCard    IdCard?
  createdAt TimestamptzString @default(now()) @map("created_at")

  @@map("users")
}

model IdCard {
  id        Uuid   @id @onCreate(uuid())
  cardNo    String @unique @map("card_no")
  userId    Uuid   @unique @map("user_id")
  user      User   @relation(fields: [userId], references: [id], onDelete: Cascade)
  createdAt TimestamptzString @default(now()) @map("created_at")

  @@map("id_cards")
}
```

这里 `IdCard.userId` 是外键列。

这段契约把外键放在身份证表上，再用 `@unique` 压住重复。

`@unique` 把一对多压成一对一。

没有这个唯一约束，同一个用户可以插入多张身份证。

Prisma 8 在 emit 时也会拦住这种契约。

`IdCard.user` 指向用户。

`User.idCard` 是反向字段。

反向字段不落库，只在查询时使用。

`onDelete: Cascade` 表示删除用户时，数据库一起删除身份证。

这个动作由数据库外键执行，不是应用层手动删除。

改完契约，生成产物并同步数据库。

```bash
pnpm db:emit
pnpm prisma db update
```

【预期输出】

```text
✔ Emitted contract.json and contract.d.ts
✔ Applied 2 operation(s) across 1 contract space
  App space
  ├─ Create table "id_cards"
  └─ Add unique constraint on "id_cards" (user_id)
```

`db update` 只适合本地开发。

它直接改库，不留下迁移历史。

生产环境仍然走 `migration plan` 和 `db migrate`。

打开 PostgreSQL，确认表和外键都在。

```bash
psql prisma_test -c '\d id_cards'
```

【预期输出】

```text
Indexes:
    "id_cards_pkey" PRIMARY KEY, btree (id)
    "id_cards_card_no_key" UNIQUE CONSTRAINT, btree (card_no)
    "id_cards_user_id_key" UNIQUE CONSTRAINT, btree (user_id)
Foreign-key constraints:
    "id_cards_user_id_fkey" FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
```

看到 `UNIQUE` 和 `ON DELETE CASCADE`，表结构就对了。

关系字段也在契约里声明：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3ce378d3a0884d45b88594b7f9b755e7~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=846&h=684&s=112366&e=png&b=000000)

两边的模型各有一个关系字段。
数据库里仍然只有一侧保存外键。

## 插入一对一的两行

先写用户，再写身份证。

第二条写入必须带第一条的 `id`。

两条写要一起成功，否则会留下没有身份证的用户。

用事务包起来。

```ts
// src/one-to-one.ts
import { db } from './db.js';

const result = await db.transaction(async (tx) => {
  const user = await tx.orm.public.User.create({
    email: 'idcard@example.com',
    name: 'guang',
  });

  const idCard = await tx.orm.public.IdCard.create({
    cardNo: '350200199001011234',
    userId: user.id,
  });

  return { user, idCard };
});

console.log(result);

await db.close();
```

这里 `db.transaction()` 接收一个回调。

这段事务先插用户，再用返回的 `id` 插身份证。

回调正常返回就提交。

回调抛异常就回滚。

回调里的查询必须用 `tx`。

拿外层的 `db` 写第二条，不会跟着回滚。

跑一下。

```bash
pnpm tsx --env-file=.env src/one-to-one.ts
```

【预期输出】

```text
{
  user: {
    id: '<uuid>',
    email: 'idcard@example.com',
    name: 'guang',
    createdAt: '2026-12-07T09:40:00.000Z'
  },
  idCard: {
    id: '<uuid>',
    cardNo: '350200199001011234',
    userId: '<uuid>',
    createdAt: '2026-12-07T09:40:00.000Z'
  }
}
```

两张表各多了一行。

再试一次同样的 `userId`。

第二次会撞唯一约束，整个事务回滚。

这就是一对一约束的实际作用。

查关联数据时，查询入口会把两侧连起来：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/98e11c3aca8c492b81ab65cf2b2be480~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1028&h=388&s=76003&e=png&b=181818)

查出用户后，可以直接读身份证字段。
不需要再手写第二条 SQL。

## 从用户查身份证

只查用户时，身份证不会自动跟出来。

要带关联数据，用 `include`。

```ts
// src/find-user.ts
import { db } from './db.js';

const user = await db.orm.public.User
  .where({ email: 'idcard@example.com' })
  .select('id', 'email', 'name')
  .include('idCard', (idCard) => idCard.select('cardNo'))
  .first();

console.log(user);

await db.close();
```

`include('idCard')` 表示把身份证一起查出来。

回调里的 `select('cardNo')` 只要身份证号。

不写 `select`，会把身份证整行带出来。

跑一下。

```bash
pnpm tsx --env-file=.env src/find-user.ts
```

【预期输出】

```text
{
  id: '<uuid>',
  email: 'idcard@example.com',
  name: 'guang',
  idCard: {
    cardNo: '350200199001011234'
  }
}
```

`idCard` 的类型可能是 `null`。

用户存在，不代表身份证已经创建。

代码里要判空，不能直接写 `user.idCard.cardNo`。

反过来从身份证查用户也一样。

```ts
// src/find-id-card.ts
import { db } from './db.js';

const idCard = await db.orm.public.IdCard
  .where({ cardNo: '350200199001011234' })
  .include('user', (user) => user.select('id', 'name', 'email'))
  .first();

console.log(idCard);

await db.close();
```

【预期输出】

```text
{
  id: '<uuid>',
  cardNo: '350200199001011234',
  userId: '<uuid>',
  createdAt: '2026-12-07T09:40:00.000Z',
  user: {
    id: '<uuid>',
    name: 'guang',
    email: 'idcard@example.com'
  }
}
```

外键在 `IdCard` 上，所以从身份证查用户不用再猜关联条件。

## 更新和删除

修改身份证号，用 `where` 加 `update`。

```ts
// src/update-id-card.ts
import { db } from './db.js';

const updated = await db.orm.public.IdCard
  .where({ cardNo: '350200199001011234' })
  .update({
    cardNo: '350200199001015678',
  });

console.log(updated);

await db.close();
```

这里 `update` 返回更新后的行。

这里拿 `cardNo` 当条件，是因为它是唯一字段，最多只命中一行。

没有匹配行时返回 `null`。

所以接口里要判断返回值，不能假定一定更新成功。

接着试删除。

```ts
// src/delete-user.ts
import { db } from './db.js';

const deleted = await db.orm.public.User
  .where({ email: 'idcard@example.com' })
  .delete();

console.log(deleted);

await db.close();
```

这里删除用户后，身份证应该跟着消失。

这段代码删完用户后，再去数身份证，结果应该归零。

验证一下。

```bash
psql prisma_test -c 'select count(*) from id_cards;'
```

【预期输出】

```text
 count
-------
     0
```

如果外键没有 `Cascade`，删除用户会报外键冲突。

这时候要么先删身份证，要么改外键动作。

级联删除只适合“子行离开父行没有意义”的数据。

如果身份证需要保留历史，就不能用 `Cascade`。

## 一次性把整条流程跑完

把插入、查询、更新、删除放进一个脚本，方便重复验证。

```ts
// src/one-to-one-full.ts
import { db } from './db.js';

const email = `idcard-${Date.now()}@example.com`;

const created = await db.transaction(async (tx) => {
  const user = await tx.orm.public.User.create({
    email,
    name: 'guang',
  });

  const idCard = await tx.orm.public.IdCard.create({
    cardNo: `350200${Date.now()}`,
    userId: user.id,
  });

  return { user, idCard };
});

console.log('created:', created.user.id);

const user = await db.orm.public.User
  .where({ id: created.user.id })
  .include('idCard', (idCard) => idCard.select('cardNo'))
  .first();

console.log('idCard:', user?.idCard);

const updated = await db.orm.public.IdCard
  .where({ userId: created.user.id })
  .update({ cardNo: `350201${Date.now()}` });

console.log('updated:', updated?.cardNo);

await db.orm.public.User.where({ id: created.user.id }).delete();

const gone = await db.orm.public.User
  .where({ id: created.user.id })
  .first();

console.log('gone:', gone);

await db.close();
```

这里可以完整跑一次新增、查询、更新和删除。

```bash
pnpm tsx --env-file=.env src/one-to-one-full.ts
```

这里的 `<timestamp>` 是占位符，表示运行时生成的时间戳。

【预期输出】

```text
created: <uuid>
idCard: { cardNo: '350200<timestamp>' }
updated: 350201<timestamp>
gone: null
```

看到 `gone: null`，说明删除成功。

身份证也在级联里一起删掉了。

这个脚本每次都生成新的邮箱和身份证号，所以可以反复执行。

一对一到这边就完整了。

核心只有两个条件：外键在子表，外键列有唯一约束。

下一节把唯一约束去掉，变成一对多。

## 参考链接

- [PostgreSQL 外键](https://www.postgresql.org/docs/17/ddl-constraints.html#DDL-CONSTRAINTS-FK)
- [Prisma 关系](https://www.prisma.io/docs/orm/fundamentals/relations-and-joins)
- [Prisma 一对一关系](https://www.prisma.io/docs/orm/fundamentals/relations-and-joins#one-to-one)
- [Nest 官方文档：Prisma](https://docs.nestjs.com/data/prisma)

<!-- chapter-nav:start -->
---

← [07.01 Prisma 8 的最小工作流](./059-快速掌握Prisma8.md) · [返回教程目录](./README.md) · [07.03 Prisma 8 一对多映射与关联 CRUD](./061-Prisma8一对多映射与关联CRUD.md) →
<!-- chapter-nav:end -->
