# 第十二章 Redis HyperLogLog

HyperLogLog 用于估算集合中不同元素的数量，也就是基数。它用固定上限的内存保存概率草图，适合独立访客、独立搜索词和独立视频观看人数等海量统计。

## 基数与估算

集合 `{1, 3, 5, 7, 5, 7, 8}` 的不同元素是 `{1, 3, 5, 7, 8}`，基数为 5。用集合保存所有元素可以精确计数，但内存随元素数量增长。

HyperLogLog 不保存原始元素，只维护寄存器状态。Redis 的 HyperLogLog 使用最多约 12 KB 内存，标准误差为 0.81%，可以估算最多 2^64 个不同元素。实际占用在元素较少时可能更小。

## 添加与统计

`PFADD` 添加元素，`PFCOUNT` 返回估算基数：

```text
127.0.0.1:6379> DEL visitors:2026-12-27
(integer) 0
127.0.0.1:6379> PFADD visitors:2026-12-27 user:1 user:2 user:3
(integer) 1
127.0.0.1:6379> PFADD visitors:2026-12-27 user:2 user:3
(integer) 0
127.0.0.1:6379> PFCOUNT visitors:2026-12-27
(integer) 3
```

`PFADD` 返回整数 1 或 0：内部估算状态发生变化时返回 1，没有变化时返回 0。它不会像数组那样返回 `1) (integer) 1`。

当元素数量较少时，HyperLogLog 可能精确返回当前数量。元素增多后，返回的是有标准误差的估算值，不保证等于真实基数。

## 合并多个草图

`PFMERGE destkey sourcekey [sourcekey ...]` 把多个 HyperLogLog 合并到目标键，结果表示所有输入元素的并集基数：

```text
127.0.0.1:6379> PFADD visitors:desktop user:1 user:2
(integer) 1
127.0.0.1:6379> PFADD visitors:mobile user:2 user:3
(integer) 1
127.0.0.1:6379> PFMERGE visitors:all visitors:desktop visitors:mobile
OK
127.0.0.1:6379> PFCOUNT visitors:all
(integer) 3
```

相同的 `user:2` 在并集中只计一次。合并会覆盖目标键原有内容，目标键也可以作为输入之一。合并复杂度与输入草图数量成正比。

`PFCOUNT key [key ...]` 也可以直接传多个键，返回这些键的并集估算值，且不会创建目标键：

```text
127.0.0.1:6379> PFCOUNT visitors:desktop visitors:mobile
(integer) 3
```

## 使用场景

按天为页面创建 HLL，每次访问执行 `PFADD page:home:2026-12-27 user:<id>`。统计日活时用 `PFCOUNT`，统计月活时把每天或每周的 HLL 合并到一个周期键。

广告曝光去重、独立搜索关键词统计、大型集合的近似基数估算也适合 HLL。广告点击、计费和权限判断需要精确值时，不使用 HLL。

## 限制与替代方案

HLL 不能列出成员，也不能判断某个成员是否已经加入，更不能删除单个元素。需要成员列表时用集合；需要成员判断时用 `SISMEMBER` 或 Bloom filter；需要按分数排序时用有序集合。

`PFADD` 返回 0 仅表示估算状态未变化，不能当作“该用户从未出现过”的可靠判断。需要严格去重窗口时，用集合或带过期的集合成员。

Redis 把 HyperLogLog 编码成字符串保存，因此可以用 `GET` 复制序列化内容，再用 `SET` 恢复到另一个键。读取后不要用 `APPEND`、`SETRANGE` 等字符串命令修改 HLL，否则会破坏内部格式。

## 完整命令索引

Redis 8.12 的 HyperLogLog 命令共 5 条：

| 命令 | 用途 |
| --- | --- |
| `PFADD` | 添加元素到 HyperLogLog |
| `PFCOUNT` | 返回一个或多个 HLL 的并集基数估算 |
| `PFMERGE` | 把多个 HLL 合并到目标键 |
| `PFDEBUG` | 内部调试命令，普通业务不使用 |
| `PFSELFTEST` | 内部自检命令，普通业务不使用 |

## 常见错误

把 `PFCOUNT` 的结果用于财务、库存或权限判断会引入误差。接受 0.81% 标准误差的场景才适合使用 HLL。

误把 `PFADD` 的返回 0 当作元素不存在。`PFADD` 只报告寄存器是否变化，不报告成员是否曾出现。

需要计算多个时间段并集时，直接合并对应 HLL 比估算后再相加准确。不同时间段的独立访客数不能直接相加，因为同一个人可能出现在多个时间段。
