# 08.01 Redis 入门

Redis 是一个把数据放在内存里的键值数据库：给它一个 key，它返回对应的 value。它常用来做缓存、计数、会话和排行榜，主业务数据仍然放在 PostgreSQL。

这一节先用 `redis-cli` 跑通一次读写，再看五种数据结构、TTL，最后判断什么场景不该用 Redis。本机没有运行 Redis 容器，命令输出按官方行为给出。

## 先跑通一次读写

示例工程的 `docker-compose.yml` 里已经有 Redis 8：

```yaml
# docker-compose.yml（节选）
services:
  redis:
    image: redis:8
    ports:
      - '6379:6379'
```

启动容器，先用 `PING` 确认服务能接收命令：

```bash
docker compose up -d redis
docker compose exec redis redis-cli ping
# PONG
```

`PONG` 是 Redis 对 `PING` 的固定回复。看到它，说明容器里的 Redis 进程已经能接收命令。

接着写一个 key，再读回来，最后删掉：

```bash
docker compose exec redis redis-cli set room:42:status available
# OK
docker compose exec redis redis-cli get room:42:status
# "available"
docker compose exec redis redis-cli del room:42:status
# (integer) 1
```

`SET` 写入一个字符串，同名 key 会覆盖旧值；`GET` 按 key 取值，key 不存在时返回 `(nil)`；`DEL` 删除 key，返回删掉的个数。

![图 08.01-1 Redis 官方文档里的 key/value 结构示意，示例值是 ZSet](../../assets/0801-1-redis-key-value.svg)

> **图 08.01-1** Redis 官方文档里的 key/value 结构示意，示例值是 ZSet。
> 来源：[Redis data structures](https://redis.io/technology/data-structures/)

Redis 不替代 PostgreSQL。它不负责长期保管业务数据，也不提供外键和复杂事务；内存满了要淘汰，进程挂了可能丢最近几秒的写入。适合放进去的是那些“丢了能重建、慢一点也能回源”的数据。

## 五种结构，按数据形状选

Redis 的 key 都是字符串，value 有类型。类型选错，后面要么多写转换代码，要么多占几倍内存。先按数据形状选：

| 结构 | 适合存什么 | 最小命令 | 主要限制 |
| --- | --- | --- | --- |
| String | 单个值、JSON、计数器 | `SET` `GET` `INCR` | 单个 value 别太大 |
| Hash | 对象的多个字段 | `HSET` `HGET` | `HGETALL` 的耗时随字段数增长 |
| List | 先进先出队列 | `LPUSH` `RPOP` | 没有确认，消费失败会丢 |
| Set | 去重、交集 | `SADD` `SMEMBERS` | 大集合的 `SMEMBERS` 会阻塞 |
| ZSet | 排行榜、按分数取范围 | `ZADD` `ZRANGE` | 分值相同时按成员字典序排 |

看几个最小命令：

```bash
# String：计数
docker compose exec redis redis-cli incr stats:bookings:2026-11-06
# (integer) 1

# Hash：只改一个字段
docker compose exec redis redis-cli hset session:u_1 userId u_1 role MEMBER
# (integer) 2
docker compose exec redis redis-cli hget session:u_1 role
# "MEMBER"

# List：从左边进，从右边出
docker compose exec redis redis-cli lpush queue:notifications '{"bookingId":"b_1"}'
# (integer) 1
docker compose exec redis redis-cli rpop queue:notifications
# "{\"bookingId\":\"b_1\"}"

# Set：重复加入只算一次
docker compose exec redis redis-cli sadd room:42:tags projector projector
# (integer) 1

# ZSet：按分数从高到低取前十
docker compose exec redis redis-cli zadd ranking:2026-11 120 room:42 90 room:7
# (integer) 2
docker compose exec redis redis-cli zrange ranking:2026-11 0 9 rev withscores
# 1) "room:42"
# 2) "120"
# 3) "room:7"
# 4) "90"
```

`INCR` 返回加完后的值。两个请求同时执行，结果会是 1 和 2，不会都拿到 1。`SADD` 只统计新成员，已经存在的成员不计入返回值，所以上面第二个 `projector` 没有增加计数。`ZRANGE ... REV WITHSCORES` 先按分数倒序，再把成员和分数成对返回。

Redis 执行命令是单线程的。网络读写可以用多线程，命令仍然一条条排队。一条命令执行得久，后面的命令都要等。Redis 6 以后的网络 IO 可以多线程，但命令执行本身仍然是串行的。

单条 O(N) 命令会让所有客户端一起等。`KEYS *`、几万字段的 `HGETALL`、大集合的 `SMEMBERS` 都属于这类。要遍历 key 用 `SCAN`，它分批返回游标，不会一次占住整个实例。

## TTL 是缓存的底线

缓存和数据库总会有一段时间对不上。TTL（time to live，存活时间）给每个 key 设一个上限：到点之后，这个 key 不再被当成有效数据。

最常用的写法是 `SET` 时直接带 `EX`：

```bash
docker compose exec redis redis-cli set room:42:detail '{"name":"星河会议室"}' EX 60
# OK
docker compose exec redis redis-cli ttl room:42:detail
# (integer) 57
```

`EX 60` 表示 60 秒后过期。`TTL` 返回剩余秒数，上面是 57，因为命令之间已经过了 3 秒。

`TTL` 还会返回两个负数，含义不同：

```bash
docker compose exec redis redis-cli ttl room:does-not-exist
# (integer) -2

docker compose exec redis redis-cli set room:42:detail '{"name":"星河会议室"}'
# OK
docker compose exec redis redis-cli ttl room:42:detail
# (integer) -1
```

`-2` 表示 key 不存在；`-1` 表示 key 存在，但没有过期时间。第二条 `SET` 没带 `EX`，原来那 60 秒的 TTL 被清掉了，key 变成永不过期。用普通 `SET` 覆盖缓存时，TTL 不会自动保留，这是内存慢慢涨起来的常见原因。

过期不是定时器到点就删。Redis 采用惰性删除加定期抽样：访问到已过期的 key 时顺手删，后台再随机抽一部分带 TTL 的 key 清理。TTL 到了，内存不一定立刻释放，`INFO memory` 里看到已过期的 key 还占着空间是正常的。

同一批 key 不要设成同一秒过期。到点之后清理任务要处理一大片，CPU 会抖一下；给 TTL 加一点随机抖动，比如 30 到 45 秒，能把回源请求摊开。08.05 会讲缓存雪崩，这里先记住这个动作。

## 什么时候别用 Redis

缓存是额外一层，也多一种失败方式。动手前先问三个问题：

- 读是不是明显多于写？读多写少，命中率才起得来。
- 能不能接受短暂不一致？会议室列表晚 30 秒更新通常没事，余额和库存不能只靠 TTL 兜底。
- 回源是不是真的很贵？按主键查、有索引、几毫秒就回来的查询，加一层缓存省下的时间还不够一次网络往返。

三个都答“是”，再缓存。

写路径先改 PostgreSQL，再删缓存。不要先删缓存再写库，也不要用 `SET` 写新值代替删除。两个并发写的 `SET` 顺序可能和数据库提交顺序相反，缓存就留下旧值；删掉之后，下一次读自然回源。TTL 是最后一道保险，别设成永不过期。

Redis 挂了，接口必须能回源。做不到这一点，缓存只是把数据库的读压力换成了 Redis 的单点故障。多副本部署时也别用进程内缓存代替 Redis：每个 Pod 各存一份，失效时删不干净，用户刷新两次会看到不同结果。

命令行到这里够用了。下一节把这些命令搬进 Nest：连接怎么建、断线怎么降级、缓存 key 和 TTL 放哪。

官方文档：[Redis 文档](https://redis.io/docs/latest/)（总入口）、[Redis 数据类型](https://redis.io/docs/latest/develop/data-types/)（五种结构的完整说明）、[Redis 命令参考](https://redis.io/docs/latest/commands/)（参数和复杂度）。

<!-- chapter-nav:start -->
---

← [07.09 Prisma 8 与 Drizzle 的选型](../07-Prisma8与Drizzle/09-Prisma8与Drizzle的选型.md) · [返回教程目录](../../README.md) · [08.02 在 Nest 里操作 Redis](02-在Nest里操作Redis.md) →
<!-- chapter-nav:end -->
