# 08.16 面试题：说说 Redis 的应用场景

这题只背“缓存、排行榜、分布式锁”很容易被追问。

更好的答法是先给判断标准：数据要快、能接受内存成本、可以设置过期或淘汰策略。然后再说具体场景。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c6666f2c01194f00ad7f45d33a7dfd47~tplv-k3u1fbpfcp-watermark.image?)

## 先答缓存

最常见的是缓存数据库查询结果：

```ts
async getRoom(id: string): Promise<Room> {
  const key = `room:${id}`;
  const cached = await this.redis.get(key);

  if (cached) {
    return JSON.parse(cached) as Room;
  }

  const room = await this.repo.findByIdOrThrow(id);
  await this.redis.set(key, JSON.stringify(room), 'EX', 300);
  return room;
}
```

这段代码是 cache-aside：先查缓存，未命中再查数据库，最后写回缓存。

缓存要回答失效、穿透、击穿和雪崩。只写 `get` 和 `set`，面试官一般会继续追问。

## 再答会话和计数

登录态可以放 Redis：

```text
SET session:<session-id> <user-id> EX 1800
```

验证码、限流计数、购物车、阅读量也常用 Redis。它们共同点是数据小、读写频繁、可以设置过期时间。

计数器用 `INCR`：

```redis
INCR article:42:views
EXPIRE article:42:views 86400
```

这两条命令先把阅读量加一，再设置一天过期。真实项目通常用定时任务把计数批量写回数据库。

## 然后答数据结构和业务

排行榜用 Sorted Set：

```redis
ZADD rank:season 120 user_1
ZREVRANGE rank:season 0 9 WITHSCORES
```

关注关系用 Set，附近的人用 GEO，消息队列用 Stream，UV 用 HyperLogLog，去重用 Bloom filter。

答题时不要只报名字。每个结构后面补一句“为什么用它”：

- Sorted Set 能按分数排序。
- Set 能去重和判断成员。
- GEO 能按距离查询。
- Stream 有消费者组和 ack。
- HyperLogLog 用很小内存估算基数。
- Bloom filter 能快速判断“一定不存在”。

## 最后答边界

Redis 不是数据库替代品：

- 内存比硬盘贵，不能什么都往里放。
- 持久化有丢失窗口，不能当唯一账本。
- 单线程执行命令，慢命令会阻塞其他请求。
- 分布式锁有锁过期和时钟问题，不能替代数据库约束。
- 缓存和数据库双写会不一致，要设计失效和补偿。

前端能感知的是响应速度和状态一致性。后端不能为了追求缓存命中，把未提交的数据提前展示给用户。

## 失败路径

面试里常见的错误答案是“Redis 什么都能做”。

更稳的回答是：先判断数据能不能丢、要不要持久化、是否必须强一致。不能，就放数据库；能，再考虑 Redis。

如果线上 Redis 挂了，缓存层要能降级到数据库，同时用限流保护数据库。没有降级方案的缓存，只是把故障推迟。

## 参考链接

- [Redis 数据类型](https://redis.io/docs/latest/develop/data-types/)：String、List、Set、ZSet、Hash、Stream 等。
- [Redis 缓存模式](https://redis.io/docs/latest/develop/use/patterns/caching/)：缓存读写和失效。
- [Redis 持久化](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/)：RDB 和 AOF 的边界。

<!-- chapter-nav:start -->
---

← [08.15 基于 Redis 实现 UV 计数](./082-RedisUV计数.md) · [返回教程目录](./README.md) · [08.17 Redis + 高德地图，实现附近的充电宝](./084-Redis+高德地图，实现附近的充电宝.md) →
<!-- chapter-nav:end -->
