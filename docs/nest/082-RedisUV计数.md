# 08.15 基于 Redis 实现 UV 计数

PV 是页面被打开的次数，UV 是独立访客数。

同一个用户刷新 10 次，PV 加 10，UV 只加 1。

如果每次访问都用 `SADD uv:2026-12-07 user_1` 存用户 id，用户多起来会占很多内存。Redis 的 HyperLogLog 可以用很小的内存估算 UV。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fa3391bda1ff4967abecbd2a0da7e8c5~tplv-k3u1fbpfcp-watermark.image?)

## 写入和统计

```redis
PFADD uv:room:2026-12-07 user_1
PFADD uv:room:2026-12-07 user_2
PFADD uv:room:2026-12-07 user_1
PFCOUNT uv:room:2026-12-07
```

【预期输出】

```text
(integer) 1
(integer) 1
(integer) 0
(integer) 2
```

`PFADD` 返回 1 表示基数发生了变化，返回 0 表示这个值大概率已经统计过。

`PFCOUNT` 返回的是估算值，不是精确值。标准误差大约 0.81%。

## 按房间和日期分 key

key 里带上房间和日期，方便按天统计：

```ts
// 片段：src/stats/uv.service.ts
async recordVisit(roomId: string, userId: string): Promise<void> {
  const day = new Date().toISOString().slice(0, 10);
  await this.redis.pfadd(`uv:room:${roomId}:${day}`, userId);
}

async getDailyUv(roomId: string, day: string): Promise<number> {
  return this.redis.pfcount(`uv:room:${roomId}:${day}`);
}
```

日期用服务端时区统一生成。前端传日期时，要明确是哪个时区，否则跨零点会算错。

## 合并多天数据

HyperLogLog 支持合并：

```redis
PFMERGE uv:room:2026-12 uv:room:2026-12-07 uv:room:2026-12-08
PFCOUNT uv:room:2026-12
```

【预期输出】返回 12 月 7 日和 8 日的合并估算 UV。

合并后仍然有误差。不要拿 UV 做财务结算，财务数据要用精确记录。

## 什么时候不能用 HyperLogLog

这些场景不适合：

- 需要知道具体是谁访问过。
- 需要精确去重。
- 需要按用户做后续运营。

需要精确用户列表时，用数据库表或 Redis Set。HyperLogLog 只适合“大概多少人”。

## 失败路径

如果把日期写进 key 时用了前端传来的字符串，攻击者可以造出大量 key，导致内存上涨。

恢复方式：

1. 服务端自己生成日期 key。
2. 限制接口频率。
3. 给 UV key 设置过期时间，比如保留 90 天。
4. 对异常 key 做清理。

前端上报访问时，同一页面的一次会话只上报一次。刷新页面是否算新 UV，要和产品口径一致。

## 参考链接

- [Redis HyperLogLog](https://redis.io/docs/latest/develop/data-types/probabilistic/hyperloglogs/)：UV 估算和误差。
- [PFADD](https://redis.io/docs/latest/commands/pfadd/)：写入元素。
- [PFCOUNT](https://redis.io/docs/latest/commands/pfcount/)：读取估算值。

<!-- chapter-nav:start -->
---

← [08.14 基于 Redis 实现关注关系](./081-Redis关注关系.md) · [返回教程目录](./README.md) · [08.16 面试题：说说 Redis 的应用场景](./083-Redis面试题.md) →
<!-- chapter-nav:end -->
