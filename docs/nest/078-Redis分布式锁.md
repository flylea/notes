# 08.11 基于 Redis 实现分布式锁

服务部署到两个实例后，`synchronized` 和进程内锁都不够用了。

两个实例同时处理同一个预订，进程内的锁谁也管不到谁。这时需要一把所有实例都能看到的锁。

Redis 的 `SET key value NX PX` 可以做到：

```text
SET lock:booking:001 <random-token> NX PX 30000
```

`NX` 表示 key 不存在才设置，`PX 30000` 表示 30 秒后自动释放。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7ccf2ff4102a46de9c8c85206bba2d4d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1082&h=536&s=138164&e=png&b=f9f9f9)

## 加锁和释放锁

```ts
// src/booking/booking-lock.service.ts
import { randomUUID } from 'node:crypto';

async withLock<T>(bookingId: string, task: () => Promise<T>): Promise<T> {
  const key = `lock:booking:${bookingId}`;
  const token = randomUUID();
  const acquired = await this.redis.set(key, token, 'PX', 30_000, 'NX');

  if (acquired !== 'OK') {
    throw new ConflictException('这个预订正在处理，请稍后再试');
  }

  try {
    return await task();
  } finally {
    await this.redis.eval(
      `if redis.call('get', KEYS[1]) == ARGV[1]
       then return redis.call('del', KEYS[1])
       else return 0 end`,
      1,
      key,
      token,
    );
  }
}
```

这段代码先抢占锁，再执行任务，最后在 `finally` 里释放锁。

锁的值必须是随机 token，不能写死成 `1`。

释放时用 Lua 先比较 token，再删除。这样不会误删别的请求后来加上的锁。

`try/finally` 保证任务抛错后也会释放锁。没有 finally，一次异常就可能让锁留 30 秒。

## 锁过期了怎么办

锁的 TTL 是保护机制，不是业务超时。

如果任务执行超过 30 秒，锁会自动释放。另一个请求拿到锁后，两个请求可能同时修改同一条数据。

解决办法不是无限加大 TTL。可以这样做：

- 让任务在 TTL 内完成。
- 对长任务做续期，但续期逻辑要能处理进程暂停。
- 在数据库层再加唯一约束或版本号。
- 给锁加 fencing token，让下游拒绝旧锁的写入。

锁只能降低并发冲突，不能替代数据库约束。

## 前端怎么处理

前端点击“提交”后，立刻把按钮置灰。这个动作只能减少重复点击，不能保证服务端只处理一次。

服务端拿不到锁时返回 409：

```json
{
  "statusCode": 409,
  "message": "这个预订正在处理，请稍后再试"
}
```

这段响应告诉前端：请求没有失败，只是暂时不能处理。

前端收到 409 不要自动无限重试。提示用户稍后再试，或者查询当前处理状态。

## 失败路径

常见错误是把锁的 TTL 设得太短，任务还没做完就释放了。

另一种错误是释放锁时直接 `DEL`，没有校验 token：

```ts
await this.redis.del(key);
```

这段代码可能删掉别人刚加的锁。恢复方式是改成 Lua 比较并删除，并把已有锁的 token 机制补齐。

Redis 单实例故障时，锁服务会不可用。对强一致要求高的场景，要用带共识的锁服务，或者把数据库事务作为最终裁决。

## 参考链接

- [Redis SET](https://redis.io/docs/latest/commands/set/)：`NX` 和 `PX` 参数。
- [Redis 分布式锁](https://redis.io/docs/latest/develop/use/patterns/distributed-locks/)：锁的实现和边界。
- [Redis Lua](https://redis.io/docs/latest/develop/programmability/eval-intro/)：原子释放锁。
- [Nest 官方文档：分布式锁](https://docs.nestjs.com/reliability/locks)：Nest 12 提供的锁抽象。

<!-- chapter-nav:start -->
---

← [08.10 基于 Redis 实现消息队列](./077-Redis消息队列.md) · [返回教程目录](./README.md) · [08.12 Redis 的 Stream 数据结构](./079-RedisStream.md) →
<!-- chapter-nav:end -->
