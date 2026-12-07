# 07.06 Prisma 8 查询的补充用法

前几节已经跑通了增删改查。

真正写接口时，还会遇到另外几件事。

列表要分页。

响应只返回页面需要的字段。

详情要带关联数据。

两条写入要一起成功或一起失败。

这一节把这些用法逐个跑一遍。

继续用 `prisma-test` 项目。

先准备一批文章数据。

```ts
// src/seed-posts.ts
import { db } from './db.js';

const user = await db.orm.public.User
  .where({ email: 'guang@example.com' })
  .first();

if (!user) {
  throw new Error('先运行 07.01 的 src/index.ts');
}

await db.orm.public.Post.createAll(
  Array.from({ length: 12 }, (_, index) => ({
    title: `文章 ${index + 1}`,
    content: `正文 ${index + 1}`,
    published: index % 2 === 0,
    authorId: user.id,
  })),
);

console.log('seeded');

await db.close();
```

这段脚本先找到 07.01 建的用户，再插入 12 篇文章。

跑一下。

```bash
pnpm tsx --env-file=.env src/seed-posts.ts
```

【预期输出】

```text
seeded
```

数据库里现在有 12 篇文章。

下面从最简单的查询开始。

## 按唯一字段查一行

邮箱是唯一字段，可以拿来查用户。

```ts
// src/query-first.ts
import { db } from './db.js';

const user = await db.orm.public.User
  .where({ email: 'guang@example.com' })
  .select('id', 'email', 'name')
  .first();

console.log(user);

await db.close();
```

这里 `select` 只返回声明的字段。

这段查询只取三列，条件也落在唯一字段上。

没写 `select` 时，返回整行。

`first()` 找不到返回 `null`。

所以后面用 `user` 之前要判空。

跑一下。

```bash
pnpm tsx --env-file=.env src/query-first.ts
```

【预期输出】

```text
{
  id: '<uuid>',
  email: 'guang@example.com',
  name: 'guang'
}
```

如果拿普通字段 `name` 调 `first()`，结果可能不唯一。

接口要唯一结果时，where 条件必须落在主键或唯一键上。

## 查多条并选字段

查已发布文章，按创建时间倒序。

```ts
// src/query-list.ts
import { db } from './db.js';

const posts = await db.orm.public.Post
  .where({ published: true })
  .select('id', 'title', 'createdAt')
  .orderBy((post) => post.createdAt.desc())
  .all();

console.log(posts);

await db.close();
```

这里 `all()` 返回数组。

这里按创建时间倒序，最新的文章排在最前。

`orderBy` 决定顺序。

`select` 控制宽度。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9f77efa5cabd4110ac425ce293950368~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=880&h=310&s=60018&e=png&b=181818)

跑一下。

```bash
pnpm tsx --env-file=.env src/query-list.ts
```

【预期输出】

```text
[
  { id: '<uuid>', title: '文章 12', createdAt: '...' },
  { id: '<uuid>', title: '文章 10', createdAt: '...' },
  { id: '<uuid>', title: '文章 8', createdAt: '...' },
  ...
]
```

只返回 6 条，因为偶数标题才是已发布。

实际顺序以数据库时间为准。

## 分页

分页要两个参数。

`limit` 是一页多少条。

`offset` 是跳过多少条。

```ts
// src/query-page.ts
import { db } from './db.js';

const page = 2;
const pageSize = 3;

const posts = await db.orm.public.Post
  .select('id', 'title', 'createdAt')
  .orderBy((post) => post.createdAt.desc())
  .limit(pageSize)
  .offset((page - 1) * pageSize)
  .all();

console.log(posts);

await db.close();
```

这里第 2 页会跳过前 3 条，再取 3 条。

这里用页码换算 `offset`，第 2 页从第 4 条开始。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b7f029c71fc64398a24adcd2cfc3937c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=824&h=272&s=49555&e=png&b=181818)

【预期输出】

```text
[
  { id: '<uuid>', title: '文章 9', createdAt: '...' },
  { id: '<uuid>', title: '文章 8', createdAt: '...' },
  { id: '<uuid>', title: '文章 7', createdAt: '...' }
]
```

分页只拿到当前页。

总数要另外查。

## 总数和聚合

`aggregate` 用来算总数、最大值、最小值这类结果。

```ts
// src/query-count.ts
import { db } from './db.js';

const result = await db.orm.public.Post
  .where({ published: true })
  .aggregate((aggregate) => ({
    total: aggregate.count(),
  }));

console.log(result);

await db.close();
```

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fa3e688b042c4f6ea6c5ef3bd8e12e5e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=720&h=144&s=27187&e=png&b=181818)

【预期输出】

```text
{ total: 6 }
```

注意 `total` 和分页参数无关。

它是满足 `where` 条件的全部行数。

列表接口常把两个查询放在一起。

```ts
const [items, totals] = await Promise.all([
  db.orm.public.Post
    .where({ published: true })
    .select('id', 'title')
    .orderBy((post) => post.createdAt.desc())
    .limit(3)
    .all(),
  db.orm.public.Post
    .where({ published: true })
    .aggregate((aggregate) => ({ total: aggregate.count() })),
]);
```

这里 `items` 给当前页。

这两个查询用同一个 `where`，所以列表和总数能对上。

`totals.total` 给总条数。

不要拿 `items.length` 当总数。

## 更新和删除

更新一篇指定的文章。

```ts
// src/query-update.ts
import { db } from './db.js';

const updated = await db.orm.public.Post
  .where({ title: '文章 1' })
  .update({
    published: true,
    content: '更新后的正文',
  });

console.log(updated);

await db.close();
```

这里 `update` 返回更新后的行。

这段更新只改一篇文章，条件没命中时返回 `null`。

没有匹配行时返回 `null`。

一次更新多条，用 `updateAll`。

```ts
const count = await db.orm.public.Post
  .where({ published: false })
  .updateAll({ published: true });

console.log(count);
```

这里 `updateAll` 返回影响的行数。

这里返回的是数量，不是完整行。

它不会把每一行都读回来。

删除也有两个版本。

```ts
// src/query-delete.ts
import { db } from './db.js';

await db.orm.public.Post
  .where({ title: '文章 12' })
  .delete();

const count = await db.orm.public.Post
  .where({ title: '文章 11' })
  .deleteAll();

console.log(count);

await db.close();
```

这里 `delete` 删一条，返回被删的行。

这段先删一条再批量删一条，两个返回值类型不同。

`deleteAll` 删多条，返回数量。

两者都必须带 `where`。

没有条件就删全表，接口里不能这么写。

## 关联查询

文章有作者，作者有文章。

从文章查作者。

```ts
// src/query-include.ts
import { db } from './db.js';

const post = await db.orm.public.Post
  .where({ title: '文章 1' })
  .select('id', 'title')
  .include('author', (author) => author.select('id', 'name', 'email'))
  .first();

console.log(post);

await db.close();
```

【预期输出】

```text
{
  id: '<uuid>',
  title: '文章 1',
  author: {
    id: '<uuid>',
    name: 'guang',
    email: 'guang@example.com'
  }
}
```

从用户查文章。

```ts
const user = await db.orm.public.User
  .where({ email: 'guang@example.com' })
  .select('id', 'name')
  .include('posts', (post) => post
    .select('id', 'title')
    .orderBy((row) => row.createdAt.desc())
    .limit(3))
  .first();

console.log(user);
```

这里 `user.posts` 是数组。

这里把用户的文章数组一起带回来，最多三条。

回调里的 `limit(3)` 是每个用户三条。

不是整次查询三条。

如果某个用户没有文章，返回空数组。

如果响应里不需要文章，别写 `include`。

关联数据会让返回体变大。

## 避免 N+1

先看一段常见写法。

```ts
const posts = await db.orm.public.Post.limit(20).all();

for (const post of posts) {
  const author = await db.orm.public.User
    .where({ id: post.authorId })
    .first();
  console.log(author?.name);
}
```

这段代码会发出 1 条文章查询。

再加 20 条用户查询。

一共 21 条。

数据量越大，查询次数越多。

这就是 N+1。

改成一次关联查询。

```ts
const posts = await db.orm.public.Post
  .select('id', 'title', 'authorId')
  .include('author', (author) => author.select('id', 'name'))
  .limit(20)
  .all();
```

这里每条文章已经带作者，循环里不再查数据库。

判断 N+1 不靠感觉。

打开查询日志，数一次请求发了几条 SQL。

看到“1 条主查询 + N 条同形状子查询”，才是 N+1。

## 事务

发布文章和写审计记录，要么一起成功，要么一起回滚。

```ts
// src/query-transaction.ts
import { db } from './db.js';

const result = await db.transaction(async (tx) => {
  const user = await tx.orm.public.User
    .where({ email: 'guang@example.com' })
    .first();

  if (!user) {
    throw new Error('用户不存在');
  }

  const post = await tx.orm.public.Post.create({
    title: `事务文章-${Date.now()}`,
    published: true,
    authorId: user.id,
  });

  return post;
});

console.log(result);

await db.close();
```

这段事务先确认用户存在，再插入文章；任何一步失败都会整体回滚。

事务里的每条查询都必须用 `tx`。

用外层 `db` 再查一次，等于另借一条连接。

那条查询不在事务里。

回滚时它不会跟着回滚。

并发写同一类数据时，事务也不等于锁。

先查再写仍然可能被另一个请求插队。

要真正防重复，得靠唯一约束、排他约束或行锁。

事务负责的是“这一组操作同生共死”。

它不负责替你想清楚业务冲突。

## 常见故障

| 现象 | 原因 | 怎么处理 |
| --- | --- | --- |
| 第二页总数不对 | 用 `items.length` 当总数 | 单独跑 `aggregate` |
| 查询结果带出密码字段 | 没写 `select` | 只选公开字段 |
| 列表接口发了 21 条 SQL | 循环里查关联表 | 用 `include` 或一次 `in` 查询 |
| `update` 返回 `null` | where 没匹配到行 | 接口判断返回值 |
| 事务外数据没回滚 | 回调里用了外层 `db` | 全部改用 `tx` |
| 并发写入仍然重复 | 只靠先查后写 | 加数据库约束或锁 |

这一节把常用查询补全了。

下一节把 Prisma 8 接进 Nest，让连接由容器管理，进程退出时能正常关闭。

## 参考链接

- [Prisma Client 查询](https://www.prisma.io/docs/orm/prisma-client/queries)
- [Prisma 分页](https://www.prisma.io/docs/orm/prisma-client/queries/pagination)
- [Prisma 事务](https://www.prisma.io/docs/orm/prisma-client/queries/transactions)
- [Nest 官方文档：Prisma](https://docs.nestjs.com/data/prisma)

<!-- chapter-nav:start -->
---

← [07.05 Prisma 8 常用命令与迁移工作流](./063-Prisma8常用命令与迁移工作流.md) · [返回教程目录](./README.md) · [07.07 在 Nest 里集成 Prisma 8](./065-在Nest里集成Prisma8.md) →
<!-- chapter-nav:end -->
