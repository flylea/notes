# 第十三章 Redis 发布订阅

发布订阅（Pub/Sub）让发布者向频道发送消息，订阅者实时接收。发布者和订阅者通过频道名解耦，发布者不知道有哪些订阅者，订阅者也不需要知道消息由谁发布。

## 订阅频道

打开第一个 `redis-cli` 终端，订阅 `news` 频道：

```text
127.0.0.1:6379> SUBSCRIBE news
Reading messages... (press Ctrl-C to quit)
1) "subscribe"
2) "news"
3) (integer) 1
```

返回数组的第一项是消息类型，第二项是频道，第三项是当前订阅总数。`subscribe` 表示订阅成功，计数为 1。

打开第二个终端发布消息：

```text
127.0.0.1:6379> PUBLISH news "Redis 8.12"
(integer) 1
```

`PUBLISH` 返回收到消息的订阅者数量。第一个终端收到：

```text
1) "message"
2) "news"
3) "Redis 8.12"
```

`message` 表示普通频道消息，第二项是原频道名，第三项是消息内容。多个客户端订阅同一个频道时，每个订阅者都会收到一份消息。

## 退订

`UNSUBSCRIBE news` 退订指定频道，`UNSUBSCRIBE` 不带参数退订当前连接的全部频道。每次退订都会返回 `unsubscribe` 数组，最后一项是剩余订阅数量。数量归零后，连接退出订阅状态，可以重新执行普通命令。

在 `redis-cli` 的订阅状态中，客户端不接受普通命令输入，可以按 `Ctrl + C` 退出。Redis 8.12 中，升级客户端库或改用 RESP3 后，可以在订阅连接上同时执行其他命令。

## 模式订阅

`PSUBSCRIBE news.*` 使用 glob 模式订阅所有以 `news.` 开头的频道：

```text
127.0.0.1:6379> PSUBSCRIBE news.*
```

发布 `news.art`、`news.music.jazz` 时，订阅者都会收到 `pmessage`：

```text
1) "pmessage"
2) "news.*"
3) "news.art"
4) "payload"
```

`pmessage` 的第二项是匹配的模式，第三项是实际频道，第四项才是消息内容。`PUNSUBSCRIBE pattern` 退订指定模式，不带参数退订全部模式。

一个连接同时订阅频道 `foo` 和模式 `f*` 时，发布到 `foo` 的消息会收到两次：一次类型为 `message`，一次类型为 `pmessage`。应用应按订阅来源分别处理，避免把同一条业务消息重复执行。

`subscribe`、`unsubscribe`、`psubscribe`、`punsubscribe` 消息中的计数，是当前连接所有频道订阅和模式订阅的总和。

## 投递语义与数据库范围

Redis Pub/Sub 使用至多一次（at-most-once）投递语义。消息发出后不会重试，订阅者断线、处理失败或网络中断时，消息直接丢失。Pub/Sub 不保存历史记录，订阅者重新连接后只能收到新发布的消息。

频道与键空间无关，也不受 `SELECT` 选择的数据库影响。客户端在数据库 10 发布消息，数据库 1 的订阅者也能收到。需要隔离环境时，在频道名前加 `prod:`、`staging:` 等前缀。

订阅者必须重新连接后重新执行 `SUBSCRIBE` 或 `PSUBSCRIBE`。客户端库通常会在重连后自动恢复订阅，业务层仍要处理重连期间丢失的消息。

## RESP2 与 RESP3 的订阅状态

在 RESP2 协议下，连接进入订阅状态后只能执行有限命令：

- `PING`
- `PSUBSCRIBE`、`PUNSUBSCRIBE`
- `SSUBSCRIBE`、`SUNSUBSCRIBE`
- `SUBSCRIBE`、`UNSUBSCRIBE`
- `QUIT`（自 Redis 7.2 起已废弃）
- `RESET`

发送其他命令会返回错误，因为 RESP2 的普通回复和推送消息共用同一输出流。执行 `HELLO 3` 切换到 RESP3 后，推送消息和命令回复可以区分，客户端能够在订阅状态下执行其他命令。

```text
127.0.0.1:6379> HELLO 3
```

切换协议后客户端返回结构会变化，例如映射和集合使用 RESP3 类型。应用升级前要确认客户端库支持 RESP3 和响应解析。

## 查看发布订阅状态

`PUBSUB` 子命令用于查看频道和订阅统计：

```text
127.0.0.1:6379> PUBSUB CHANNELS
127.0.0.1:6379> PUBSUB NUMSUB news
127.0.0.1:6379> PUBSUB NUMPAT
```

- `PUBSUB CHANNELS [pattern]` 返回当前至少有一个订阅者的频道。
- `PUBSUB NUMSUB [channel ...]` 返回指定频道的订阅者数量。
- `PUBSUB NUMPAT` 返回模式订阅的总数量。

这些统计只反映当前连接状态，不能用它们确认历史消息是否送达。

## 分片发布订阅

Redis 7.0 起提供分片 Pub/Sub，用于 Redis Cluster。分片频道按哈希槽分配，`SPUBLISH` 把消息发送到负责该槽的节点，集群把消息传播到该分片内的节点。

```text
127.0.0.1:6379> SSUBSCRIBE shard:orders
127.0.0.1:6379> SPUBLISH shard:orders "created"
```

`SSUBSCRIBE`、`SUNSUBSCRIBE` 和 `SPUBLISH` 分别对应普通频道命令的分片版本。`PUBSUB SHARDCHANNELS` 和 `PUBSUB SHARDNUMSUB` 查看分片频道状态。

普通 Pub/Sub 在集群中把消息传播到所有节点，分片 Pub/Sub 把传播范围限制在分片内，适合横向扩展。分片频道和普通频道属于不同频道空间，`SPUBLISH` 不会送到普通 `SUBSCRIBE` 的客户端。

## 键空间通知

Redis 可以把键过期、删除、修改等事件作为 Pub/Sub 消息发布。通过 `notify-keyspace-events` 配置要通知的事件类型：

```text
127.0.0.1:6379> CONFIG SET notify-keyspace-events KEA
```

订阅特定数据库的过期事件：

```text
127.0.0.1:6379> PSUBSCRIBE __keyevent@0__:expired
```

事件通知使用 Pub/Sub 传输，仍然不保存历史。监听器需要在事件发生前保持订阅，并处理重连造成的事件缺口。键空间通知会增加额外发布开销，生产环境只启用需要的类别。

## 完整发布订阅命令索引

Redis 8.12 的 Pub/Sub 命令共 13 条：

| 命令 | 用途 |
| --- | --- |
| `SUBSCRIBE`、`UNSUBSCRIBE` | 订阅和退订频道 |
| `PSUBSCRIBE`、`PUNSUBSCRIBE` | 订阅和退订模式 |
| `PUBLISH` | 向频道发布消息 |
| `PUBSUB CHANNELS` | 查看活跃频道 |
| `PUBSUB NUMSUB` | 查看频道订阅者数量 |
| `PUBSUB NUMPAT` | 查看模式订阅数量 |
| `SSUBSCRIBE`、`SUNSUBSCRIBE` | 7.0+，订阅和退订分片频道 |
| `SPUBLISH` | 7.0+，发布分片消息 |
| `PUBSUB SHARDCHANNELS` | 7.0+，查看活跃分片频道 |
| `PUBSUB SHARDNUMSUB` | 7.0+，查看分片频道订阅者数量 |

## 何时改用 Stream

需要离线后补收消息、处理重试、确认消费或保存事件历史时，使用 Stream。Stream 的消费组会记录每个组的已投递位置和待处理消息，支持 `XACK`、`XPENDING`、`XCLAIM` 和 `XAUTOCLAIM`。

Pub/Sub 适合实时通知、缓存失效广播和可容忍丢失的状态同步。它不能代替可靠消息队列。

## 常见错误

发布消息后返回 0，表示发布时没有在线订阅者，消息没有被保存。需要持久化时先让订阅者上线，或改用 Stream。

订阅者没有收到消息，先确认频道名、前缀、数据库隔离假设和客户端连接状态。频道名区分大小写，`PUBSUB CHANNELS` 可以查看当前活跃频道。

在 RESP2 的订阅连接上执行 `GET`、`SET` 等命令会报错。把普通命令发到另一个连接，或使用支持 RESP3 的客户端。重新连接后要再次订阅，不能依赖服务器保留订阅关系。
