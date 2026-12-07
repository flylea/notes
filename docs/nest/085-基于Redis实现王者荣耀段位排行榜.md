# 08.18 基于 Redis 实现王者荣耀段位排行榜

生活里的排行榜很多。

微博有文娱榜：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/895af4664f9c4d408bb3af1a3ad3fe8b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1080&h=2400&s=707863&e=jpg&b=fefefe)

内容平台也有文章榜：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/eb4f4b0f17c14e8db8c970921d52ed77~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1450&h=1034&s=254377&e=png&b=ffffff)

微信有步数榜：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8faab6319eff4995bef431ba5d648df6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1080&h=2400&s=475034&e=jpg&b=f6f5f5)

游戏里还有段位榜。

一局对战结束，玩家想知道两件事：

- 这局加了多少分。
- 自己现在排第几。

产品还会追问：同分的人谁在前，新赛季什么时候重置。

这些问题看起来都在说“排序”，实现上却是四件事：写入、查询、并列排名、赛季切换。

最直接的做法是在 PostgreSQL 里加一个 `score` 字段：

```sql
SELECT id, nickname, score
FROM players
ORDER BY score DESC
LIMIT 100;
```

上面的 SQL 在数据少的时候没问题。

玩家到百万级后，问题会出来：

- 每次都按 `score` 排序，数据库压力大。
- 同一行分数被反复更新，热门玩家会频繁加锁。
- 查“我的排名”要统计比我高的人数。

排行榜变化快，丢了还能从对战记录重算。

这种数据更适合放 Redis。

Redis 有一个专门做排行榜的结构：有序集合，也就是 zset。

## ZSET 是什么

zset 的每个成员都带一个分数。

Redis 会按分数排序。

常用命令有这些：

- `ZADD`：添加成员和分数。
- `ZREM`：删除成员。
- `ZCARD`：成员个数。
- `ZSCORE`：某个成员的分数。
- `ZINCRBY`：给成员加分。
- `ZRANK`：从小到大排名。
- `ZREVRANK`：从大到小排名。
- `ZRANGE`：按范围取成员。
- `ZREVRANGE`：倒序取成员。
- `ZCOUNT`：统计某个分数区间的成员数。
- `ZUNIONSTORE`：合并多个集合，结果放进新集合。

先用命令试一下：

```redis
ZADD rank:season:2026S1 1 user:1 2 user:2 3 user:3
ZRANGE rank:season:2026S1 0 -1
```

【预期输出】

```text
1) "user:1"
2) "user:2"
3) "user:3"
```

`0 -1` 表示取全部，默认按分数从小到大：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5a956d7f9f434c3aa3a97ac728539a7f~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1886&h=408&s=78708&e=png&b=121212)

改成从大到小：

```redis
ZRANGE rank:season:2026S1 0 -1 REV
```

【预期输出】顺序变成 `user:3`、`user:2`、`user:1`。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6c2274688df24252b6f1af2fa6e6d34d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=640&h=604&s=32033&e=png&b=111111)

给某个玩家加分：

```redis
ZINCRBY rank:season:2026S1 3 user:2
ZRANGE rank:season:2026S1 0 -1 REV WITHSCORES
```

【预期输出】`user:2` 的分数变成 5，跑到第一名。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/72d32e595e9749439810722b7388aa9b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=568&h=532&s=21346&e=png&b=121212)

查自己的排名：

```redis
ZREVRANK rank:season:2026S1 user:1
```

【预期输出】返回从 0 开始的名次。展示给用户时要加 1。

查自己的分数：

```redis
ZSCORE rank:season:2026S1 user:1
```

【预期输出】返回字符串形式的分数。

这几个命令就够了。

## 用 Nest 实现

创建项目：

```bash
pnpm dlx @nestjs/cli@12 new ranking-list --package-manager pnpm --skip-tests
cd ranking-list
pnpm add ioredis@6 @nestjs/platform-node@^12.6.3
```

上面的命令创建项目并装好依赖。创建 Redis 模块：

```bash
pnpm exec nest g module redis
pnpm exec nest g service redis --no-spec
```

接着注册连接：

```ts
// src/redis/redis.module.ts
import { Global, Module } from '@nestjs/common';
import { Redis } from 'ioredis';
import { RedisService } from './redis.service.js';

@Global()
@Module({
  providers: [
    RedisService,
    {
      provide: 'REDIS_CLIENT',
      useFactory: async () => {
        const client = new Redis(
          process.env.REDIS_URL ?? 'redis://127.0.0.1:6379',
        );

        client.on('error', (error) => {
          console.error('Redis Client Error', error);
        });

        await client.connect();
        return client;
      },
    },
  ],
  exports: [RedisService],
})
export class RedisModule {}
```

这段模块代码注册 Redis 客户端。下面封装 zset 操作：

```ts
// src/redis/redis.service.ts
import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';

export interface RankRow {
  member: string;
  score: number;
}

@Injectable()
export class RedisService {
  constructor(@Inject('REDIS_CLIENT') private readonly redis: Redis) {}

  async zAdd(key: string, member: string, score: number): Promise<number> {
    return this.redis.zadd(key, score, member);
  }

  async zAddIfAbsent(
    key: string,
    member: string,
    score: number,
  ): Promise<number> {
    const result = await this.redis.call(
      'ZADD',
      key,
      'NX',
      score,
      member,
    );
    return Number(result);
  }

  async zIncrBy(
    key: string,
    member: string,
    increment: number,
  ): Promise<number> {
    return this.redis.zincrby(key, increment, member);
  }

  async zScore(key: string, member: string): Promise<number | null> {
    const score = await this.redis.zscore(key, member);
    return score === null ? null : Number(score);
  }

  async zRevRank(key: string, member: string): Promise<number | null> {
    return this.redis.zrevrank(key, member);
  }

  async zRevRange(
    key: string,
    start: number,
    end: number,
  ): Promise<RankRow[]> {
    const rows = await this.redis.zrevrange(key, start, end, 'WITHSCORES');
    const list: RankRow[] = [];

    for (let i = 0; i < rows.length; i += 2) {
      list.push({
        member: rows[i],
        score: Number(rows[i + 1]),
      });
    }

    return list;
  }

  async zUnionStore(
    destination: string,
    keys: string[],
  ): Promise<number> {
    if (keys.length === 0) {
      return 0;
    }

    return this.redis.zunionstore(
      destination,
      keys.length,
      ...keys,
      'AGGREGATE',
      'SUM',
    );
  }

  async setNx(key: string, ttlSeconds: number): Promise<boolean> {
    const result = await this.redis.set(
      key,
      '1',
      'EX',
      ttlSeconds,
      'NX',
    );
    return result === 'OK';
  }

  async del(key: string): Promise<number> {
    return this.redis.del(key);
  }
}
```

这里封装了四种操作：

- 写入和加分。
- 查成员分数。
- 查排名和榜单。
- 合并多个榜单。

`setNx` 后面用来防重复结算。

## 排行榜 Service

创建 ranking 模块：

```bash
pnpm exec nest g module ranking
pnpm exec nest g controller ranking --no-spec
pnpm exec nest g service ranking --no-spec
```

接着实现 service：

```ts
// src/ranking/ranking.service.ts
import { Injectable } from '@nestjs/common';
import { RedisService, type RankRow } from '../redis/redis.service.js';

export interface SettleInput {
  matchId: string;
  season: string;
  userId: string;
  delta: number;
}

@Injectable()
export class RankingService {
  constructor(private readonly redis: RedisService) {}

  private seasonKey(season: string): string {
    return `rank:season:${season}`;
  }

  async join(season: string, userId: string): Promise<void> {
    await this.redis.zAddIfAbsent(
      this.seasonKey(season),
      `user:${userId}`,
      0,
    );
  }

  async settle(input: SettleInput): Promise<boolean> {
    const appliedKey = `rank:applied:${input.matchId}`;
    const first = await this.redis.setNx(appliedKey, 7 * 24 * 3600);

    if (!first) {
      return false;
    }

    try {
      await this.redis.zIncrBy(
        this.seasonKey(input.season),
        `user:${input.userId}`,
        input.delta,
      );
    } catch (error) {
      await this.redis.del(appliedKey);
      throw error;
    }

    return true;
  }

  async top(season: string, limit: number): Promise<RankRow[]> {
    return this.redis.zRevRange(this.seasonKey(season), 0, limit - 1);
  }

  async myRank(season: string, userId: string) {
    const member = `user:${userId}`;
    const rank = await this.redis.zRevRank(
      this.seasonKey(season),
      member,
    );
    const score = await this.redis.zScore(
      this.seasonKey(season),
      member,
    );

    return {
      member,
      score,
      rank: rank === null ? null : rank + 1,
    };
  }

  async mergeWeeks(season: string, weeks: string[]): Promise<RankRow[]> {
    const weekKeys = weeks.map((week) => `rank:week:${season}:${week}`);
    await this.redis.zUnionStore(this.seasonKey(season), weekKeys);
    return this.top(season, 100);
  }
}
```

这段 service 里，`join` 在玩家第一次进榜时写入 0 分。`ZADD NX` 只在新成员不存在时写入，重复调用不会把分数清 0。

`settle` 在每局结束后加分。

`appliedKey` 防止同一局重复加分。消息重投、客户端重试，都不会加两次。

加分失败时要删掉幂等键。不删的话，这一局会被当成“已经计过分”，以后再也补不回来。

`top` 查前 N 名。

`myRank` 查自己的分数和名次。

`mergeWeeks` 把周榜合并成赛季榜。

## 四个接口，四个调用时机

```ts
// src/ranking/ranking.controller.ts
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Query,
} from '@nestjs/common';
import { RankingService } from './ranking.service.js';

@Controller('ranking')
export class RankingController {
  constructor(private readonly rankingService: RankingService) {}

  @Get('join')
  async join(
    @Query('season') season: string,
    @Query('userId') userId: string,
  ) {
    if (!season || !userId) {
      throw new BadRequestException('缺少赛季或用户 id');
    }

    await this.rankingService.join(season, userId);
    return 'success';
  }

  @Post('settle')
  async settle(
    @Body()
    body: {
      matchId: string;
      season: string;
      userId: string;
      delta: number;
    },
  ) {
    const applied = await this.rankingService.settle(body);
    return {
      applied,
      message: applied ? '计分成功' : '这一局已经计过分',
    };
  }

  @Get('top')
  top(
    @Query('season') season: string,
    @Query('limit') limitText?: string,
  ) {
    if (!season) {
      throw new BadRequestException('缺少赛季');
    }

    const limit = Math.min(Number(limitText ?? 100), 100);
    return this.rankingService.top(season, limit);
  }

  @Get('me')
  me(
    @Query('season') season: string,
    @Query('userId') userId: string,
  ) {
    if (!season || !userId) {
      throw new BadRequestException('缺少赛季或用户 id');
    }
    return this.rankingService.myRank(season, userId);
  }
}
```

上面的 controller 把四个操作暴露出来。前端什么时候调：

1. 玩家第一次进入排行榜页面，调 `GET /ranking/join`。
2. 一局对战结束，客户端只负责展示结果，计分由服务端内部调 `POST /ranking/settle`。
3. 打开排行榜页，调 `GET /ranking/top`。
4. 打开个人主页，调 `GET /ranking/me`。

计分接口不能给客户端直接调。

它是内部结算接口，要做服务间鉴权。否则玩家可以自己刷分。

## 跑一遍

启动：

```bash
pnpm start:dev
```

启动成功后，加入三个玩家：

```bash
curl 'http://localhost:3000/ranking/join?season=2026S1&userId=1'
curl 'http://localhost:3000/ranking/join?season=2026S1&userId=2'
curl 'http://localhost:3000/ranking/join?season=2026S1&userId=3'
```

【预期输出】三个 `success`。

给玩家加分：

```bash
curl -X POST http://localhost:3000/ranking/settle \
  -H 'Content-Type: application/json' \
  -d '{"matchId":"m1","season":"2026S1","userId":1,"delta":10}'

curl -X POST http://localhost:3000/ranking/settle \
  -H 'Content-Type: application/json' \
  -d '{"matchId":"m2","season":"2026S1","userId":2,"delta":20}'
```

【预期输出】`{"applied":true,"message":"计分成功"}`。

查榜：

```bash
curl 'http://localhost:3000/ranking/top?season=2026S1&limit=10'
```

【预期输出】`user:2` 在前，`user:1` 在后。

查自己的排名：

```bash
curl 'http://localhost:3000/ranking/me?season=2026S1&userId=1'
```

【预期输出】

```json
{
  "member": "user:1",
  "score": 10,
  "rank": 2
}
```

上面的响应说明玩家 1 当前排第 2。同一局重复调用 `settle`：

```bash
curl -X POST http://localhost:3000/ranking/settle \
  -H 'Content-Type: application/json' \
  -d '{"matchId":"m1","season":"2026S1","userId":1,"delta":10}'
```

【预期输出】`applied` 为 `false`，分数不再变化。

在 RedisInsight 里可以看到排行榜：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/07c822cc10144c0d829d63a7851d6194~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2112&h=486&s=97806&e=png&b=121212)

## 同分怎么排

zset 默认按分数排序。

分数相同时，按成员名的字典序排。

`user:10` 会排在 `user:9` 前面。

产品通常要求“同分先到先得”。

一种做法是把达成时间写进成员名：

```text
user:1:1735689600
```

另一种做法是把时间编码进分数低位。

第二种更省内存，但解码麻烦。分数字段以后还要算段位、积分，不建议混用。

更简单的做法是成员名带时间，查出来后再解析用户 id。

## 赛季切换

赛季榜按 key 分开：

```text
rank:season:2026S1
rank:season:2026S2
```

新赛季写新 key。

旧 key 设置 30 天过期，留作发奖和申诉。

不要用 `DEL` 删几百万成员的 key。它会阻塞 Redis 主线程。

用 `UNLINK` 后台释放，或者直接设 TTL 让它自然过期。

如果要做“周榜合并成赛季榜”，用 `ZUNIONSTORE`：

```ts
await rankingService.mergeWeeks('2026S1', ['W1', 'W2', 'W3']);
```

【预期输出】赛季榜里每个玩家的分数，是各周分数之和。

`ZUNIONSTORE` 默认会求和。分数相同时要注意聚合方式，必要时显式写 `AGGREGATE SUM`。

## 前端怎么展示

榜单页请求 `top`：

```ts
const { data } = await axios.get('/ranking/top', {
  params: {
    season: '2026S1',
    limit: 50,
  },
});
```

这段代码请求榜单。个人卡片请求 `me`：

```ts
const { data } = await axios.get('/ranking/me', {
  params: {
    season: '2026S1',
    userId: currentUser.id,
  },
});
```

上面的 `rank` 为 `null`，说明玩家还没上榜。

前端显示“未上榜”，不要显示“第 0 名”。

排行榜是展示功能，Redis 挂了可以返回上一次缓存，或者提示“排行榜维护中”。

计分不能丢。计分失败时要把待处理记录写进数据库，再由补偿任务重放。

## 参考链接

- [Redis ZSET](https://redis.io/docs/latest/develop/data-types/sorted-sets/)：有序集合的数据结构。
- [ZINCRBY](https://redis.io/docs/latest/commands/zincrby/)：增加分数。
- [ZREVRANGE](https://redis.io/docs/latest/commands/zrevrange/)：按分数倒序取排名。
- [ZUNIONSTORE](https://redis.io/docs/latest/commands/zunionstore/)：合并多个排行榜。

<!-- chapter-nav:start -->
---

← [08.17 Redis + 高德地图，实现附近的充电宝](./084-Redis+高德地图，实现附近的充电宝.md) · [返回教程目录](./README.md) · [09.01 两种登录状态保存方式：JWT、Session](./086-两种登录状态保存方式：JWT、Session.md) →
<!-- chapter-nav:end -->
