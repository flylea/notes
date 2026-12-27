# 第 103 章 Redis 是什么、容器启动、数据类型与持久化

会议室列表、统计数字和验证码有一个共同点：读取频繁、变化不快、丢失后通常还能从 PostgreSQL 重新算出来。
把这些数据放进内存，读取只需要一次网络往返，这就是 Redis 最常见的用途。
但 Redis 也能保存不能丢的短时状态，例如验证码、限流计数和任务流，因此不能简单把它理解成“数据库的临时副本”。

![Redis 的 String、Hash、List、Set、Sorted Set 与 Stream 六种常用数据类型](../assets/50-redis-data-types.png)

*图 1：Redis 把数据保存在内存中的键值结构里；选择 String、Hash、List、Set、Sorted Set 还是 Stream，取决于读写模式。*

## 是什么：内存键值数据库

Redis 是一个以内存为主要存储介质、通过网络访问的键值数据库。
客户端发送命令，例如 `SET room:42:status available`；Redis 在主线程中执行命令并返回结果。
单条命令是原子的，多个客户端不会看到一条命令执行到一半的状态。

Redis 和 PostgreSQL 的边界要先说清：

| 关注点 | PostgreSQL | Redis |
| --- | --- | --- |
| 主要职责 | 保存业务事实和约束 | 缓存、短时状态、计数、队列 |
| 存储 | 磁盘持久化，内存缓存页 | 主要是内存，可落盘 |
| 查询 | SQL、JOIN、事务、复杂条件 | 按 key 操作数据结构 |
| 容量 | 适合长期增长的数据 | 受内存上限约束 |
| 丢失影响 | 业务真相不能丢 | 缓存可重建，任务要确认 |

“Redis 快”来自内存和简单的数据模型，不表示它可以代替关系数据库。
预订记录、用户账号和权限必须保存在 PostgreSQL；Redis 可以缓存它们的读取结果，或在任务队列里记录“通知尚未发送”，但不能成为唯一事实来源。

## 为什么需要：三种问题

第一是重复读取。
首页统计每次都执行多条聚合 SQL，10 秒内的结果完全相同，缓存 30 秒可以显著减少数据库负载。

第二是短时状态。
邮箱验证码五分钟过期、登录失败计数一分钟内达到上限就锁定、接口每分钟只能调用 60 次，这些状态生命周期短、访问频繁，放在关系表中也可以，但过期和计数用 Redis 更直接。

第三是任务解耦。
发送邮件、生成报表、推送通知不应占用 HTTP 请求。
第 105 章会使用 Redis Stream 保存任务，通过消费者组确认、重试和认领未完成任务。

## 用 Docker 启动 Redis 8

本教程主线统一在 Ubuntu 24.04 上用 Docker 运行 Redis 8，不在宿主机重复安装。
先在一个不提交 Git 的环境变量文件里设置口令：

```bash
cat > .env.redis <<'EOF'
REDIS_AUTH=<set-by-operator>
EOF
chmod 600 .env.redis
```

启动容器，映射端口只给本机，挂载命名卷保存 AOF：

```bash
docker run -d \
  --name nest-redis \
  --restart unless-stopped \
  -p 127.0.0.1:6379:6379 \
  -e REDIS_AUTH \
  -v nest_redis_data:/data \
  redis:8 \
  sh -c 'exec redis-server --requirepass "$REDIS_AUTH" --appendonly yes'
```

`-p 127.0.0.1:6379:6379` 只允许宿主机本机访问，不把 Redis 暴露到公网。
容器内的 6379 是服务端口，宿主机的 6379 是映射端口，两者只是数字相同。
生产环境里如果 NestJS 和 Redis 在同一个 Compose 网络，可以不映射宿主端口，只通过服务名 `redis:6379` 访问。

进入命令行客户端：

```bash
docker exec -it nest-redis redis-cli -a "$REDIS_AUTH" --no-auth-warning
```

不要把口令写进命令历史或 Git。
检查连通性时也可以直接执行：

```bash
docker exec nest-redis redis-cli -a "$REDIS_AUTH" --no-auth-warning PING
```

返回 `PONG` 表示认证和命令执行都正常。
查看日志用 `docker logs nest-redis`，查看资源用 `docker stats nest-redis`。
`docker rm -f nest-redis` 会删除容器但保留命名卷 `nest_redis_data`；只有显式删除卷才会丢掉数据。

## 六种常用数据类型

### String：一个键对应一个值

String 可以保存文本、数字或二进制，常用于缓存 JSON、验证码、计数器和限流窗口：

```text
SET stats:overview:v1 '{"totalRooms":8}' EX 30
GET stats:overview:v1
INCR limits:login:user:42
EXPIRE limits:login:user:42 60
SET lock:room:42 token-value NX EX 10
```

`EX` 设置秒级过期时间；`NX` 表示键不存在才写入，常用于“抢锁”或防重复提交。
但锁过期、持有者停顿会带来并发问题，`SET NX` 只能作为降低重复计算的辅助，不能代替数据库唯一约束。
`INCR` 返回自增后的值，配合 `EXPIRE` 可以在一分钟内统计请求次数；更严格的限流还需要考虑过期边界和并发。

### Hash：一个键下保存多个字段

Hash 适合保存对象的少量字段，例如会话状态或房间的临时状态：

```text
HSET session:abc123 userId 42 expiresAt 2026-12-25T12:00:00Z
HGET session:abc123 userId
HGETALL session:abc123
HDEL session:abc123 expiresAt
```

Hash 的字段可以单独读写，不需要把整个 JSON 反序列化再写回。
但它不能按任意字段高效查询，比如“找出所有 userId 为 42 的会话”仍需扫描，这不是 Hash 的用途。

### List：有序、可重复、两端进出

List 按下标保存元素，适合简单队列、最近消息列表：

```text
LPUSH jobs:email '{"bookingId":123}'
RPUSH jobs:email '{"bookingId":124}'
LRANGE jobs:email 0 9
RPOP jobs:email
```

`LPUSH` 从左端插入，`RPOP` 从右端取出，可以形成先进先出队列。
但 List 没有消费者组和确认机制，消费者取走消息后进程崩溃，消息就丢了。
需要可靠交付时使用 Stream。

### Set：无序、去重

Set 适合标签、去重集合和关系判断：

```text
SADD room:42:tags projector whiteboard video
SMEMBERS room:42:tags
SISMEMBER room:42:tags projector
SINTER room:42:tags room:43:tags
SCARD room:42:tags
```

`SINTER` 求交集，`SCARD` 返回元素个数。
Set 不保证元素顺序，也不按分值排序；需要排行榜或范围查询时换成 Sorted Set。

### Sorted Set：按分数排序的集合

Sorted Set（ZSET）每个成员带一个分数，Redis 按分数从低到高排序，适合排行榜和延迟队列：

```text
ZADD leaderboard:bookings 12 user:42
ZINCRBY leaderboard:bookings 1 user:42
ZREVRANGE leaderboard:bookings 0 9 WITHSCORES
ZRANGEBYSCORE jobs:delayed 0 1790000000000 LIMIT 0 10
```

`ZADD` 更新成员的分数；分数相同的成员按字典序排列。
用时间戳作为分数并按范围取出到期成员，可以实现简单延迟任务，但取任务和标记完成不是天然原子，仍需消费确认与幂等。

### Stream：追加日志与消费者组

Stream 是有序的追加日志，每条消息有自增 ID，支持 `XADD` 追加、`XRANGE` 范围读取、`XGROUP` 创建消费者组、`XREADGROUP` 分组消费、`XACK` 确认和 `XAUTOCLAIM` 认领超时消息。
它比 List 更适合可靠任务队列：

```text
XADD jobs:bookings * jobId booking-confirmed:123 type booking.confirmed payload '{"bookingId":"123"}'
XLEN jobs:bookings
XGROUP CREATE jobs:bookings notifications 0 MKSTREAM
```

Stream 的读取、确认和死信处理会在第 105 章完整展开。
其他数据结构如 Bitmap、HyperLogLog、GEO 适合统计和地理位置场景，掌握上面六种后再按需求学习。

## 键、过期与内存淘汰

键名建议用冒号分层：`业务域:对象:标识:字段`，例如 `room:42:status`、`stats:overview:v1`、`session:abc123`。
键名是协议的一部分，改名等于换缓存，最好统一约定，不要把用户输入直接拼进去而不做校验。

Redis 支持键级过期：`EXPIRE key 60`、`PEXPIRE`、`TTL key`、`PERSIST key`。
`SET key value EX 60` 是原子地写入并设置过期；不要先 `SET` 再单独 `EXPIRE`，两步之间进程崩溃会留下永不过期的键。
设置过期时给不同键加少量随机秒数，可以避免同一批缓存同时失效。

Redis 是内存数据库，必须配置 `maxmemory` 和淘汰策略。
`noeviction` 表示内存满时写命令报错；`allkeys-lru` 会淘汰任意最近最少使用的键；`volatile-lru` 只淘汰设置了过期时间的键。
缓存和 Stream 任务共用实例时，缓存键被淘汰可能没什么影响，任务键被淘汰就会丢任务，因此高可靠任务应与缓存分开实例，并单独监控内存、键数量和淘汰次数。

逻辑数据库 `SELECT 1`、`SELECT 2` 只隔离键空间，不隔离内存和淘汰策略，也不能替代多实例隔离。
不要把“分库”当作隔离故障的手段。

## 持久化：RDB 与 AOF

Redis 重启后内存数据需要恢复，主要通过两种方式：

- RDB：在某个时间点生成数据快照。
  文件小、恢复快，但两次快照之间的写入可能丢失，适合可重建的缓存。
- AOF：把写命令追加到日志文件，按策略 `everysec`、`always` 或 `no` 同步到磁盘。
  `everysec` 是性能和可靠性的折中，宕机可能丢最近一秒的写入；`always` 每条写命令都落盘，延迟更高。

生产中可以同时开启 RDB 和 AOF，Redis 启动时优先加载 AOF。
`appendonly yes` 写入的是命令日志，`BGREWRITEAOF` 会重写以压缩体积。
容器里的 `/data` 必须挂载到命名卷，否则删除容器时数据一起丢失。

持久化不等于备份。
误删键、逻辑错误和恶意清理会同步到 RDB 与 AOF；关键状态仍应保存在 PostgreSQL，Redis 只保存可恢复的缓存或带补偿记录的任务状态。
需要备份时，应在低峰期复制 RDB 或使用 `BGSAVE` 后导出，并定期验证恢复流程。

## 和 NestJS 应用的连接边界

应用通过环境变量读取连接串，例如 `REDIS_URL=redis://:<url-encoded-auth>@redis:6379/0`。
口令和 URL 不写进镜像、不提交 Git；Compose 网络内服务名是 `redis`，本机调试才是 `127.0.0.1`。

连接建立成功只说明 TCP 和认证可用，业务仍需设置命令超时、有限重试和关闭重连策略。
缓存读取失败可以回源数据库；任务入队失败不能假装成功。
第 104 章会把这些策略封装进 NestJS 的 `RedisModule`，避免业务代码散落连接细节。

## 本章小结

Redis 是以内存为主的键值数据库，负责缓存、短时状态和任务，不替代 PostgreSQL 的业务事实。
String、Hash、List、Set、Sorted Set、Stream 分别对应计数和缓存、对象字段、简单列表、去重集合、排行榜和可靠消息流。
键要有命名规范和过期时间，实例要配置内存上限与淘汰策略。
RDB 和 AOF 提供不同取舍的持久化，但持久化不等于备份；容器必须挂载数据卷，生产使用独立的 Redis 8 实例并通过环境变量注入凭据。

## 参考链接

- [Redis Documentation](https://redis.io/docs/latest/)
- [Redis Data Types](https://redis.io/docs/latest/develop/data-types/)
- [Redis Persistence](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/)
- [Redis Eviction](https://redis.io/docs/latest/develop/reference/eviction/)
- [Redis Docker Official Image](https://hub.docker.com/_/redis)
- [菜鸟教程：Redis 教程](https://www.runoob.com/redis/redis-tutorial.html)

---

← [第 102 章 消息队列、确认重试与幂等](102-消息队列与幂等.md) · [返回教程目录](../README.md) · [第 104 章 在 NestJS 中封装 Redis 与故障降级](104-在NestJS中封装Redis.md) →
