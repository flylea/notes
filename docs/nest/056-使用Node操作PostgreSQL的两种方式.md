# 06.09 使用 Node 操作 PostgreSQL 的两种方式

前面学了 PostgreSQL 的数据库、表、增删改查。

目的还是在 Node 应用里操作它。

这一节学两种方式：`pg` 和 Prisma 8。

先看 `pg`。

`pg` 是 Node 里常用的 PostgreSQL 驱动，底层通过 PostgreSQL 协议发送 SQL。

创建一个目录，进入后执行 `npm init -y` 创建 `package.json`：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/198e7a1ef31743f49799bbb42392d07c~tplv-k3u1fbpfcp-watermark.image?)

安装 `pg`：

```bash
npm install pg
npm pkg set type=module
```

这两条命令安装 `pg`，再把项目声明为 ESM。这样 `index.js` 里的 `import` 才能直接运行。

添加一个 `index.js`：

```javascript
import { Client } from 'pg';

const client = new Client({
  host: 'localhost',
  port: 5432,
  user: 'postgres',
  password: '<password>',
  database: 'practice'
});

await client.connect();

const result = await client.query('SELECT * FROM customers');

console.log(result.rows);
console.log(result.fields.map((field) => field.name));

await client.end();
```

连接 PostgreSQL，指定用户名、密码、要操作的数据库。这里要改成你自己的连接密码。

然后通过 `query` 方法执行查询 SQL。

`rows` 是结果，`fields` 是字段元信息，比如字段名。

执行 `node index.js`：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/39575fc93dfe4e468daa39de47aebc69~tplv-k3u1fbpfcp-watermark.image?)

和 GUI 客户端里执行效果一样：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/64a85415cb7f4e9cafdc2882c6ee8b0b~tplv-k3u1fbpfcp-watermark.image?)

查询也可以带占位符。PostgreSQL 用 `$1`、`$2`：

```javascript
const result = await client.query(
  'SELECT * FROM customers WHERE name LIKE $1',
  ['李%']
);

console.log(result.rows);
```

这段查询把 `'李%'` 作为第一个参数传进去。`$1` 会被驱动替换成这个值，不用自己拼字符串。

查询姓李的顾客：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/740183baff8a4df69d2fe245232a0fa8~tplv-k3u1fbpfcp-watermark.image?)

增删改也可以。

插入一条数据：

```javascript
await client.query(
  'INSERT INTO customers (name) VALUES ($1)',
  ['光']
);
```

在 GUI 客户端里可以看到，确实插入了：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d479b595b70c4d5ca013db16e8d4a5ba~tplv-k3u1fbpfcp-watermark.image?)

修改：

```javascript
await client.query(
  'UPDATE customers SET name = $1 WHERE name = $2',
  ['<new-name>', '光']
);
```

这条 `UPDATE` 把名字为“光”的记录改成新名字。`$1` 是新名字，`$2` 是查询条件。

再执行 `node index.js`：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/81ca6a47da704829bdebe38a158f156d~tplv-k3u1fbpfcp-watermark.image?)

刷新，确实修改了：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/398da9cf22184817ba22c8e743c0160a~tplv-k3u1fbpfcp-watermark.image?)

删除：

```javascript
await client.query('DELETE FROM customers WHERE name = $1', ['<new-name>']);
```

这条 `DELETE` 按名字删除记录。执行前把 `<new-name>` 换成上一步实际使用的新名字。

数据库里的记录也被删除：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5cfa8bd7e0c94e46839a112260091478~tplv-k3u1fbpfcp-watermark.image?)

这就是用 `pg` 做增删改查。

这些 API 也有 Promise 版本。上面用的已经是 `await`。

如果写成函数：

```javascript
import { Client } from 'pg';

async function main() {
  const client = new Client({
    host: 'localhost',
    port: 5432,
    user: 'postgres',
    password: '<password>',
    database: 'practice'
  });

  await client.connect();

  try {
    const result = await client.query('SELECT * FROM customers');
    console.log(result.rows);
  } finally {
    await client.end();
  }
}

main();
```

这段代码把连接包进 `main` 函数。`finally` 保证查询成功或失败都会关闭连接。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3f05d163e3e9433b9b67090975adf221~tplv-k3u1fbpfcp-watermark.image?)

这是最基本的使用方式：需要操作数据库时建立连接，用完释放连接。

这样性能不高。

数据库连接建立很耗时，一个连接也不够用。

一般用连接池管理：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1958a1babf864c7abca8166dec40e97a~tplv-k3u1fbpfcp-watermark.image?)

连接池里放着多个连接对象。用的时候取出来执行 SQL，用完放回去，不需要断开连接。

`pg` 也封装了连接池：

```javascript
import { Pool } from 'pg';

const pool = new Pool({
  host: 'localhost',
  port: 5432,
  user: 'postgres',
  password: '<password>',
  database: 'practice',
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
});

const result = await pool.query('SELECT * FROM customers');
console.log(result.rows);
```

把 `Client` 换成 `Pool`。`query` 会自动从池里取连接，用完放回去。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/518eb14a89ca416e933318ca978260ac~tplv-k3u1fbpfcp-watermark.image?)

也可以手动取连接：

```javascript
const client = await pool.connect();

try {
  const result = await client.query('SELECT * FROM orders');
  console.log(result.rows);
} finally {
  client.release();
}
```

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9afd05d94fbd4154acb805fa9656d17c~tplv-k3u1fbpfcp-watermark.image?)

再看这些参数：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f83ffc6c8dc646ac9f7180deb0895a7b~tplv-k3u1fbpfcp-watermark.image?)

`max` 是最多有多少个连接。比如 10 个，就只能同时用 10 个，多出来的排队等。

`idleTimeoutMillis` 是空闲连接多久断开。

`connectionTimeoutMillis` 是取连接最多等多久，超过就报错。

`allowExitOnIdle` 设为 `true` 时，池里没有活动连接，Node 进程可以退出。

手动取出的连接必须 `release()`。忘了还，池子很快会耗尽。

事务也必须用同一个 `client`：

```javascript
const client = await pool.connect();

try {
  await client.query('BEGIN');
  await client.query('UPDATE order_items SET quantity = 1 WHERE order_id = 3');
  await client.query('UPDATE orders SET total_amount = 200 WHERE id = 3');
  await client.query('COMMIT');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
}
```

这段代码先从池里取一条连接。`BEGIN` 开启事务，`COMMIT` 提交，出错时 `ROLLBACK`。

三步必须走同一条 `client`，否则 `ROLLBACK` 可能落到另一条连接上。

不要用 `pool.query('BEGIN')`。池子可能把下一条 SQL 发到另一条连接上。

这就是 `pg` 的用法。

建立连接或连接池，就能在 Node 里执行 SQL。

但一般不会直接这样写业务 SQL，而是用 ORM。

**ORM 是 Object Relational Mapping，对象关系映射。它把关系型数据库的表映射成面向对象的 class，把表的字段映射成对象的属性，把表与表的关联映射成属性的关联。**

这个想法很自然。前面查询返回的就是 JS 对象：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e253cffe2fdb440d8a515e403510a9c4~tplv-k3u1fbpfcp-watermark.image?)

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3f0d16b99b824b03945d76d9616cd147~tplv-k3u1fbpfcp-watermark.image?)

那就直接操作对象，让 ORM 自动生成 SQL 去同步数据库。

Prisma 8 是一条 ORM 路线。

新建一个项目：

```bash
mkdir prisma-pg-demo
cd prisma-pg-demo
npm init -y
```

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9338fc5a7f5643e28e63a4cc49bd5ab3~tplv-k3u1fbpfcp-watermark.image?)

安装配对的版本：

```bash
pnpm add @prisma/orm-postgres@8.0.0-rc.28 temporal-polyfill dotenv
pnpm add -D prisma@8.0.0-rc.40 tsx typescript
npm pkg set scripts.dev="tsx src/index.ts"
```

`@prisma/orm-postgres` 是 PostgreSQL 运行时，`prisma` 是命令行工具。`dotenv` 读取 `.env`，`tsx` 直接运行 TypeScript。

最后一条命令写入 `dev` 脚本，后面的 `pnpm dev` 才有东西可执行。

【示例，未验证】下面这段按 Prisma 8.0 RC 文档编写，配置字段待核实。

修改 `prisma.config.ts`：

```typescript
import { defineConfig as definePostgresConfig } from '@prisma/orm-postgres/config';
import { definePrismaConfig } from 'prisma/config';

export default definePrismaConfig({
  orm: definePostgresConfig({
    contract: 'prisma/contract.prisma',
    output: 'src/generated/prisma8',
    db: { connection: process.env.DATABASE_URL ?? '' },
    migrations: { dir: 'prisma/migrations' }
  })
});
```

这段配置告诉 Prisma 8：契约文件在哪、生成代码放哪、数据库连接从哪读。

`DATABASE_URL` 写到项目根目录的 `.env`，内容写成：

```text
postgresql://postgres:<password>@localhost:5432/practice
```

再加一个契约文件：

```prisma
// prisma/contract.prisma
// use prisma-8

model Customer {
  id   Int    @id @default(autoincrement())
  name String

  @@map("customers")
}
```

契约声明模型和表名的映射。`Customer` 对应 `customers` 表，`id` 和 `name` 对应表里的两列。

执行：

```bash
pnpm prisma contract emit
pnpm prisma db init
```

【预期输出】（具体文案待核实）

```text
✔ Emitted contract.json and contract.d.ts
✔ Applied contract to database
```

然后写入口：

【示例，未验证】下面这段使用 Prisma 8.0 RC 的 runtime API。当前环境没有安装这个 RC，接口名和返回值待核实。

```typescript
import 'dotenv/config';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from './generated/prisma8/contract.js';
import contractJson from './generated/prisma8/contract.json' with { type: 'json' };

const db = postgres({
  contract: contractFromJson<Contract>(contractJson),
  url: process.env.DATABASE_URL ?? ''
});

const created = await db.orm.public.Customer.create({
  name: '光'
});

console.log(created);

const found = await db.orm.public.Customer
  .where({ name: '光' })
  .all();

console.log(found);
```

`pnpm dev` 会运行 `package.json` 里的 `dev` 脚本，用 `tsx` 执行 `src/index.ts`。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/20311814f7a94017b919efc47163af3b~tplv-k3u1fbpfcp-watermark.image?)

数据库里多了一张表：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/36e165fdaf9a4494b8a65cc0a5a5628f~tplv-k3u1fbpfcp-watermark.image?)

打开看一下：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1a3338303dfd49e69a58ddc7820979fe~tplv-k3u1fbpfcp-watermark.image?)

里面有一条数据。

控制台也打印了查询结果：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/436b9fb2421c4e7cac7c86bc7f1118ce~tplv-k3u1fbpfcp-watermark.image?)

怎么做到的？

看契约文件。模型里的字段就是表里的列：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/16240ef5954c4a389d9eba0f6510121d~tplv-k3u1fbpfcp-watermark.image?)

入口里创建 `Customer` 对象，调用 `create` 保存，调用 `where` 查询：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/aea70c6020d54037b1083209fdc1b647~tplv-k3u1fbpfcp-watermark.image?)

数据库里创建了表、插入了数据，还查了出来。

这就是 ORM。

Prisma 8 会根据契约生成 SQL。

打开调试日志：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e8e7c12c0bf54c90b5f960e1b8979a2d~tplv-k3u1fbpfcp-watermark.image?)

去数据库把 `customers` 表删掉：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/40d1f18fa78c4cbebb0d0780f8355375~tplv-k3u1fbpfcp-watermark.image?)

再重新执行：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c94579eec20a4efbb943f8f678d391c2~tplv-k3u1fbpfcp-watermark.image?)

能看到 `CREATE TABLE`、`INSERT INTO`、`SELECT` 的 SQL。

这就是 ORM 的实现原理。

它根据契约生成建表 SQL：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/13fa6a00c32f4fdf8e1c521da38a8d24~tplv-k3u1fbpfcp-watermark.image?)

`create` 执行 `INSERT INTO`，`where` 执行 `SELECT`。

对表的增删改查就变成了对象操作。

涉及修改的 SQL 会包在事务里，出错可以回滚：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d975d42524a74d629e64b9f354c88b36~tplv-k3u1fbpfcp-watermark.image?)

Prisma 8 的事务写法：

```typescript
await db.transaction(async (tx) => {
  await tx.orm.public.OrderItem
    .where({ orderId: 3 })
    .updateAll({ quantity: 1 });

  await tx.orm.public.Order
    .where({ id: 3 })
    .updateAll({ totalAmount: 200 });
});
```

任意一步抛错，整笔事务回滚。回调里的 `tx` 必须一直用同一个，不能换回 `db`。

两种方式都能操作 PostgreSQL。

`pg` 直接写 SQL，连接、事务、超时都看得见。

Prisma 8 把表映射成契约和类型，日常 CRUD 更快。

## 参考链接

- [node-postgres](https://node-postgres.com/)
- [PostgreSQL 17 连接与认证](https://www.postgresql.org/docs/17/client-authentication.html)
- [Prisma ORM 8](https://www.prisma.io/docs/orm)

<!-- chapter-nav:start -->
---

← [06.08 PostgreSQL 的视图、存储过程和函数](./055-PostgreSQL的视图、存储过程和函数.md) · [返回教程目录](./README.md) · [06.10 数据库选型：为什么公司里选择 PostgreSQL 作为主库](./057-数据库选型.md) →
<!-- chapter-nav:end -->
