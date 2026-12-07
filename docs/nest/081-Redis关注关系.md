# 08.14 基于 Redis 实现关注关系

用户 A 关注用户 B，页面要回答三个问题：

- A 关注了谁？
- 谁关注了 A？
- A 和 B 是不是互相关注？

这些关系用 Redis 集合（Set）很直接。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/83cfee2985794c9aa70681c0a8befe65~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=402&h=226&s=16200&e=png&b=ffffff)

掘金和知乎会在关注按钮旁标出“互相关注”：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6267eb7098864bc9ad1bd38947d6396b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5f37bcdaf9ee4ad0805b2386d4841768~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)

## 两份集合

```redis
SADD following:u_1 u_2
SADD followers:u_2 u_1
SMEMBERS following:u_1
SISMEMBER followers:u_2 u_1
```

【预期输出】

```text
(integer) 1
(integer) 1
1) "u_2"
(integer) 1
```

`following:u_1` 存 A 关注的人，`followers:u_2` 存关注 B 的人。

两份数据要同时写。只写一份，关注列表和粉丝列表就会对不上。

在 RedisInsight 里，它们就是两个独立的集合：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/aebac60669f74b2f9c8ab9c102a5756f~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)

## 互相关注就是交集

把“我关注的人”和“关注我的人”放在一起，交集就是互相关注的用户。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/63be34aa78174e28ac576083e41f44f1~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)

Redis 的 `SINTER` 直接算交集，`SINTERSTORE` 把结果存进新集合。

用户量大时，`SINTERSTORE` 可能阻塞 Redis，优先在业务层分页算，或者放到离线任务里。

## Nest 里的关注接口

```ts
// 片段：src/users/follow.service.ts
async follow(followerId: string, targetId: string): Promise<void> {
  if (followerId === targetId) {
    throw new BadRequestException('不能关注自己');
  }

  const pipeline = this.redis.pipeline();
  pipeline.sadd(`following:${followerId}`, targetId);
  pipeline.sadd(`followers:${targetId}`, followerId);
  await pipeline.exec();
}

async unfollow(followerId: string, targetId: string): Promise<void> {
  const pipeline = this.redis.pipeline();
  pipeline.srem(`following:${followerId}`, targetId);
  pipeline.srem(`followers:${targetId}`, followerId);
  await pipeline.exec();
}
```

`pipeline` 把两条写入放在一次网络往返里。它不能保证 Redis 事务的强一致，但比两次单独请求更稳。

如果要求两份集合绝对同时成功，可以用 Lua 脚本。脚本里先检查目标用户是否存在，再执行两次 `SADD`。

## 查关注列表和粉丝列表

```ts
async getFollowing(userId: string): Promise<string[]> {
  return this.redis.smembers(`following:${userId}`);
}

async getFollowers(userId: string): Promise<string[]> {
  return this.redis.smembers(`followers:${userId}`);
}

async isMutual(a: string, b: string): Promise<boolean> {
  const [ab, ba] = await Promise.all([
    this.redis.sismember(`following:${a}`, b),
    this.redis.sismember(`following:${b}`, a),
  ]);

  return ab === 1 && ba === 1;
}
```

这段代码直接读两个集合，返回值就是用户 id 列表。

`isMutual` 只查两份 `following` 集合，不用再查粉丝集合。

## 大 V 的关注列表

普通用户用集合就够了。粉丝量很大的账号，`SMEMBERS` 一次返回几百万个 id 会阻塞 Redis。

这时要分页，用有序集合按关注时间排序：

```redis
ZADD following:big_user 1733550000 u_1001
ZREVRANGE following:big_user 0 19
```

这段命令按关注时间倒序取出前 20 个 id，适合做分页。

前端滚动加载下一页，不要一次拉全量关注列表。

## 失败路径

两份集合写失败时，关系会不一致。

恢复方式：

1. 以数据库的关注表为准，重新构建 Redis 集合。
2. 或者写一个补偿任务，定期对比两份集合。
3. 关注和取关都做幂等，重复调用不会产生额外影响。

前端可以做乐观更新：点击关注后立刻变色，失败再回滚。服务端仍要返回最终状态。

## 参考链接

- [Redis Sets](https://redis.io/docs/latest/develop/data-types/sets/)：集合的增删和判断。
- [Redis Pipeline](https://redis.io/docs/latest/develop/using-commands/pipelining/)：批量发送命令。
- [Redis Lua](https://redis.io/docs/latest/develop/programmability/eval-intro/)：原子维护两份关系。

<!-- chapter-nav:start -->
---

← [08.13 Redis 的布隆过滤器](./080-Redis布隆过滤器.md) · [返回教程目录](./README.md) · [08.15 基于 Redis 实现 UV 计数](./082-RedisUV计数.md) →
<!-- chapter-nav:end -->
