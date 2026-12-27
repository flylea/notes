# 第十四章 Redis 事务

Redis 事务通过 `MULTI`、`EXEC`、`DISCARD`、`WATCH` 和 `UNWATCH` 把一组命令排队并集中执行。事务与关系数据库事务有一个重要区别：Redis 不提供回滚。

## 开始、入队和执行

`MULTI` 开始事务，后续命令返回 `QUEUED`，表示已加入队列：

```text
127.0.0.1:6379> MULTI
OK
127.0.0.1:6379> SET order:1001:status "paid"
QUEUED
127.0.0.1:6379> INCR orders:paid:count
QUEUED
127.0.0.1:6379> EXEC
1) OK
2) (integer) 1
```

`EXEC` 按入队顺序执行全部命令，返回数组，每个元素对应一条命令的结果。`EXEC` 执行期间，其他客户端的命令不会插入到中间，整组命令作为一个隔离的执行单元。

事务包含的三个阶段是：开始事务、命令入队、执行事务。入队阶段只检查命令能否排队，并不真正修改数据。

## 取消事务

`DISCARD` 清空事务队列并退出事务状态：

```text
127.0.0.1:6379> MULTI
OK
127.0.0.1:6379> SET key "new"
QUEUED
127.0.0.1:6379> DISCARD
OK
127.0.0.1:6379> GET key
(nil)
```

`DISCARD` 后队列中的命令一条也不会执行。连接断开时，未执行的事务队列被丢弃。

## 入队错误与执行错误

Redis 区分两类错误。

第一类是入队阶段错误，例如命令名不存在、参数数量不对，或服务器在入队时检查到内存不足。Redis 2.6.5 起会记录错误，`EXEC` 返回：

```text
(error) EXECABORT Transaction discarded because of previous errors.
```

整个事务被拒绝执行。客户端看到入队命令没有返回 `QUEUED` 时，应停止发送后续命令并执行 `DISCARD`。

第二类是执行阶段错误。例如键是字符串，事务里却对其执行 `LPOP`：

```text
127.0.0.1:6379> SET a "hello"
OK
127.0.0.1:6379> MULTI
OK
127.0.0.1:6379> SET b "world"
QUEUED
127.0.0.1:6379> LPOP a
QUEUED
127.0.0.1:6379> SET c "done"
QUEUED
127.0.0.1:6379> EXEC
1) OK
2) (error) WRONGTYPE Operation against a key holding the wrong kind of value
3) OK
```

`SET b` 成功，`LPOP a` 失败，`SET c` 仍然执行。Redis 不会停止后续命令，也不会撤销已经完成的修改。

这种设计保证事务中的命令按顺序执行且中间不插入其他客户端请求，但不提供关系数据库那种“任一命令失败就全部回滚”的原子性。需要全部成功或全部不写的业务，要在命令发出前校验条件，或在应用层设计补偿。

## 乐观锁 WATCH

`WATCH key [key ...]` 在事务开始前监视一个或多个键。如果在 `EXEC` 前有命令修改了被监视的键，整个事务取消，`EXEC` 返回空结果（RESP2 为 null array，RESP3 为 null）。

```text
127.0.0.1:6379> SET stock 10
OK
127.0.0.1:6379> WATCH stock
OK
127.0.0.1:6379> GET stock
"10"
```

此时另一个客户端执行 `SET stock 9`，当前客户端继续：

```text
127.0.0.1:6379> MULTI
OK
127.0.0.1:6379> DECR stock
QUEUED
127.0.0.1:6379> EXEC
(nil)
```

`EXEC` 返回空结果，说明监视键已变化，事务没有执行。这实现了检查并设置（CAS）的乐观锁：发生冲突时重试，而不是提前加锁阻塞其他客户端。

事务内的命令在入队阶段不会触发自己的监视条件。如果当前连接在 `WATCH` 后、`EXEC` 前直接修改被监视键，也会导致事务取消。键因为过期或内存淘汰被删除，同样视为修改；Redis 6.0.9 之前过期键不触发此行为。

`UNWATCH` 清除当前连接的全部监视。`EXEC` 和连接关闭也会自动清除监视状态。重复调用 `WATCH` 会累加监视的键。

## 重试模式

使用 `WATCH` 时，事务可能因并发冲突返回空结果，应用需要重试：

```text
循环：
  1. WATCH key
  2. 读取并计算新值
  3. MULTI
  4. 写入新值
  5. EXEC
  6. 如果返回空结果，回到步骤 1
```

重试次数需要设置上限，并加入短暂退避，避免高竞争下持续占用 CPU。计算逻辑应在本地完成，不要在读取后把耗时任务放进事务。

Redis 8.4 起，字符串键可以直接使用 `SET ... IFEQ` 或 `DELEX ... IFEQ` 完成原子比较并写入或删除，不需要显式 `WATCH`：

```text
SET config:version "v2" IFEQ "v1"
```

`SET ... IFEQ` 这类值比较写入只适用于字符串；`DELEX ... IFEQ` 等带比较条件的删除也要求键是字符串，而不带比较条件的 `DELEX` 可以删除任意类型。跨多个键或多个数据结构的条件修改仍需 `WATCH`、Lua 或 Functions。

## 使用 WATCH 实现弹出

Redis 5.0 之前没有 `ZPOPMIN`，可以用 `WATCH` 实现安全的弹出：

```text
WATCH zset
element = ZRANGE zset 0 0
if element exists:
  MULTI
  ZREM zset element
  EXEC
else:
  UNWATCH
```

如果另一个客户端抢先修改了 `zset`，`EXEC` 失败并重试。Redis 8.12 已提供 `ZPOPMIN`、`ZMPOP` 等原子命令，新代码直接使用这些命令。

## 事务与脚本

Lua 脚本和 Redis Functions 也在服务器端原子执行，能够读取、计算并写入多个键。脚本比手动维护 `WATCH` 重试更简洁，常用于条件扣库存、释放锁和批量更新。

脚本执行期间会阻塞其他客户端命令，所以脚本必须短小。需要网络等待、外部接口或复杂计算时，不要在脚本中执行，改为应用层流程并设计幂等。

## 完整事务命令索引

Redis 8.12 的事务命令共 5 条：

| 命令 | 用途 |
| --- | --- |
| `MULTI` | 开始事务并进入排队状态 |
| `EXEC` | 按顺序执行队列中的命令 |
| `DISCARD` | 放弃事务并清空队列 |
| `WATCH` | 监视键，发生修改时取消事务 |
| `UNWATCH` | 清除当前连接的全部监视 |

## 常见错误

在事务中读回刚写入的值，会得到 `QUEUED` 而不是数据。事务命令直到 `EXEC` 才执行，所有读取也应在入队后由 `EXEC` 统一返回。

事务中某条命令失败后继续依赖后续结果，可能写入部分数据。先判断 `EXEC` 返回数组中的每个元素，遇到执行错误时按业务补偿逻辑处理。

在集群模式下，事务涉及的所有键必须在同一个哈希槽。否则 `EXEC` 返回 `CROSSSLOT` 错误。使用相同哈希标签，例如 `{order:1001}:items` 和 `{order:1001}:total`，把相关键固定到同一槽。

在事务中调用 `BLPOP`、`BRPOP` 等阻塞命令时，Redis 不会等待队列，立即返回空结果。阻塞消费应放在事务之外。
