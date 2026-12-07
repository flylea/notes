# 08.04 Redis 过期、淘汰与内存上限

先看当前 Redis 用了多少内存：

```bash
docker exec -it redis redis-cli INFO memory
```

【预期输出】

```text
used_memory_human:1.02M
maxmemory_human:0B
maxmemory_policy:noeviction
```

`maxmemory_human:0B` 表示没有设置上限。Redis 会一直占用内存，直到机器或容器把它杀掉。

缓存不能只负责写，还要负责退出。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fc9adf9ac5ec440db7f975e70f39df65~tplv-k3u1fbpfcp-watermark.image?)

## TTL 是业务过期时间

给 key 设置过期时间：

```redis
SET session:u_1 "token" EX 1800
TTL session:u_1
```

【预期输出】

```text
OK
(integer) 1800
```

`EX 1800` 表示 30 分钟后过期。`TTL` 返回剩余秒数，`-1` 表示没有过期时间，`-2` 表示 key 不存在。

过期时间要跟业务语义一致：

- 登录态可以短一些，比如 30 分钟。
- 验证码通常 5 分钟。
- 列表缓存可以几分钟到几十分钟。
- 统计快照可以按业务周期设置。

不要给所有 key 都设同一个过期时间。大量 key 同时过期，会把请求一起打到数据库。

## 淘汰策略是内存保护

设置内存上限和淘汰策略：

```bash
docker exec -it redis redis-cli CONFIG SET maxmemory 256mb
docker exec -it redis redis-cli CONFIG SET maxmemory-policy allkeys-lru
```

【预期输出】

```text
OK
OK
```

`maxmemory` 是 Redis 可以使用的最大内存。达到上限后，Redis 按 `maxmemory-policy` 决定怎么处理新写入。

常用策略：

| 策略 | 行为 | 适合的场景 |
| --- | --- | --- |
| `noeviction` | 不淘汰，写满后报错 | 数据不能丢，但要有外部清理 |
| `allkeys-lru` | 所有 key 里淘汰最久没用的 | 纯缓存 |
| `volatile-lru` | 只淘汰设置了过期时间的 key | 缓存和持久数据混用 |
| `allkeys-random` | 随机淘汰 | 访问分布很均匀的缓存 |

业务缓存通常用 `allkeys-lru`。如果 Redis 里既有缓存又有队列，不要随便开 `allkeys-*`，否则可能把队列数据淘汰掉。

## 过期和淘汰不是一回事

过期是“这个 key 到时间了”。

淘汰是“内存不够了，Redis 主动腾位置”。

过期 key 的清理有惰性删除和定期删除两种方式。一个 key 到了过期时间，不代表内存立刻释放。

所以看内存时，不能只看 key 数量。还要看 `used_memory`、`mem_fragmentation_ratio` 和淘汰次数。

## 写满内存后的恢复

如果用的是 `noeviction`，写满后会看到：

```text
OOM command not allowed when used memory > 'maxmemory'.
```

恢复顺序：

1. 先确认 Redis 里存的是缓存还是业务数据。
2. 缓存可以临时切换到 `allkeys-lru`，或者清理明确的旧 key。
3. 业务数据不能直接删，先把写入降级，再扩容或迁移。
4. 检查有没有忘记设置 TTL 的 key。

不要在生产环境直接执行 `FLUSHALL`。它会清空整个实例，队列、锁和登录态都会一起消失。

前端能感知到的现象是接口突然变慢或返回 500。后端要先把缓存降级为“直接查数据库”，再处理 Redis 内存问题。

## 参考链接

- [Redis expire](https://redis.io/docs/latest/commands/expire/)：设置 key 的过期时间。
- [Redis eviction](https://redis.io/docs/latest/develop/reference/eviction/)：内存上限和淘汰策略。
- [Redis INFO](https://redis.io/docs/latest/commands/info/)：查看内存和运行状态。

<!-- chapter-nav:start -->
---

← [08.03 ioredis 与 cache-manager 的选择](./070-ioredis与cache-manager的选择.md) · [返回教程目录](./README.md) · [08.05 缓存穿透、击穿与雪崩](./072-缓存穿透击穿雪崩.md) →
<!-- chapter-nav:end -->
