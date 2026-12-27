# 第十七章 Redis 服务器

Redis 服务器命令用于查看运行状态、修改配置、管理持久化、检查慢操作、诊断内存和延迟，以及控制主从和集群状态。多数命令属于管理操作，生产环境应通过 ACL 限制普通应用访问。

## 查看服务器信息

`INFO [section ...]` 返回服务器指标：

```text
127.0.0.1:6379> INFO
127.0.0.1:6379> INFO server memory persistence replication
127.0.0.1:6379> INFO all
```

常用区段：

| 区段 | 主要内容 |
| --- | --- |
| `server` | 版本、运行模式、进程 ID、端口、配置文件、启动时间 |
| `clients` | 连接数、阻塞客户端、跟踪客户端、输入输出缓冲 |
| `memory` | 已用内存、峰值、碎片率、淘汰统计、复制积压区 |
| `persistence` | RDB 和 AOF 状态、最近保存结果、重写进度 |
| `stats` | 命令数、命中率、网络输入输出、过期和淘汰数量 |
| `replication` | 主从角色、副本连接、复制偏移和积压区 |
| `cpu` | 主进程和子进程 CPU 时间 |
| `commandstats` | 各命令调用次数、耗时和失败次数 |
| `latencystats` | 各命令延迟分布，需启用延迟跟踪 |
| `errorstats` | 按错误类型统计的错误数量 |
| `cluster` | 集群启用状态和节点信息 |
| `keyspace` | 每个数据库的键数量、过期键数量和平均 TTL |

`INFO` 不传参数返回常用区段，`INFO all` 包含更多区段，`INFO everything` 还包含模块自定义区段。字段会随版本增加或改名，监控解析应按字段名处理并留意升级变化。

`DBSIZE` 返回当前数据库的键数量，`LASTSAVE` 返回上次成功保存的 Unix 时间戳，`TIME` 返回服务器当前秒和微秒时间。

## 配置与统计重置

`CONFIG GET`、`CONFIG SET`、`CONFIG REWRITE` 和 `CONFIG RESETSTAT` 在第三章已介绍。`CONFIG RESETSTAT` 归零 `INFO` 中的命令计数、连接和网络统计，不影响数据集和配置。

修改参数前先用 `CONFIG GET` 记录当前值。需要回滚时恢复旧值，并确认是否执行了 `CONFIG REWRITE`。

## 数据保存与清空

`SAVE` 在当前进程同步生成 RDB，期间会阻塞所有客户端。`BGSAVE` 在后台子进程生成快照，返回 `Background saving started`。

```text
127.0.0.1:6379> BGSAVE
Background saving started
```

`BGSAVE SCHEDULE` 在已有子进程执行保存或 AOF 重写时安排后续执行。`BGREWRITEAOF` 在后台重写 AOF，减少历史冗余命令。

`FLUSHDB [ASYNC|SYNC]` 删除当前数据库全部键，`FLUSHALL [ASYNC|SYNC]` 删除所有逻辑数据库的键。`SWAPDB db1 db2` 交换两个逻辑数据库的数据。

这些命令会删除数据。执行前确认连接的主机、端口、数据库和权限，并确认已有可恢复备份。`ASYNC` 把内存释放放到后台，逻辑上仍会立即清空数据。

`SHUTDOWN [NOSAVE|SAVE] [NOW] [FORCE] [ABORT]` 关闭服务器。`SAVE` 在关闭前保存，`NOSAVE` 不保存，`NOW` 不等待保存完成，`FORCE` 忽略保存失败。`ABORT` 取消正在等待的关闭流程。

生产环境优先使用 `SHUTDOWN SAVE` 或服务管理器停止，避免直接 `kill -9`。

## 服务器与客户端诊断

`CLIENT LIST`、`CLIENT INFO`、`CLIENT KILL` 和 `CLIENT PAUSE` 在第十六章已介绍。`MONITOR` 实时打印服务器收到的命令：

```text
127.0.0.1:6379> MONITOR
OK
```

`MONITOR` 会显示命令和参数，可能泄露密码、令牌和个人数据；它会增加 CPU 和网络开销，只应在短时间排错时启用。生产环境应限制 ACL 对 `MONITOR` 的访问。

`ROLE` 返回实例角色（主节点、副本或哨兵辅助信息），`REPLICAOF host port` 让实例成为指定主节点的副本，`REPLICAOF NO ONE` 取消复制并提升为主节点。Redis 5 之前的 `SLAVEOF` 仍作为兼容命令存在。

`FAILOVER` 用于协调 Redis 主从实例的故障转移，支持 `TO`、`ABORT` 和 `TIMEOUT`。生产故障转移通常由 Sentinel 或 Cluster 管理，不应随意手动执行。

## 慢日志

慢日志记录超过阈值的命令，默认阈值为 10,000 微秒（10 毫秒），只保存命令执行阶段，不包含排队和网络等待时间：

```text
127.0.0.1:6379> SLOWLOG GET 10
127.0.0.1:6379> SLOWLOG LEN
127.0.0.1:6379> SLOWLOG RESET
```

`SLOWLOG GET [count]` 返回最近记录，包括命令 ID、时间戳、耗时、参数和客户端地址。`SLOWLOG RESET` 清空记录。

配置项：

```text
CONFIG GET slowlog-log-slower-than slowlog-max-len
```

把阈值设为 `-1` 关闭慢日志，设为 `0` 记录所有命令。高流量实例应同时调整最大长度，避免记录列表占用过多内存。

## 延迟监控

Redis 提供延迟监控和延迟直方图：

```text
127.0.0.1:6379> LATENCY LATEST
127.0.0.1:6379> LATENCY HISTORY event
127.0.0.1:6379> LATENCY DOCTOR
127.0.0.1:6379> LATENCY HISTOGRAM get set
127.0.0.1:6379> LATENCY RESET
```

`LATENCY LATEST` 显示最新延迟事件，`LATENCY HISTORY` 返回事件历史采样，`LATENCY GRAPH` 输出可读图形，`LATENCY DOCTOR` 给出文字诊断，`LATENCY HISTOGRAM` 显示命令延迟分布。

延迟事件与慢日志不同：慢日志关注单条命令耗时，延迟监控记录 fork、AOF 同步、过期清理等使整个事件循环停顿的事件。需要开启延迟跟踪和设置 `latency-monitor-threshold`。

## 内存诊断

```text
127.0.0.1:6379> MEMORY USAGE key
127.0.0.1:6379> MEMORY STATS
127.0.0.1:6379> MEMORY DOCTOR
127.0.0.1:6379> MEMORY MALLOC-STATS
127.0.0.1:6379> MEMORY PURGE
```

- `MEMORY USAGE key [SAMPLES count]` 估算键及其值的内存。
- `MEMORY STATS` 返回内存分配器、数据集、客户端缓冲和碎片等详细统计。
- `MEMORY DOCTOR` 给出内存问题诊断。
- `MEMORY MALLOC-STATS` 返回分配器内部统计。
- `MEMORY PURGE` 请求分配器把可释放页还给操作系统。

`MEMORY PURGE` 只释放分配器允许归还的页，不能替代删除数据，也不保证 `used_memory_rss` 立刻下降到数据大小。

结合 `INFO memory` 的 `used_memory`、`used_memory_rss`、`mem_fragmentation_ratio`、`maxmemory` 和 `evicted_keys` 判断内存压力。`used_memory_rss` 高于数据内存可能来自碎片、客户端缓冲、复制积压区或分配器缓存。

## 热点键与对象统计

Redis 8.6 起提供 `HOTKEYS` 跟踪热点键：

```text
127.0.0.1:6379> HOTKEYS START METRICS 10 CPU NET COUNT 5 DURATION 60
127.0.0.1:6379> HOTKEYS GET
127.0.0.1:6379> HOTKEYS STOP
127.0.0.1:6379> HOTKEYS RESET
```

`METRICS count` 指定采集指标数量，可选择 `CPU`、`NET`，`COUNT` 指定返回前多少个键，`DURATION` 指定采样时长，`SAMPLE` 指定采样比例，`SLOTS` 限定槽位范围。`HOTKEYS GET` 读取结果，`HOTKEYS RESET` 释放统计资源。

热点键命令会增加监控开销，只在定位热点或压测时短时间开启。没有热点键功能需求时，使用 `INFO commandstats` 和慢日志也能发现部分异常。

## 模块、命令与集群信息

`MODULE LIST` 查看加载的模块，`MODULE LOAD` 加载模块，`MODULE LOADEX` 带配置参数加载，`MODULE UNLOAD` 卸载模块。卸载正在使用的模块会影响依赖命令，操作前要确认模块无活跃键。

`COMMAND`、`COMMAND COUNT`、`COMMAND DOCS`、`COMMAND INFO`、`COMMAND LIST` 和 `COMMAND GETKEYS` 查询命令元数据，在第五章已介绍。

`CLUSTER INFO`、`CLUSTER NODES`、`CLUSTER SLOTS`、`CLUSTER SHARDS` 等集群子命令由第二十五章说明。`CLUSTER` 命令在单机模式下会返回集群未启用的错误。

## 服务器命令分组索引

Redis 8.12 的服务器命令共 73 条，可分为以下功能组：

| 功能组 | 相关命令 |
| --- | --- |
| ACL | `ACL CAT`、`ACL DELUSER`、`ACL DRYRUN`、`ACL GENPASS`、`ACL GETUSER`、`ACL LIST`、`ACL LOAD`、`ACL LOG`、`ACL SAVE`、`ACL SETUSER`、`ACL USERS`、`ACL WHOAMI` |
| 配置 | `CONFIG GET`、`CONFIG SET`、`CONFIG REWRITE`、`CONFIG RESETSTAT` |
| 持久化 | `SAVE`、`BGSAVE`、`BGREWRITEAOF`、`LASTSAVE`、`BACKUP START`、`BACKUP SEAL`、`BACKUP LIST`、`BACKUP STATUS`、`BACKUP CLEANUP`、`BACKUP ABORT` |
| 数据库清理 | `DBSIZE`、`FLUSHDB`、`FLUSHALL`、`SWAPDB` |
| 连接与诊断 | `INFO`、`TIME`、`MONITOR`、`LATENCY DOCTOR`、`LATENCY GRAPH`、`LATENCY HISTOGRAM`、`LATENCY HISTORY`、`LATENCY LATEST`、`LATENCY RESET`、`SLOWLOG GET`、`SLOWLOG LEN`、`SLOWLOG RESET` |
| 内存统计 | `MEMORY DOCTOR`、`MEMORY MALLOC-STATS`、`MEMORY PURGE`、`MEMORY STATS`、`MEMORY USAGE` |
| 热点键 | `HOTKEYS`、`HOTKEYS GET`、`HOTKEYS RESET`、`HOTKEYS START`、`HOTKEYS STOP` |
| 模块与命令 | `MODULE LIST`、`MODULE LOAD`、`MODULE LOADEX`、`MODULE UNLOAD`、`COMMAND`、`COMMAND COUNT`、`COMMAND DOCS`、`COMMAND GETKEYS`、`COMMAND GETKEYSANDFLAGS`、`COMMAND INFO`、`COMMAND LIST` |
| 复制与故障转移 | `ROLE`、`REPLICAOF`、`SLAVEOF`、`PSYNC`、`REPLCONF`、`SYNC`、`FAILOVER` |
| 其他 | `LOLWUT`、`SHUTDOWN`、`RESTORE-ASKING` |

## 常见运维错误

看到 `used_memory` 上升就判断发生内存泄漏，容易误判。先看 `used_memory_dataset`、客户端缓冲、复制积压、AOF 缓冲和碎片，再对比峰值和淘汰统计。

`BGSAVE` 返回错误或 `rdb_last_bgsave_status:err`，先检查磁盘空间、目录权限和 fork 内存。持久化失败可能阻止写入，具体由 `stop-writes-on-bgsave-error` 控制。

`slowlog` 没有记录，检查阈值是否为 `-1`、命令是否真的超过阈值。`SLOWLOG` 只记录执行时间，阻塞网络或客户端等待不会出现在其中。

`MONITOR` 输出过多时立即关闭，避免日志刷屏和性能下降。需要追踪单类命令时，使用 `CLIENT LIST`、`COMMANDSTATS`、慢日志和延迟监控组合判断。
