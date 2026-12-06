# 11.07 定时任务 + Redis 实现阅读量计数

阅读量是每篇文章都要显示的计数。直觉写法是一条 SQL：

```sql
UPDATE articles SET view_count = view_count + 1 WHERE id = $1;
```

文章不火时没问题。文章一火，同一行的锁会被所有请求排队争抢，连接池很快被占满。更糟的是，阅读量只是展示数据，却拖住了登录、下单这些真正重要的接口。

这一节把阅读量从主写路径挪走：请求只写 Redis，定时任务再把增量批量刷回 PostgreSQL。代价是数字会延迟几秒到一分钟，换来的是主库写入不被计数拖垮。

## 一次浏览写到哪里

文章详情接口要查文章，也要返回阅读量。计数如果同步更新 `articles` 表，热门文章的每次浏览都会撞同一行。

缓存模式解决的是同一类问题。下面这张图画的是 Cache-Aside：应用先问缓存，未命中再查数据库，查到后写回缓存。

![Cache-Aside 模式的读写路径](../../assets/1107-1-cache-aside.svg)

> **图 11.07-1** Cache-Aside 模式中，应用先读写缓存，缓存未命中时再访问数据存储。来源：[Microsoft Learn](https://learn.microsoft.com/en-us/azure/architecture/patterns/cache-aside)

阅读量用的是写侧的变体，叫 write-behind。读路径仍然先查缓存，写路径不碰数据库，只累加 Redis。定时任务再把这一分钟的增量写回 `articles`。

这样做的代价要提前说清：Redis 丢数据时，最多丢一个刷盘周期的阅读量。计数可以这样处理，余额、库存不行。

## PV 和 UV 分开记

产品说“阅读量”时，先确认口径。

PV 是页面浏览量，同一个人刷新 10 次算 10 次。UV 是独立访客数，同一个人一天内只算 1 次。

PV 用 Redis Hash 累加。每天一个 key，field 是文章 id，value 是当天的增量。

```text
views:20261206
  6f1c2a...  3
  9b04de...  1
```

UV 要先去重。用 `SET NX EX` 抢一个当天的标记，抢到才给 UV 加一。

```ts
// src/views/views.service.ts
import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS_CLIENT } from '../redis/redis.constants.js';

const DAY_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const day = (offset = 0): string =>
  DAY_FORMAT.format(new Date(Date.now() + offset * 86_400_000)).replaceAll('-', '');

@Injectable()
export class ViewsService {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async record(articleId: string, viewerId: string): Promise<void> {
    const today = day();
    const pvKey = `views:${today}`;
    const uvKey = `uv:${today}:${articleId}:${viewerId}`;

    const fresh = await this.redis.set(uvKey, '1', 'EX', 93_600, 'NX');

    const pipeline = this.redis.pipeline();
    pipeline.hincrby(pvKey, articleId, 1);
    if (fresh === 'OK') {
      pipeline.hincrby(`${pvKey}:uv`, articleId, 1);
    }
    pipeline.expire(pvKey, 172_800, 'NX');
    pipeline.expire(`${pvKey}:uv`, 172_800, 'NX');
    await pipeline.exec();
  }
}
```

`SET NX` 返回 `OK` 表示这个访客今天第一次看这篇文章，UV 才加一。返回 `null` 表示已经看过，只加 PV。

`day()` 按 `Asia/Shanghai` 切日。直接用 `toISOString()` 是按 UTC 切，对北京时间来说是早上 8 点换 key，跨日那几分钟的浏览会记到错误的日期。

UV 标记的过期时间设 26 小时，不是 24 小时。跨零点前后如果标记先过期，同一个人会被算成两次。

`EXPIRE ... NX` 只在 key 没有过期时间时设置。`HINCRBY` 会创建 key，但不会带 TTL，所以每次写入都要补一次；`NX` 保证后续累加不会把过期时间越推越远。

TTL 设 48 小时，是给刷盘失败留重试窗口。正常情况下一秒内就刷完，48 小时只是兜底。

`viewerId` 用登录用户的 id，匿名用户用 cookie 里的随机 id。不要用 IP，同一个出口 IP 后面可能是整栋楼。

Hash 的 field 只放文章 id。把用户 id 塞进 field，一天就能涨到百万级，`HGETALL` 会越来越慢。

## 刷盘：先取走，再写库

刷盘要解决一个顺序问题：先删 Redis 再写库，中途崩溃会丢数据；先写库再删 Redis，中途崩溃会重复累加。

比较稳的做法是用 Lua 把“读出全部增量并删除 key”合成一步。取走之后写库失败，再把这批增量补回去。

```lua
local data = redis.call('HGETALL', KEYS[1])
if #data == 0 then
  return {}
end
redis.call('DEL', KEYS[1])
return data
```

返回的是扁平数组：`field1, value1, field2, value2, ...`。调用方两两一组还原成 `Map`。

```ts
// src/views/views-flush.service.ts
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ViewsRepository } from './views.repository.js';
import type Redis from 'ioredis';
import { REDIS_CLIENT } from '../redis/redis.constants.js';

const TAKE_HASH = `
local data = redis.call('HGETALL', KEYS[1])
if #data == 0 then
  return {}
end
redis.call('DEL', KEYS[1])
return data
`;

@Injectable()
export class ViewsFlushService {
  private readonly logger = new Logger(ViewsFlushService.name);

  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly repository: ViewsRepository,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE, {
    name: 'views-flush',
    waitForCompletion: true,
  })
  async flush(): Promise<void> {
    for (const offset of [0, -1]) {
      await this.flushKey(`views:${day(offset)}`);
    }
  }

  private async flushKey(key: string): Promise<void> {
    const flat = (await this.redis.eval(TAKE_HASH, 1, key)) as string[];
    if (flat.length === 0) return;

    const deltas = new Map<string, number>();
    for (let i = 0; i < flat.length; i += 2) {
      deltas.set(flat[i], Number(flat[i + 1]));
    }

    try {
      const affected = await this.repository.addViewCounts(deltas);
      this.logger.log({ articles: deltas.size, affected }, 'views flushed');
    } catch (error) {
      await this.restore(key, deltas);
      this.logger.error({ err: error, articles: deltas.size }, 'views flush failed');
      throw error;
    }
  }

  private async restore(key: string, deltas: Map<string, number>): Promise<void> {
    const pipeline = this.redis.pipeline();
    for (const [id, delta] of deltas) {
      pipeline.hincrby(key, id, delta);
    }
    pipeline.expire(key, 172_800, 'NX');
    await pipeline.exec();
  }
}
```

`waitForCompletion: true` 表示上一轮没跑完时，下一分钟的触发直接跳过，不会叠加执行。刷盘变慢时，实际间隔会变长，但不会同时有两轮在写同一批数据。

`flush` 每分钟处理今天和昨天两个 key。跨日后的第一分钟，昨天 key 里还没刷走的增量仍会被取走，不会等到 48 小时后随 TTL 消失。

写库用一条 SQL 完成，不要循环 `update`：

```ts
// src/views/views.repository.ts
import { Inject, Injectable } from '@nestjs/common';
import { PRISMA } from '../../database/database.constants.js';
import type { Database } from '../../database/prisma.js';

@Injectable()
export class ViewsRepository {
  constructor(@Inject(PRISMA) private readonly db: Database) {}

  async addViewCounts(deltas: Map<string, number>): Promise<number> {
    const payload = JSON.stringify(
      [...deltas].map(([id, delta]) => ({ id, delta })),
    );

    const { affectedRows } = await this.db.execute(
      this.db.raw.sql`
        UPDATE articles AS a
        SET view_count = a.view_count + d.delta
        FROM jsonb_to_recordset(${payload}::jsonb) AS d(id uuid, delta bigint)
        WHERE a.id = d.id
      `.affectedCount().build(),
    );
    return affectedRows;
  }
}
```

`jsonb_to_recordset` 把 JSON 数组展开成行，一条语句更新几百篇文章。`db.execute` 返回 `{ affectedRows }`，可以和 `deltas.size` 对比。

如果文章在刷盘前被删了，更新会影响 0 行。这批增量直接丢掉，不要回补。回补会让这个 field 永远存在，下一轮再失败一次。

回补也可能失败。Redis 不可用时，回补和刷盘一起失败，这一分钟的阅读量就真丢了。日志要记清文章数和增量，方便事后估算误差。

## 读、扩容与多副本

页面上的阅读量应该是“库里已刷的 + Redis 里没刷的”：

```ts
async readCount(articleId: string, dbValue: number): Promise<number> {
  try {
    const pending = await this.redis.hget(`views:${day()}`, articleId);
    return dbValue + Number(pending ?? 0);
  } catch {
    return dbValue;
  }
}
```

多一次 `HGET`，换来数字不滞后。Redis 挂了就返回数据库里的旧值，页面还能打开，比 500 好。

两个容量问题要提前知道：

- 大 key：一天的 Hash 可能有几十万个 field，`HGETALL` 会阻塞 Redis 主线程。field 超过一万就该考虑按小时切 key，或者按文章 id 取模分桶；
- 热 key：单篇文章被刷屏时，一个 field 的写入会集中到一个分片。分桶能把写入摊开，代价是刷盘要读多个 key 再汇总。

日活几万的站点通常碰不到这两个上限。先量再拆，不要一上来就分片。

多副本部署时，每个进程都会跑 `@Cron`。Lua 保证只有一个实例能取到数据，但“取走、写库、失败回补”不是一段原子操作，两个实例交错时仍可能重复累加。

Nest 12 可以用 `@nestjs/locks` 的 `@OnOneInstance()` 让任务只在一个实例上跑。它默认使用进程内存储，多副本要自己实现共享的 `LockStore`。也可以把刷盘拆成独立 worker，只部署一个副本。项目小的时候两种都够用。

## 验收与坑

下面这组命令假设本地已经跑着示例项目。

```bash
for i in 1 2 3; do
  curl -s -o /dev/null localhost:3000/api/articles/$ID
done

redis-cli HGETALL "views:$(date +%Y%m%d)"
redis-cli TTL "views:$(date +%Y%m%d)"

psql "$DATABASE_URL" -c "SELECT view_count FROM articles WHERE id = '$ID';"

redis-cli HGETALL "views:$(date +%Y%m%d)"
```

【预期输出】

```text
1) "6f1c2a7e-..."
2) "3"
(integer) 172800
 view_count
------------
        103
(0 fields)
```

前三次请求让 Hash 里的增量变成 3，TTL 接近 48 小时。刷盘后数据库加 3，Hash 被取空。

常见失败与恢复：

- 刷盘报错：看日志里的 `articles` 数量，确认回补成功，下一分钟会再刷；
- 数字只增不减或明显偏高：查是否有多实例同时刷、是否重复回补，必要时按当天 PV 重算；
- `HGETALL` 变慢：看 field 数量，超过阈值就分桶；
- 阅读量要求强一致：这套方案不适用，只能在请求里同步更新，并接受锁竞争。

常见坑：

| 写法 | 后果 |
| --- | --- |
| 每次浏览同步 `UPDATE` | 热门行锁竞争，拖慢核心接口 |
| `HINCRBY` 后不设 TTL | 计数 key 永不过期，内存只增不减 |
| 先 `DEL` 再写库 | 中途崩溃，这一分钟的增量永久丢失 |
| 先写库再 `DEL` | 中途崩溃，下次重复累加 |
| 刷盘失败静默吞掉 | 数据丢了没人知道，只能靠用户反馈发现 |
| 逐条 `update` 刷盘 | 几百次往返，刷盘时间超过间隔 |
| UV 用 IP 去重 | 整栋楼算一个人，或一个人算十个 |
| 一天一个大 Hash 直接 `HGETALL` | 阻塞 Redis，所有请求一起变慢 |
| 多副本同时刷盘 | 回补和写库交错，数字重复 |

下一节把 Nest 里的三种定时任务拆开讲：cron、interval 和 timeout，各自适合什么场景。

<!-- chapter-nav:start -->
---

← [11.06 使用阿里云的邮件和短信服务](06-使用阿里云的邮件和短信服务.md) · [返回教程目录](../../README.md) · [11.08 Nest 的三种定时任务](08-Nest的三种定时任务.md) →
<!-- chapter-nav:end -->
