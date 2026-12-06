# 11.08 Nest 的三种定时任务

`@nestjs/schedule` 提供三个装饰器：`@Cron`、`@Interval`、`@Timeout`。它们的区别在时间模型，写法只是表象。

选错模型，后面补多少锁都不顺。比如用 `@Interval` 做每天凌晨的对账，任务会在应用启动后每隔 24 小时跑一次，启动时间是下午三点，对账就永远在下午三点。

## 三种时间模型

| 装饰器 | 触发规则 | 起算点 | 适合 |
| --- | --- | --- | --- |
| `@Cron` | 按日历时间，比如每天 03:00 | 与进程启动时刻无关 | 报表、对账、清理 |
| `@Interval` | 每隔 N 毫秒 | 从应用启动时刻起算 | 刷缓存、拉状态 |
| `@Timeout` | 启动后等 N 毫秒，只跑一次 | 从应用启动时刻起算 | 预热、延迟补偿 |

需要按钟点触发，用 `@Cron`。只是“过一会儿做一次”，用 `@Interval`。只跑一次，用 `@Timeout`。

三个装饰器都依赖 `ScheduleModule`。在根模块里导入一次即可，重复导入会让每个任务注册多次。

```ts
import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';

@Module({
  imports: [ScheduleModule.forRoot()],
})
export class AppModule {}
```

如果项目约定只用 cron，可以关掉另外两类，误加的装饰器不会生效：

```ts
ScheduleModule.forRoot({
  cronJobs: true,
  intervals: false,
  timeouts: false,
});
```

## @Cron：按日历时间触发

先看一张表达式拆解图。crontab.guru 把 `0 3 * * *` 解释成“每天 03:00”，下面标出五个字段的含义。

![crontab.guru 拆解每天凌晨 3 点的表达式](../../assets/1108-1-cron-expression.png)

> **图 11.08-1** crontab.guru 解析五段表达式 `0 3 * * *`，表示每天 03:00 触发。来源：[crontab.guru](https://crontab.guru/#0_3_*_*_*)

Nest 的表达式在最前面多一个秒字段，所以每天 03:00 写成 `0 0 3 * * *`。五段表达式也能用，等价于秒字段为 0。

```ts
import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  @Cron(CronExpression.EVERY_DAY_AT_3AM, {
    name: 'daily-report',
    timeZone: 'Asia/Shanghai',
  })
  async dailyReport(): Promise<void> {
    this.logger.log('generating daily report');
  }

  @Cron('0 */5 * * * *', { name: 'sync-orders' })
  async syncOrders(): Promise<void> {
    this.logger.log('syncing orders');
  }
}
```

`CronExpression.EVERY_DAY_AT_3AM` 的值就是 `0 03 * * *`，`EVERY_MINUTE` 是 `*/1 * * * *`。枚举只是常用值的别名，复杂表达式还是直接写字符串。

时区是最容易错的一项。容器默认 `TZ=UTC`，代码里写“凌晨 3 点”，实际会在北京时间 11 点执行。给任务显式加 `timeZone: 'Asia/Shanghai'` 比改容器环境变量稳，同一份镜像部署到别的时区也不会错。

`timeZone` 和 `utcOffset` 不要同时给，官方文档明确说会出问题。`utcOffset` 只适合固定偏移、没有夏令时的场景。

几个常用选项：

| 选项 | 作用 |
| --- | --- |
| `waitForCompletion` | 上一轮没跑完时，跳过这一轮，不叠加执行 |
| `threshold` | 触发延迟超过阈值就丢弃这次，默认 250 毫秒 |
| `initialDelay` | 启动后先等多久再开始第一次调度 |
| `name` | 给任务起名，之后可以从 `SchedulerRegistry` 取到它 |

`threshold` 是给机器繁忙时用的保护。延迟在阈值内会立即补跑，超过就跳过，两种情况都会打一条警告。

## @Interval 和 @Timeout

`@Interval` 底层是 `setInterval`。起算点是启动时刻，不是整分钟。

10:00:07 启动、间隔 60 秒，触发点就是 10:01:07、10:02:07，依次往后。它也不会等上一轮跑完，长任务会堆叠。

```ts
import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';

@Injectable()
export class CacheWarmupService {
  private readonly logger = new Logger(CacheWarmupService.name);
  private running = false;

  @Interval('cache-warmup', 30_000)
  async warmup(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.refreshHotCache();
    } finally {
      this.running = false;
    }
  }

  private async refreshHotCache(): Promise<void> {
    this.logger.log('cache warmed');
  }
}
```

`running` 标志只在一个进程内有效。多副本时每个进程都会跑，需要分布式锁或只让一个实例执行。

`@Timeout` 只跑一次，适合启动预热和延迟补偿。

```ts
import { Injectable, Logger } from '@nestjs/common';
import { Timeout } from '@nestjs/schedule';

@Injectable()
export class BootstrapService {
  private readonly logger = new Logger(BootstrapService.name);

  @Timeout('warmup', 5_000)
  async warmup(): Promise<void> {
    this.logger.log('warming up connections');
  }
}
```

应用启动 5 秒后执行一次，之后不再触发。它不会因为失败而重排，想重试就在方法里写循环和退避，或者改用队列的延迟任务。

## 多副本、重启和异常

三个装饰器共有的第一个问题：调度器在进程内。起 4 个副本，任务就执行 4 次。

刷缓存这类幂等任务重复跑几次没事。发提醒、生成账单、扣款重复跑就是事故。

Nest 12 可以用 `@nestjs/locks` 的 `@OnOneInstance()`，让同一个任务在一个时刻只由一个实例执行：

```ts
import { OnOneInstance } from '@nestjs/locks';
import { Cron } from '@nestjs/schedule';

@Cron('0 2 * * *', { name: 'invoice-export' })
@OnOneInstance({ key: 'invoice-export' })
async exportInvoices(): Promise<void> {
  // ...
}
```

模块要先注册 `LocksModule.forRoot()`，和 `ScheduleModule.forRoot()` 放在同一层：

```ts
import { LocksModule } from '@nestjs/locks';

imports: [ScheduleModule.forRoot(), LocksModule.forRoot()]
```

只导入 `LocksModule` 时，它用的是进程内存储。单进程测试没问题，多副本部署时每个副本各拿各的锁，任务照样重复执行。包本身不附带 PostgreSQL 或 Redis 存储，只定义 `LockStore` 接口，需要你实现一个共享存储的 provider，并在构造函数里注册。`NODE_ENV=production` 且没有注册共享存储时，应用会拒绝启动，避免悄悄退化成进程内锁。

项目小、任务少时，拆一个只跑定时任务的 worker 更简单。

第二个问题：重启会丢状态。进程重启时没跑完的那次没了，错过的触发也不会补。

要求“至少跑一次”的业务，先把要做的事落库或入队，定时任务只负责扫描和触发。任务表里记状态，比依赖内存里的定时器可靠。

第三个问题：异常不会自动重试。装饰器方法抛出的异常会被捕获并记日志，但不会重新排队。

任务内部要自己决定失败语义：下一轮重跑、记一条待补偿记录，还是直接告警。日志里带上任务名和处理条数，`processed: 0` 连续出现通常说明任务“成功”了但什么都没做。

关机时，带 `waitForCompletion: true` 的任务会等当前这一轮跑完。如果任务要跑 5 分钟，而容器的停止宽限期只有 10 秒，进程仍会被杀掉。长任务要拆成小批次，或者移到独立 worker。

## 验收与选型

下面这组命令假设本地已经跑着示例项目。

```bash
docker compose logs -f api | grep -E "daily-report|cache-warmup|warming up"

curl -X POST localhost:3000/api/admin/jobs/daily-report/pause
curl -X POST localhost:3000/api/admin/jobs/daily-report/resume
```

【预期输出】

```text
[ReportsService] generating daily report
[CacheWarmupService] cache warmed
[BootstrapService] warming up connections
```

`@Timeout` 只出现一次，`@Interval` 每 30 秒出现一次，`@Cron` 在设定的钟点出现。暂停后日志停止，恢复后继续。

运行时控制任务用 `SchedulerRegistry`，任务必须先在装饰器里写 `name`：

```ts
import { Injectable } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';

@Injectable()
export class JobsAdminService {
  constructor(private readonly registry: SchedulerRegistry) {}

  pause(name: string): void {
    this.registry.getCronJob(name).stop();
  }

  resume(name: string): void {
    this.registry.getCronJob(name).start();
  }
}
```

`getCronJob` 找不到名字会抛错，管理接口要先做校验。

选型表：

| 需求 | 用什么 |
| --- | --- |
| 每天凌晨对账、生成报表 | `@Cron` + `timeZone` |
| 每分钟刷一次计数 | `@Cron` + `waitForCompletion` |
| 启动后预热、延迟补偿 | `@Timeout` |
| 定期拉第三方状态，任务很短 | `@Interval` + 防重入标志 |
| 运营可暂停、可改时间 | 命名任务 + `SchedulerRegistry` |
| 不能丢、要重试、要延迟 | 队列的重复任务，或任务表加轮询 |

常见坑：

| 写法 | 后果 |
| --- | --- |
| 多副本直接用 `@Cron` 发提醒 | 同一件事执行 N 次，用户收到 N 条 |
| 依赖“重启会补跑” | 不补，错过的触发永远丢失 |
| 任务抛异常就当重试了 | 不重试，只记一条日志 |
| 长任务用 `@Interval` | 上一轮没完下一轮又来，内存和连接被拖垮 |
| 容器 `TZ=UTC` 却写“凌晨 3 点” | 实际在北京时间 11 点执行 |
| `timeZone` 和 `utcOffset` 同时给 | 触发时间难以预测 |
| 忘记导入 `ScheduleModule.forRoot()` | 任务一个都不跑，也没有报错 |
| `forRoot()` 导入多次 | 每个任务注册多遍，执行多次 |
| 长任务放在 API 进程且宽限期很短 | 关机被强杀，留下半截状态 |

下一节写短链服务，把发号、跳转和缓存串起来。

<!-- chapter-nav:start -->
---

← [11.07 定时任务 + Redis 实现阅读量计数](07-定时任务+Redis实现阅读量计数.md) · [返回教程目录](../../README.md) · [11.09 实现一个短链服务](09-实现一个短链服务.md) →
<!-- chapter-nav:end -->
