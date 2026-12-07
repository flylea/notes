# 07.01 Prisma 8 的最小工作流

上一章最后，我们用 `pg` 写了 `SELECT`、`INSERT`、`UPDATE` 和 `DELETE`。

代码能跑，但每张表都要自己拼 SQL，字段改了还要逐处改类型。

Prisma 8 解决的就是这件事：把表写进一份契约，再由契约生成类型和查询入口。

契约、生成物和数据库之间的关系如下。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/63dbcba51cca4de4b37da140ea4a5dd7~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1666&h=632&s=58044&e=png&b=ffffff)

DSL 就是 Prisma 自己的表定义语言。

Prisma 8 把这份定义叫 **contract**，中文可以叫契约。

契约描述数据库应该长什么样，包括表、列、关系和约束。

它不是数据库本身，也不是 TypeScript 类，只是一份源文件。

这份源文件通常叫 `contract.prisma`，第一行要写 `// use prisma-8`。

有了它，Prisma 才知道要生成哪些模型、哪些字段和哪些查询方法。

Prisma 的工作流可以拆成两段：先读契约，再生成查询入口。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9b8bafec64a54cc6bb13548d5e74c060~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1108&h=596&s=108843&e=png&b=1f1f1f)

契约改一次，生成物跟着更新。
业务代码只引生成物，不再手写表类型。

## 先建项目

打开终端，新建一个空目录。

```bash
mkdir prisma-test
cd prisma-test
pnpm init
```

这里会生成 `package.json`，不会安装依赖。

接着安装运行时和命令行工具。

```bash
pnpm add @prisma/orm-postgres@8.0.0-rc.28 temporal-polyfill
pnpm add -D prisma@8.0.0-rc.40 tsx@4.23.15 typescript@~6.0.2 @types/node@^24.0.0
```

这里有两个 Prisma 包，作用不同。

`prisma` 是命令行工具，负责读取契约、生成产物和规划迁移。

`@prisma/orm-postgres` 是 PostgreSQL 运行时，负责真正执行查询。

两个版本要按仓库基线配对：`8.0.0-rc.40` 配 `8.0.0-rc.28`。

不要用 `^` 或 `~` 放开它们，预发布版本差一位就可能解析失败。

然后改 `package.json`。

```json
// package.json
{
  "name": "prisma-test",
  "private": true,
  "type": "module",
  "scripts": {
    "db:emit": "prisma contract emit",
    "db:init": "prisma db init",
    "dev": "tsx --env-file=.env src/index.ts"
  },
  "dependencies": {
    "@prisma/orm-postgres": "8.0.0-rc.28",
    "temporal-polyfill": "^1.0.6"
  },
  "devDependencies": {
    "@types/node": "^24.0.0",
    "prisma": "8.0.0-rc.40",
    "tsx": "4.23.15",
    "typescript": "~6.0.2"
  }
}
```

`"type": "module"` 表示项目按 ESM 运行。

因此相对导入要带 `.js` 后缀，例如 `./db.js`。

`tsx --env-file=.env` 会让脚本读取环境变量。

Prisma 命令行会自动读 `.env`，但 `tsx` 不会。

少了这个参数，`DATABASE_URL` 就是空的。

再写 `tsconfig.json`。

```json
// tsconfig.json
{
  "compilerOptions": {
    "target": "ES2023",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "resolveJsonModule": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "types": ["node"]
  }
}
```

这段配置让项目能识别 TypeScript，也能加载 ESM 模块。

写契约之前，先看它最终会变成什么：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/45cf724166f1491698f7f9b88d069421~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=670&h=374&s=42563&e=png&b=181818)

模型、字段和关系都写在契约里。
生成命令读这份契约，产出 TypeScript 查询入口。

## 写第一份契约

先准备 PostgreSQL 数据库。

```bash
createdb prisma_test
```

这里只创建空库，打开 `psql` 能看到它即可。

如果命令报 `database already exists`，说明库已经建过。

接着写连接串。

```env
# .env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/prisma_test"
```

这里的用户名、密码和端口按你的本机 PostgreSQL 修改。

再写 Prisma 配置。

```ts
// prisma.config.ts
import {
  defineConfig as definePostgresConfig,
  postgres17,
  postgresDriver,
} from '@prisma/orm-postgres/config';
import { definePrismaConfig } from 'prisma/config';

export default definePrismaConfig({
  orm: definePostgresConfig({
    contract: {
      path: 'prisma/contract.prisma',
      requiredCapabilities: [...postgres17, ...postgresDriver],
    },
    output: 'src/generated/prisma8',
    db: {
      connection: process.env.DATABASE_URL ?? '',
    },
    migrations: {
      dir: 'prisma/migrations',
    },
  }),
});
```

这里 `contract.path` 指向契约文件。

配置只告诉 CLI 去哪里读契约、把生成物写到哪里。

`requiredCapabilities` 声明数据库能力，本教程按 PostgreSQL 17 配置。

`output` 指向生成物目录。

`db.connection` 只在迁移和建库时用到。

运行时还会单独创建客户端。

接着新建契约文件。

```prisma
// prisma/contract.prisma
// use prisma-8

model User {
  id        Uuid    @id @onCreate(uuid())
  email     String  @unique
  name      String?
  posts     Post[]
  createdAt TimestamptzString @default(now()) @map("created_at")

  @@map("users")
}

model Post {
  id        Uuid    @id @onCreate(uuid())
  title     String
  content   String?
  published Boolean @default(false)
  author    User    @relation(fields: [authorId], references: [id], onDelete: Cascade)
  authorId  Uuid    @map("author_id")
  createdAt TimestamptzString @default(now()) @map("created_at")

  @@index([authorId])
  @@map("posts")
}
```

这里 `model` 对应一张表。

契约只做两件事：声明两张表，再声明它们之间的外键关系。

`@id` 是主键。

`@onCreate(uuid())` 表示插入时由 Prisma 生成 UUID。

它和旧版的 `@default(uuid())` 不同，后者会要求数据库生成值。

`@unique` 是唯一约束。

`@relation` 声明外键。

这里 `Post.authorId` 指向 `User.id`。

`@@map("posts")` 把模型名映射到数据库表名。

`@@index([authorId])` 给外键建索引。

不建索引，按作者查文章就会扫整张表。

改完契约，执行生成。

```bash
pnpm db:emit
```

【预期输出】

```text
✔ Emitted contract.json and contract.d.ts
```

这一步只生成文件，不连接数据库。

产物在 `src/generated/prisma8/`。

```text
src/generated/prisma8/
├── contract.d.ts
└── contract.json
```

`contract.json` 给运行时读。

`contract.d.ts` 给 TypeScript 和编辑器读。

两个文件都由同一份契约生成，不要手改。

如果编辑器提示“模型不存在”，先重新跑一次 `pnpm db:emit`。

## 把契约变成表

空库第一次建表，用 `db init`。

```bash
pnpm db:init
```

【预期输出】

```text
✔ Applied 2 operation(s) across 1 contract space
  App space
  ├─ Create table "users"
  ├─ Create table "posts"
  ├─ Add foreign key on "posts"
```

`db init` 按契约建表和约束，还会写入契约签名。

契约签名记录这个数据库对应哪一版契约。

它和代码里的契约文件配合，后面做迁移检查时会用到。

打开 PostgreSQL 看一下。

```bash
psql prisma_test -c '\dt'
```

【预期输出】

```text
          List of relations
 Schema |     Name     | Type  |  Owner
--------+--------------+-------+----------
 public | posts        | table | postgres
 public | users        | table | postgres
```

表建出来了，但还没有数据。

下一步写客户端。

客户端生成后，编辑器里就能看到模型方法：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/badf219d44184c7dac738193e223bb53~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1118&h=432&s=81961&e=png&b=181818)

方法名和字段名来自契约。
契约里没有的列，客户端里也不会出现。

## 创建查询客户端

新建 `src/db.ts`。

```ts
// src/db.ts
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from './generated/prisma8/contract.js';
import contractJson from './generated/prisma8/contract.json' with { type: 'json' };

const url = process.env.DATABASE_URL;

if (!url) {
  throw new Error('缺少 DATABASE_URL');
}

export const db = postgres({
  contract: contractFromJson<Contract>(contractJson),
  url,
});
```

`contractFromJson<Contract>` 把 JSON 变成运行时契约。

泛型 `Contract` 来自生成的类型文件。

后面的 `db.orm.public.User` 能补全，就是因为它。

`postgres()` 是惰性的。

创建客户端时不会连库，第一条查询才建连接。

所以数据库没启动时，类型检查和构建仍然能过。

现在写第一段 CRUD。

```ts
// src/index.ts
import { db } from './db.js';

const user = await db.orm.public.User.create({
  email: 'guang@example.com',
  name: 'guang',
});

console.log('created:', user);

const found = await db.orm.public.User
  .where({ email: 'guang@example.com' })
  .first();

console.log('found:', found?.name);

const post = await db.orm.public.Post.create({
  title: '第一篇',
  content: 'hello prisma',
  authorId: user.id,
});

console.log('post:', post.title);

const users = await db.orm.public.User
  .select('id', 'email', 'name')
  .all();

console.log('users:', users);

await db.close();
```

这段代码做了三件事。

先插入一个用户。

再按邮箱查这个用户。

最后插入一篇文章，并把 `authorId` 指向用户主键。

注意模型入口是 `db.orm.public.User`。

它不是旧版的 `prisma.user`。

查询用链式调用。

`.where()` 加条件。

`.select()` 选字段。

`.first()` 取一行，没找到返回 `null`。

`.all()` 取多行，返回数组。

`.create()` 插入一行，返回插入后的对象。

跑起来。

```bash
pnpm dev
```

这里的 `<uuid>` 是占位符，表示每次运行都会变。

【预期输出】

```text
created: {
  id: '<uuid>',
  email: 'guang@example.com',
  name: 'guang',
  createdAt: '2026-12-07T09:30:00.000Z'
}
found: guang
post: 第一篇
users: [
  {
    id: '<uuid>',
    email: 'guang@example.com',
    name: 'guang'
  }
]
```

看到 `found: guang`，说明插入和查询都通了。

再去数据库里确认。

```bash
psql prisma_test -c 'select email, name from users;'
```

【预期输出】

```text
       email        | name
--------------------+-------
 guang@example.com  | guang
```

到这里，最小工作流就跑完了。

先写契约，再 emit，再用 `db init` 建表，最后通过 `db.orm.public.X` 查询。

## 一个容易混的地方

改完契约后，只跑业务代码不够。

你必须重新 emit。

否则 `contract.json` 还是旧的，新字段既没有类型，也不会出现在查询里。

本地开发还有另一条同步命令。

```bash
pnpm prisma db update
```

它直接比较数据库和当前契约，所以只适合本地原型。

它会直接改库，不会留下可以重放的迁移文件。

生产环境不能这样改表。

生产要走迁移，后面 07.05 会讲。

现在记住三件事就够了。

第一，`contract.prisma` 是唯一手写的结构文件。

第二，`pnpm db:emit` 生成运行时和类型产物。

第三，查询从 `db.orm.public.模型名` 开始。

下一节给用户加身份证信息，把两张表连成一对一。

## 参考链接

- [Prisma 文档](https://www.prisma.io/docs)
- [Prisma ORM 8](https://www.prisma.io/docs/orm)
- [Prisma 关系](https://www.prisma.io/docs/orm/fundamentals/relations-and-joins)

- [Nest 官方文档：Prisma](https://docs.nestjs.com/data/prisma)
<!-- chapter-nav:start -->
---

← [06.11 为什么这套教程只用 PostgreSQL](./058-为什么这套教程只用PostgreSQL.md) · [返回教程目录](./README.md) · [07.02 Prisma 8 一对一映射与关联 CRUD](./060-Prisma8一对一映射与关联CRUD.md) →
<!-- chapter-nav:end -->
