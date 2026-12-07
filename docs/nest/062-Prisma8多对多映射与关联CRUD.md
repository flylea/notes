# 07.04 Prisma 8 多对多映射与关联 CRUD

一篇文章可以有多个标签。

一个标签也可以挂在多篇文章上。

这就是多对多。

多对多不能只在文章表里放一列 `tag_id`。

那样一篇文章只能有一个标签。

也不能在标签表里放一列 `post_id`。

那样一个标签只能属于一篇文章。

正确做法是加一张连接表。

先看表结构。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d3cff85632d247a8ba2af2544172e808~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1000&h=936&s=152941&e=png&b=1f1f1f)

连接表里放两条外键。

一条指向文章。

一条指向标签。

一行连接表示“这篇文章选了这个标签”。

多对多就被拆成两条一对多。

文章对连接表是一对多。

标签对连接表也是一对多。

继续用 07.01 的项目。

打开契约，增加标签和连接模型。

```prisma
// prisma/contract.prisma
// use prisma-8

model Post {
  id        Uuid         @id @onCreate(uuid())
  title     String
  content   String?
  published Boolean      @default(false)
  author    User         @relation(fields: [authorId], references: [id], onDelete: Cascade)
  authorId  Uuid         @map("author_id")
  tags      TagOnPosts[]
  createdAt TimestamptzString @default(now()) @map("created_at")

  @@index([authorId])
  @@map("posts")
}

model Tag {
  id        Uuid         @id @onCreate(uuid())
  name      String       @unique
  posts     TagOnPosts[]
  createdAt TimestamptzString @default(now()) @map("created_at")

  @@map("tags")
}

model TagOnPosts {
  post   Post @relation(fields: [postId], references: [id], onDelete: Cascade)
  postId Uuid @map("post_id")
  tag    Tag  @relation(fields: [tagId], references: [id], onDelete: Restrict)
  tagId  Uuid @map("tag_id")

  @@id([postId, tagId])
  @@index([tagId])
  @@map("tag_on_posts")
}
```

这里 `TagOnPosts` 是连接模型。

这段契约把多对多拆成两条一对多，连接表自己保存联合主键。

它自己也是一张表。

`@@id([postId, tagId])` 把两条外键组成联合主键。

同一篇文章不能重复挂同一个标签。

`@@index([tagId])` 让“按标签查文章”也能走索引。

联合主键的索引以 `postId` 开头，反查时用不上。

`onDelete: Cascade` 表示删除文章时，连接行一起删。

`onDelete: Restrict` 表示标签还有连接行时，不允许删标签。

标签下架应该改状态，不要直接删历史数据。

改完契约，生成并同步。

```bash
pnpm db:emit
pnpm prisma db update
```

【预期输出】

```text
✔ Emitted contract.json and contract.d.ts
✔ Applied 3 operation(s) across 1 contract space
  App space
  ├─ Create table "tags"
  ├─ Create table "tag_on_posts"
  └─ Add foreign key on "tag_on_posts"
```

看连接表。

```bash
psql prisma_test -c '\d tag_on_posts'
```

【预期输出】

```text
Indexes:
    "tag_on_posts_pkey" PRIMARY KEY, btree (post_id, tag_id)
    "tag_on_posts_tag_id_idx" btree (tag_id)
Foreign-key constraints:
    "tag_on_posts_post_id_fkey" FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    "tag_on_posts_tag_id_fkey" FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE RESTRICT
```

联合主键和两条外键都在。

## 插入文章、标签和连接行

先插入文章和标签。

再写连接表。

连接表需要两边的 `id`，所以顺序不能反。

```ts
// src/many-to-many-create.ts
import { db } from './db.js';

const suffix = Date.now();

const created = await db.transaction(async (tx) => {
  const user = await tx.orm.public.User.create({
    email: `many-${suffix}@example.com`,
    name: 'guang',
  });

  const post = await tx.orm.public.Post.create({
    title: 'Prisma 多对多',
    content: '连接表也是表',
    authorId: user.id,
  });

  const tags = await tx.orm.public.Tag.createAll([
    { name: `orm-${suffix}` },
    { name: `postgres-${suffix}` },
  ]);

  const links = await tx.orm.public.TagOnPosts.createAll(
    tags.map((tag) => ({
      postId: post.id,
      tagId: tag.id,
    })),
  );

  return { post, tags, links };
});

console.log(created);

await db.close();
```

这里 `TagOnPosts.createAll()` 一次写两条连接。

这段事务先建文章和标签，再写连接行；连接行失败时，前面的数据也会回滚。

如果两个 `tagId` 重复，第二条会撞联合主键，整个事务回滚。

这也是连接表保证唯一关联的方式。

跑一下。

```bash
pnpm tsx --env-file=.env src/many-to-many-create.ts
```

【预期输出】

```text
{
  post: {
    id: '<uuid>',
    title: 'Prisma 多对多',
    content: '连接表也是表',
    published: false,
    authorId: '<uuid>',
    createdAt: '2026-12-07T10:20:00.000Z'
  },
  tags: [
    { id: '<uuid>', name: 'orm-<timestamp>', createdAt: '...' },
    { id: '<uuid>', name: 'postgres-<timestamp>', createdAt: '...' }
  ],
  links: [
    { postId: '<uuid>', tagId: '<uuid>' },
    { postId: '<uuid>', tagId: '<uuid>' }
  ]
}
```

数据库里现在有三张表的数据。

文章一行。

标签两行。

连接两行。

多对多的两侧都声明数组字段：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3ccca2d497f44f6080fc60ab88abbe2f~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=982&h=704&s=222270&e=png&b=1f1f1f)

文章里有标签数组。
标签里也有文章数组。
中间表由 Prisma 通过关系名管理。

## 从文章查标签

连接模型已经写出来了，查询也走它。

```ts
// src/many-to-many-query.ts
import { db } from './db.js';

const post = await db.orm.public.Post
  .where({ title: 'Prisma 多对多' })
  .select('id', 'title')
  .first();

if (!post) {
  throw new Error('文章不存在');
}

const links = await db.orm.public.TagOnPosts
  .where({ postId: post.id })
  .select('tagId')
  .include('tag', (tag) => tag.select('id', 'name'))
  .all();

console.log(links);

await db.close();
```

【预期输出】

```text
[
  {
    tagId: '<uuid>',
    tag: { id: '<uuid>', name: 'orm-<timestamp>' }
  },
  {
    tagId: '<uuid>',
    tag: { id: '<uuid>', name: 'postgres-<timestamp>' }
  }
]
```

`include('tag')` 把每条连接行对应的标签带出来。

如果连接表还有额外字段，比如排序号、备注，也要从 `TagOnPosts` 上读。

它们不属于标签。

它们描述的是“这次关联”。

反过来，从标签查文章。

```ts
// src/many-to-many-reverse.ts
import { db } from './db.js';

const post = await db.orm.public.Post
  .where({ title: 'Prisma 多对多' })
  .first();

if (!post) {
  throw new Error('文章不存在');
}

const firstLink = await db.orm.public.TagOnPosts
  .where({ postId: post.id })
  .first();

if (!firstLink) {
  throw new Error('连接行不存在');
}

const tag = await db.orm.public.Tag
  .where({ id: firstLink.tagId })
  .first();

if (!tag) {
  throw new Error('标签不存在');
}

const links = await db.orm.public.TagOnPosts
  .where({ tagId: tag.id })
  .include('post', (post) => post.select('id', 'title'))
  .all();

console.log(links);

await db.close();
```

【预期输出】

```text
[
  {
    postId: '<uuid>',
    tagId: '<uuid>',
    post: { id: '<uuid>', title: 'Prisma 多对多' }
  }
]
```

这条查询用到了 `tag_id` 上的索引。

连接表的索引方向要对，否则反查会变慢。

删除连接和删除实体是两件事：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/da4a29a7dca24d628b3f49c672d8a3c0~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=864&h=614&s=156250&e=png&b=1f1f1f)

断开关系只删中间表那一行。
文章和标签本身都还在。

## 删除一条连接

取消文章的一个标签，不要删标签本身。

删连接行即可。

```ts
// src/many-to-many-unlink.ts
import { db } from './db.js';

const post = await db.orm.public.Post
  .where({ title: 'Prisma 多对多' })
  .first();

if (!post) {
  throw new Error('文章不存在');
}

const firstLink = await db.orm.public.TagOnPosts
  .where({ postId: post.id })
  .first();

if (!firstLink) {
  throw new Error('连接行不存在');
}

const deleted = await db.orm.public.TagOnPosts
  .where({ postId: post.id, tagId: firstLink.tagId })
  .delete();

console.log(deleted);

await db.close();
```

【预期输出】

```text
{
  postId: '<uuid>',
  tagId: '<uuid>'
}
```

文章还在，标签也还在。

只是那条关联没了。

删除文章时，连接行会跟着删。

```ts
// src/many-to-many-delete-post.ts
import { db } from './db.js';

const post = await db.orm.public.Post
  .where({ title: 'Prisma 多对多' })
  .first();

if (!post) {
  throw new Error('文章不存在');
}

await db.orm.public.Post.where({ id: post.id }).delete();

const links = await db.orm.public.TagOnPosts
  .where({ postId: post.id })
  .all();

console.log(links);

await db.close();
```

【预期输出】

```text
[]
```

如果标签还被别的文章使用，删标签会报外键冲突。

这是 `Restrict` 的作用。

先删连接，再删标签，才是正确顺序。

## 一条能重复跑的流程

下面这段把新增、查询、解绑、删除串起来。

这里同样用时间戳生成标签名，所以脚本可以重复运行。

```ts
// src/many-to-many-full.ts
import { db } from './db.js';

const suffix = Date.now();

const created = await db.transaction(async (tx) => {
  const user = await tx.orm.public.User.create({
    email: `tag-${suffix}@example.com`,
  });

  const post = await tx.orm.public.Post.create({
    title: `tag-post-${suffix}`,
    authorId: user.id,
  });

  const tag = await tx.orm.public.Tag.create({
    name: `tag-${suffix}`,
  });

  await tx.orm.public.TagOnPosts.create({
    postId: post.id,
    tagId: tag.id,
  });

  return { post, tag };
});

const links = await db.orm.public.TagOnPosts
  .where({ postId: created.post.id })
  .include('tag', (tag) => tag.select('name'))
  .all();

console.log('tags:', links);

await db.orm.public.Post.where({ id: created.post.id }).delete();

const left = await db.orm.public.TagOnPosts
  .where({ postId: created.post.id })
  .all();

console.log('left:', left);

await db.close();
```

这个脚本可以完整跑一次新增、查询和删除。

```bash
pnpm tsx --env-file=.env src/many-to-many-full.ts
```

【预期输出】

```text
tags: [ { tagId: '<uuid>', postId: '<uuid>', tag: { name: 'tag-<timestamp>' } } ]
left: []
```

多对多的关键不在 `include`，在连接表。

连接表的两条外键决定关系，联合主键决定唯一性，级联动作决定删除行为。

下一节把这些命令串起来，走一遍从契约改动到数据库迁移的完整流程。

## 参考链接

- [PostgreSQL 外键](https://www.postgresql.org/docs/17/ddl-constraints.html#DDL-CONSTRAINTS-FK)
- [Prisma 关系](https://www.prisma.io/docs/orm/fundamentals/relations-and-joins)
- [Prisma 多对多关系](https://www.prisma.io/docs/orm/fundamentals/relations-and-joins#many-to-many)
- [Nest 官方文档：Prisma](https://docs.nestjs.com/data/prisma)

<!-- chapter-nav:start -->
---

← [07.03 Prisma 8 一对多映射与关联 CRUD](./061-Prisma8一对多映射与关联CRUD.md) · [返回教程目录](./README.md) · [07.05 Prisma 8 常用命令与迁移工作流](./063-Prisma8常用命令与迁移工作流.md) →
<!-- chapter-nav:end -->
