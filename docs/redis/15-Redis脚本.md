# 第十五章 Redis 脚本

Redis 允许在服务器端执行自定义逻辑。常用方式有两种：从 Redis 2.6 起提供的 Lua 脚本 `EVAL`，以及从 Redis 7.0 起提供的 Redis Functions。两者都在服务端原子执行，执行期间会阻塞其他客户端的普通命令。

## 最基础的 Lua 脚本

`EVAL script numkeys key [key ...] arg [arg ...]` 执行一段 Lua 代码：

```text
127.0.0.1:6379> EVAL "return {KEYS[1],KEYS[2],ARGV[1],ARGV[2]}" 2 key1 key2 first second
1) "key1"
2) "key2"
3) "first"
4) "second"
```

`numkeys` 是后面键参数的数量，这里是 2。`KEYS` 数组包含 `key1`、`key2`，`ARGV` 数组包含其余普通参数 `first`、`second`。Lua 表返回给客户端时转换为数组回复。

脚本不需要定义函数，整段代码就是一次执行体。Redis 内嵌的是 Lua 5.1，不支持较新 Lua 版本的语法。

## 参数化与键访问规则

不要把用户输入直接拼进脚本文本。参数通过 `KEYS` 和 `ARGV` 传入：

```text
EVAL "return redis.call('SET', KEYS[1], ARGV[1])" 1 config:mode "read-only"
```

脚本访问的所有键必须通过 `KEYS` 显式传入。脚本不应根据数据库里的值或用户输入动态拼接键名。Redis Cluster 需要根据 `KEYS` 判断槽位和路由，动态键无法保证节点执行正确。

Cluster 中，脚本访问的所有键必须属于同一哈希槽。键名可以用共享哈希标签固定槽：

```text
{user:1001}:profile
{user:1001}:settings
```

## redis.call 与 redis.pcall

Lua 脚本通过 `redis.call()` 或 `redis.pcall()` 调用 Redis 命令。

`redis.call()` 遇到运行时错误会直接中止脚本，并把错误返回客户端：

```lua
return redis.call('INCR', KEYS[1])
```

`redis.pcall()` 把错误作为 Lua 表返回，脚本可以捕获并处理：

```lua
local result = redis.pcall('INCR', KEYS[1])
if result.err then
  return redis.error_reply(result.err)
end
return result
```

两者都要求命令和参数正确。语法错误、错误参数数量或违反集群约束的错误不能靠 `pcall` 绕过，应在脚本上线前检查。

## 原子执行与阻塞

脚本执行期间，Redis 把它视为一个原子操作，其他客户端的命令不会插入执行过程。脚本读到的数据在执行结束前不会被其他客户端改写。

原子性以阻塞为代价。脚本运行越久，所有客户端等待越久。Redis 默认把约 5 秒执行时间视为慢脚本阈值，由 `busy-reply-threshold` 控制。超过阈值后：

- Redis 在日志中记录慢脚本。
- 对其他客户端的普通命令返回 `BUSY`。
- 只读脚本可以用 `SCRIPT KILL` 终止。
- 已经执行过写操作的脚本不能安全终止；需要停止服务时只能使用 `SHUTDOWN NOSAVE`，可能丢失未保存的数据。

脚本里不要写无限循环、超大遍历或大量随机数生成。需要海量计算时，把计算移到应用服务器。

## 脚本缓存与 EVALSHA

每次 `EVAL` 都会发送完整脚本。Redis 会把执行过的脚本按 SHA1 摘要缓存到服务端，可以用 `SCRIPT LOAD` 预先加载：

```text
127.0.0.1:6379> SCRIPT LOAD "return redis.call('GET', KEYS[1])"
"d3c21d0c2b9ca22f82737626a27bcaf5d288f99f"
127.0.0.1:6379> EVALSHA d3c21d0c2b9ca22f82737626a27bcaf5d288f99f 1 greeting
```

`SCRIPT LOAD` 只编译并加入缓存，不执行脚本，返回 SHA1 字符串。`EVALSHA` 按摘要执行，减少网络传输。

脚本缓存是临时状态，不写入 RDB 或 AOF。服务器重启、故障转移到副本、执行 `SCRIPT FLUSH` 后缓存会丢失。`EVALSHA` 找不到脚本时返回：

```text
(error) NOSCRIPT No matching script. Please use EVAL.
```

客户端应在捕获 `NOSCRIPT` 后调用 `SCRIPT LOAD`，再重试 `EVALSHA`。许多客户端库已经内置自动加载逻辑。在管道或 `MULTI` 中遇到 `NOSCRIPT` 不能动态恢复，发送前应确保脚本已经加载。

`SCRIPT EXISTS sha1 [sha1 ...]` 检查脚本是否存在，`SCRIPT FLUSH [ASYNC|SYNC]` 清空缓存，`SCRIPT KILL` 终止当前只读脚本，`SCRIPT DEBUG` 控制 Lua 调试器。

只读脚本使用 `EVAL_RO` 或 `EVALSHA_RO`，可以在只读副本上执行，并且总是允许 `SCRIPT KILL`。脚本中任何写命令都会被拒绝。

## 脚本复制

Redis 5.0 起默认采用效果复制：主节点执行脚本后，只把脚本产生的写命令复制给副本和 AOF。Redis 7.0 已移除整段脚本复制模式，因此不再需要调用已废弃的 `redis.replicate_commands()`。

效果复制要求脚本执行前宣告只读标志时，显式使用 `EVAL_RO` 或 Functions 的 `no-writes`。脚本本身仍是原子执行单元，返回值由 Lua 和 RESP 转换规则决定。

## Redis Functions

Redis Functions 从 Redis 7.0 起提供。函数库保存在数据库内部，随 AOF、RDB 和复制传播，不再依赖应用每次重新加载脚本文本。

一个函数库的源码以 Shebang 开头：

```text
#!lua name=mylib
```

定义并注册函数：

```lua
#!lua name=mylib

local function set_value(keys, args)
  return redis.call('SET', keys[1], args[1])
end

redis.register_function('set_value', set_value)
```

把文件作为库加载：

```bash
$ cat mylib.lua | redis-cli -x FUNCTION LOAD REPLACE
```

`REPLACE` 覆盖同名库。加载成功后返回库名 `mylib`。调用注册的函数：

```text
127.0.0.1:6379> FCALL set_value 1 config:mode "read-only"
OK
```

`FCALL` 的第一个参数是函数名，第二个参数是键数量，之后是键和普通参数。函数回调接收两个 Lua 表：第一个是 `keys`，第二个是 `args`。

函数库中至少注册一个函数才能加载。库的更新以整个库为单位替换，可以在同一库内定义多个函数并互相调用共享代码。

## 函数标志与只读执行

默认情况下，Redis 假设函数可能读写，因此不能在只读副本上用 `FCALL_RO` 执行。声明 `no-writes` 后允许只读调用：

```lua
redis.register_function{
  function_name = 'get_value',
  callback = function(keys, args)
    return redis.call('GET', keys[1])
  end,
  flags = { 'no-writes' }
}
```

`FCALL_RO function numkeys ...` 执行带 `no-writes` 标志的函数，也可在只读副本上执行。没有该标志的函数调用 `FCALL_RO` 会返回错误。

`FUNCTION LIST` 查看已加载库和函数，`FUNCTION DELETE` 删除库，`FUNCTION FLUSH` 清空所有库，`FUNCTION KILL` 终止当前只读函数，`FUNCTION DUMP` 导出库，`FUNCTION RESTORE` 恢复。函数执行时间过长时的阻塞行为与 Lua 脚本相同。

## 在集群中使用 Functions

Redis 会自动把函数传播到副本，但不会自动把新加载的函数库发到集群所有主节点。运维需要在每个主节点加载同一个库：

```bash
$ cat mylib.lua | redis-cli -p 7000 -x FUNCTION LOAD REPLACE
```

`redis-cli -x` 从标准输入读取最后一个参数，因此通过管道把脚本源码交给 `FUNCTION LOAD REPLACE`。把端口换成目标主节点，对集群中的每个主节点分别执行一次；端口列表应以实际的 `CLUSTER NODES` 结果为准。

`redis-cli --cluster add-node` 添加新节点时会从现有节点传播已加载的函数。仍然建议把函数加载纳入部署检查，确认每个主节点都有目标函数。

## 完整脚本命令索引

Redis 8.12 的脚本与 Functions 命令共 19 条：

| 命令 | 用途 |
| --- | --- |
| `EVAL`、`EVALSHA` | 执行 Lua 脚本或按摘要执行 |
| `EVAL_RO`、`EVALSHA_RO` | 7.0+，执行只读脚本 |
| `SCRIPT LOAD` | 把脚本加入缓存 |
| `SCRIPT EXISTS` | 查询摘要是否在缓存 |
| `SCRIPT FLUSH` | 清空缓存 |
| `SCRIPT KILL` | 终止当前只读脚本 |
| `SCRIPT DEBUG` | 控制脚本调试器 |
| `FCALL`、`FCALL_RO` | 7.0+，调用函数 |
| `FUNCTION LOAD` | 7.0+，加载函数库 |
| `FUNCTION DELETE` | 7.0+，删除函数库 |
| `FUNCTION LIST` | 7.0+，查看函数库 |
| `FUNCTION FLUSH` | 7.0+，清空函数库 |
| `FUNCTION KILL` | 7.0+，终止只读函数 |
| `FUNCTION DUMP` | 7.0+，导出函数库 |
| `FUNCTION RESTORE` | 7.0+，恢复函数库 |
| `FUNCTION STATS` | 7.0+，查看函数运行统计 |

## 常见错误

脚本返回 `NOSCRIPT`，说明脚本缓存不包含对应 SHA1。客户端捕获错误后重新执行 `SCRIPT LOAD`，再调用 `EVALSHA`。

脚本报 `CROSSSLOT Keys in request don't hash to the same slot`，说明 Cluster 中访问的键不在同一槽。用共享哈希标签把它们放到同一槽，或在应用代码中拆成多个单键脚本。

脚本长时间运行导致其他命令返回 `BUSY`。先执行 `SCRIPT KILL` 或 `FUNCTION KILL` 终止只读脚本；已经写入的脚本无法安全中止，应避免在上线前未测试的脚本中执行写操作。

把外部系统的当前时间、随机数或网络请求直接写进脚本，可能导致结果难以复现。需要时间时用 `redis.call('TIME')`，需要随机数时用 Lua 的随机函数或由应用传入种子和参数。
