# 08.18 基于 Redis 实现王者荣耀段位排行榜

一局对战结束，玩家想立刻知道两件事：这局加了多少分，自己现在排第几。产品还会追问：同分的人谁在前，赛季结束后旧数据怎么处理。这四个问题看起来都在说“排个序”，落到实现上却是四件不同的事。

这一节从一个会变慢的 SQL 版本出发，逐步换成 Redis 的有序集合（`ZSET`），把段位编码、写入幂等、同分排序、好友榜和赛季重置串成一条线。

> 环境：Redis 8、`ioredis` 6。命令可以直接在 `redis-cli` 里验证，接口代码沿用本教程的 `Database` 和 Redis 服务写法。

## 先用 SQL 写一版，看它慢在哪

最直接的实现是一张 `players` 表，按分数倒序查：

```sql
SELECT id, nickname, score,
       RANK() OVER (ORDER BY score DESC) AS rank
FROM players
ORDER BY score DESC
LIMIT 100 OFFSET 10000;
```

数据量小的时候没问题。玩家到百万级后，三个代价会同时出现。

第一，深分页。`OFFSET 10000` 要先把前一万行排出来再丢掉，翻到第 100 页时数据库开始喘。

第二，并发写。每局结束都要执行 `UPDATE score = score + ?`，热门时段同一行会被反复加锁。

第三，查“我的排名”要执行 `SELECT COUNT(*) WHERE score > mine`。百万行上这是一次全表扫描，用户每刷新一次资料就扫一次。

Redis 的 `ZSET` 把这三件事分别变成 `ZINCRBY`、`ZREVRANGE` 和 `ZREVRANK`，复杂度都是 O(log N)。

![跳表让有序集合的范围查询跳过大量节点](../../assets/0818-1-skip-list.png)

> **图 08.18-1** 有序集合按 score 排序，底层用跳表维护多层索引，查排名和区间不用从头扫到尾。图源：[Wikimedia Commons, “Skip list”](https://commons.wikimedia.org/wiki/File:Skip_list.svg)

一次结算和一次读榜的路径如下：

```mermaid
sequenceDiagram
    participant M as 对局服务
    participant R as Redis
    participant C as 排行榜 API
    M->>R: SET rank:applied:{matchId} NX
    alt 首次处理
        M->>R: ZINCRBY rank:season 10 user:1
        M->>R: DEL rank:cache:top100
    else 重投
        M-->>M: 直接返回
    end
    C->>R: ZREVRANGE 0..49 WITHSCORES
```

图里先写幂等标记，再加分。顺序不能反：先加分再标记，进程在两步之间崩掉，重投时就会加第二次。

## 把段位编码成一个整数

`ZSET` 的 score 是一个 double，只能比较大小。段位却有两件事要同时表达：段位和星数。所以第一步是把两件事压成一个单调递增的整数。

可以给每个段位留一段固定的基数：

```text
青铜 1000 / 白银 2000 / 黄金 3000 / 铂金 4000 / 钻石 5000 / 星耀 6000 / 王者 10000+
```

段位之间留 1000 的间隔，段内星数最多几十颗，不会溢出到下一档。王者没有星数上限，把基数拉到 10000 后允许继续叠加，排序仍然单调。

分数必须用整数。不要用 `5000.12` 这种小数表示星数：double 在百万级数据下会出现精度问题，`ZINCRBY 0.1` 累加十次也未必等于 1。

编码和解码放在同一个文件，数据库和 Redis 都调用它：

```ts
// rank/score.ts
const BASE = {
  BRONZE: 1000,
  SILVER: 2000,
  GOLD: 3000,
  PLATINUM: 4000,
  DIAMOND: 5000,
  STAR: 6000,
  KING: 10000,
} as const;

export type Tier = keyof typeof BASE;

export function encodeScore(tier: Tier, stars: number, points = 0): number {
  if (stars < 0 || points < 0) {
    throw new Error('stars/points 不能为负');
  }
  return BASE[tier] + stars * 10 + Math.min(points, 9);
}

export function decodeScore(score: number): { tier: Tier; stars: number } {
  const tier =
    (Object.keys(BASE) as Tier[])
      .filter((item) => score >= BASE[item])
      .sort((a, b) => BASE[b] - BASE[a])[0] ?? 'BRONZE';

  return { tier, stars: Math.floor((score - BASE[tier]) / 10) };
}
```

`stars * 10 + points` 让星数和细节分各占固定位置，拆回来是精确的。细节分只取 0 到 9，超过 9 会进位成一颗星，所以用 `Math.min` 截断。

编码还有一个顺带的好处：按段位筛选可以直接查分数区间，不用额外建索引。

```ts
// 只看钻石段位（5000 到 5999）里的前 20 名
const rows = await redis.zrevrangebyscore(
  `rank:season:${season}`,
  5999,
  5000,
  'WITHSCORES',
  'LIMIT',
  0,
  20,
);
```

`ZREVRANGEBYSCORE` 的参数顺序是最大值在前、最小值在后，写反会返回空数组。区间边界是魔法数字，必须和 `BASE` 放在同一个文件里，并补一条“编码后再解码能还原”的单元测试。

## 写入：原子不等于幂等

一局结束后，赢家加星，输家扣星：

```ts
await redis.zincrby('rank:season:2026S1', delta, `user:${playerId}`);
```

`ZINCRBY` 本身是原子的，多实例并发也不会算错。但它不幂等：消息队列重投、客户端重试、补偿脚本重跑，都会把同一局加两次。排行榜最常见的线上事故就是前几名突然多了一个不该在的名字。

解决办法是以对局 id 做幂等键，先占位再计分：

```ts
const appliedKey = `rank:applied:${matchId}`;
const first = await redis.set(appliedKey, '1', 'EX', 7 * 24 * 3600, 'NX');

if (first !== 'OK') {
  return;
}

await redis.zincrby(seasonKey, delta, `user:${playerId}`);
```

`SET NX EX` 是原子的“抢锁”，比“先 GET 再 SET”可靠。标记的过期时间要覆盖消息队列的最长重投窗口，太短会在重投时失效，太长会白占内存。

如果结算还要落库，就把标记和业务写入放进同一个数据库事务，或者写进同一个 outbox（第 12 章会讲）。只写 Redis 不写库，进程崩溃后这局分数就丢了；只写库不写 Redis，榜单会落后。

刷分是另一个问题。结算接口必须由对战服务内部调用，做服务间鉴权，不能暴露给客户端。每次分数变化都要留下 `matchId`、双方 id 和结算前后的分数，事后才能对账。完全防住并不现实，目标是把问题查清楚。

## 读取：名次、同分和榜页

查“我的名次”用 `ZREVRANK`。它返回从 0 开始的排名，分数高的在前，展示时加 1：

```ts
const rank = await redis.zrevrank(key, `user:${userId}`);
const myRank = rank === null ? null : rank + 1;
```

返回 `null` 表示这个人还没进榜。不要把它当成第 0 名，前端应该显示“未上榜”。

榜页用 `ZREVRANGE key start stop WITHSCORES`，`start` 和 `stop` 都是闭区间，从 0 开始：

```ts
// 第一页，前 50 名
const rows = await redis.zrevrange(key, 0, 49, 'WITHSCORES');
// 返回 [member, score, member, score, ...]，两两配对
```

同分排序是产品最容易提意见的地方。`ZSET` 在 score 相同时按 member 的字典序排，`user:100` 会排在 `user:9` 前面，因为字符串比较时 `"1"` 小于 `"9"`。产品通常要求“同分先到先得”，所以要把达成时间编码进去。

一种做法是把时间戳放进 member：

```ts
const member = `user:${id}:${reachedAt}`;
```

另一种做法是把时间放进 score 的低位：

```ts
const score = encodeScore(tier, stars) * 10_000_000_000
  + (2_000_000_000 - reachedAtSec);
```

第二项用 `2_000_000_000 - reachedAtSec`，把“越早越大”翻转成“越早越靠前”，因为榜单是降序。这样做的代价是可读性变差，`decodeScore` 必须先去掉低位，否则会把时间戳当成星数。

名次还分两种口径。竞赛排名是 1、2、2、4，同分并列占位；密集排名是 1、2、2、3，同分不占位。

竞赛排名可以用 `ZCOUNT` 直接算，不用拉全榜：

```ts
const score = await redis.zscore(key, member);
const higher = await redis.zcount(key, `(${score}`, '+inf');
const rank = Number(higher) + 1;
```

`(` 表示开区间。写成 `ZCOUNT key score +inf` 会把同分的人也算进去，名次整体加 1。密集排名要统计“比我高的不同分数有几个”，可以拉出分数序列去重，或者维护一个只存不同分数的辅助 `ZSET`。

## 多赛季、好友榜与重置

一个 `rank:season:2026S1` 能装多少？十万玩家、整数分数，一个 `ZSET` 大约几 MB，读写都在毫秒级，完全够用。不要因为“排行榜”三个字就提前分片。

需要拆 key 的场景只有三类。

第一类是多赛季并存。key 按赛季分，新赛季写新 key，旧 key 归档。

第二类是多种榜单。全国榜一个 key，省榜按省拆成 `rank:province:110000`。好友榜通常不预先存，查询时临时算。

好友关系一般存在一个 `SET` 里，而 `ZINTERSTORE` 只接受 `ZSET`。所以先把好友 id 写成临时 `ZSET`，再和总榜求交集：

```ts
const friendIds = await redis.smembers(`friends:${userId}`);
const tmpKey = `rank:tmp:friends:${userId}`;

if (friendIds.length === 0) {
  return [];
}

await redis.zadd(
  tmpKey,
  ...friendIds.flatMap((id) => [0, `user:${id}`]),
);
await redis.zinterstore(tmpKey, 2, seasonKey, tmpKey, 'AGGREGATE', 'MAX');
const rows = await redis.zrevrange(tmpKey, 0, 9, 'WITHSCORES');
await redis.expire(tmpKey, 60);
```

`AGGREGATE MAX` 不能省。默认的 `SUM` 会把临时集合里的 0 和总榜分数相加，结果碰巧还是原分数；但只要临时集合的 score 不是 0，或者两个榜的分数需要合并，默认行为就会改掉排名。写完拿三个人的数据手算一遍，确认交集后的 score 等于总榜 score。

第三类是大 key 的维护窗口。赛季结束要清空旧榜，`DEL` 一个几百万成员的 key 会阻塞 Redis 主线程。用 `UNLINK` 在后台释放，或者给旧 key 设一个长 TTL，让它自然过期。

前 100 名是最高频的读，也最稳定。可以用 5 秒 TTL 缓存序列化后的榜页：

```ts
async function top100(season: string): Promise<RankRow[]> {
  const cacheKey = `rank:cache:top100:${season}`;
  const cached = await redis.get(cacheKey);
  if (cached) {
    return JSON.parse(cached) as RankRow[];
  }

  const rows = await redis.zrevrange(`rank:season:${season}`, 0, 99, 'WITHSCORES');
  const list = pairWithPlayer(rows);
  await redis.set(cacheKey, JSON.stringify(list), 'EX', 5);
  return list;
}
```

个人名次不要缓存。`ZREVRANK` 本身就是 O(log N)，缓存只会制造“刚升段位却看不到”的错位。

赛季重置有三条硬约束：不能停服、不能误删、旧数据可查。

最简单的做法是换 key。新赛季写 `rank:season:2026S2`，旧 key 设 30 天 TTL，留作发奖和申诉。

如果规则是段位继承，比如上赛季王者降到星耀，就不要直接用 `ZUNIONSTORE` 复制。读出旧分数，按规则算新段位，再批量 `ZADD`。十万条数据在低峰期跑几百毫秒，比写一段难维护的 Lua 更清楚。

重置脚本要可重入。跑第二遍不能重复降档，用一个 `SET NX` 标记；要可观测，记录处理条数和失败 id；要可回滚，旧 key 在确认发奖完成前不能删。

## 降级、观测与收尾

排行榜是锦上添花的功能，不该拖垮主流程。Redis 挂掉时，读榜可以返回上一次缓存，或者返回空列表加“排行榜维护中”。不要回源数据库跑 `ORDER BY ... LIMIT 100`，那正是最初想避免的全表排序，而且 Redis 挂的时候数据库通常也不轻松。

写分不能丢。结算时把“待计分”写进数据库的 `rank_pending` 表，或者本地 outbox，由补偿任务重放。重放必须带 `matchId` 幂等标记；如果幂等标记也在 Redis 里，Redis 挂掉时要临时把标记落到数据库唯一索引上。

个人名次查不到时返回 `null`，前端灰色显示“暂时无法获取”，不要显示“第 0 名”。

这套降级能成立的前提是计分和展示解耦。展示可以随便降级，计分必须可靠。很多人把两者写在同一个接口里，Redis 一抖动就变成“用户打完这局没加分”，投诉量比榜单挂了严重得多。

上线后盯四个指标：`ZCARD` 的榜上人数和数据库玩家数对账；前 100 读的 P99 是否在 5 ms 内；`ZREVRANK` 的名次查询是否稳定在微秒级；`SET NX` 的幂等命中率是否突然升高。再加一条漂移巡检，每小时随机抽 20 个玩家，用数据库分数反算名次，和 Redis 对比。

最后用 `redis-cli` 跑一遍，确认名次、同分和幂等标记都符合预期：

```bash
# 造三个人：黄金 3 星是 3030
redis-cli ZADD rank:season:2026S1 3030 user:1 3100 user:2 3030 user:3

# 前 3 名：user:2 3100，然后 user:3、user:1
redis-cli ZREVRANGE rank:season:2026S1 0 2 WITHSCORES

# user:1 的 0 基名次是 2，展示为第 3 名
redis-cli ZREVRANK rank:season:2026S1 user:1

# 比 3030 高的人数 + 1，结果是 2，和 user:3 并列
redis-cli ZCOUNT rank:season:2026S1 '(3030' '+inf'

# 第一次返回 OK，第二次返回 nil
redis-cli SET rank:applied:match-001 1 EX 604800 NX
redis-cli SET rank:applied:match-001 1 EX 604800 NX
```

接口侧再验三件事：`GET /api/rank/top` 返回长度不超过 100，分数单调不增；`GET /api/rank/me` 的 `rank` 等于 `ZREVRANK + 1`；重复提交同一个 `matchId` 后 `ZSCORE` 不变。

常见故障可以对照下表排查：

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 名次整体差 1 | `ZREVRANK` 从 0 开始 | 展示时加 1 |
| 同分的人总排在后面 | 同分按 member 字典序 | 在 member 或 score 里编码达成时间 |
| 同一局加了两次分 | 上游重投或客户端重试 | `SET NX` 幂等键加 outbox |
| 分数出现 3029.9999 | 用浮点存星数或细节分 | 全部改成整数编码 |
| 赛季重置时接口卡住 | `DEL` 大 key 阻塞主线程 | 用 `UNLINK` 或 TTL 自然过期 |
| 好友榜分数变了 | `ZINTERSTORE` 默认求和 | 显式写 `AGGREGATE MAX` |
| 我的排名查不到 | 玩家还没写进榜 | 返回 `null`，前端显示“未上榜” |
| 榜单人数比玩家少 | 注册后没有初始化分数 | 注册时 `ZADD 0`，或用巡检补齐 |

08.17 和 08.18 是 Redis 的两个应用收尾：GEO 解决“附近”，ZSET 解决“排名”。它们和前面的缓存、锁、消息队列一起，构成 Redis 在业务里的常见用法。下一章进入认证与安全。

<!-- chapter-nav:start -->
---

← [08.17 Redis + 高德地图，实现附近的充电宝](17-Redis+高德地图，实现附近的充电宝.md) · [返回教程目录](../../README.md) · [09.01 两种登录状态保存方式：JWT、Session](../09-认证与安全/01-两种登录状态保存方式：JWT、Session.md) →
<!-- chapter-nav:end -->
