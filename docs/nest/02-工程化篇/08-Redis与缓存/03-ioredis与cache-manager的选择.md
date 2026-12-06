# 08.03 ioredis 与 cache-manager 的选择

Nest 官方文档里的缓存方案是 `CacheModule` + cache-manager。这个项目直接用了 ioredis。两套写法都能让接口变快，但它们停在不同层：一个管 HTTP 响应，一个管 Redis 的全部能力。

## 先看同一台 Redis 上的两种 key

假设给 `/api/bookings` 加了 `CacheInterceptor`。开一个终端盯命令：

```bash
docker compose exec redis redis-cli monitor
```

`MONITOR` 会把 Redis 收到的每条命令实时输出，排查缓存到底写了什么 key 时很直接。

另开一个终端，分别请求一个被拦截器缓存的接口和一个手写缓存的接口：

```bash
curl -s 'http://localhost:3000/api/bookings?page=1' \
  -H 'Authorization: Bearer <ADMIN_TOKEN>' > /dev/null
curl -s http://localhost:3000/api/stats/overview \
  -H 'Authorization: Bearer <ADMIN_TOKEN>' > /dev/null
```

请求打完后，回到 `MONITOR` 终端看输出。

`MONITOR` 里会出现两种 key。第一条的前缀由 Keyv 配置决定，这里用 `<Keyv 前缀>` 代替：

```text
"GET" "<Keyv 前缀>/api/bookings?page=1"
"GET" "stats:overview"
```

去掉前缀后，第一条是 `CacheInterceptor` 写的请求路径加 query；第二条是 `StatsService` 写的业务名。看到这两条，就能看出两套写法的分层不同。

cache-manager 是键值缓存抽象层，不是 Redis 客户端。它对外统一 `get`、`set`、`del`，底下可以接进程内存、Redis、SQLite。Nest 在它上面包了 `CacheModule` 和 `CacheInterceptor`。ioredis 是完整的 Redis 客户端，`get` 和 `set` 只是其中一小部分。

![图 08.03-1 cache-manager 和 ioredis 各自能碰到的层](../../assets/0803-1-two-routes.svg)

> **图 08.03-1** cache-manager 和 ioredis 各自能碰到的层。
> 自绘：左边是响应缓存链路，右边是完整客户端链路。

## cache-manager 适合响应缓存

最小的接法只配一个 TTL：

```ts
// src/app.module.ts（节选）
CacheModule.register({
  ttl: 5_000,
  isGlobal: true,
});
```

`ttl` 的单位是毫秒，`5_000` 就是 5 秒。默认后端是进程内存；要换成 Redis，装 `@keyv/redis`，用 `createKeyv()` 造一个 store 塞进 `stores` 数组。中间那层适配叫 Keyv，它把内存、Redis、SQLite 这些后端统一成同一套键值接口。

真正省事的是拦截器：

```ts
// src/modules/stats/stats.controller.ts（节选）
@Controller('stats')
@UseInterceptors(CacheInterceptor)
export class StatsController {
  @Get('overview')
  @CacheTTL(60_000)
  overview() {
    return this.statsService.overview();
  }
}
```

第一次请求照常执行 `overview()`，拦截器把响应写进缓存；之后同一个 path 和 query 再来，直接返回缓存。业务代码一行没改，但缓存粒度也只能到请求路径。

拦截器的边界比文档写的更严格：

| 写法 | 结果 |
| --- | --- |
| 方法不是 `GET` | 不缓存 |
| 路由显式写了 `@CacheKey()` | 绕过 GET 检查，POST 也能被缓存 |
| 路由注入 `@Res()` | 不生效，响应不走 Nest 的返回管线 |
| GraphQL resolver | 不适用，拦截器只处理 HTTP 上下文 |
| `@CacheTTL(0)` | 是否永不过期取决于 cache-manager 的版本和 store，本教程不依赖这个行为 |
| 未命中 | 返回值形态随版本变化，用 `isNil` 或显式 null 约定判断 |
| key | 只有 path 加 query，不带用户、租户、语言 |

最危险的组合是“全局拦截器 + 按用户返回的 GET”。有人把统计缓存换成 `CacheModule`，删了八十多行，只留一个 `@CacheTTL(60_000)`。代码确实短了，但 `/api/bookings` 也是 GET。用户 A 的预订列表被按路径缓存下来，用户 B 请求同一个路径就直接拿到 A 的数据。

表格里最后两条和 cache-manager 的版本绑定，不能当成稳定契约。要判断未命中，统一用 `isNil` 或自己约定 `null`，不要同时兼容 `undefined` 和 `null` 两种形态。

问题出在选错了层，不在 cache-manager 本身。要按用户分 key，得子类化 `CacheInterceptor`，覆写 `trackBy`。还要确认 `request.user` 在拦截器执行前已经填好；认证没跑，key 里就永远是 `anonymous`。

## ioredis 适合业务语义

ioredis 暴露的是 Redis 协议本身。除了 `get` 和 `set`，你还拿到：

- pipeline：一次往返发多条命令，批量读写不用按网络来回收费。
- Lua：把“读、判断、写”封成原子脚本，计数、限流、分布式锁都靠它。
- pub/sub：频道订阅，适合缓存失效通知；消息不落盘，丢了不补。
- Stream：带消费组和确认的消息队列，适合不能丢的异步任务。
- Sentinel / Cluster：主从切换和多分片，客户端直接支持。
- 连接控制：`retryStrategy`、`enableOfflineQueue`、`maxRetriesPerRequest` 都由你配。

代价是这些都要自己写：key 规范、序列化、降级、连接生命周期、错误监听。08.02 的 `RedisService` 就是这层薄封装。

截至 2026-12，ioredis 的 README 写明：新项目推荐 node-redis，ioredis 进入 best-effort 维护。这个建议针对“选一个 Redis 客户端”。这一节比较的是“缓存抽象”和“完整客户端”，不是 ioredis 和 node-redis 的胜负。

新项目如果只缺一个客户端，可以按 README 评估 node-redis；这个项目已经有 ioredis 封装，继续用的迁移成本更低。

## 怎么选

先看需求落在哪一层：

| 你的需求 | 更合适 |
| --- | --- |
| 只缓存几个 GET 响应，key 就是请求路径 | cache-manager |
| 要按用户、租户、房间、月份分 key | ioredis |
| 要用 pipeline、Lua、pub/sub、Stream | ioredis |
| 要控制重连、离线队列、命令重试 | ioredis |
| 原型阶段先验证缓存有没有用 | cache-manager |

从 cache-manager 迁到 ioredis，最容易踩的是 TTL 单位：

```ts
// cache-manager：毫秒
await cache.set('stats:overview', overview, 60_000);

// ioredis：秒
await redis.set('stats:overview', JSON.stringify(overview), 'EX', 60);
```

把 `60_000` 直接抄到 `EX` 后面，缓存会存十六个小时；把 `60` 传给 cache-manager，60 毫秒就过期，看起来像“缓存完全没生效”。

其余四处也要一起改：

- 未命中返回值：cache-manager v7 返回 `undefined`，v6 返回 `null`，`getJson` 返回 `null`。判断时不要把 `0`、空字符串、`false` 当成未命中。
- key 的语义：拦截器的 key 是请求路径，手写缓存的 key 是业务前缀。迁移要把“什么算同一个缓存条目”重新定义一遍。
- 序列化：内存 store 存对象引用，Keyv store 存 JSON，ioredis 存的是你 `JSON.stringify` 之后的字符串。`Date` 会变字符串，类实例会退化成普通对象。
- 错误处理：Keyv 的 Redis store 和 ioredis 都要挂 `error` 监听。没人听的时候，一次断线就可能把进程带崩。

判断标准只有一条：Redis 只做 HTTP 响应缓存，cache-manager 够用；Redis 参与业务语义，就用 ioredis。两者可以共存，但会有两组连接、两套 key、两条失效路径，出问题先得判断是哪一层。中小项目统一成一套更省心。

相关官方文档：[Nest 缓存](https://docs.nestjs.com/techniques/caching)（`CacheModule` 和 `CacheInterceptor` 的官方说明）、[cache-manager](https://github.com/jaredwray/cacheable/tree/main/packages/cache-manager)（这层抽象自己的 API 和接入方式）、[Keyv](https://keyv.org/docs/)（cache-manager 底下的存储层）、[ioredis](https://github.com/redis/ioredis)（完整客户端的入口和维护状态）、[Redis 文档](https://redis.io/docs/latest/)（命令和能力边界）。

<!-- chapter-nav:start -->
---

← [08.02 在 Nest 里操作 Redis](02-在Nest里操作Redis.md) · [返回教程目录](../../README.md)
<!-- chapter-nav:end -->
