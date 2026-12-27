# 第 104 章 在 NestJS 中封装 Redis 与故障降级

Redis 是缓存和可选任务的基础设施。
业务代码不应该到处创建连接、检查连接状态或捕获每个 Redis 错误；用一个 Module 提供统一的客户端和降级策略，业务 Service 只依赖 `RedisService`。

![NestJS 通过 RedisModule 注入 RedisService，业务代码只依赖封装接口](../assets/51-redis-fallback.png)

*图 1：RedisModule 管理连接，RedisService 提供缓存方法，Redis 故障时业务自动回退到数据库。*

## 安装和创建客户端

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

## RedisService 的降级边界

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

## 统计缓存示例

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

## 关闭和测试

实现 `OnModuleDestroy`，状态为 `ready` 时 `quit()`，否则 `disconnect()`，避免服务停止时留下悬挂连接。
开发环境可以注入假客户端或内存实现，不需要真实 Redis 也能验证降级分支；验证缓存命中、过期和写失效时要检查返回值和 TTL。

## 先确定故障语义，再写代码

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

## 连接参数与超时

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

## 模块注册和生命周期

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

## 封装结果与错误转换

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

## 缓存失效与命名空间

项目统一使用前缀 `meeting:` 区分环境和业务，例如 `meeting:staging:stats:overview:v1`。
环境和版本都在前缀中，避免测试环境误删生产缓存，也避免字段变化后读到旧 JSON。
前缀由配置生成一次，不在业务代码里各拼各的。

失效操作要尽量精确。
修改某个会议室后删除 `room:detail:v1:<id>`，同时让列表缓存根据版本或 TTL 自然过期；如果列表缓存必须立即失效，记录所有可能的列表变体并在写入成功后删除。
使用 `SCAN` 匹配前缀比 `KEYS *` 安全，但 `SCAN` 仍可能扫描全库，不能在高并发请求里执行；把它放到低频后台任务，或用版本号前缀切换。

失效失败不能回滚已经提交的数据库事务。
业务写入成功后，先确认数据库提交，再执行删除；删除失败记录键和错误，等待重试或 TTL 到期。
对外返回成功之前是否必须等到删除完成，要根据“允许旧多久”决定；不要为了删除缓存把核心写入拖入 Redis 故障。

## 限流器和短期状态

固定窗口限流可以用 `INCR` 加首次设置过期实现，但“先 INCR 再 EXPIRE”不是原子操作，进程在中间崩溃会留下没有过期时间的计数键。
可以用 Lua 脚本把自增和设置过期合并，也可以使用 Redis 7 之后的 `FUNCTION`。
学习和练习阶段先使用简单固定窗口，生产再根据精度选择滑动窗口或令牌桶。

验证码保存的是“短期可重放状态”，写入时用 `SET key code NX EX 300` 拒绝覆盖未过期验证码，校验成功后 `DEL` 或使用原子比较删除，避免同一验证码被多次使用。
不要把验证码放在只按用户 ID 命名的永久键中，也不要只靠应用进程内存，因为多实例部署时请求可能落到不同实例。

限流和验证码依赖 Redis 时，应用必须接受“Redis 故障时安全策略如何变化”。
建议在接口文档和告警里写清楚 fail-closed 的行为，提供运维临时恢复通道，而不是悄悄放行。
Redis 不是安全边界的唯一一层，网关、账号锁定和审计日志共同降低风险。

## 本章小结

NestJS 用 `RedisModule` 和 `RedisService` 封装 ioredis，业务通过 `getJson`/`setJson` 使用缓存。
延迟连接、有限重试、关闭离线队列让 Redis 故障时快速降级；缓存写入失败不回滚业务，必须依赖 Redis 的操作则明确报错并保留补偿。
关闭时正确退出连接。

## 参考链接

- [ioredis Documentation](https://github.com/redis/ioredis)
- [NestJS Caching](https://docs.nestjs.com/techniques/caching)
- [Redis: Client-side caching](https://redis.io/docs/latest/develop/clients/client-side-caching/)
- [菜鸟教程：Redis 教程](https://www.runoob.com/redis/redis-tutorial.html)

---

← [第 103 章 Redis 是什么、容器启动、数据类型与持久化](103-Redis是什么.md) · [返回教程目录](../README.md) · [第 105 章 Redis Streams、消费者组与可靠任务队列](105-RedisStreams与可靠任务.md) →
