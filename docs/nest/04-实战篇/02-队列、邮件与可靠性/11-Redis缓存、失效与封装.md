# Redis缓存、失效与封装

统计接口每次请求都扫描预订表，但数据变化不频繁；同样的查询每秒来几十次，数据库压力主要来自重复计算。
缓存把结果临时放在更快的位置，用可接受的短暂不一致换取响应速度和数据库负载下降。

![Cache Aside 模式：先查缓存，未命中查数据库再写回缓存](../../assets/48-cache-aside.png)

*图 1：读路径先查缓存，未命中查数据库并写回；写路径更新数据库后删除缓存。*

## Cache Aside

读路径：先 `GET` 缓存，命中直接返回；未命中查询数据库，把结果写入缓存并设置 TTL。
写路径：先更新数据库，再删除缓存，让下一次读取重新生成。

```text
key = stats:overview:v1
GET key -> miss
SELECT ... FROM bookings ...
SET key result EX 30
```

缓存键按“业务域、对象或查询、版本、标识”命名，例如 `stats:overview:v1`、`rooms:list:v1:available`。
版本号让字段结构变化时切换新键，不用等待旧键过期。
缓存值只保存接口需要的字段，不保存密码、令牌等敏感数据。

## 过期和一致性

TTL 是缓存的最长存活时间，缓存不可能永远正确，必须设置过期时间。
数据库更新后最迟 TTL 后看到新值；要求写后立即见效的接口，要在创建、取消、审批成功后删除相关键。

缓存和数据库不在同一个事务里。
先更新数据库再删缓存仍有一个极小窗口读到旧值，删除失败也要有重试或过期兜底。
能为缓存重建接受短暂不一致的页面才缓存，账务或权限判断不能只相信过期的缓存。

## 三种常见异常

缓存穿透：不断查询不存在的数据，缓存和数据库都没有。
可以缓存空结果并设置较短 TTL，并对明显非法 ID 限流。

缓存击穿：热点键过期瞬间大量请求同时回源。
可以用互斥锁或逻辑过期，只让一个请求重建，其余请求短暂读取旧值或稍后重试。

缓存雪崩：大量键在同一时刻过期，数据库被瞬时打满。
给 TTL 加少量随机值，限制重建并发，并设置缓存故障时的降级策略。

## 故障边界

Redis 是可选加速器时，缓存读取失败返回未命中，写入失败只记日志，业务继续查数据库。
核心业务不能因为 Redis 不可用而写失败。
如果某个队列任务必须依赖 Redis，入队失败就不能悄悄吞掉，要有可检索的错误或补偿状态。

## 缓存放在哪一层

浏览器缓存、CDN 缓存、Nginx 缓存、应用内缓存和 Redis 缓存都能减少读取，但失效方式不同。
浏览器缓存由 `Cache-Control`、`ETag` 控制，适合静态资源和可公开、变化慢的 GET 响应；CDN 位于用户和源站之间，缓存键通常包含主机名、路径和少量请求头；服务端缓存由应用主动读取和失效，可以按用户权限和数据库内容精确决定。

同一份会议列表如果带用户私有信息，就不适合放到公共 CDN 或共享的 `rooms:list` 键里。
权限不同的人看到的内容不同，缓存键必须包含用户或角色维度，或者只缓存公开字段，再由应用层补上私有字段。
把对象缓存和页面缓存混为一谈，常常导致缓存串号和信息泄露。

服务端还可以把“方法级缓存”和“HTTP 缓存”组合：固定不变的配置字典可以缓存几分钟，统计报表可以缓存 30 秒，预订详情中的余额、审批状态和权限判断不适合长时间缓存。
先问“这份数据允许旧多久”，再选择 TTL 和缓存层。

## 缓存模式的区别

Cache Aside 是应用自己管理读和写：读时查缓存、回源、写回；写时更新数据库、删除缓存。
它简单、容易理解，数据库仍是唯一事实来源，适合大多数 Web API。

Read Through 把回源和写回封装在缓存层，调用方只调用 `get(key)`；Write Through 在写路径同时更新缓存和数据库；Write Behind 先写缓存，后台批量同步数据库。
后几种模式需要专门的缓存库、事务协调和失败补偿，写缓存成功后数据库失败会造成数据丢失或顺序错乱。
本教程只把 Cache Aside 作为主线，其他模式先理解取舍，不在业务代码里自己实现复杂的写回机制。

缓存更新还有一个常见争论：更新数据库后是删缓存还是改缓存。
删除更简单，下一次读取自然回源；先删缓存、再更新数据库会让并发读取在数据库更新前把旧值写回；先更新数据库、再删缓存仍有极小窗口。
若更新频繁或热点极热，可以用延迟双删、版本号或订阅数据库变更来降低窗口，但不要为了消灭一个极小概率窗口引入比业务更难维护的分布式锁。

## 键设计与序列化

缓存键应包含决定结果的输入，而不是拼一段人类可读的长字符串。
例如会议室列表受状态、容量、分页、排序影响，键就要完整包含这些维度：

```text
rooms:list:v1:status=available:minCapacity=6:page=1:size=20
room:detail:v1:42
stats:overview:v1
```

`v1` 是数据结构版本。
字段重命名、返回格式变化或计算口径变化时，发布新版本键并停止写旧键，让旧键自然过期，比手工扫描删除安全。
键过长会增加内存和网络开销，键含原始搜索词时要限制长度并做规范化；不要直接把不受信任的整段 JSON 当键，也不要把密码、令牌、身份证号等敏感信息放进键名。

缓存值的序列化也要约定。
JSON 适合对象，但 `Date` 会变成字符串，`BigInt` 直接序列化会失败，`undefined` 与 `null` 语义不同。
可以让缓存层只保存明确的 DTO，并在反序列化后按类型重建；如果业务返回金额，使用字符串或整数分，不要依赖 JSON 浮点数。
结构变化时反序列化失败应视为未命中并回源，而不是让整个接口崩溃。

## 一致性、失效与空值

TTL 给出“最多旧多久”的承诺。
写后需要立即看到变化的场景，在写入成功后删除相关键；一次预订会影响列表、日历和统计，需要删除的键可能很多，通常通过统一缓存失效方法集中维护，避免各处漏删。

删除失败或删除后另一个请求瞬间回源旧值，是 Cache Aside 的已知边界。
可以用较短 TTL 兜底，并对删除失败记录告警和重试。
缓存值里带上数据库查询时间或版本号时，读取方可以判断是否过期；对账务、权限和不可逆操作，不以缓存作为最终裁决，直接查询权威记录。

空结果缓存是穿透防护的一部分，但要让空结果和真正的 `null` 可区分。
例如用一个固定哨兵对象 `{ notFound: true }` 并设置 5 到 30 秒 TTL，避免“查不到就永远查不到”和大量无效 ID 持续冲击数据库。
空值缓存不能替代输入校验和少量限流，否则攻击者可以制造无限多的不同 ID 占满内存。

## 热点键、互斥重建与逻辑过期

热点键过期时，大量并发请求同时回源，数据库会瞬时承压。
互斥重建用 `SET rebuild:rooms:list:v1 <token> NX EX 10` 抢重建权：抢到的请求查数据库并写缓存，其余请求返回旧值或旧数据，或等待几十毫秒后重试。
锁一定要有 TTL，释放时用 Lua 比较 token，避免误删别人的锁；锁本身故障不能让读请求永久失败。

逻辑过期把“真正过期时间”写进缓存值，物理 key 暂时不设短 TTL。
读到逻辑过期时，先返回旧值并异步触发一次重建，只有一个请求抢到重建任务。
它保证读延迟稳定，但需要接受一段时间旧数据，并处理重建失败和重复触发。
两种方案都比“让所有请求一起查数据库”复杂，只有监控证明确实存在热点击穿时才引入。

TTL 抖动用来避免雪崩：给基础 TTL 加 `0` 到基础值 10% 左右的随机秒数，让同一批键不在同一秒过期。
对于批量预热，按业务优先级分批写入；对于冷启动，先限制回源并发，再逐步恢复缓存。

## 在 NestJS 中组织缓存代码

缓存读写集中在一个服务或模块中，Controller 不做缓存判断。
典型调用顺序是：校验输入、拼出键、读取缓存、命中返回、未命中执行业务查询、写入缓存、返回。
缓存键的构造函数和失效函数放在同一个文件，新增字段时能同时看到读取和删除两端。

```ts
@Injectable()
export class RoomListCache {
  constructor(private readonly redis: RedisService) {}

  key(filter: RoomFilter): string {
    return `rooms:list:v1:${filter.status ?? 'all'}:${filter.page}:${filter.size}`;
  }

  async get(filter: RoomFilter): Promise<RoomPage | null> {
    return this.redis.getJson<RoomPage>(this.key(filter));
  }

  async set(filter: RoomFilter, page: RoomPage): Promise<void> {
    await this.redis.setJson(this.key(filter), page, 30);
  }

  async invalidate(): Promise<void> {
    await this.redis.delByPattern('rooms:list:v1:*');
  }
}
```

`delByPattern` 需要谨慎实现：生产 Redis 应使用 `SCAN` 而不是 `KEYS *`，并通过版本号或维护索引减少扫描；示例中的批量删除只是说明失效入口，不能在高并发生产环境直接全库扫描。
若无法可靠删除所有变体，改用新版本前缀并让旧键过期。

## 本章小结

缓存用 TTL 和失效策略换取读性能，Cache Aside 先查缓存、未命中回源、写入后删除缓存。
键名带业务域和版本，写后允许短暂不一致要有过期兜底。
缓存穿透、击穿、雪崩分别用空值缓存、互斥重建、TTL 随机化处理，Redis 故障时应降级到数据库。

## 参考链接

- [Redis: Caching](https://redis.io/docs/latest/develop/use-cases/caching/)
- [AWS Architecture Blog: Caching Challenges](https://aws.amazon.com/blogs/architecture/caching-challenges-and-strategies/)
- [NestJS Caching](https://docs.nestjs.com/techniques/caching)
- [菜鸟教程：Redis 教程](https://www.runoob.com/redis/redis-tutorial.html)

---

← [第 100 章 同步、异步、I/O 与事件循环](../../07-异步Redis与文件/100-异步与事件循环.md) · [返回教程目录](../../README.md) · [第 102 章 消息队列、确认重试与幂等](../../07-异步Redis与文件/102-消息队列与幂等.md) →

## 补充：在 NestJS 中封装 Redis 与故障降级

Redis 是缓存和可选任务的基础设施。
业务代码不应该到处创建连接、检查连接状态或捕获每个 Redis 错误；用一个 Module 提供统一的客户端和降级策略，业务 Service 只依赖 `RedisService`。

![NestJS 通过 RedisModule 注入 RedisService，业务代码只依赖封装接口](../../assets/51-redis-fallback.png)

*图 1：RedisModule 管理连接，RedisService 提供缓存方法，Redis 故障时业务自动回退到数据库。*

#### 安装和创建客户端

```bash
pnpm add ioredis@6
```

```ts
export const REDIS_CLIENT = Symbol('REDIS_CLIENT');

export const redisClientProvider: Provider = {
  provide: REDIS_CLIENT,
  inject: [ConfigService],
  useFactory: (config: ConfigService): Redis | null => {
    const url = config.get<string>('redis.url');
    if (!url) return null;
    return new Redis(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
  },
};
```

`lazyConnect` 让应用启动时先不连接；`maxRetriesPerRequest` 限制单条命令等待重试的次数；`enableOfflineQueue: false` 防止 Redis 断开时命令无限堆积。
`REDIS_CLIENT` 用 `Symbol` 作为注入 token，允许值为 `null` 表示未配置。

#### RedisService 的降级边界

```ts
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private available = false;

  constructor(@Inject(REDIS_CLIENT) private readonly client: Redis | null) {}

  async onModuleInit(): Promise<void> {
    if (!this.client) return;
    try {
      await this.client.connect();
      this.available = true;
    } catch {
      this.available = false;
    }
  }

  async getJson<T>(key: string): Promise<T | null> {
    if (!this.available || !this.client) return null;
    try {
      const raw = await this.client.get(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    if (!this.available || !this.client) return;
    try {
      await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch {
      // 缓存写入失败不影响业务结果。
    }
  }
}
```

Redis 不可用时 `getJson` 返回 `null`，调用方自然回源数据库；`setJson` 失败被记录但不抛出。
必须依赖 Redis 的功能（例如必须成功的任务入队）不能静默吞错，应明确抛出 `ServiceUnavailableException` 或写补偿记录。

#### 统计缓存示例

```ts
async overview(): Promise<StatsOverview> {
  const key = 'stats:overview:v1';
  const cached = await this.redis.getJson<StatsOverview>(key);
  if (cached) return cached;

  const [totalUsers, totalRooms, totalBookings] = await Promise.all([
    this.db.orm.public.User.aggregate((a) => ({ total: a.count() })),
    this.db.orm.public.Room.aggregate((a) => ({ total: a.count() })),
    this.db.orm.public.Booking.aggregate((a) => ({ total: a.count() })),
  ]);
  const result = {
    totalUsers: totalUsers.total,
    totalRooms: totalRooms.total,
    totalBookings: totalBookings.total,
    generatedAt: new Date().toISOString(),
  };
  await this.redis.setJson(key, result, 30);
  return result;
}
```

缓存 30 秒意味着最迟 30 秒看到新统计；如果业务要求写后立即更新，应在写入成功后删除相关缓存键。
共享 Redis 时可设置 `maxmemory-policy`，避免缓存淘汰把队列消息挤掉；高可靠任务最好使用独立 Redis 实例。

#### 关闭和测试

实现 `OnModuleDestroy`，状态为 `ready` 时 `quit()`，否则 `disconnect()`，避免服务停止时留下悬挂连接。
开发环境可以注入假客户端或内存实现，不需要真实 Redis 也能验证降级分支；验证缓存命中、过期和写失效时要检查返回值和 TTL。

#### 先确定故障语义，再写代码

同一个 RedisService 不应给所有调用方同一种“失败就忽略”的待遇。
缓存读取失败返回未命中，业务回源数据库，最多让延迟升高；会话黑名单或登录失败计数失败，如果直接放行就会削弱安全；可靠任务入队失败，如果吞掉异常就会丢任务。

把操作分成三类，并在类型或方法名上看清楚：

| 操作类型 | Redis 不可用时 | 调用方职责 |
| --- | --- | --- |
| 可丢的读缓存 | 当作 miss | 回源数据库，记录降级指标 |
| 必须明确结果的写入 | 抛 503 或写补偿记录 | 不返回虚假的成功 |
| 限流、验证码、会话撤销 | 预先定义 fail-open 或 fail-closed | 安全功能默认 fail-closed |

这里的 fail-open 指依赖故障时暂不放行限制，即允许请求继续；fail-closed 指依赖故障时拒绝请求。
两者不是通用最佳实践，而是业务风险选择。
会议室列表的读缓存可以 fail-open，管理员登录失败计数更适合 fail-closed，或者退回到数据库计数。

#### 连接参数与超时

ioredis 的连接参数决定请求在最坏情况下等多久。
`connectTimeout` 控制建立连接的时间；`commandTimeout` 控制单条命令等待时间；`maxRetriesPerRequest` 控制命令重试次数；`enableOfflineQueue` 控制断线时新命令是否排队。
默认值偏向“尽量不丢命令”，适合 CLI 或不介意延迟的后台任务，不适合在线 API。

```ts
new Redis(url, {
  lazyConnect: true,
  connectTimeout: 1_000,
  commandTimeout: 300,
  maxRetriesPerRequest: 1,
  enableOfflineQueue: false,
  retryStrategy: (times) => Math.min(times * 200, 2_000),
});
```

`commandTimeout: 300` 表示缓存命令最多等待 300 毫秒；这个值要小于上游请求超时，并给回源数据库留预算。
不要给每个请求都设置 10 秒重试，故障时数据库还没被打满，连接已经被等待命令占满。
超时抛出的错误由 RedisService 按操作类型转换，不让 ioredis 的错误类型泄漏到 Controller。

连接是共享的，但业务调用之间不能共享可变状态。
不要在 RedisService 里保存某个请求的用户或请求 ID，否则并发请求会串数据。
日志里可以带 key 的前缀，但不要把带手机号、邮箱或令牌的完整 key 打印出来。

#### 模块注册和生命周期

Redis 客户端 provider 只创建一次，RedisModule 把它和 RedisService 导出，其他业务模块导入 RedisModule 后注入 Service，不直接注入底层 client。
这样测试时替换 provider 或 Service 都很简单，也不会出现多个模块各自创建连接池。

```ts
@Global()
@Module({
  providers: [redisClientProvider, RedisService],
  exports: [RedisService],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(private readonly redis: RedisService) {}

  async onApplicationShutdown(): Promise<void> {
    await this.redis.close();
  }
}
```

`@Global()` 只适合基础设施模块，业务模块仍然要显式导入它依赖的领域模块。
启动时连接失败不应让整个 API 无法提供不依赖 Redis 的接口，但必须把状态记录为不可用并周期探测恢复，否则 Redis 恢复后应用一直走降级路径。
可以在后台以较低频率 `ping`，不要把重连探测放在每个用户请求里。

关闭顺序也重要：先停止接收新请求，等待正在处理的请求结束，再关闭限流器和 Redis。
如果先 `disconnect`，正在处理的缓存回源会被迫失败。
`quit()` 会发送退出命令并等待已发送命令完成；连接已经断开时 `quit()` 可能再次抛错，因此使用 `status` 判断，失败再 `disconnect()`。

#### 封装结果与错误转换

缓存值可能损坏：JSON 解析失败、字段缺失或旧版本结构。
读取时捕获 `SyntaxError` 并当作 miss，同时累加“反序列化失败”指标；不要让格式错误变成 500。
写入前可以校验 DTO，至少检查序列化后的长度，避免把超大对象写进 Redis。

```ts
async getJson<T>(key: string): Promise<T | null> {
  if (!this.client || !this.available) return null;
  try {
    const raw = await this.client.get(key);
    if (raw === null) return null;
    return JSON.parse(raw) as T;
  } catch (error) {
    this.metrics.increment('redis_cache_error');
    this.logger.warn({ keyPrefix: key.split(':').slice(0, 2).join(':'), error });
    return null;
  }
}
```

`getJson` 的语义是“拿不到可用缓存”。
需要知道 Redis 是否故障、故障了多久，要靠错误指标和健康检查，而不是让业务通过返回 `null` 猜测。
运维看到 Redis 错误率升高，就知道接口延迟上升和数据库负载增加的原因。

对必须成功的入队方法，则让异常显式传播，并在业务事务中写入待发送记录。
调用方决定返回 503、202 还是继续完成主业务，封装层不替它吞掉。

#### 缓存失效与命名空间

项目统一使用前缀 `meeting:` 区分环境和业务，例如 `meeting:staging:stats:overview:v1`。
环境和版本都在前缀中，避免测试环境误删生产缓存，也避免字段变化后读到旧 JSON。
前缀由配置生成一次，不在业务代码里各拼各的。

失效操作要尽量精确。
修改某个会议室后删除 `room:detail:v1:<id>`，同时让列表缓存根据版本或 TTL 自然过期；如果列表缓存必须立即失效，记录所有可能的列表变体并在写入成功后删除。
使用 `SCAN` 匹配前缀比 `KEYS *` 安全，但 `SCAN` 仍可能扫描全库，不能在高并发请求里执行；把它放到低频后台任务，或用版本号前缀切换。

失效失败不能回滚已经提交的数据库事务。
业务写入成功后，先确认数据库提交，再执行删除；删除失败记录键和错误，等待重试或 TTL 到期。
对外返回成功之前是否必须等到删除完成，要根据“允许旧多久”决定；不要为了删除缓存把核心写入拖入 Redis 故障。

#### 限流器和短期状态

固定窗口限流可以用 `INCR` 加首次设置过期实现，但“先 INCR 再 EXPIRE”不是原子操作，进程在中间崩溃会留下没有过期时间的计数键。
可以用 Lua 脚本把自增和设置过期合并，也可以使用 Redis 7 之后的 `FUNCTION`。
学习和练习阶段先使用简单固定窗口，生产再根据精度选择滑动窗口或令牌桶。

验证码保存的是“短期可重放状态”，写入时用 `SET key code NX EX 300` 拒绝覆盖未过期验证码，校验成功后 `DEL` 或使用原子比较删除，避免同一验证码被多次使用。
不要把验证码放在只按用户 ID 命名的永久键中，也不要只靠应用进程内存，因为多实例部署时请求可能落到不同实例。

限流和验证码依赖 Redis 时，应用必须接受“Redis 故障时安全策略如何变化”。
建议在接口文档和告警里写清楚 fail-closed 的行为，提供运维临时恢复通道，而不是悄悄放行。
Redis 不是安全边界的唯一一层，网关、账号锁定和审计日志共同降低风险。
