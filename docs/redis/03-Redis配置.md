# 第三章 Redis 配置

Redis 可以不带配置文件启动，此时使用内置默认值。这种方式只适合测试和开发。长期运行的实例需要显式提供配置文件，通常命名为 `redis.conf`。

## 配置文件的变化

在 8.8 及其之前的 Redis 8.x 发行包中，有两份配置文件：

- `redis.conf`：只包含 Redis 服务端配置。
- `redis-full.conf`：包含服务端和 Search、Time series、probabilistic 数据结构、JSON 等组件配置，首行通过 `include redis.conf` 引入基础配置，并用 `loadmodule` 加载模块。

Redis 8.10 及以后只使用一个 `redis.conf`。如从源码构建时没有构建附加组件，也可以继续使用不加载模块的 `redis.conf`。

配置文件中的每条指令占一行：

```text
keyword argument1 argument2 ... argumentN
```

包含空格的参数用单引号或双引号包起来。双引号支持转义序列和 `\xhh` 十六进制字符。

```text
requirepass "hello world"
```

## 启动时指定配置

用文件启动：

```bash
$ redis-server /etc/redis/redis.conf
```

也可以在命令行覆盖配置。命令行参数与配置文件使用相同的名字，但前面要加两个连字符：

```bash
$ redis-server /etc/redis/redis.conf --port 6380 --replicaof 127.0.0.1 6379
```

这条命令启动 6380 端口的副本，并让它连接本机 6379 的主节点。命令行参数会生成临时内存配置，并与传入的配置文件合并。

## 查看和修改运行时配置

`CONFIG GET` 读取配置，参数支持模式匹配：

```text
127.0.0.1:6379> CONFIG GET loglevel
1) "loglevel"
2) "notice"
127.0.0.1:6379> CONFIG GET maxmemory*
```

`CONFIG SET` 在不重启服务的情况下修改支持动态调整的参数：

```text
127.0.0.1:6379> CONFIG SET loglevel warning
OK
127.0.0.1:6379> CONFIG GET loglevel
1) "loglevel"
2) "warning"
```

运行时修改只存在于当前进程的内存配置中，不会自动写回 `redis.conf`。服务重启后，Redis 会重新读取原文件。需要让修改持久生效时，可以手动编辑配置文件，或执行：

```text
127.0.0.1:6379> CONFIG REWRITE
OK
```

`CONFIG REWRITE` 要求启动时指定了配置文件，并且进程对文件有写权限。它会保留配置文件中的注释，只更新与当前值不一致的字段；恢复为默认值的字段不会主动写入文件。执行后仍应查看文件，确认没有误改主机地址、认证密码和数据目录。

`CONFIG RESETSTAT` 重置 `INFO` 中的统计计数，例如命令数和连接数。它不会重置键、内存占用和配置值。

## Redis 8.12.2 常用默认值

下面列出 Redis 8.12.2 官方配置文件的常用默认值。实际运行值可能被配置文件、命令行参数或 `CONFIG SET` 覆盖，查看实例时应使用 `CONFIG GET`。

### 网络与连接

| 配置 | 8.12.2 默认值 | 作用 |
| --- | --- | --- |
| `bind` | `127.0.0.1 -::1` | 监听本机 IPv4 和 IPv6 回环地址，`-` 前缀表示该地址绑定失败不阻止启动 |
| `protected-mode` | `yes` | 无可信网络保护且未配置访问控制时，只接受回环连接 |
| `port` | `6379` | TCP 监听端口，设为 `0` 可关闭 TCP |
| `timeout` | `0` | 客户端空闲多少秒后断开，`0` 表示不主动断开 |
| `tcp-keepalive` | `300` | TCP keepalive 探测间隔，单位为秒 |
| `maxclients` | `10000` | 允许的最大客户端连接数，受系统文件描述符限制 |

### 进程、日志与数据库

| 配置 | 8.12.2 默认值 | 作用 |
| --- | --- | --- |
| `daemonize` | `no` | 是否转入后台运行；容器和 systemd 托管时保持 `no` |
| `pidfile` | `/var/run/redis_6379.pid` | 后台模式写入进程号的路径 |
| `loglevel` | `notice` | 日志级别，可选 `debug`、`verbose`、`notice`、`warning` |
| `logfile` | `""` | 空字符串表示写到标准输出 |
| `databases` | `16` | 独立逻辑数据库数量，编号从 `0` 开始 |

`databases` 只适用于单机或主从模式，Redis Cluster 只使用数据库 0。

### 快照与 RDB

| 配置 | 8.12.2 默认值 | 作用 |
| --- | --- | --- |
| `save` | `3600 1 300 100 60 10000` | 在指定秒数内达到指定写入次数时自动生成快照 |
| `rdbcompression` | `yes` | 对 RDB 中的字符串使用 LZF 压缩 |
| `dbfilename` | `dump.rdb` | RDB 文件名 |
| `dir` | `./` | 工作目录，RDB 和 AOF 相对路径基于此目录 |

`save` 可以出现多次，任一条件满足即触发。官方 8.12.2 配置文件用注释说明上述三组默认条件，并以注释示例 `save 3600 1 300 100 60 10000` 展示如何显式设置。空字符串 `save ""` 表示关闭自动快照，但手动 `SAVE` 和 `BGSAVE` 仍可使用。

### AOF

| 配置 | 8.12.2 默认值 | 作用 |
| --- | --- | --- |
| `appendonly` | `no` | 是否启用 AOF |
| `appendfilename` | `"appendonly.aof"` | AOF 基础文件名 |
| `appenddirname` | `"appendonlydir"` | Redis 7.0+ 多部分 AOF 的目录名 |
| `appendfsync` | `everysec` | `always` 每条写入后同步，`everysec` 每秒同步，`no` 交给操作系统 |
| `no-appendfsync-on-rewrite` | `no` | 重写期间是否暂停 `fsync` |
| `auto-aof-rewrite-percentage` | `100` | AOF 增长到上次重写大小的 200% 时触发重写 |
| `auto-aof-rewrite-min-size` | `64mb` | AOF 小于该值时不会自动重写 |
| `aof-use-rdb-preamble` | `yes` | 重写后的 AOF 使用 RDB 格式作为基础部分 |

Redis 7.0 起，AOF 由一个基础文件和多个增量文件组成，统一放在 `appendonlydir` 中，由 manifest 文件管理。备份时不能只复制一个 `.aof` 文件。

### 内存与淘汰

| 配置 | 8.12.2 默认值 | 作用 |
| --- | --- | --- |
| `maxmemory` | `0` | 不限制内存使用；实际可用内存还受系统和容器限制 |
| `maxmemory-policy` | `noeviction` | 内存达到上限时拒绝写入，不自动淘汰 |

缓存实例常用 `maxmemory 2gb` 配合 `maxmemory-policy allkeys-lru`。这样在达到上限后可以淘汰任意键，键不需要逐个设置 TTL。只希望淘汰有 TTL 的键时，使用 `volatile-lru`、`volatile-lfu` 或 `volatile-ttl`。

容器中设置 `maxmemory` 时，要留出内存给客户端缓冲区、复制积压区、AOF 缓冲区和进程开销，不能把容器限制全部分配给数据集。

### 复制

| 配置 | 8.12.2 默认值 | 作用 |
| --- | --- | --- |
| `replica-read-only` | `yes` | 副本默认拒绝写入 |
| `repl-diskless-sync` | `yes` | 使用无盘方式把 RDB 发送给副本 |
| `repl-diskless-sync-delay` | `5` | 等待更多副本连接后开始同步的秒数 |

主节点的 `replicaof` 默认为空，表示不连接主节点。配置主从关系可用 `replicaof <host> <port>`，Redis 5 之前使用的 `slaveof` 仍可作为兼容别名。

### 性能与编码阈值

| 配置 | 8.12.2 默认值 | 作用 |
| --- | --- | --- |
| `hash-max-listpack-entries` | `512` | 哈希字段少于该值时使用紧凑编码 |
| `hash-max-listpack-value` | `64` | 哈希字段值超过该字节数时转换为哈希表 |
| `list-max-listpack-size` | `-2` | 列表紧凑编码的容量策略，负数表示按字节上限计算 |
| `set-max-intset-entries` | `512` | 纯整数集合使用 intset 的成员上限 |
| `set-max-listpack-entries` | `128` | 非整数小集合使用 listpack 的成员上限 |
| `set-max-listpack-value` | `64` | 集合成员超过该字节数时转换为哈希表 |
| `zset-max-listpack-entries` | `128` | 有序集合使用 listpack 的成员上限 |
| `zset-max-listpack-value` | `64` | 有序集合成员超过该字节数时转换为跳表 |
| `slowlog-log-slower-than` | `10000` | 慢日志阈值，单位为微秒，即 10 毫秒 |
| `slowlog-max-len` | `128` | 慢日志保留条数 |
| `activerehashing` | `yes` | 后台逐步重新哈希 |
| `hz` | `10` | 后台任务每秒执行次数 |

这些阈值控制内存编码，不改变命令语义。哈希表、跳表等编码在大数据量下查询更稳定；小对象使用 listpack 或 intset 可以节省内存。

## 配置分组

`redis.conf` 按功能分为多个区段：网络、通用、快照、复制、安全、客户端、内存管理、AOF、Lua 脚本、集群和慢日志。修改前先读原文件注释，因为注释会随版本更新，包含各参数的约束和组合关系。

不要照搬旧版本博客中的整段配置。Redis 2.x 和 3.x 中的 `vm-enabled`、`vm-swap-file`、`vm-page-size` 等虚拟内存配置已经移除；`hash-max-zipmap-entries`、`hash-max-zipmap-value` 等名字也已改为 `hash-max-listpack-*`。旧配置出现在当前版本中会导致启动失败或配置不生效。

## 修改配置的安全流程

修改网络、认证、TLS 和目录前先查看当前值：

```text
127.0.0.1:6379> CONFIG GET bind protected-mode port
127.0.0.1:6379> CONFIG GET dir dbfilename appendonly appenddirname
```

涉及 `bind`、`protected-mode` 和 TLS 的变更可能立刻切断已有连接。执行前保留一个本地终端和回滚文件，修改后用新连接执行 `PING` 验证。通过 `CONFIG SET` 做过临时修改时，记得同步到配置文件；需要永久保存时执行 `CONFIG REWRITE`，并重新检查文件权限和内容。

## 配置错误排查

服务器启动时报 `Bad directive or wrong number of arguments`，说明参数名拼错、参数数量不对，或该指令已从当前版本移除。对照同版本 `redis.conf` 和 `CONFIG GET` 检查。

修改配置后服务无法启动，先用前台模式运行，确认具体报错：

```bash
$ redis-server /etc/redis/redis.conf
```

如果错误由权限引起，检查 `logfile`、`dir`、TLS 证书和 ACL 文件的读写权限。恢复时换回备份配置，确认服务能够启动，再逐项应用变更。
