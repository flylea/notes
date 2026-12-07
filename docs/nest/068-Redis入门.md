# 08.01 Redis 入门

前面我们学了 PostgreSQL。它用表和字段存数据，表与表之间靠 id 关联，属于关系型数据库。

它提供 SQL，可以用 SQL 描述增删改查。

PostgreSQL 把数据放在硬盘上，还要解析并执行 SQL。这两件事决定了它会成为性能瓶颈。

也就是说，服务端执行计算很快，等待数据库查询结果却可能很慢。

那怎么办？

后端最常想到的优化手段就是缓存。

能不能把查询结果先放到内存里？下次直接查内存。

内存和硬盘的速度差距很大：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fc9adf9ac5ec440db7f975e70f39df65~tplv-k3u1fbpfcp-watermark.image)

所以做后端服务时，我们不会只用 PostgreSQL。一般会再加一个内存数据库做缓存，最常用的是 Redis。

Redis 用 key-value 的形式存数据。

value 有很多类型，比如字符串（string）、列表（list）、集合（set）、有序集合（sorted set）、哈希表（hash）、地理信息（geospatial）和位图（bitmap）。

下面分别试一下。

## 把 Redis 跑起来

Redis 分服务端和客户端。它自带一个命令行客户端，叫 `redis-cli`。

先启动 Redis 8 服务：

```bash
docker run -d \
  --name redis \
  -p 6379:6379 \
  -v "$PWD/redis-data:/data" \
  redis:8
```

`-p 6379:6379` 把本机的 6379 端口映射到容器内的 6379 端口。

这段命令启动一个名为 `redis` 的容器，并把数据目录挂到本机。

`-v` 把当前目录下的 `redis-data` 挂到容器的 `/data`，容器重启后数据还在。

启动后看日志：

```bash
docker logs redis
```

【预期输出】最后几行出现 `Ready to accept connections tcp`。

如果用过 Docker Desktop，也可以按界面操作下载 `redis:8` 镜像：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bed90e72ce364a439e4f45d5e865c5db~tplv-k3u1fbpfcp-watermark.image)

容器启动时填写端口映射和数据卷：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b257277421a7436a8017fe0dbe7521fd~tplv-k3u1fbpfcp-watermark.image)

跑起来后，容器日志会说明 Redis 服务已经就绪：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/582d0b65347146c1acbebe5a7d62b049~tplv-k3u1fbpfcp-watermark.image)

进入容器里的终端，输入 `redis-cli`：

```bash
docker exec -it redis redis-cli
```

【预期输出】提示符变成 `127.0.0.1:6379>`。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3f535910a85940d6aa855cbb89809699~tplv-k3u1fbpfcp-watermark.image)

接下来直接在交互模式里输入命令。

## String

先看字符串。`set`、`get` 最容易理解：

```redis
set user:1:name guang
get user:1:name
keys *
```

【预期输出】

```text
OK
"guang"
1) "user:1:name"
```

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c6666f2c01194f00ad7f45d33a7dfd47~tplv-k3u1fbpfcp-watermark.image)

`incr` 用来递增：

```redis
incr article:1:views
incr article:1:views
```

【预期输出】两次依次返回 `(integer) 1`、`(integer) 2`。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fa3391bda1ff4967abecbd2a0da7e8c5~tplv-k3u1fbpfcp-watermark.image)

阅读量、点赞量这类数字，适合放在 string 里，用 `incr` 累加。

`keys *` 可以查所有 key。它只适合本地调试，线上 key 多时会阻塞 Redis。

线上遍历 key 要用 `scan`，它分批返回，不会一次扫完。

## List

列表像一根从左到右的队列。`lpush` 从左边放，`rpush` 从右边放。

```redis
lpush queue:notify 111
lpush queue:notify 222
rpush queue:notify 333
lrange queue:notify 0 -1
```

【预期输出】

```text
1) "222"
2) "111"
3) "333"
```

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/88f04cf5f768461cbd142679f4c19d7e~tplv-k3u1fbpfcp-watermark.image)

`lpop` 从左边删，`rpop` 从右边删：

```redis
lpop queue:notify
rpop queue:notify
```

【预期输出】先返回 `"222"`，再返回 `"333"`。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a5daa6dd06fc45489e270efde4f9f6b1~tplv-k3u1fbpfcp-watermark.image)

想查看列表，不能用 `get`。`get` 只处理 string，列表要用 `lrange`。

`lrange key 0 -1` 里的 `-1` 表示最后一个元素。

## Set

集合有两个特点：无序、不重复。

```redis
sadd room:42:tags projector
sadd room:42:tags projector
sadd room:42:tags whiteboard
smembers room:42:tags
```

【预期输出】集合里只有 `projector` 和 `whiteboard` 两个值。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8b4429201a94414ab1fd75ae0b399622~tplv-k3u1fbpfcp-watermark.image)

`sismember` 判断某个值在不在集合里：

```redis
sismember room:42:tags projector
sismember room:42:tags tv
```

【预期输出】依次返回 `(integer) 1`、`(integer) 0`。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8b659743242241488c2cd288d28080b6~tplv-k3u1fbpfcp-watermark.image)

集合不能排序。要排序、去重、按分数取范围，就用有序集合。

## Sorted Set

有序集合的每个成员都带一个分数：

```redis
zadd rank:season 5 user:1
zadd rank:season 4 user:2
zadd rank:season 6 user:3
zrange rank:season 0 -1 rev withscores
```

【预期输出】

```text
1) "user:3"
2) "6"
3) "user:1"
4) "5"
5) "user:2"
6) "4"
```

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2176bf6d7fe74830ab7d5c2bf7438c10~tplv-k3u1fbpfcp-watermark.image)

`rev` 表示从大到小，`withscores` 表示同时返回分数。

取前三名：

```redis
zrange rank:season 0 2 rev withscores
```

【预期输出】只返回分数最高的三个成员。

排行榜、热榜、段位榜，底层都可以用有序集合。

## Hash

哈希表像一个对象，一个 key 下面可以放多个字段。

```redis
hset session:u_1 userId u_1
hset session:u_1 role MEMBER
hget session:u_1 role
hgetall session:u_1
```

【预期输出】`hget` 返回 `"MEMBER"`，`hgetall` 返回 `userId` 和 `role` 两组字段值。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6ad826127a444973ad8afdfb0d702163~tplv-k3u1fbpfcp-watermark.image)

存对象时，hash 比把整个 JSON 塞进 string 更灵活。改一个字段不用重写整个对象。

## Geo

GEO 存经纬度，用来算距离、找附近的人或柜机。

```redis
geoadd loc 13.361389 38.115556 guangguang
geoadd loc 15.087269 37.502669 dongdong
geodist loc guangguang dongdong km
```

【预期输出】距离约为 `166.2742` 公里。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cb961a2e40804fb0ae70ed649a2b8d39~tplv-k3u1fbpfcp-watermark.image)

参数顺序是经度、纬度、成员名。写反不会报错，点会跑到很远的地方。

按半径搜索：

```redis
georadius loc 15 37 100 km
georadius loc 15 37 200 km
```

【预期输出】100 公里内搜到一个点，200 公里内搜到两个点。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9d971789fad64b4c8ae0cdb7ff188d9c~tplv-k3u1fbpfcp-watermark.image)

打车找附近车辆、找附近充电宝、找附近酒店，都能用这类查询。

Redis 8 里还可以用 `geosearch`。新代码优先用它，参数更清楚。

## 过期时间

缓存数据不能永远留在 Redis 里。用 `expire` 给 key 设过期时间：

```redis
set code:13800138000 123456
expire code:13800138000 30
ttl code:13800138000
```

【预期输出】`ttl` 返回一个小于等于 30 的秒数。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e93eacff53464d4996aa59dc7f1f806c~tplv-k3u1fbpfcp-watermark.image)

`ttl` 返回 `-1`，表示 key 存在但没有过期时间。

`ttl` 返回 `-2`，表示 key 不存在。

验证码、登录态、临时锁、排行榜缓存，都应该设置过期时间。

## 数据到底存在哪

Redis 主要把数据放在内存里，速度很快。

它也支持持久化，会把数据写到磁盘。容器启动时挂载的数据卷就是放这些文件的地方。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/08b2f3a64ea04b228be37ab058ade0d9~tplv-k3u1fbpfcp-watermark.image)

但 Redis 仍然不能替代 PostgreSQL。

它不负责外键、复杂事务和长期业务数据。内存成本也比硬盘高。

更适合放进去的是这几类数据：

- 数据库查询结果的缓存。
- 阅读量、点赞数、在线人数。
- 验证码、登录态、限流计数。
- 排行榜，用 zset。
- 附近的人、附近的柜机，用 geo。

写缓存时，先改 PostgreSQL，再删缓存。下一次读自然回源数据库。

不要把 Redis 当成唯一数据源。Redis 挂了，接口要能回源数据库。

## 参考链接

- [Redis 文档](https://redis.io/docs/latest/)：安装、配置和核心概念。
- [Redis 数据类型](https://redis.io/docs/latest/develop/data-types/)：字符串、哈希、列表、集合、ZSET 和 GEO。
- [Redis 命令参考](https://redis.io/docs/latest/commands/)：全部命令和参数。

<!-- chapter-nav:start -->
---

← [07.09 Prisma 8 与 Drizzle 的选型](./067-Prisma8与Drizzle的选型.md) · [返回教程目录](./README.md) · [08.02 在 Nest 里操作 Redis](./069-在Nest里操作Redis.md) →
<!-- chapter-nav:end -->
