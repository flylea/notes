# 第十九章 Redis Stream

Stream 是 Redis 5.0 引入的只追加日志数据结构。每条消息有唯一 ID 和多个字段值，支持按 ID 读取、阻塞读取、消费组、确认和失败重试，适合事件记录和异步任务处理。

## 消息流模型

Stream 的键保存有序消息。每条消息像一个小哈希，包含字段名和值；消息 ID 类似日志行号，用于定位和范围查询。

和列表相比，Stream 允许多个消费者组分别消费同一批消息；和 Pub/Sub 相比，Stream 保存历史并能跟踪未确认消息。Stream 仍依赖 Redis 持久化和复制，不提供跨系统绝对不丢失保证。

## 追加消息 XADD

`XADD` 追加一条消息：

```text
127.0.0.1:6379> DEL orders
(integer) 0
127.0.0.1:6379> XADD orders * order_id 1001 status "created" amount 99
"1735296000000-0"
127.0.0.1:6379> XADD orders * order_id 1002 status "paid" amount 199
"1735296000000-1"
```

`*` 让 Redis 自动生成 ID。ID 格式为 `<毫秒时间戳>-<序列号>`，同一毫秒内序列号递增。时间戳取生成节点的本地时钟；时钟回拨时 Redis 使用不小于上一条的时间，保持单调递增。

也可以传入完整 ID，例如 `1735296000000-2`，或只传毫秒部分让 Redis 自动补序列号。显式 ID 必须大于上一条 ID；Redis 8 中最小有效 ID 为 `0-1`。

`XLEN key` 返回消息数量。`XADD` 默认在键不存在时创建流，`NOMKSTREAM` 只向已有流追加，不存在时报错。

## 范围读取

`XRANGE key start end [COUNT count]` 按 ID 升序返回闭区间：

```text
127.0.0.1:6379> XRANGE orders - + COUNT 10
1) 1) "1735296000000-0"
   2) 1) "order_id"
      2) "1001"
      3) "status"
      4) "created"
      5) "amount"
      6) "99"
2) 1) "1735296000000-1"
   2) 1) "order_id"
      2) "1002"
      3) "status"
      4) "paid"
      5) "amount"
      6) "199"
```

`-` 表示最小 ID，`+` 表示最大 ID。只写毫秒时间时，起始 ID 的序列号按 0 处理，结束 ID 的序列号按最大处理，因此查询一个毫秒区间会包含该毫秒内的全部消息。

分页时取最后一条消息的完整 ID，把序列号加 1 作为下一次 `start`。不要直接复用整条 ID，否则会重复返回当前记录。

`XREVRANGE key end start [COUNT count]` 按 ID 降序读取，注意参数顺序是先结束值再起始值。

## 阻塞读取与新消息监听

`XREAD [COUNT count] [MAXCOUNT maxcount] [MAXSIZE maxsize] [BLOCK milliseconds] STREAMS key [key ...] id [id ...]` 从多个流读取 ID 之后的新消息：

```text
XREAD COUNT 10 BLOCK 5000 STREAMS orders $
```

`BLOCK 5000` 表示没有消息时最多等待 5000 毫秒。`$` 表示当前最大 ID，只监听之后的新消息；已经存在的历史不会返回。多个流时，每个流都要给出对应的起始 ID。

`COUNT count` 限制每个流返回的条数。Redis 8.10 起支持 `MAXCOUNT maxcount` 和 `MAXSIZE maxsize`：前者限制整条命令跨所有流返回的总条数，给定时必须是正整数，同时使用 `COUNT` 时还必须不小于 `COUNT`；后者限制跨所有流的总回复字节数，必须是正整数。使用 `MAXSIZE` 时至少返回一条记录，即使单条记录本身大于上限。

`XREAD` 没有消费组状态，多个客户端使用同一个 ID 都能读到相同的消息，适合扇出监听。`$` 是调用时的当前末尾 ID，连接断开期间新增的消息不会自动补发。

## 删除与裁剪

`XDEL key id [id ...]` 按 ID 删除消息，返回实际删除数量：

```text
127.0.0.1:6379> XDEL orders 1735296000000-1
(integer) 1
```

删除指定 ID 会在流中留下逻辑空洞，`XLEN` 会减少，但范围读取会自动跳过已删除项。

`XTRIM key <MAXLEN|MINID> [= | ~] threshold [LIMIT count] [KEEPREF|DELREF|ACKED]` 排空流，控制内存：

```text
127.0.0.1:6379> XTRIM orders MAXLEN 1000
(integer) 0
```

- `MAXLEN 1000` 只保留最新 1000 条。
- `MINID 1735000000000` 删除 ID 小于阈值的消息。
- `=` 精确裁剪，`~` 近似裁剪，允许后台按节点批量执行。
- `LIMIT count` 限制一次近似裁剪的工作量。

`XADD` 也支持 `MAXLEN`、`MINID` 选项，在追加时自动裁剪。精确 `MAXLEN` 会立即计算并删除，流量大时可能阻塞；近似裁剪适合接近实时场景，实际长度可能略大于阈值。

Redis 8.2 起，`XTRIM`、`XADD` 的裁剪以及 `XDEL` 相关逻辑支持消费组引用策略：

| 选项 | 含义 |
| --- | --- |
| `KEEPREF` | 默认，保留所有消费组 PEL 中的引用 |
| `DELREF` | 删除消息并清理所有消费组 PEL 中的引用 |
| `ACKED` | 只处理已被所有消费组确认的消息 |

`ACKED` 适合多个消费组共同消费时，避免提前删除仍有组未处理的消息。`KEEPREF` 下消息体被裁剪后，PEL 仍可能保留 ID，`XCLAIM` 或读取待处理项时无法取回原消息内容，因此裁剪前要确认各组的消费进度。

## 消费组

消费组让一组消费者共同处理同一流：每条消息在一个组内只投递给一个消费者，组成员用消费者名称区分，待处理消息保存在该组的 PEL（Pending Entries List，待处理条目列表）。

### 创建与管理消费组

```text
XGROUP CREATE orders workers 0 MKSTREAM
XGROUP CREATE orders workers $
```

`0` 表示从最早消息开始投递，`$` 表示只消费之后的新消息。流键不存在时加 `MKSTREAM` 自动创建。组名和消费者名区分大小写。

其他管理命令：

| 命令 | 作用 |
| --- | --- |
| `XGROUP CREATECONSUMER key group consumer` | 预先创建消费者 |
| `XGROUP DELCONSUMER key group consumer` | 删除消费者并处理其待处理项 |
| `XGROUP DESTROY key group` | 删除消费组 |
| `XGROUP SETID key group id` | 修改组的读取位置 |

### 读取与确认

`XREADGROUP GROUP group consumer [COUNT count] [MAXCOUNT maxcount] [MAXSIZE maxsize] [BLOCK milliseconds] [CLAIM min-idle-time] [NOACK] STREAMS key [key ...] id [id ...]` 从消费组读取新消息：

```text
XREADGROUP GROUP workers worker-1 COUNT 10 BLOCK 5000 STREAMS orders >
```

`>` 表示只读取组内尚未投递的新消息。读取后 Redis 更新组的已投递 ID，并把消息加入该消费者的 PEL，直到客户端确认。

使用具体 ID（如 `0`）读取时，返回当前消费者尚未确认的 PEL 历史消息，不会分配新消息。消费者重连后通常先重放自己的待处理消息，再用 `>` 拉取新消息。

`COUNT` 限制每个流返回的条数；Redis 8.10 起，`MAXCOUNT` 和 `MAXSIZE` 分别限制跨所有流的总条数和总回复字节数，规则与 `XREAD` 相同。`MAXSIZE` 在投递下一条记录前检查，被跳过的记录既不发送，也不加入消费者的 PEL。

Redis 8.4 起支持 `CLAIM min-idle-time`。与 `>` 一起使用时，Redis 先尝试认领组内空闲至少该毫秒数的待处理消息，再读取尚未投递的新消息；使用具体 ID 读取当前消费者的 PEL 时，`CLAIM`、`BLOCK` 和 `NOACK` 都会被忽略。`NOACK` 让读到的消息不加入 PEL，但不适用于通过 `CLAIM` 取得的待处理消息。

`XACK key group id [id ...]` 把消息从该组的 PEL 移除，表示处理完成：

```text
127.0.0.1:6379> XACK orders workers 1735296000000-0
(integer) 1
```

`NOACK` 适合明确允许丢失或幂等无需确认的新消息。`XREADGROUP` 会修改消费组状态，因此属于写命令，只能在主节点执行。

### 查看待处理消息

`XPENDING key group` 返回组级摘要：总待处理数、最小和最大 ID、各消费者的待处理数量：

```text
127.0.0.1:6379> XPENDING orders workers
```

带范围和数量参数时返回明细：

```text
XPENDING orders workers - + 10
XPENDING orders workers IDLE 60000 - + 10 worker-1
```

每条明细包含消息 ID、当前消费者、空闲毫秒数和投递次数。`IDLE min-idle-time` 只返回空闲时间超过阈值的消息。`XPENDING` 只读，不会转移消息所有权。

### 故障转移与重新认领

消费者崩溃后，它的 PEL 消息仍保留。另一个消费者可以用 `XCLAIM` 或 `XAUTOCLAIM` 认领：

```text
XCLAIM orders workers worker-2 60000 1735296000000-0
XAUTOCLAIM orders workers worker-2 60000 0-0 COUNT 10
```

`XCLAIM` 只在消息空闲时间达到阈值时转移给指定消费者，成功后重置空闲时间并增加投递次数。`JUSTID` 只返回 ID，减少响应体积。`XAUTOCLAIM` 自动扫描 PEL 并认领一批消息，返回下一个扫描游标和消息数组；游标返回 `0-0` 表示本次扫描结束。

`XINFO CONSUMERS key group` 查看消费者、待处理数和空闲时间，`XINFO GROUPS key` 查看各组的已投递 ID 和待处理数量。投递次数很高说明消息可能反复失败，应把该消息转入死信流并记录原因。

### 放弃消息：XNACK

Redis 8.8 起，`XNACK key group <SILENT|FAIL|FATAL> IDS numids id ... [RETRYCOUNT count] [FORCE]` 让消费者显式释放 PEL 中的消息，使其可以被其他消费者重新认领：

| 模式 | 投递计数处理 |
| --- | --- |
| `SILENT` | 递减投递次数，适合正常停机 |
| `FAIL` | 保持次数，适合当前消费者暂时无法处理 |
| `FATAL` | 设置为 `LLONG_MAX`，标记为永久失败，适合死信处理 |

`XNACK` 返回成功释放的消息数量；不在该消费组 PEL 中的 ID 会被忽略，且不计数。成功释放后，消息变为无所有者，投递时间设为 `0`，并放入 PEL 的 NACK 区域，可被 `XREADGROUP ... CLAIM`、`XCLAIM` 或 `XAUTOCLAIM` 立即认领。此时 `XPENDING` 中的消费者字段为空。

## 多个消费组与删除控制

一个流可以同时有多个消费组。每条新消息会分别投递给每个组，每个组独立维护自己的 PEL 和进度。一个组确认消息，不会自动从其他组 PEL 删除引用。

Redis 8.2 起，`XACKDEL key group [KEEPREF|DELREF|ACKED] IDS numids id ...` 把确认和删除合并为原子操作，`XDELEX key [KEEPREF|DELREF|ACKED] IDS numids id ...` 按引用策略删除消息。需要等所有组都确认后再删除时使用 `ACKED`，避免业务组还没处理就丢失消息。

## 流的信息与观察

`XINFO STREAM key [FULL [COUNT count]]` 查看流的长度、首个和最后 ID、最大已删除 ID、消费组数量等。`FULL` 包含更详细的结构信息。

`XINFO GROUPS key` 显示组的名称、消费者数量、待处理数量和最后投递 ID。`XINFO CONSUMERS key group` 显示消费者名称、待处理数量、空闲时间等。

Redis 8.12 的 `INFO streams` 可以显示流消费组的积压直方图，需要开启 `stream-stats` 配置。直方图只能指出哪个数据库有积压，具体流和组仍通过 `XINFO`、`XPENDING` 定位。

## 幂等生产与去重

Redis 8.6 起，`XADD` 支持幂等生产（at-most-once production），避免生产者在网络超时或重启后重发造成重复消息：

```text
XADD orders IDMP producer-1 iid-1001 * order_id 1001
XADD orders IDMPAUTO producer-2 * order_id 1002
```

- `IDMP pid iid` 由生产者显式提供生产者 ID 和消息幂等 ID。
- `IDMPAUTO pid` 由 Redis 根据字段值内容计算幂等 ID；内容相同时会生成相同 iid。

同一生产者重发相同 `(pid, iid)` 时，Redis 会识别重复并避免再次追加。生产者重启后必须继续使用相同的 `pid`。可用 `XCFGSET key IDMP-DURATION seconds IDMP-MAXSIZE count` 调整保留窗口：`IDMP-DURATION` 的有效范围是 1 到 86400 秒，默认 100 秒；`IDMP-MAXSIZE` 的有效范围是 1 到 10000 条，默认每个生产者 100 条。执行 `XCFGSET` 会清空该流现有所有生产者的 IDMP 映射，配置后需要依靠后续写入重新建立去重状态。

`XINFO STREAM` 的 `iids-added`、`iids-duplicates` 等指标可以检查去重是否生效。幂等生产只解决“生产者重复发送”，消费端仍可能因重试重复处理，业务处理仍需幂等。

## 持久化、复制与消息安全

Stream 和消费组状态都会写入 RDB/AOF，并复制到副本。消息是否真正持久取决于持久化配置和副本确认：

- AOF 关闭时，断电可能丢失上次快照之后的全部消息。
- `appendfsync everysec` 可能丢失最近约 1 秒的写入。
- 复制是异步的，主节点故障时副本可能缺少最近消息。
- `WAIT` 可以等待副本确认，但 Sentinel 或 Cluster 的故障转移仍可能选择较旧的副本。

需要较强消息保障时，应同时配置 AOF、`appendfsync`、副本、备份和业务幂等。Stream 不能承诺跨网络和故障场景绝对不丢失。

## Stream 与 Kafka 的差异

Stream 消费组在功能上类似 Kafka 的分区消费组，但实现和语义不同。Redis Stream 按单一键保存在一个实例上，不把不同消息分散到多个分区；吞吐受单节点和该键所在槽限制。Kafka 的分区、持久化副本和消费组协议面向分布式日志，Stream 更适合轻量事件流和 Redis 内部任务。

## 完整 Stream 命令索引

Redis 8.12 的 Stream 命令共 26 条：

| 命令 | 用途 |
| --- | --- |
| `XADD` | 追加消息，支持自动 ID 和裁剪 |
| `XLEN` | 返回消息数量 |
| `XRANGE`、`XREVRANGE` | 升序或降序范围读取 |
| `XREAD` | 阻塞或非阻塞读取多个流 |
| `XDEL` | 按 ID 删除消息 |
| `XTRIM` | 按长度或最小 ID 裁剪 |
| `XGROUP CREATE` | 创建消费组 |
| `XGROUP CREATECONSUMER` | 创建消费者 |
| `XGROUP DELCONSUMER` | 删除消费者 |
| `XGROUP DESTROY` | 删除消费组 |
| `XGROUP SETID` | 修改消费组位置 |
| `XREADGROUP` | 从消费组读取 |
| `XACK` | 确认消息 |
| `XPENDING` | 查看待处理消息 |
| `XCLAIM` | 认领指定待处理消息 |
| `XAUTOCLAIM` | 自动扫描并认领待处理消息 |
| `XNACK` | 8.8+，释放待处理消息 |
| `XACKDEL` | 8.2+，确认并删除 |
| `XDELEX` | 8.2+，按引用策略删除 |
| `XINFO STREAM` | 查看流信息 |
| `XINFO GROUPS` | 查看消费组信息 |
| `XINFO CONSUMERS` | 查看消费者信息 |
| `XSETID` | 设置最后投递 ID，主要用于复制和恢复 |
| `XCFGSET` | 8.6+，配置幂等参数 |
| `XIDMPRECORD` | 内部幂等元数据命令，用户不应直接调用 |

## 常见错误

`NOGROUP No such key or consumer group` 表示流或消费组不存在。先执行 `XGROUP CREATE key group 0 MKSTREAM` 创建，或检查组名是否写错。

`BUSYGROUP Consumer Group name already exists` 表示组已存在，不需要重复创建。部署脚本可以捕获该错误后继续。

消费者只读取 `>` 时看不到其他消费者的待处理消息。需要接管失败消息时用 `XPENDING` 查看，再用 `XCLAIM` 或 `XAUTOCLAIM` 转移。消息被裁剪后仍在 PEL 中时，认领无法恢复消息内容，因此不要用 `KEEPREF` 无限制裁剪有未确认消息的流。

应用重启后消费者名变化，会留下大量旧的消费者 PEL。使用稳定的实例级消费者名，并在发布前清理已下线消费者，避免待处理数量不断增长。
