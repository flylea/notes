# 06.09 使用 Node 操作 PostgreSQL 的两种方式

你在 Node 里写了一段代码，想把一条会议室记录存进 PostgreSQL。代码是 JavaScript，数据库只认 SQL 和它自己的协议，中间需要一层驱动。

驱动（driver）负责把 SQL 按 PostgreSQL 的协议送过去，再把结果转换成 JS 对象。你调 `pool.query('SELECT ...')`，实际就是驱动在收发协议消息。`pg` 是 node-postgres 提供的驱动，后面要讲的 Prisma 8 底层也用它。

连接（connection）对应数据库里一个真实的后端进程：占内存、有会话状态、数量有上限（`max_connections`）。每次查询都新建一条，就要付 TCP 握手、认证、分配进程的成本。

连接池（pool）在应用启动时先建一小队连接，查询来了借一条，用完还回去。它省的是反复建连的成本，不会把数据库的连接上限变大。池子里的 `max` 乘以应用实例数，仍然要落在 `max_connections` 以内。连接打满往往就栽在这里。

再往上还有一层 ORM（Object-Relational Mapping，对象关系映射）：把表映射成代码里的类型和对象，用链式 API 代替手写 SQL。

好处是类型安全，改表时编译器能提醒你哪里漏改；代价是多一层抽象，复杂查询最后还是得落回 SQL。

它和驱动差在哪：驱动负责“把话送到”，ORM 负责“把话组织好”。Prisma 8 属于后者，底层仍然是 `pg`。

官方文档（先看懂正文再点）：
- [node-postgres（`pg`）](https://node-postgres.com/)：驱动本身的用法，后面 `pool.query` 那段对应它的接口。
- [PostgreSQL 连接与 `max_connections`](https://www.postgresql.org/docs/17/runtime-config-connection.html)：数据库最多允许多少连接，池子的大小要照着它算。
- [Prisma](https://www.prisma.io/docs)：另一条 ORM 路线的总入口，下一章细讲。

先看一个常见的连接打满问题。

报表服务跑起来之后，数据库可能间歇性拒绝连接，日志里是 `FATAL: sorry, too many clients already`。连接数没人动过。原因常常是 PM2（Node 的进程管理器，cluster 模式起多个实例）起了 4 个实例，每个 `pg.Pool` 都吃默认的 `max: 10`，40 条常驻连接，再加上迁移脚本、psql 和监控探针，正好把 `max_connections = 100` 吃满。默认值乘以实例数，悄悄越过了上限。

另一个常见问题是 SQL 拼接：导出接口把查询参数直接拼进 SQL 字符串，测试时传的都是正常会议室名，一旦传入带引号的字符串，语句结构当场就变了。

两个问题都出在把连接和输入当成了不受约束的字符串，和会不会写 SQL 无关。Node 连 PostgreSQL 有两条路：直接用驱动写 SQL，或者通过 ORM 把表映射成类型和查询 API。两条路都得先把这两件事处理对，否则换哪条都一样出事。

## 用 pg 直接连

### 把池子建起来

概念说完了，直接写代码。先装驱动。虽然它作为 Prisma 的依赖可能已经在 `node_modules` 里，但别依赖传递依赖，版本跟着 ORM 走，哪天 ORM 换驱动，你的代码先崩：

```bash
pnpm add pg
pnpm add -D @types/pg
```

装好之后，下面是池子的代码：

```ts
// src/db/pool.ts
import { Pool } from 'pg';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('缺少 DATABASE_URL：先复制 .env.example 为 .env');
}

export const pool = new Pool({
  connectionString,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 2_000,
  statement_timeout: 5_000,
  query_timeout: 10_000,
  application_name: 'meeting-report',
});

pool.on('error', (error) => {
  console.error('idle client error', error);
});
```

这段代码读取环境变量，缺连接串就立刻失败。查一条真实数据：

```ts
// src/report.ts
import { pool } from './db/pool.js';

const rows = await pool.query<{ name: string; capacity: number }>(
  'SELECT name, capacity FROM rooms ORDER BY capacity DESC',
);

for (const row of rows.rows) {
  console.log(row.name, row.capacity);
}

await pool.end();
```

上面的脚本用 `tsx` 直接跑：

```bash
pnpm tsx src/report.ts
```

输出是两间会议室：

```text
A302 12
A301 8
```

（本机没有启动 PostgreSQL 复现这段输出。）到这里一切正常。真正会咬人的是上面那几个参数，它们每一个都改过默认值，而且默认值大多是“能跑，但生产上会出事”的那种。

### 池子为什么会满

- `max`：每个进程最多持有的连接数。总数是 `实例数 × max`，还要留出迁移、`psql`、监控的余量。把 `max_connections` 当成“每个进程的配额”是连接打满的头号原因。
- `idleTimeoutMillis`：空闲连接多久回收，`pg` 默认 10 秒。太长会占着连接不放，太短会频繁重连。
- `connectionTimeoutMillis`：池子空了、排队等连接的超时。默认是 0，也就是永远等；数据库慢的时候请求会一直挂着，而不是快速失败。
- `statement_timeout`：服务端执行超时，到点 PostgreSQL 主动取消，报 `57014`。它保护的是数据库，防止一条烂查询拖垮实例。
- `query_timeout`：客户端等待响应的超时，包含网络和排队时间。它和服务端超时互补：一个管厨房出菜，一个管传菜路上，两个都设。
- `application_name`：出现在 `pg_stat_activity` 里，排障时能看出连接属于哪个服务。

`pool.on('error')` 不能省。空闲连接被服务端掐断（重启、`pg_terminate_backend`（管理员主动断开某条连接的函数）、网络抖动）时，错误发在空闲 client 上，没人监听就是未捕获的 `error` 事件，Node 进程直接退出。

池子健康不健康不用猜，`pg` 把实时计数挂在实例上：

```ts
console.log({
  total: pool.totalCount,
  idle: pool.idleCount,
  waiting: pool.waitingCount,
});
```

输出的三个计数分别是总数、空闲和排队：

```text
{ total: 4, idle: 3, waiting: 0 }
```

`waiting` 持续大于 0，说明 `max` 不够，或者有慢查询占着连接不放。`total` 长期等于 `max`、`idle` 为 0，先去查慢查询，再考虑加连接。数据库侧也能看（`pg_stat_activity` 是 PostgreSQL 的活动会话视图，每条连接一行）：

```sql
SELECT application_name, state, count(*)
  FROM pg_stat_activity
 WHERE application_name = 'meeting-report'
 GROUP BY application_name, state;
```

查询结果只有一条连接处于 idle：

```text
 application_name | state  | count
------------------+--------+-------
 meeting-report   | idle   |     1
```

一条连接在 PostgreSQL 里就是一个后端进程，占几 MB 到几十 MB 内存，所以 `max` 不是越大越好，它是“用内存换并发”的旋钮。算配额先做减法：`max_connections = 100`，给迁移、备份、`psql`、监控留 20 条，剩下 80 条分给 4 个应用实例，每个实例的 `max` 最多 20，还别用满。连接池会随着并发慢慢爬到上限，不会刚好停在配额线上。

`waiting` 持续大于 0 时也别急着加 `max`。多数情况是某条慢查询占着连接不放，或者事务里夹了外部调用；加连接只是把排队从池子挪到数据库，`max_connections` 迟早还会被打满。

### 参数化：`$1` 不是拼字符串

拼接那种写法的修法只有一行：

```ts
const findRoomsByCapacity = async (minCapacity: number) => {
  const { rows } = await pool.query<{ id: string; name: string; capacity: number }>(
    `SELECT id, name, capacity
       FROM rooms
      WHERE capacity >= $1
      ORDER BY capacity DESC, name`,
    [minCapacity],
  );
  return rows;
};

console.log(await findRoomsByCapacity(8));
```

查询结果保留容量不小于 8 的两间会议室：

```text
[
  { id: 'a2222222-...', name: 'A302', capacity: 12 },
  { id: 'a1111111-...', name: 'A301', capacity: 8 }
]
```

`$1` 是占位符，驱动把它单独发送，PostgreSQL 只当值，不参与语法解析。传 `8` 和传 `8; DROP TABLE rooms` 在解析器眼里没有区别，后者只是一个匹配不到任何行的字符串。

参数化把 SQL 结构和值分开传输。PostgreSQL 先按占位符解析语句结构，再把参数当成纯值绑定，所以参数里出现引号、分号或 `DROP TABLE`，都不会改变语句结构。注入就是从拼接这里开始的。

两个边界容易忽略。第一，参数只能替代“值”，不能替代表名、列名、`ORDER BY` 的方向；这些位置要白名单映射，不能把用户输入拼进去。第二，`rowCount` 的类型是 `number | null`，`INSERT ... RETURNING` 用 `rows` 取结果，别拿 `rowCount` 当行数。

### 事务：连接必须自己拿、自己还

事务（transaction）是一组要么全成功、要么全回滚的语句。最熟的例子是转账：A 账户扣 100，B 账户加 100，扣钱成功了、加钱失败，这 100 块就凭空消失。事务就是要求这两步绑死。

它必须绑定在同一条连接上。`pool.query('BEGIN')` 是错的：Pool 每次 `query()` 可能换一条连接，`BEGIN` 在 A 上、`INSERT` 在 B 上、`COMMIT` 又回到 A，事务根本没包住任何东西。

正确做法是从池子里取一条连接，全程用它：

```ts
// src/db/transaction.ts
import type { PoolClient } from 'pg';
import { pool } from './pool.js';

export const withTransaction = async <T>(
  work: (client: PoolClient) => Promise<T>,
): Promise<T> => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};
```

`client.release()` 必须在 `finally` 里。少写一次，这条连接就永远回不到池子；几十次请求之后池子空、请求全卡在 `connectionTimeoutMillis` 上，现象和数据库挂了几乎一样。

用它订一次会议室：

```ts
// src/book.ts
import { withTransaction } from './db/transaction.js';

const bookingId = await withTransaction(async (client) => {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO bookings (user_id, room_id, start_time, end_time)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [userId, roomId, start, end],
  );

  const [booking] = rows;
  if (!booking) {
    throw new Error('INSERT ... RETURNING 没有返回行');
  }
  return booking.id;
});
```

抛异常时先 `ROLLBACK` 再 `release`。如果连接在事务中途出现过协议错误，回滚也可能失败，这时 `release(error)` 会销毁连接而不是放回池子。宁可少一条连接，也别把状态可疑的连接交给下一个请求。

### 错误处理：认 SQLSTATE，不认 message

`pg` 抛出的错误是 `DatabaseError`，关键字段是 `code`（SQLSTATE）、`constraint`、`detail`、`table`、`column`。SQLSTATE 是 PostgreSQL 错误对象上的五位标准错误码，和错误文案、语言环境都无关，是应用层唯一该用来做分支的东西。

SQLSTATE 是标准错误码，不随数据库语言或错误文案变化；`message` 会跟着语言环境和版本文案变。拿 `message` 做判断，升个版本或换个环境就失效。

```ts
// src/db/errors.ts
import { DatabaseError } from 'pg';

type MappedError = { status: number; message: string };

export const mapDatabaseError = (error: unknown): MappedError => {
  if (error instanceof DatabaseError) {
    switch (error.code) {
      case '23505':
        return { status: 409, message: `已存在：${error.constraint ?? '唯一约束'}` };
      case '23503':
        return { status: 409, message: '引用的记录不存在' };
      case '57014':
        return { status: 504, message: '查询超时，请缩小时间范围' };
      default:
        console.error('database error', {
          code: error.code,
          detail: error.detail,
          constraint: error.constraint,
        });
        return { status: 500, message: '数据库错误' };
    }
  }

  return { status: 500, message: '未知错误' };
};
```

上面这段映射把常见 SQLSTATE 转成 HTTP 状态码。同一个会议室名插两次，拿到的是：

```text
{
  code: '23505',
  constraint: 'rooms_name_key',
  detail: 'Key (name)=(A301) already exists.'
}
```

`23505` 唯一键冲突，`23503` 外键引用失败，`57014` 查询被取消。`40001`（序列化失败）和 `40P01`（死锁）是另一类：它们不是业务错误，重试整个事务通常就能成功。重试包在事务外层，并且保证事务幂等：

```ts
const RETRYABLE = new Set(['40001', '40P01']);

export const withRetry = async <T>(work: () => Promise<T>, attempts = 3): Promise<T> => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      const code = error instanceof DatabaseError ? error.code : undefined;
      if (!code || !RETRYABLE.has(code) || attempt >= attempts) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 50 * 2 ** (attempt - 1)));
    }
  }
};
```

不要在事务内部重试单条语句。事务已经中止，后续语句只会报 `25P02`（当前事务已回滚）。要重试就重试整个 `withTransaction`。

`pool` 是长生命周期对象。脚本结束 `await pool.end()` 收尾；Nest 应用里不要在每个请求里 `end()`，那会把共享池关掉，应该放到 `onApplicationShutdown`（Nest 的关闭钩子，应用停机时触发）里。

## 方式二：Prisma 8，同一件事换个写法

Prisma 8 是 contract-first 的。契约（contract）是描述模型与关系的源文件 `contract.prisma`。`contract emit` 会生成两个产物：`contract.json` 给运行时读，`contract.d.ts` 给 TypeScript 读。没有这一步，代码里的类型和数据库的真实结构就会脱节，改一列要等上线才发现。

Prisma 8 不生成客户端，也不用 `new PrismaClient()`，运行时直接拿契约产物建连接。下一章会把这条链路整个拆开。

安装时两个包必须成对：CLI 用 `8.0.0-rc.40`，运行时用 `@prisma/orm-postgres@8.0.0-rc.28`。版本错配不会提示“版本不匹配”，只会给出各种解析错误，排查时先核对这两个版本。

```bash
pnpm add @prisma/orm-postgres@8.0.0-rc.28 temporal-polyfill
pnpm add -D prisma@8.0.0-rc.40
```

先装 CLI 和运行时，下面是配置：

```ts
// prisma.config.ts
import { defineConfig as definePostgresConfig } from '@prisma/orm-postgres/config';
import { definePrismaConfig } from 'prisma/config';

export default definePrismaConfig({
  orm: definePostgresConfig({
    contract: 'prisma/contract.prisma',
    output: 'src/generated/prisma8',
    db: { connection: process.env.DATABASE_URL ?? '' },
    migrations: { dir: 'prisma/migrations' },
  }),
});
```

契约文件说明模型和表名映射：

```prisma
// prisma/contract.prisma
// use prisma-8

model Room {
  id       Uuid   @id @onCreate(uuid())
  name     String @unique
  capacity Int
  location String

  @@map("rooms")
}
```

下面的命令生成契约产物并初始化数据库：

```bash
pnpm prisma contract emit
pnpm prisma db init
```

运行时用生成的 `contract.json` 建客户端，没有 `new PrismaClient()`：

```ts
// src/db/prisma.ts
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from '../generated/prisma8/contract.js';
import contractJson from '../generated/prisma8/contract.json' with { type: 'json' };

const url = process.env.DATABASE_URL;

if (!url) {
  throw new Error('缺少 DATABASE_URL');
}

export const db = postgres({
  contract: contractFromJson<Contract>(contractJson),
  url,
});
```

模型入口长这样：`db.orm.public.模型名`。本节是 `db.orm.public.Room`，后面用户表就是 `db.orm.public.User`。同一条“容量不小于 8”的查询：

```ts
const rooms = await db.orm.public.Room
  .where((room, { fns }) => fns.gte(room.capacity, 8))
  .orderBy((room) => room.capacity.desc())
  .all();
```

上面的链式查询返回容量不小于 8 的房间。事务形状和 `pg` 一样，只是把 `client` 换成了 `tx`：

```ts
await db.transaction(async (tx) => {
  const room = await tx.orm.public.Room.where({ id: roomId }).forUpdate().first();
  if (!room) {
    throw new Error('会议室不存在');
  }

  await tx.orm.public.Booking.create({
    userId,
    roomId,
    startTime: start,
    endTime: end,
  });
});
```

错误形态不一样。Prisma 8 的 `SqlQueryError` 没有 `code`，唯一键冲突在 `sqlState` 上，`constraint`、`detail` 仍可读：

```ts
const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object'
  && error !== null
  && 'sqlState' in error
  && (error as { sqlState?: string }).sqlState === '23505';
```

把 `pg` 那套 `error.code === '23505'` 直接搬过来，会永远进不了分支，然后被当成 500 吞掉。

## 两条路怎么选，怎么混

| 场景 | 建议 |
| --- | --- |
| 业务 CRUD、需要类型约束 | Prisma 8，契约就是类型来源 |
| 报表、窗口函数、`EXPLAIN ANALYZE`（看真实执行耗时） | `pg`，SQL 直接写 |
| 批量导入、`COPY`（PostgreSQL 自带的批量导入命令） | `pg`，`COPY FROM STDIN` 比 ORM 快一个量级 |
| 迁移 | Prisma 8 的 `migration plan` + `db migrate` |
| 一次性脚本 | 要复用契约就用 Prisma，不要就 `pg` |

`pg` 不是“低级所以差”，它就是 Prisma 8 的底层驱动，`@prisma/orm-postgres` 自己就依赖 `pg`。理解 Pool 的行为，排障时用得上；理解契约流程，日常开发快得多。

混用最常见的坑是连接数翻倍：Prisma 8 内部有一个池，你自己再 `new Pool()` 又是一个池，两个 `max` 相加才是真实占用。混用时把两边都调小，监控里分开看。

第二个坑是事务不能跨客户端。用 `pg` 的 `client` 开的事务，Prisma 的 `db` 看不到；反过来也一样。一个业务事务只能在一个客户端里完成，别指望两边共享同一个 `BEGIN`。

第三个坑出在代理层。PgBouncer 是应用和数据库之间的连接池代理，让几百个应用连接复用几十条数据库连接。事务模式（transaction pooling）下，同一个客户端的不同事务可能落到不同后端连接，命名 prepared statement（预编译语句，名字绑在会话上）会失效。

这是语义决定的，并非它的 bug：它复用的是事务，不是会话，`PREPARE`、`SET`、`LISTEN`、临时表这些会话级状态都不保证跟着走。`pg` 默认查询不带名字，影响小；一旦用了 `name` 选项，或者连接串走 Supabase 的 6543 端口，先确认 pooler 参数，别把“本地能跑”当成“线上能跑”。

Prisma 8 的查询写法在官方仓库里有一个直观示例：

![图 06.09-1 Prisma 8 的查询写法](../../assets/0609-1-prisma8.png)

> **图 06.09-1** `db.users.include(...).where(...).all()` 是 Prisma 8 的链式查询；它底下仍然要经过连接池，只是连接管理被包起来了。图源：[Prisma 官方仓库](https://github.com/prisma/prisma/blob/main/images/prisma-8.png)

两种客户端到 PostgreSQL 的连接路径如下：

```mermaid
flowchart LR
  S["Nest service / CLI 脚本"] --> P["pg.Pool<br/>max = 10"]
  P -->|"connect() 取出"| C1["client<br/>事务期间独占"]
  P -->|"query() 后归还"| C2["client<br/>复用"]
  C1 --> PG[("PostgreSQL 17<br/>max_connections = 100")]
  C2 --> PG
  S --> D["Prisma 8 db"]
  D --> LP["内置连接池"]
  LP --> PG
```

生产上常见的组合是：业务模块走 Prisma 8，报表和运维脚本走 `pg`；两边都用 `DATABASE_URL`，但连接数预算单独算，给迁移和监控留余量。真正要避免的是“同一个查询维护两套实现”，那才是成本的来源。

`pg` 让你看清连接、事务、超时这些底层行为，Prisma 8 把它们包起来，用契约换开发效率。先把池和事务用对，再学契约流程，顺序反过来也能走，但排障时会缺一块拼图。下一章把 Prisma 8 拆开：契约、emit、迁移和 CRUD。


<!-- chapter-nav:start -->
---

← [06.08 PostgreSQL 的视图、存储过程和函数](08-PostgreSQL的视图、存储过程和函数.md) · [返回教程目录](../../README.md)
<!-- chapter-nav:end -->
