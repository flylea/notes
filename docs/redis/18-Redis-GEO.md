# 第十八章 Redis GEO

Redis GEO 用有序集合保存地理位置，支持添加坐标、计算距离、获取 geohash，以及按圆形半径或矩形范围查找附近地点。它适合门店查询、车辆调度、附近骑手和位置检索。

## 坐标顺序与数据模型

`GEOADD` 的参数顺序是经度、纬度、成员名：

```text
GEOADD key [NX|XX] [CH] longitude latitude member [longitude latitude member ...]
```

经度范围是 `-180` 到 `180`，纬度范围是 `-85.05112878` 到 `85.05112878`。超出范围返回错误。常见的“纬度，经度”顺序不能直接照搬，写入前要核对经纬度。

```text
127.0.0.1:6379> DEL places
(integer) 0
127.0.0.1:6379> GEOADD places 118.0894 24.4798 "Xiamen" 116.4074 39.9042 "Beijing"
(integer) 2
127.0.0.1:6379> TYPE places
zset
```

GEO 键本质是有序集合，成员名是地点标识，分数是内部 geohash 整数。不能对同一个键混用普通 `ZADD` 坐标分数和 `GEOADD`，否则会破坏位置含义。

`NX` 只添加新成员，`XX` 只更新已有成员，`CH` 让返回值统计新增和坐标发生变化的地点数量。默认返回新增成员数量。

## 读取坐标与距离

`GEOPOS key member [member ...]` 返回每个成员的经度和纬度：

```text
127.0.0.1:6379> GEOPOS places Xiamen
1) 1) "118.089399"
   2) "24.479799"
```

输出是 GEO 内部精度解码后的坐标，可能与写入值有微小差异。成员不存在时对应位置返回 `(nil)`。

`GEODIST key member1 member2 [M|KM|FT|MI]` 计算两个地点之间的距离：

```text
127.0.0.1:6379> GEOADD Sicily 13.361389 38.115556 "Palermo" 15.087269 37.502669 "Catania"
(integer) 2
127.0.0.1:6379> GEODIST Sicily Palermo Catania km
"166.2742"
```

单位分别为米、千米、英尺和英里，默认米。任一成员不存在时返回 `(nil)`。

`GEOHASH key member [member ...]` 返回标准 geohash 字符串：

```text
127.0.0.1:6379> GEOHASH places Xiamen
```

geohash 是位置编码，不是加密，也不包含地点名称。需要还原坐标时使用 `GEOPOS`。

## 半径与矩形查询

Redis 6.2 起使用 `GEOSEARCH` 查询附近地点：

```text
GEOSEARCH key
  <FROMMEMBER member | FROMLONLAT longitude latitude>
  <BYRADIUS radius <M | KM | FT | MI> | BYBOX width height <M | KM | FT | MI>>
  [ASC | DESC]
  [COUNT count [ANY]]
  [WITHCOORD] [WITHDIST] [WITHHASH]
```

以某个已有地点为中心，查询 100 千米内的地点：

```text
127.0.0.1:6379> GEOSEARCH places FROMMEMBER Xiamen BYRADIUS 100 km ASC
```

以给定经纬度为中心，查询 5 千米内的地点并返回距离：

```text
GEOSEARCH bikes:rentable FROMLONLAT -122.2612767 37.7936847 BYRADIUS 5 km WITHDIST
```

官方示例数据返回：

```text
1) 1) "station:1"
   2) "1.8523"
2) 1) "station:2"
   2) "1.4979"
3) 1) "station:3"
   2) "2.2441"
```

距离单位与 `BYRADIUS` 的单位相同。`BYBOX width height unit` 查询轴对齐的矩形区域，适合地图可视范围或分页网格。

`COUNT count` 限制最多返回数量。不加 `ANY` 时，Redis 会按距离排序后返回最近的 `count` 个；加 `ANY` 后，凑够数量即返回，速度更快但结果可能无序，也不保证是最近的几个。使用 `ANY` 时不应依赖距离顺序。

`WITHCOORD` 返回经纬度，`WITHDIST` 返回与查询中心的距离，`WITHHASH` 返回内部 52 位 geohash 分值。多个选项一起使用时，每个结果是由成员、距离、hash 和坐标组成的数组。

## 保存查询结果

`GEOSEARCHSTORE destination source ... [STOREDIST]` 把搜索结果保存到一个新的有序集合，返回保存数量：

```text
GEOSEARCHSTORE nearby:1001 places FROMMEMBER Xiamen BYRADIUS 50 km ASC COUNT 20
```

默认保存地点原有的 geohash 分值，结果仍可作为 GEO 索引使用。加 `STOREDIST` 后，成员分数变为与查询中心的距离，可以继续用 `ZRANGE`、`ZSCORE` 读取距离。

目标键会被覆盖，结果为空时目标键被删除。Cluster 中源键和目标键必须位于同一哈希槽。

## 已废弃的旧命令

`GEORADIUS` 和 `GEORADIUSBYMEMBER` 自 Redis 6.2 起已废弃，分别由 `GEOSEARCH ... FROMLONLAT` 和 `GEOSEARCH ... FROMMEMBER` 取代。需要把结果写入另一个键时，使用 `GEOSEARCHSTORE`。

`GEORADIUS_RO` 和 `GEORADIUSBYMEMBER_RO` 是旧只读变体，仍可用于读取，但新代码统一使用 `GEOSEARCH`。旧语法中的 `STORE`、`STOREDIST` 不应再使用。

## 精度、性能与边界

GEO 使用 52 位 geohash 编码，位置精度不是无限精确，距离计算也有舍入误差。跨城市导航需要专业地图和路径规划服务，Redis 适合按坐标快速筛选候选点。

查询范围的复杂度与候选集合大小有关。覆盖范围非常大的 `BYRADIUS` 会扫描大量成员，`COUNT` 加 `ANY` 可以降低关注范围。按业务分区，例如按城市或网格创建多个 GEO 键，可以缩小单次查询的数据量。

需要按营业状态、类别、价格过滤时，在应用层对候选点过滤，或使用 Redis Search 的地理空间查询功能。不能把普通 GEO 索引当完整搜索引擎。

## 完整 GEO 命令索引

Redis 8.12 的 GEO 命令共 10 条：

| 命令 | 用途 |
| --- | --- |
| `GEOADD` | 添加或更新地点坐标 |
| `GEOPOS` | 读取一个或多个地点的坐标 |
| `GEODIST` | 计算两个地点之间的距离 |
| `GEOHASH` | 返回 geohash 字符串 |
| `GEOSEARCH` | 6.2+，按半径或矩形查询附近地点 |
| `GEOSEARCHSTORE` | 6.2+，保存查询结果 |
| `GEORADIUS` | 旧半径查询命令，已废弃 |
| `GEORADIUSBYMEMBER` | 旧按成员半径查询命令，已废弃 |
| `GEORADIUS_RO`、`GEORADIUSBYMEMBER_RO` | 旧只读变体 |

## 常见错误

经纬度写反时，`GEOADD` 经常因为经度超过 ±180 或纬度超过允许范围报错；即使没有报错，查询结果也会落在错误位置。先确认参数顺序为经度、纬度。

写入坐标时使用字符串地图坐标没有问题，但后续把 `ZADD` 直接作用于 GEO 键可能覆盖编码。GEO 索引只通过 `GEOADD` 和 `ZREM` 修改地点。

查询结果为空，检查单位是否正确、半径是否足够、成员是否存在，以及键是否被 `SELECT` 到其他数据库。`GEOSEARCH` 中心成员不存在时返回错误或空结果，应先用 `GEOPOS` 确认。
