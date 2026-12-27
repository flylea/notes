# 第二十章 Redis 数据备份与恢复

Redis 的数据安全依赖持久化、复制和备份共同配合。持久化保证重启后能加载数据，复制提供在线副本，备份则把某一时刻的文件复制到独立存储，防止实例、主机或磁盘故障导致数据全部丢失。

## 两种持久化方式

Redis 提供以下组合：

| 方式 | 工作内容 | 主要取舍 |
| --- | --- | --- |
| RDB | 按时间点生成二进制快照 | 文件紧凑、恢复快，可能丢失最近几分钟写入 |
| AOF | 记录改变数据的写命令，重启时重放 | 默认每秒同步，最多可能丢失约 1 秒写入，文件较大 |
| 无持久化 | 只保存在内存 | 适合可重建缓存，重启即丢 |
| RDB + AOF | 同时保留快照和日志 | 数据保障更强，需要更多磁盘和 IO |

默认配置关闭 AOF，启用 RDB 自动保存。需要像数据库一样保护数据时，官方建议同时使用 RDB 和 AOF。两者同时启用且都正常时，Redis 重启优先使用 AOF 恢复，因为 AOF 通常包含更完整的近期写入。

## RDB 快照

`SAVE` 在当前进程同步保存 RDB，期间阻塞客户端；`BGSAVE` 创建子进程在后台保存：

```text
127.0.0.1:6379> BGSAVE
Background saving started
```

后台保存利用写时复制，父进程继续处理请求。数据集很大时，`fork()` 本身仍可能短暂阻塞，且父进程写入期间会复制内存页，增加内存占用。

自动保存使用 `save` 配置，例如：

```text
save 3600 1 300 100 60 10000
```

任一条件满足时触发快照：3600 秒内至少 1 次修改，或 300 秒内至少 100 次修改，或 60 秒内至少 10,000 次修改。`save ""` 关闭自动 RDB，但手动 `SAVE`、`BGSAVE` 仍可用。

RDB 文件位置由 `dir` 和 `dbfilename` 决定：

```text
127.0.0.1:6379> CONFIG GET dir dbfilename
1) "dir"
2) "/var/lib/redis"
3) "dbfilename"
4) "dump.rdb"
```

完整路径是 `dir` 下的 `dbfilename`，不一定是 Redis 安装目录。保存时先写临时文件，完成后原子改名，所以运行期间复制 RDB 文件通常得到上一个完整快照。

`INFO persistence` 查看 `rdb_bgsave_in_progress`、`rdb_last_bgsave_status` 和最近保存时间。`LASTSAVE` 返回上次成功保存的时间戳。

## AOF 日志

启用 AOF：

```text
appendonly yes
appendfilename "appendonly.aof"
appenddirname "appendonlydir"
appendfsync everysec
```

`appendfsync` 有三种策略：

| 策略 | 行为 | 数据丢失窗口 |
| --- | --- | --- |
| `always` | 每次写入批次同步到磁盘 | 最小，但吞吐最低 |
| `everysec` | 每秒同步一次，默认值 | 故障时可能丢失约 1 秒 |
| `no` | 交给操作系统决定同步时机 | 丢失窗口最大，性能优先 |

Redis 7.0 起使用多部分 AOF（multi-part AOF）。AOF 目录中有一个基础文件（RDB 或 AOF 格式）、一个或多个增量文件，以及记录文件清单和顺序的 manifest 文件。新增只在增量文件追加，重写时生成新的基础文件和增量文件，最后原子切换 manifest。

AOF 变大后，`BGREWRITEAOF` 在后台生成重建当前数据集所需的最小命令集合：

```text
127.0.0.1:6379> BGREWRITEAOF
Background append only file rewriting started
```

自动重写由 `auto-aof-rewrite-percentage` 和 `auto-aof-rewrite-min-size` 控制。默认 AOF 小于 64 MB 不自动重写；达到上次重写大小两倍时触发。重写失败会按退避策略重试，避免反复 fork。

## 从 RDB 切换到 AOF

只修改配置文件并重启会导致新启动时找不到可用 AOF，可能丢失数据。正确流程是在线开启 AOF：

```text
127.0.0.1:6379> CONFIG SET appendonly yes
127.0.0.1:6379> CONFIG SET save ""
127.0.0.1:6379> CONFIG REWRITE
```

在线开启会触发 AOF 重写，把当前数据集写进 AOF。等待 `INFO persistence` 中 `aof_rewrite_in_progress` 和 `aof_rewrite_scheduled` 都为 0，并确认 `aof_last_bgrewrite_status:ok`，再重启验证。

## AOF 损坏与截断

服务器崩溃或磁盘写满可能导致 AOF 末尾半条命令。新版 Redis 在 `aof-load-truncated yes` 时通常会忽略末尾不完整命令并启动，日志会说明截断了文件。需要严格失败时改为 `no`，让服务器拒绝加载并报警。

日志格式中间出现非法字节时，Redis 会拒绝启动。处理前先复制 AOF 目录，再检查：

```bash
$ redis-check-aof /var/lib/redis/appendonlydir/appendonly.aof.manifest
$ redis-check-aof --fix /var/lib/redis/appendonlydir/appendonly.aof.manifest
```

`--fix` 会丢弃从错误位置到文件末尾的数据，可能造成大量丢失。先备份原始文件并评估损失，修复后启动并核对键数量和关键数据。

## 手动备份 RDB

运行中的 RDB 可以直接复制，因为 Redis 只在快照完成后原子替换文件。流程：

```bash
$ redis-cli BGSAVE
$ redis-cli INFO persistence
$ redis-cli CONFIG GET dir dbfilename
$ cp /var/lib/redis/dump.rdb /backup/redis/dump-2026-12-27-1200.rdb
```

确认 `rdb_bgsave_in_progress:0` 和 `rdb_last_bgsave_status:ok` 后再复制。复制完成后把备份传到另一台主机或对象存储，并定期演练恢复。只在本机保留一份备份无法抵御磁盘和主机损坏。

## 手动备份 AOF

Redis 7.0 起 AOF 是一个目录，备份时必须复制整个 `appenddirname`，只复制 `.aof` 文件可能缺少基础文件或 manifest。

重写期间复制目录可能得到不一致文件，因此先关闭自动重写并等待进行中的重写结束：

```text
127.0.0.1:6379> CONFIG GET auto-aof-rewrite-percentage
127.0.0.1:6379> CONFIG SET auto-aof-rewrite-percentage 0
127.0.0.1:6379> INFO persistence
```

确认 `aof_rewrite_in_progress` 为 0 后，复制整个目录：

```bash
$ tar -czf /backup/redis/aof-2026-12-27-1200.tar.gz \
  /var/lib/redis/appendonlydir
```

复制完成后恢复原来的自动重写百分比。也可以在关闭重写期间先创建硬链接，复制硬链接文件，再立即恢复自动重写，减少重写关闭窗口。备份期间禁止手动 `BGREWRITEAOF`。

## Redis 8.10 在线备份命令

Redis 8.10 起提供 `BACKUP` 命令族，无需手动关闭重写即可生成可由 Redis 恢复的文件集合。备份使用多部分 AOF 格式，由三个文件组成：

- BASE：某个时间点的快照。
- INCR：BASE 之后继续写入的增量。
- Manifest：描述 BASE、INCR 和顺序的独立清单。

备份目录由 `backupdirname` 指定，默认 `backupdir`，相对于 `dir` 解析；该配置只能在启动时设置。`backup-sealed-ttl` 控制封存后自动清理的时间，默认 0 表示不自动清理。

典型流程：

```text
127.0.0.1:6379> BACKUP START
127.0.0.1:6379> BACKUP STATUS
127.0.0.1:6379> BACKUP LIST
127.0.0.1:6379> BACKUP SEAL
127.0.0.1:6379> BACKUP LIST
```

`BACKUP START` 产生 BASE 并打开增量写入；`BACKUP LIST` 返回已经固定的不可变文件路径，可以先复制 BASE；`BACKUP SEAL` 冻结备份，写入 INCR 的硬链接和 manifest。封存后再执行 `BACKUP LIST` 获取全部文件，复制到备份存储后执行 `BACKUP CLEANUP` 清理并释放文件。

`BACKUP STATUS` 查看当前状态，`BACKUP ABORT` 取消尚未封存的备份。备份文件不随实例删除自动清理，封存后仍占用磁盘，复制完成后要执行清理。

## 恢复 RDB

恢复 RDB 前先停止写入并关闭 Redis，避免旧进程覆盖恢复文件：

```bash
$ redis-cli SHUTDOWN SAVE
$ cp /var/lib/redis/dump.rdb /var/lib/redis/dump.rdb.before-restore
$ cp /backup/redis/dump-2026-12-27-1200.rdb /var/lib/redis/dump.rdb
$ chown redis:redis /var/lib/redis/dump.rdb
$ redis-server /etc/redis/redis.conf
```

确认配置中的 `dir`、`dbfilename` 与恢复文件路径一致，文件权限允许 Redis 用户读取。启动后检查日志、`DBSIZE`、关键键和 `INFO persistence`。如果同时启用了 AOF，Redis 可能优先加载 AOF，必须同步处理 AOF，或临时用 `preload-file` 加载指定 RDB。

## 恢复 AOF

恢复多部分 AOF 时，保留原始 AOF 目录备份，再把备份的 `appendonlydir` 整体放回配置的 `dir` 下，保持 manifest 和各文件名一致。启动前确认 `appendonly yes`，启动后等待加载完成并检查数据。

不要只放回某个增量文件，也不要修改 manifest 中的文件名。若目标版本与备份版本不同，先在隔离实例验证能否加载。

Redis 8.10 起可以用启动配置 `preload-file` 加载指定 RDB 或备份 manifest：

```text
preload-file aof:/tmp/restore-backup/appendonly.aof.manifest
```

或加载指定 RDB：

```text
preload-file rdb:/tmp/backup-to-recover.rdb
```

设置 `preload-file` 后，Redis 只加载指定文件及其关联文件，跳过正常配置的 `appenddirname` 和 `dump.rdb` 加载。目标文件缺失或加载失败时启动中止。恢复完成后移除该配置，回到正常持久化方式。

## 备份策略

至少保留每小时和每日两个级别的快照，并按时间命名。定期把备份复制到不同主机或对象存储，校验文件大小和摘要。备份的价值在于可恢复，应该定期在隔离环境演练恢复并记录耗时。

备份文件可能包含密码、令牌和个人数据。传输和存储时应加密，限制 ACL 和文件权限，防止通过 `MONITOR`、日志或备份下载泄露。

## 常见错误

`MISCONF Redis is configured to save RDB snapshots, but it's currently unable to persist to disk` 表示后台保存失败，Redis 默认停止写入以防数据继续丢失。检查磁盘空间、目录权限和 fork 失败日志；确认原因并恢复保存后，写入才会继续。

把 `dir` 当成安装目录，恢复文件放错位置，启动后仍然看到旧数据。恢复前一定要执行 `CONFIG GET dir dbfilename` 或查看启动配置。

只备份 `appendonly.aof` 单文件，在 Redis 7.0+ 会漏掉基础文件、增量文件或 manifest。备份和恢复都以整个 AOF 目录为单位。

备份文件留在同一磁盘上，主机故障时一起丢失。备份必须复制到独立故障域，并定期验证能否恢复。
