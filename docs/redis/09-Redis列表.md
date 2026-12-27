# 第九章 Redis 列表

Redis 列表是有序的字符串序列。元素可以从左端或右端加入和弹出，允许重复值。列表适合队列、栈、最新内容列表和进程间任务传递。

## 压入与弹出

`LPUSH` 从左侧加入，`RPUSH` 从右侧加入：

```text
127.0.0.1:6379> DEL tasks
(integer) 0
127.0.0.1:6379> RPUSH tasks "task:1" "task:2" "task:3"
(integer) 3
127.0.0.1:6379> LPUSH tasks "task:0"
(integer) 4
127.0.0.1:6379> LRANGE tasks 0 -1
1) "task:0"
2) "task:1"
3) "task:2"
4) "task:3"
```

`LPOP` 从左侧弹出，`RPOP` 从右侧弹出，返回被移除的元素：

```text
127.0.0.1:6379> LPOP tasks
"task:0"
127.0.0.1:6379> RPOP tasks
"task:3"
```

`LPOP key [count]` 和 `RPOP key [count]` 在带 `count` 时返回数组。列表为空后键自动删除，`EXISTS key` 返回 0。

`LPUSHX` 和 `RPUSHX` 只在列表已存在时加入元素，键不存在时返回 0，且不会创建列表。它们适合往已有会话或已有队列续写。

## 按索引读取和修改

`LRANGE key start stop` 按索引返回闭区间，`0` 是第一个元素，`-1` 是最后一个：

```text
127.0.0.1:6379> LRANGE tasks 0 1
1) "task:1"
2) "task:2"
127.0.0.1:6379> LRANGE tasks -1 -1
1) "task:2"
```

`LINDEX key index` 读取指定位置，`LSET key index value` 修改指定位置。下标越界时，`LINDEX` 返回 `(nil)`，`LSET` 返回 `ERR index out of range`。

列表的头部和尾部增删是 O(1)，按索引访问需要沿节点查找，接近 O(N)。列表很大时，不要频繁从中间随机读取。

`LLEN` 返回元素数量，`LPOS key element [RANK rank] [COUNT count] [MAXLEN len]` 查找元素位置。`RANK` 可取负数，表示从尾部开始找；`COUNT 0` 返回全部匹配位置；`MAXLEN` 限制最多比较多少个元素。

## 插入、删除和裁剪

`LINSERT key BEFORE|AFTER pivot value` 在第一个等于 `pivot` 的元素前或后插入新元素。找不到 `pivot` 返回 `-1`。

```text
127.0.0.1:6379> LINSERT tasks BEFORE "task:2" "task:1.5"
(integer) 3
```

`LREM key count element` 删除指定值：

- `count > 0`：从头部开始删除最多 `count` 个匹配项。
- `count < 0`：从尾部开始删除最多 `-count` 个匹配项。
- `count = 0`：删除全部匹配项。

`LTRIM key start stop` 只保留闭区间，其余元素全部删除。它常用于限制“最新 N 条”：

```text
127.0.0.1:6379> RPUSH feed "a" "b" "c" "d"
(integer) 4
127.0.0.1:6379> LTRIM feed 0 2
OK
127.0.0.1:6379> LRANGE feed 0 -1
1) "a"
2) "b"
3) "c"
```

如果区间完全在列表之外，`LTRIM` 会删除整个列表。裁剪只改变列表，不提供历史数据，需要保留的内容应先写入其他结构。

## 原子移动

`LMOVE source destination <LEFT|RIGHT> <LEFT|RIGHT>` 从源列表的一端弹出元素，并压入目标列表的一端，整个操作原子执行：

```text
127.0.0.1:6379> RPUSH queue "job:1" "job:2" "job:3"
(integer) 3
127.0.0.1:6379> LMOVE queue processing RIGHT LEFT
"job:1"
127.0.0.1:6379> LRANGE processing 0 -1
1) "job:1"
```

第一个方向表示从源列表的哪端弹出，第二个方向表示压入目标列表的哪端。`RPOPLPUSH` 是旧命令，自 Redis 6.2 起已废弃，等价的新写法是：

```text
LMOVE source destination RIGHT LEFT
```

可靠队列常把正在处理的任务移到 `processing` 列表。任务成功后执行 `LREM processing 1 "job:1"`。消费者在处理中崩溃时，任务仍留在 `processing` 中，维修进程可以扫描并重新入队。这个模式提供至少一次处理的机会，业务处理仍需幂等。

## 多列表弹出

`LMPOP numkeys key [key ...] <LEFT|RIGHT> [COUNT count]` 从第一个非空列表弹出元素。`numkeys` 是传入的列表数量：

```text
127.0.0.1:6379> LMPOP 2 queue:high queue:low LEFT COUNT 2
```

它按参数顺序选择非空列表，不会在多个列表间轮询。`BLMPOP timeout numkeys ...` 是阻塞版本，所有列表都为空时最多等待 `timeout` 秒；`0` 表示一直等待。

## 阻塞队列

`BLPOP key [key ...] timeout` 和 `BRPOP key [key ...] timeout` 在没有元素时阻塞当前连接，不占用轮询。

```text
127.0.0.1:6379> BLPOP queue 30
```

等待期间收到元素时，连接返回列表名和元素；等待超时返回 `(nil)`。`timeout` 为 `0` 表示无限等待。阻塞发生在连接级，其他客户端仍可访问这个列表。

`BLMOVE source destination <LEFT|RIGHT> <LEFT|RIGHT> timeout` 是带阻塞的原子移动。`BRPOPLPUSH` 已由它取代：

```text
BLMOVE queue processing RIGHT LEFT 30
```

这条命令从队列尾取最早进入的任务，压入处理列表头，最多等待 30 秒。`timeout` 是最大等待秒数，只有写成 `0` 才表示无限等待；等待超时返回 `(nil)`。

Redis 7.0 起，`BLPOP`、`BRPOP`、`BLMOVE` 等阻塞命令在 `MULTI` 事务中不会真正阻塞，而是立即返回空结果。这是避免事务持锁等待的设计。

## 批量移动与 LMOVEM

Redis 8.10 新增 `LMOVEM` 和阻塞版本 `BLMOVEM`，一次移动多个元素：

```text
LMOVEM source destination <LEFT|RIGHT> <LEFT|RIGHT>
  [COUNT count | EXACTLY exactly] [OBO | BULK]
```

- `COUNT count` 移动最多 `count` 个，元素不足时移动全部。
- `EXACTLY exactly` 要求源列表至少有指定数量，否则一个也不移动，返回 `(nil)`。
- `OBO` 逐个弹出并压入。
- `BULK` 整批移动并保持相对顺序。

不写数量与顺序块时，`LMOVEM` 等价于 `LMOVE`，返回只含一个元素的数组。使用数量块时，必须同时给出 `COUNT` 或 `EXACTLY`，以及 `OBO` 或 `BULK`。`BLMOVEM` 增加 `timeout` 参数：使用 `COUNT` 时只在源列表为空时阻塞，一旦有元素就移动最多 `count` 个；使用 `EXACTLY` 时在源列表少于请求数量时持续阻塞，满足数量后才原子移动。在 `MULTI` 事务或 Lua 脚本中，`BLMOVEM` 不阻塞，无法满足请求时立即返回 `(nil)`。

当源和目标相同时，`BULK` 相当于不改变顺序，`OBO` 会反转被移动的元素。这个差异适合原地重排小批次，操作前应在测试实例中验证顺序。

## 列表的编码与性能

小列表使用 listpack 紧凑编码，元素数量或总大小超过阈值后，现代 Redis 使用 quicklist 组织多个 listpack 节点。概念上可以按两端操作理解为链表式队列，但内部已不是每个元素一个节点的旧实现。

可通过以下命令查看配置和编码：

```text
127.0.0.1:6379> CONFIG GET list-max-listpack-size
127.0.0.1:6379> OBJECT ENCODING tasks
```

列表元素被完整取出时会占用网络和反序列化内存。一次 `LRANGE 0 -1` 拉取百万条元素可能阻塞服务器并撑满客户端缓冲区。按批次读取，或只保留固定窗口。

## 完整列表命令索引

Redis 8.12 的列表命令共 24 条：

| 命令 | 用途 |
| --- | --- |
| `LPUSH`、`RPUSH` | 从左侧或右侧压入元素 |
| `LPUSHX`、`RPUSHX` | 列表存在时压入 |
| `LPOP`、`RPOP` | 从左或右弹出一个或多个元素 |
| `LRANGE` | 按索引范围读取 |
| `LINDEX`、`LSET` | 读取或修改指定索引 |
| `LLEN` | 返回长度 |
| `LINSERT` | 在基准元素前后插入 |
| `LREM` | 删除指定值 |
| `LTRIM` | 保留指定区间 |
| `LPOS` | 查找元素位置 |
| `LMOVE` | 6.2+，原子移动一个元素 |
| `BLMOVE` | 6.2+，阻塞移动一个元素 |
| `RPOPLPUSH` | 旧移动命令，6.2 起废弃，使用 `LMOVE ... RIGHT LEFT` |
| `BRPOPLPUSH` | 旧阻塞移动命令，使用 `BLMOVE ... RIGHT LEFT timeout` |
| `LMPOP` | 7.0+，从多个列表弹出 |
| `BLMPOP` | 7.0+，阻塞地从多个列表弹出 |
| `LMOVEM` | 8.10+，批量原子移动 |
| `BLMOVEM` | 8.10+，阻塞批量原子移动 |
| `BLPOP`、`BRPOP` | 阻塞弹出左端或右端元素 |

## 常见错误

把列表当队列时，生产者和消费者应使用相反的一端。`LPUSH` 配 `RPOP` 是先进先出，`LPUSH` 配 `LPOP` 是后进先出。方向写反会导致任务顺序与预期不同。

`BLPOP` 超时返回 `(nil)` 属于正常结果，不是连接失败。消费者应在超时后继续循环，并设置退出条件，避免空转或永久挂起。

`BLMOVE` 超时同样不会移动元素。若消费者崩溃后任务留在处理列表，需要单独的恢复任务，将超过时限的消息重新放回队列，不能只依赖 Redis 自动归还。
