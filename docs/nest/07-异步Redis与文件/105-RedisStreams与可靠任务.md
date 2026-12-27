# 第 105 章 Redis Streams、消费者组与可靠任务队列

统计接口每 30 秒会被重复请求，预订成功后还要发送通知。
把 Redis 当作加速器，可以让数据库少做重复统计；把通知任务写入带确认和重试的 Stream，可以让耗时工作不占用 HTTP 请求。

## 在 NestJS 中封装 Redis

安装 ioredis 并创建 Redis 模块：

```bash
pnpm add ioredis@6
```

创建 `src/redis/redis.provider.ts`：

```ts
import type { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { REDIS_CLIENT } from './redis.constants.js';

export const redisClientProvider: Provider = {
  provide: REDIS_CLIENT,
  inject: [ConfigService],
  useFactory: (config: ConfigService): Redis | null => {
    const url = config.get<string>('redis.url');
    if (!url) {
      return null;
    }
    return new Redis(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
  },
};
```

`lazyConnect: true` 让应用启动时先不连接，缺少 Redis 也能启动；`maxRetriesPerRequest` 和 `enableOfflineQueue` 防止 Redis 故障时请求无限排队。
`RedisService` 在启动时尝试连接，未配置或连接失败时把缓存读写降级为 `null` 或无操作；必须依赖 Redis 的队列操作则明确抛错：

```ts
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private available = false;

  constructor(@Inject(REDIS_CLIENT) private readonly client: Redis | null) {}

  async onModuleInit(): Promise<void> {
    if (!this.client) {
      return;
    }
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
      // 缓存写入失败只记录日志，不影响已经完成的业务写入。
    }
  }
}
```

服务的方法包住连接错误，业务代码不需要在每个地方判断 `client.status`。
缓存是可选依赖，核心查询在 Redis 不可用时直接查数据库；如果某个功能必须依赖 Redis，就不能使用这种静默降级。

## 用 Cache Aside 缓存统计结果

统计服务先查缓存，未命中再查数据库：

```ts
async overview(): Promise<StatsOverview> {
  const key = 'stats:overview:v1';
  const cached = await this.redis.getJson<StatsOverview>(key);
  if (cached) {
    return cached;
  }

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

键名包含业务域和版本，例如 `stats:overview:v1`。
缓存值有 30 秒 TTL，数据库更新后最迟 30 秒看到新统计；如果前端要求写后立即可见，创建、取消和审批成功后应删除相关键，而不是等待过期。

热点键过期时大量请求会同时回源。
可以在重建前使用 `SET lock:key token NX EX 10` 抢锁，只有抢到锁的实例查数据库，其他实例短暂读取旧值或稍后重试。
锁只用于降低回源并发，丢失锁不能让业务写入失败。

## 用 Redis Stream 交付后台任务

任务队列使用 Stream。
生产者写入任务 ID、类型和载荷：

```ts
async enqueueBookingConfirmed(bookingId: string): Promise<void> {
  if (!this.available || !this.client) {
    throw new ServiceUnavailableException('任务队列暂不可用');
  }

  await this.client.xadd(
    'jobs:bookings',
    '*',
    'jobId',
    `booking-confirmed:${bookingId}`,
    'type',
    'booking.confirmed',
    'payload',
    JSON.stringify({ bookingId }),
  );
}
```

消费者组先创建，再读取。
每个任务成功后 `XACK`；失败时不确认，等 `XAUTOCLAIM` 把长时间待处理的消息重新交给消费者。
超过最大尝试次数后写入死信 Stream 并确认原任务：

```ts
const STREAM = 'jobs:bookings';
const GROUP = 'notifications';
const CONSUMER = `worker-${process.pid}`;
const DEAD = 'jobs:bookings:dead';

await redis.xgroup('CREATE', STREAM, GROUP, '0', 'MKSTREAM').catch((error) => {
  if (!String(error).includes('BUSYGROUP')) throw error;
});

while (running) {
  const reply = await redis.xreadgroup(
    'GROUP', GROUP, CONSUMER,
    'COUNT', 10, 'BLOCK', 5000,
    'STREAMS', STREAM, '>',
  ) as Array<[string, Array<[string, string[]]>]> | null;

  for (const [, entries] of reply ?? []) {
    for (const [entryId, fields] of entries) {
      await processEntry(entryId, fields);
    }
  }

  await reclaimStaleEntries();
}
```

这段代码是消费者循环骨架，`running` 由关闭信号控制，`processEntry` 和 `reclaimStaleEntries` 需要按项目实现。
`processEntry` 从字段数组取出 `jobId`、`type` 和 `payload`。
处理前检查幂等记录，例如查 `notification_log` 是否已有 `booking-confirmed:{bookingId}`；没有就执行发信并写入记录，成功后再 `XACK`。
发送成功但确认前进程退出，消息会重投，幂等记录让第二次执行跳过副作用。

失败时不要把消息直接丢掉。
增加尝试次数，超过上限就 `XADD jobs:bookings:dead` 保存原始载荷和错误，再确认原消息；未超过就留在待处理列表，等待 `XAUTOCLAIM` 重新认领。
消费者必须有稳定 ID 和关闭信号，容器停止时等待当前任务完成或安全退出。

![预订事实落库后由 Worker 处理邮件等耗时任务](../assets/24-queue-flow.png)

*图 1：HTTP 请求只完成校验和数据库写入，邮件等耗时工作交给后台 Worker；失败会延迟重试并进入失败记录。*

## HTTP 幂等和任务幂等不是一件事

用户点击“提交预订”两次，可能产生两个不同的预订。
HTTP 幂等键解决的是同一个客户端意图重复提交：客户端生成 `Idempotency-Key`，服务端按 `(user_id, key)` 记录请求哈希和响应结果。
键已存在且哈希相同，返回旧结果；哈希不同返回 409；请求还在处理中返回 409 或让客户端稍后重试。
数据库唯一约束负责挡住并发请求。

![幂等键通过唯一约束和事务保存请求结果，阻止重复创建](../assets/24-idempotency.png)

*图 2：幂等表按用户和键保存请求哈希与结果；占键和业务写入必须在同一个事务里。*

队列幂等解决的是同一任务重复投递。
两者都需要唯一性记录，但作用范围不同。
邮件等外部副作用应把业务唯一键传给下游，或使用数据库记录作为幂等门闩；仅靠 Redis `SETNX` 在 Redis 故障或过期时可能失效。

还有一个不可避免的窗口：数据库提交成功，Redis `XADD` 前进程崩溃，通知不会入队。

本教程主示例先写入业务事实再尝试入队，队列失败时记录错误并由补偿任务扫描未通知的预订；要求零丢失的关键业务应使用事务 Outbox，把待发送任务和业务数据写入同一个 PostgreSQL 事务，再由独立转发器投递到 Redis。

## 失败与恢复

Redis 未配置时，统计接口应直接查数据库，应用仍能启动。
Redis 在请求中短暂失败时，缓存读取返回 `null`，写入失败只记日志，不回滚已提交的业务。
任务入队失败不能悄悄返回成功而不留下任何痕迹；至少记录可检索的日志，并在业务表保留待补偿状态。

调试任务时先看消费者组是否有 pending 数量、是否有消息一直未确认、是否在同一任务上重复失败。
使用 `XPENDING` 和 `XLEN` 观察积压；不要直接 `DEL` Stream 或清空数据库来“修复”，那会丢失待处理任务。

## Stream 的读取模型

Stream 像只追加的日志：每条消息有 `<毫秒时间戳>-<序号>` 形式的 ID，生产者不会覆盖旧消息，消费者按 ID 读取。
`XRANGE jobs:bookings - + COUNT 20` 可以直接按范围读历史，适合排查和回放；真正的后台 Worker 使用消费者组，让一组进程分工消费同一条 Stream。

消费者组维护“最后已交付的 ID”和每个消费者的 pending 列表。
`XREADGROUP GROUP notifications worker-a COUNT 10 BLOCK 5000 STREAMS jobs:bookings >` 中的 `>` 表示只读取从未交付给本组的新消息。
消息交付后进入 pending，即使消费者崩溃也还在列表中；`XACK` 才是“处理完成”的确认。

同一个任务可能因为网络超时被重复投递，因此 Worker 的入口必须是幂等的。
不要将“读到消息”当作“任务只执行一次”，也不要在 `XREADGROUP` 成功后立即 `XACK` 再处理业务，否则处理崩溃时任务永久丢失。

## 认领超时消息与重试次数

Worker 异常退出后，它读走的消息仍在 pending 中，新的消费者需要用 `XAUTOCLAIM` 把超过空闲阈值的消息认领过来：

```text
XAUTOCLAIM jobs:bookings notifications worker-b 60000 0-0 COUNT 10
```

这里的最小空闲时间 60000 毫秒表示“至少 60 秒没有消费者处理或心跳”的消息才允许被认领。
它应大于正常任务的 P95 耗时；过短会重复认领正在执行的任务，过长会让故障恢复变慢。
长任务在执行过程中可以定期 `XCLAIM` 或更新进度键，让其他消费者知道它仍然活着，但不要用心跳掩盖真正卡死的任务。

重试次数可以保存在消息字段中，也可以在 Redis 里按任务 ID 记录尝试次数。
每次处理失败后，不要立即无限重投：可以先将失败消息写入一个延迟 Stream 或 Sorted Set，到期后再转回主 Stream；简化实现也可以留在 pending 等待重新认领。
超过上限后把原消息载荷、错误摘要、尝试次数和失败时间 `XADD` 到死信 Stream，再 `XACK` 原消息。
死信记录保留原始 ID，方便人工定位。

## 任务状态和数据库事务

Redis Stream 适合传输“要做的事”，不适合保存“这件事最终做成了什么”。
预订状态、审批结果、通知是否已读必须保存在 PostgreSQL；Redis 中的任务状态只是运行时调度信息。
消费者处理任务时先读取权威业务记录，确认当前状态仍然允许执行，再执行副作用。

例如用户取消预订后，之前排队的“发送确认邮件”任务可能才被消费。
Worker 应重新查询预订状态，发现已取消就记录跳过并确认消息，而不是仍然发送确认邮件。
任务载荷只带 ID 和必要版本号，不携带可能过期的完整业务对象；消息越大，重复传输和过期风险越高。

业务数据库和 Stream 不在同一事务。
第 102 章的 Outbox 方案适用于“不能漏掉通知”的要求：把 outbox 记录和预订状态写入同一个 PostgreSQL 事务，Relay 进程负责把 outbox 转发到 Stream，并用 outbox 行 ID 作为幂等键。
对于“允许极小概率遗漏”的统计事件，可以在业务提交后直接 `XADD`，失败时记录指标和补偿扫描。

## 消费速率、积压和关闭

每个 Worker 的并发数有限，消费速率取决于下游邮件服务、数据库和任务本身耗时。
监控 `XLEN`、`XPENDING`、最老 pending 年龄和死信数量，比看 CPU 更能尽早发现积压。
积压持续增长时，先判断是消费者挂了、任务变慢还是生产者突然暴增；盲目扩消费者可能拖垮下游。

消费循环应支持 `SIGTERM`：设置 `running = false`，当前批次处理完成后退出；如果任务耗时较长，给一个最大等待时间，超时后停止认领并把未完成任务留在 pending。
不要让一个无限循环的 Worker 阻塞应用关闭。
Worker 与 NestJS 的 HTTP 进程可以同容器启动，也可以独立为 `worker` 服务；独立服务更容易按队列负载单独扩容，但需要共享同一套 Prisma 契约和配置。

## Stream 长度与归档

Stream 会不断增长，生产上要控制长度。
`XADD jobs:bookings MAXLEN ~ 100000 * ...` 会大致保留最近 N 条，`~` 让 Redis 按整块节点裁剪，减少开销。
裁剪不能删掉尚未确认的 pending 消息，否则会破坏任务可靠性；不要设置过短的长度，尤其是消费速度低或下游故障期间。

历史任务需要保留用于审计时，应归档到 PostgreSQL 或对象存储，而不是无限保留在 Redis 内存。
监控 Stream 长度和内存使用，给 Redis 配置合理的 `maxmemory`；超过内存上限时如果策略是 `noeviction`，新的入队会失败，应用要能处理 503 并写入补偿记录，不能假装任务已经成功。

下一章会从任务队列转向文件传输，先理解 HTTP 的 multipart、范围请求和流，再在 NestJS 中实现上传和安全下载。

## 本章小结

Redis 模块应在未配置或故障时降级，缓存采用 Cache Aside、TTL 和明确的失效策略。
可靠队列使用消费者组、确认、待处理消息认领、最大重试和死信记录。

至少一次投递必然带来重复，消费者要用业务幂等键去重；数据库提交与入队之间的间隙可以用补偿任务或事务 Outbox 处理。

## 参考链接

- [Redis Streams](https://redis.io/docs/latest/develop/data-types/streams/)
- [Redis XREADGROUP](https://redis.io/docs/latest/commands/xreadgroup/)
- [Redis XAUTOCLAIM](https://redis.io/docs/latest/commands/xautoclaim/)
- [ioredis Documentation](https://github.com/redis/ioredis)
- [NestJS Caching](https://docs.nestjs.com/techniques/caching)

---

← [第 104 章 在 NestJS 中封装 Redis 与故障降级](104-在NestJS中封装Redis.md) · [返回教程目录](../README.md) · [第 106 章 multipart 报文与 multer 的作用](106-multipart报文与multer的作用.md) →
