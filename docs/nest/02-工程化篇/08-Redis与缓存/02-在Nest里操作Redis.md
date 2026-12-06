# 08.02 在 Nest 里操作 Redis

先看一个断线时的故障。Redis 重启后，应用日志出现 `Unhandled 'error' event`，进程以退出码 1 结束：

```text
node:events:497
      throw er; // Unhandled 'error' event
      ^
Error: read ECONNRESET
    at TCP.onStreamRead (node:internal/stream_base_commons:217:20)
```

Redis 没杀进程：ioredis 在连接上发了 `error` 事件，没有人监听。Node 的 `EventEmitter` 对 `error` 有一条特殊规则：普通事件没人听等于没发生，`error` 没人听会升级成未捕获异常，直接结束进程。

ioredis 是 Node 里的 Redis 客户端。`new Redis(url)` 建立的是一条到 Redis 的 TCP 长连接，命令在这条连接上排队，结果按顺序配回各自的 Promise。它没有 PostgreSQL 连接池那种“借出、归还”的语义，连接只有一条，这条连接的健康状况直接决定缓存能不能用。

这一节把这条连接接对：先让连接允许失败，再用事件维护可用状态，然后走一遍读缓存、回源、写回，最后把 Redis 停一次，确认接口还能返回。

## 先让连接允许失败

示例工程当前的 `redis.provider.ts` 只有 `lazyConnect`、`maxRetriesPerRequest`、`enableOfflineQueue` 三个选项，也没有挂 `error` 监听。先补上监听和两个连接选项：

```ts
// src/redis/redis.provider.ts
import { Logger, type Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { REDIS_CLIENT } from './redis.constants.js';

const logger = new Logger('RedisProvider');

export const redisClientProvider: Provider = {
  provide: REDIS_CLIENT,
  inject: [ConfigService],
  useFactory: (config: ConfigService): Redis | null => {
    const url = config.get<string>('redis.url');
    if (!url) {
      logger.warn('REDIS_URL 未配置，缓存将直接回源数据库');
      return null;
    }

    const client = new Redis(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 3_000,
      retryStrategy: (times) => Math.min(times * 200, 2_000),
    });

    client.on('error', (error: Error) => {
      logger.warn(`Redis 连接异常：${error.message}`);
    });

    return client;
  },
};
```

`client.on('error', ...)` 要在 `connect()` 之前挂上。连接失败时，ioredis 会先发 `error`；没有监听，Node 可能直接结束进程，`try/catch` 来不及接。

其余选项各管一段：

| 选项 | 作用 | 不设的后果 |
| --- | --- | --- |
| `lazyConnect: true` | 构造客户端时不连接，等 `onModuleInit` 显式调用 `connect()` | 构造时就开始连接，启动阶段多一条不受控的重连 |
| `enableOfflineQueue: false` | 断线期间命令立刻失败，不排队 | 命令堆在内存里，HTTP 请求一直等 |
| `maxRetriesPerRequest: 1` | 单条命令最多重试一次 | 默认重试次数更多，失败要等更久 |
| `connectTimeout: 3_000` | 首次连接最多等 3 秒 | 地址不通时启动时间不可控 |
| `retryStrategy` | 后台重连间隔从 200 ms 起，最多 2 秒 | 默认也会重连，但节奏不好排查 |

这几个选项表达同一件事：连接可以断，命令可以失败，请求不能挂。

## 用事件维护可用状态

客户端连上之后，业务代码通过 `available` 判断能不能发命令。这个标记不能只在启动时写一次：

```ts
// src/redis/redis.service.ts（节选）
async onModuleInit(): Promise<void> {
  if (!this.client) {
    this.logger.warn('REDIS_URL 未配置，统计缓存将降级为直接查询数据库');
    return;
  }

  this.client.on('ready', () => {
    this.available = true;
    this.logger.log('Redis 已就绪，缓存已启用');
  });
  this.client.on('close', () => {
    this.available = false;
    this.logger.warn('Redis 连接断开，缓存降级');
  });

  try {
    await this.client.connect();
  } catch (error) {
    this.available = false;
    this.logger.warn(`Redis 首次连接失败，缓存降级：${this.describe(error)}`);
  }
}
```

`ready` 在连接可用时触发，`close` 在连接断开时触发。两个事件一起维护 `available`，Redis 恢复后缓存能自己回来。

示例工程现在只在 `await connect()` 成功后把 `available` 设为 `true`。启动时 Redis 恰好没起来，`connect()` 会失败，标记停在 `false`；ioredis 后台重连成功，缓存却再也不会恢复。表现是“服务重启一次之后再也不命中缓存”，很难往状态标记上想。

进程退出时还要关连接：

```ts
// src/redis/redis.service.ts（节选）
async onModuleDestroy(): Promise<void> {
  if (!this.client) {
    return;
  }

  try {
    if (this.client.status === 'ready' || this.client.status === 'connect') {
      await this.client.quit();
    } else {
      this.client.disconnect();
    }
  } catch (error) {
    this.logger.warn(`Redis 关闭失败：${this.describe(error)}`);
    this.client.disconnect();
  }
}
```

`quit()` 会发 `QUIT`，等在途命令跑完；`disconnect()` 直接掐断。连接已经断了或者还在重连时，`quit()` 可能一直等，所以先看 `status`。这段代码要在进程退出时执行，还得在 `main.ts` 里调用 `app.enableShutdownHooks()`。

对外的 `getJson` 和 `setJson` 保持一个约定：读失败返回 `null`，写失败只记日志。业务代码不用包 `try/catch`，但必须接受“可能没有缓存”，并且保留回源路径。

## 读缓存、回源、写回

缓存最常用的套路叫 cache-aside：先读缓存，未命中再查数据库，最后把结果写回缓存。

![图 08.02-1 cache-aside：读请求先查缓存，未命中再回源数据库并写回](../../assets/0802-1-cache-aside.svg)

> **图 08.02-1** cache-aside：1 先读缓存，2 未命中时回源数据库，3 把结果写回缓存。
> 来源：[Azure Architecture Center: Cache-Aside pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/cache-aside)

统计总览的代码就是这样：

```ts
// src/modules/stats/stats.service.ts（节选）
const OVERVIEW_CACHE_TTL = 30;

async overview(): Promise<StatsOverview> {
  const cacheKey = 'stats:overview';
  const cached = await this.redis.getJson<StatsOverview>(cacheKey);
  if (cached) {
    return cached;
  }

  const [totalUsers, totalRooms, totalBookings, pendingBookings, approvedBookings] =
    await Promise.all([
      this.db.orm.public.User.aggregate((aggregate) => ({ total: aggregate.count() })),
      this.db.orm.public.Room.aggregate((aggregate) => ({ total: aggregate.count() })),
      this.db.orm.public.Booking.aggregate((aggregate) => ({ total: aggregate.count() })),
      this.db.orm.public.Booking.where({ status: BookingStatus.PENDING }).aggregate(
        (aggregate) => ({ total: aggregate.count() }),
      ),
      this.db.orm.public.Booking.where({ status: BookingStatus.APPROVED }).aggregate(
        (aggregate) => ({ total: aggregate.count() }),
      ),
    ]);

  const result: StatsOverview = {
    totalUsers: totalUsers.total,
    totalRooms: totalRooms.total,
    totalBookings: totalBookings.total,
    pendingBookings: pendingBookings.total,
    approvedBookings: approvedBookings.total,
    generatedAt: new Date().toISOString(),
  };

  await this.redis.setJson(cacheKey, result, OVERVIEW_CACHE_TTL);
  return result;
}
```

`getJson` 未命中返回 `null`，Redis 不可用也返回 `null`，所以业务只走一条回源路径。`setJson` 写失败只记日志，不抛异常。`generatedAt` 用 ISO 字符串，因为 JSON 不保留 `Date` 对象。

统计结果一定是对象，所以 `if (cached)` 够用；如果缓存值可能是 `0`、空字符串或 `false`，要改成 `cached !== null`。

写路径相反：先改 PostgreSQL，再删缓存。删除之后，下一次读会重新回源。示例工程的 `RedisService` 目前只有 `getJson` 和 `setJson`，还没有 `del`；业务需要在预订变更后主动失效时，先补一个薄封装：

```ts
// src/redis/redis.service.ts（追加）
async del(key: string): Promise<void> {
  if (!this.available || !this.client) {
    return;
  }

  try {
    await this.client.del(key);
  } catch (error) {
    this.logger.warn(`Redis DEL ${key} 失败：${this.describe(error)}`);
  }
}
```

`del` 和 `setJson` 一样，失败只记日志。缓存删不掉时，旧值会留到 TTL 到期；这是可以接受的降级，不能为了删缓存把写请求一起回滚。

## 停一次 Redis，验证降级

先确认缓存确实生效。开一个终端盯命令：

```bash
docker compose exec redis redis-cli monitor
```

另开一个终端，从登录接口拿一个 `ADMIN` token，连续请求两次：

```bash
TOKEN='<ADMIN_TOKEN>'
curl -s -o /dev/null -w '%{http_code}\n' \
  -H "Authorization: Bearer $TOKEN" \
  http://localhost:3000/api/stats/overview
curl -s -o /dev/null -w '%{http_code}\n' \
  -H "Authorization: Bearer $TOKEN" \
  http://localhost:3000/api/stats/overview
```

`MONITOR` 里应该看到这样的三行：

```text
"GET" "stats:overview"
"SET" "stats:overview" "{\"totalUsers\":12,...}" "EX" "30"
"GET" "stats:overview"
```

第一次 `GET` 未命中，服务回源数据库，再用 `SET ... EX 30` 写回；第二次只剩 `GET`。如果第二次还有 `SET`，先查 `setJson` 有没有收到 TTL，再查 key 是不是每次请求都在变。

然后把 Redis 停掉：

```bash
TOKEN='<ADMIN_TOKEN>'
docker compose stop redis
curl -s -o /dev/null -w '%{http_code}\n' \
  -H "Authorization: Bearer $TOKEN" \
  http://localhost:3000/api/stats/overview
# 200
```

预期仍然返回 200，日志出现“Redis 连接断开，缓存降级”，请求多花一次查库的时间。如果这里返回 500，先查 `getJson` 是不是漏了 `try/catch`，再查 `available` 的判断有没有写反。

再把 Redis 启回来：

```bash
TOKEN='<ADMIN_TOKEN>'
docker compose start redis
sleep 3
curl -s -o /dev/null -w '%{http_code}\n' \
  -H "Authorization: Bearer $TOKEN" \
  http://localhost:3000/api/stats/overview
# 200
```

日志里应该出现“Redis 已就绪，缓存已启用”。迟迟不出现，通常是 `ready` 监听没挂，或者 `retryStrategy` 返回了 `null`。返回 `null` 等于主动停止重连，监控上看起来和“没有监听”一样：缓存再也不命中。

缓存挂掉不能把业务带死，这是这一节最该验证的一步。下一节回答一个选型问题：Nest 官方缓存方案用的是 cache-manager，这个项目为什么仍然直接上 ioredis。

<!-- chapter-nav:start -->
---

← [08.01 Redis 入门](01-Redis入门.md) · [返回教程目录](../../README.md) · [08.03 ioredis 与 cache-manager 的选择](03-ioredis与cache-manager的选择.md) →
<!-- chapter-nav:end -->
