# 第 49 章 定时任务与 @nestjs/schedule

## 细讲：定时任务与 @nestjs/schedule

定时任务，顾名思义就是你可以设定个时间，任务会在设定的时间自动执行。

比如上节我们在 Redis 里存取数据，然后通过定时任务在凌晨 4 点刷入数据库。

这节我们就更全面地学下定时任务。

新建个 Nest 项目：

```bash
pnpm dlx @nestjs/cli@12 new schedule-task \
  --package-manager pnpm \
  --skip-tests \
  --no-observe \
  --skills none
```

这段命令创建 `schedule-task` 项目并安装依赖。

![](../../assets/p1-119-01.png)

然后安装定时任务的包：

```bash
pnpm add @nestjs/schedule
```

这里安装的是调度模块，`@Cron`、`@Interval` 和 `@Timeout` 都由它提供。下一步在 `AppModule` 里引入：

![](../../assets/p1-119-02.png)

`src/app.module.ts`

```ts
import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

@Module({
  imports: [ScheduleModule.forRoot()],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

这里把 `ScheduleModule.forRoot()` 放进根模块的 `imports`，应用启动时才会扫描 `@Cron`、`@Interval` 和 `@Timeout`。

`ScheduleModule.forRoot()` 只需要在根模块导入一次。重复导入会让同一个任务注册多次，日志里会看到同一个任务连续执行好几遍。

然后就可以创建定时任务了。

我们创建一个 service：

```bash
pnpm nest g service task --flat --no-spec
```

这段命令生成 `TaskService`，并跳过测试文件。

![](../../assets/p1-119-03.png)

通过 `@Cron` 声明任务执行时间：

`src/task.service.ts`

```ts
import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

@Injectable()
export class TaskService {
  @Cron(CronExpression.EVERY_5_SECONDS)
  handleCron(): void {
    console.log('task execute');
  }
}
```

`CronExpression.EVERY_5_SECONDS` 展开后是 `*/5 * * * * *`。启动后不用请求任何接口，控制台每 5 秒打印一行 `task execute`。

把服务跑起来试下：

```bash
pnpm start:dev
```

这段命令启动开发服务器，观察定时任务的日志。

![](../../assets/p1-119-04.gif)

可以看到，任务每 5 秒都会执行。

当然，也可以注入其他模块的 service。

我们创建一个 `aaa` 模块：

```bash
pnpm nest g resource aaa
```

这段命令生成一个完整的资源模块，用来演示动态增删任务。

![](../../assets/p1-119-05.png)

把 `AaaService` 导出：

![](../../assets/p1-119-06.png)

然后在 `TaskService` 注入：

```ts
import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AaaService } from './aaa/aaa.service.js';

@Injectable()
export class TaskService {
  constructor(private readonly aaaService: AaaService) {}

  @Cron(CronExpression.EVERY_5_SECONDS)
  handleCron(): void {
    console.log('task execute:', this.aaaService.findAll());
  }
}
```

这里用构造器注入 `AaaService`，Nest 会先创建 `AaaModule` 的 provider，再把实例交给 `TaskService`。`AaaModule` 没有导出这个 provider 时，启动会报依赖解析失败。

这样就可以定时执行 `AaaService` 的方法：

![](../../assets/p1-119-07.png)

上节我们定时把 Redis 数据刷入数据库就是这样做的。

我们设置的每 5 秒执行一次，其实是一个 cron 表达式：

![](../../assets/p1-119-08.png)

cron 表达式有这 7 个字段：

![](../../assets/p1-119-09.png)

其中年是可选的，所以一般都是 6 个。

每个字段都可以写 `*`，比如秒写 `*` 就代表每秒都会触发，日期写 `*` 就代表每天都会触发。

但当你指定了具体的日期的时候，星期得写 `?`。

比如表达式是：

```text
7 12 13 10 * ?
```

就是每月 10 号的 13:12:07 执行这个定时任务。

但这时候你不知道是星期几，如果写 `*` 代表不管哪天都会执行，这时候就要写 `?`，代表忽略星期。

同样，你指定了星期的时候，日期也可能和它冲突，这时候也要指定 `?`。

但只有日期和星期可以指定 `?`，因为只有这俩字段是相互影响的。

除了指定一个值外，还可以指定范围，比如分钟指定 `20-30`：

```text
0 20-30 * * * *
```

这个表达式就是从 20 到 30 的每分钟每个第 0 秒都会执行。

当然也可以指定枚举值，通过 `,` 分隔。

比如每小时的第 5 和第 10 分钟的第 0 秒执行定时任务：

```text
0 5,10 * * * *
```

而且还可以通过 `/` 指定每隔多少时间触发一次。

比如从第 5 分钟开始，每隔 10 分钟触发一次：

```text
0 5/10 * * * *
```

此外，日期和星期还支持几个特殊字符：

![](../../assets/p1-119-10.png)

`L` 是 last，`L` 用在星期的位置就是星期六：

```text
* * * ? * L
```

`L` 用在日期的位置就是每月最后一天：

```text
* * * L * ?
```

`W` 代表工作日 workday，只能用在日期位置，代表从周一到周五：

```text
* * * W * ?
```

当你指定 `2W` 的时候，代表每月的第二个工作日：

```text
* * * 2W * ?
```

`LW` 可以在指定日期时连用，代表每月最后一个工作日：

```text
* * * LW * ?
```

星期的位置还可以用 `4#3` 表示每个月第 3 周的星期三：

```text
* * * ? * 4#3
```

同理，每个月的第二周的星期天就是这样：

```text
* * * ? * 1#2
```

此外，星期几除了可以用从 1（星期天）到 7（星期六）的数字外，还可以用单词的前三个字母：`SUN`、`MON`、`TUE`、`WED`、`THU`、`FRI`、`SAT`。

我们来看几个例子。

每隔 5 秒执行一次：

```text
*/5 * * * * ?
```

每天 5-15 点整点触发：

```text
0 0 5-15 * * ?
```

每天 10 点、14 点、16 点触发：

```text
0 0 10,14,16 * * ?
```

每个星期三中午 12 点：

```text
0 0 12 ? * WED
```

每周二、四、六下午五点：

```text
0 0 17 ? * TUES,THUR,SAT
```

每月最后一天 22 点执行一次：

```text
0 0 22 L * ?
```

2026 年至 2027 年的每月的最后一个星期五上午 9:30 触发：

```text
0 30 9 ? * 6L 2026-2027
```

每月的第三个星期五上午 10:15 触发：

```text
0 15 10 ? * 6#3
```

基本就这些语法。

但自己写这样的 cron 表达式还是挺麻烦的，所以 Nest 提供了一些常量可以直接用：

![](../../assets/p1-119-11.png)

这个 `@Cron` 装饰器还有第二个参数，可以指定定时任务的名字，还有时区：

![](../../assets/p1-119-12.png)

时区的名字可以在 [Moment Timezone 的时区列表](https://momentjs.com/timezone/) 里查：

![](../../assets/p1-119-13.gif)

除了 `@Cron` 之外，你还可以用 `@Interval` 指定任务的执行间隔，参数是毫秒值：

![](../../assets/p1-119-14.png)

```ts
@Interval('task2', 500)
task2(): void {
  console.log('task2');
}
```

第二个参数 `500` 是毫秒。它按应用启动时间起算，每 500 毫秒打印一次 `task2`，不会等到整秒才触发。

![](../../assets/p1-119-15.gif)

还可以用 `@Timeout` 指定多长时间后执行一次：

```ts
@Timeout('task3', 3000)
task3(): void {
  console.log('task3');
}
```

`Timeout` 只执行一次。应用启动 3 秒后打印 `task3`，之后不会再打印；如果想重试，要在方法里自己写循环。

![](../../assets/p1-119-16.png)

综上，我们可以通过 `@Cron`、`@Interval`、`@Timeout` 创建 3 种定时任务。

我们知道了怎么声明定时任务，那能不能管理定时任务，也就是对它做增删改呢？

当然是可以的。

我们在 `AppModule` 里注入 `SchedulerRegistry`，然后在 `onApplicationBootstrap` 的生命周期里拿到所有的 cronJobs 打印下：

![](../../assets/p1-119-17.png)

```ts
import {
  Inject,
  Module,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';

@Module({})
export class AppModule implements OnApplicationBootstrap {
  @Inject(SchedulerRegistry)
  private readonly schedulerRegistry: SchedulerRegistry;

  onApplicationBootstrap(): void {
    const jobs = this.schedulerRegistry.getCronJobs();
    console.log(jobs);
  }
}
```

可以看到，拿到了我们声明的 task1 的定时任务：

![](../../assets/p1-119-18.png)

这样看不方便，我们加一下调试配置：

![](../../assets/p1-119-19.png)

`.vscode/launch.json`

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "node",
      "request": "launch",
      "name": "debug nest",
      "runtimeExecutable": "pnpm",
      "args": ["run", "start:dev"],
      "skipFiles": ["<node_internals>/**"],
      "console": "integratedTerminal"
    }
  ]
}
```

`runtimeExecutable` 用 `pnpm`，`args` 指向项目的 `start:dev`。启动调试后，`skipFiles` 会跳过 Node 内部源码，断点只停在项目代码里。

打个断点：

![](../../assets/p1-119-20.png)

把之前的服务停掉，点击 debug 启动：

![](../../assets/p1-119-21.png)

代码会在断点处断住：

![](../../assets/p1-119-22.png)

这样就方便多了。

切换到 debug console 就可以动态执行表达式。

比如拿到所有的 interval 定时任务的名字：

![](../../assets/p1-119-23.png)

再根据名字拿到具体的 interval 定时任务：

![](../../assets/p1-119-24.png)

```ts
this.schedulerRegistry.getIntervals();
this.schedulerRegistry.getInterval('task2');
```

这里从注册表里取出所有 interval 任务，以及指定名字的任务。

timeout 和 cron 类型的定时任务也是同理：

![](../../assets/p1-119-25.png)

```ts
this.schedulerRegistry.getTimeouts();
this.schedulerRegistry.getTimeout('task3');
```

这里用同样的方式取出 timeout 任务。

![](../../assets/p1-119-26.png)

```ts
this.schedulerRegistry.getCronJobs();
this.schedulerRegistry.getCronJob('task1');
```

这里要注意：`getCronJob('task1')` 找不到这个名字会直接抛异常。管理接口收到任务名后，要先查 `getCronJobs().has(name)`，不要拿用户输入直接去取。

当然，它还有增加和删除定时任务的 API：

![](../../assets/p1-119-27.png)

我们来写个具体的案例。

把声明的 3 个 task 删掉，再动态添加 3 个。

自己创建定时任务，需要安装 cron 的包：

```bash
pnpm add cron
```

这段命令安装 `cron` 包，供 `CronJob` 使用。

然后实现下删除定时任务的逻辑：

```ts
import { Module, OnApplicationBootstrap } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';

@Module({})
export class AppModule implements OnApplicationBootstrap {
  constructor(
    private readonly schedulerRegistry: SchedulerRegistry,
  ) {}

  onApplicationBootstrap(): void {
    const crons = this.schedulerRegistry.getCronJobs();

    crons.forEach((item, key) => {
      item.stop();
      this.schedulerRegistry.deleteCronJob(key);
    });

    const intervals = this.schedulerRegistry.getIntervals();
    intervals.forEach((item) => {
      const interval = this.schedulerRegistry.getInterval(item);
      clearInterval(interval);
      this.schedulerRegistry.deleteInterval(item);
    });

    const timeouts = this.schedulerRegistry.getTimeouts();
    timeouts.forEach((item) => {
      const timeout = this.schedulerRegistry.getTimeout(item);
      clearTimeout(timeout);
      this.schedulerRegistry.deleteTimeout(item);
    });

    console.log(this.schedulerRegistry.getCronJobs());
    console.log(this.schedulerRegistry.getIntervals());
    console.log(this.schedulerRegistry.getTimeouts());
  }
}
```

为什么停掉 CronJob 用 `job.stop()`，而停掉 timeout 和 interval 用 `clearTimeout` 和 `clearInterval` 呢？

因为 timeout 和 interval 本来就是基于 `setTimeout`、`setInterval` 的原生 API 封装出来的。

而 CronJob 则是基于 cron 包。

跑起来试下：

```bash
pnpm start:dev
```

这段命令重启服务，确认任务已经停止。

确实没有定时任务执行了：

![](../../assets/p1-119-28.png)

当然，还可以动态添加定时任务：

![](../../assets/p1-119-29.png)

```ts
import { CronJob } from 'cron';

const job = new CronJob('0/5 * * * * *', () => {
  console.log('cron job');
});

this.schedulerRegistry.addCronJob('job1', job);
job.start();

const interval = setInterval(() => {
  console.log('interval job');
}, 3000);
this.schedulerRegistry.addInterval('job2', interval);

const timeout = setTimeout(() => {
  console.log('timeout job');
}, 5000);
this.schedulerRegistry.addTimeout('job3', timeout);
```

这里也可以看出来 CronJob 是基于 cron 包封装的，而 interval 和 timeout 就是用的原生 API。

![](../../assets/p1-119-30.png)

跑起来可以看到，定时任务确实都添加成功了。

也就是说，我们可以注入 `SchedulerRegistry` 来动态增删定时任务。

这节我们学习了定时任务，用到 `@nestjs/schedule` 这个包。

主要有 cron、timeout、interval 这 3 种任务。

其中 cron 是依赖 cron 包实现的，而后两种则是对原生 API 的封装。

我们学习了 cron 表达式，还是挺复杂的，当然，你也可以直接用 `CronExpression` 的一些常量。

此外，你还可以注入 `SchedulerRegistry` 来对定时任务做增删改查。

定时任务里可以注入 service，来定时执行一些逻辑，在特定业务场景下是很有用的。

## 三种声明式任务怎么选

`@Cron()` 按日历时间触发，`@Interval()` 按固定间隔触发，`@Timeout()` 只在应用启动后延迟执行一次。

```ts
import { Injectable, Logger } from '@nestjs/common';
import {
  Cron,
  CronExpression,
  Interval,
  Timeout,
} from '@nestjs/schedule';

@Injectable()
export class TaskExamples {
  private readonly logger = new Logger(TaskExamples.name);

  @Cron(CronExpression.EVERY_5_SECONDS)
  onCron(): void {
    this.logger.log('每 5 秒执行');
  }

  @Interval(10_000)
  onInterval(): void {
    this.logger.log('每 10 秒执行');
  }

  @Timeout(3_000)
  onTimeout(): void {
    this.logger.log('启动 3 秒后执行一次');
  }
}
```

`@Interval()` 底层是 `setInterval()`，从任务注册时刻开始按间隔触发。`@Cron()` 按表达式对齐到具体秒、分、日，适合“每天凌晨 3 点”的任务。`@Timeout()` 底层是 `setTimeout()`，适合延迟初始化或启动后的短时清理。

| 装饰器 | 触发方式 | 适合 | 注意 |
| --- | --- | --- | --- |
| `@Cron()` | 日历时间表达式 | 每日汇总、定时清理 | 考虑时区与夏令时 |
| `@Interval()` | 固定毫秒间隔 | 高频轮询、心跳 | 慢任务可能重叠 |
| `@Timeout()` | 启动后延迟一次 | 延迟检查、预热 | 应用重启会重新计时 |

`CronExpression` 提供常用常量，例如 `EVERY_5_SECONDS`、`EVERY_MINUTE`、`EVERY_HOUR`、`EVERY_DAY_AT_MIDNIGHT`。生产代码最好写明确表达式或带名称的常量，避免某天升级依赖后枚举值改变。

## Cron 表达式的六段格式

`@nestjs/schedule` 使用六段或五段表达式，常见解释如下：

```text
* * * * * *
| | | | | |
| | | | | 星期几（0-6，0 是周日）
| | | | 月
| | | 日
| | 小时
| 分钟
秒（可选）
```

常用示例：

| 表达式 | 含义 |
| --- | --- |
| `0 */10 * * * *` | 每 10 分钟整点 |
| `0 0 3 * * *` | 每天 03:00 |
| `0 30 8 * * 1-5` | 周一到周五 08:30 |
| `0 0 0 1 * *` | 每月 1 日 00:00 |
| `45 * * * * *` | 每分钟第 45 秒 |

写表达式时先确认服务器时区。`@Cron('0 0 3 * * *', { timeZone: 'Asia/Shanghai' })` 明确指定业务时区，比依赖容器默认时区可靠。不要同时传 `timeZone` 和 `utcOffset`，它们互相冲突。

## 防止任务重叠与命名管理

默认情况下，上一轮 cron 还没结束，下一轮到点仍会启动。财务汇总、清理文件这种重任务要在配置里设置 `waitForCompletion: true`：

```ts
@Cron('0 0 3 * * *', {
  name: 'daily-booking-summary',
  timeZone: 'Asia/Shanghai',
  waitForCompletion: true,
})
async createDailySummary(): Promise<void> {
  await this.statsService.aggregateYesterday();
}
```

`waitForCompletion` 只针对 `@Cron()`。`@Interval()` 没有这个装饰器选项，若任务可能慢于间隔，要在方法内部加互斥标记或改用 cron 表达式。

`name` 让任务可以在运行时被查询和控制。通过 `SchedulerRegistry` 获取任务：

```ts
import { SchedulerRegistry } from '@nestjs/schedule';

constructor(private readonly scheduler: SchedulerRegistry) {}

pauseBackup(): void {
  this.scheduler.getCronJob('daily-booking-summary').stop();
}

resumeBackup(): void {
  this.scheduler.getCronJob('daily-booking-summary').start();
}
```

`stop()` 停止后续触发，不终止正在执行的回调。恢复前可以查看 `nextDate()` 和 `lastDate()`，但这两个方法是 cron 库返回的时间对象，时区显示可能与业务时区不同。

动态创建和删除任务：

```ts
import { CronJob } from 'cron';

addJob(seconds: string): void {
  const job = new CronJob(`${seconds} * * * * *`, () => {
    this.logger.log(`动态任务在 ${seconds} 秒触发`);
  });
  this.scheduler.addCronJob('dynamic-job', job);
  job.start();
}

removeJob(): void {
  this.scheduler.deleteCronJob('dynamic-job');
}
```

先检查同名任务是否存在，否则重复添加会抛出错误。动态任务适合用户配置的提醒，普通固定任务用装饰器更易读。

## 定时任务失败与幂等

`@Cron()`、`@Interval()`、`@Timeout()` 会自动用 `try-catch` 包裹回调，并把异常记录到内置日志。但这只代表“异常被记录”，不代表任务重试或业务成功。

任务必须可重复执行：

- 先查业务状态，再决定是否执行。
- 用唯一键或状态条件更新，防止两轮任务同时处理同一行。
- 记录执行开始时间、完成时间和处理数量。
- 失败时不把半成品标成完成。

例如过期预订处理：

```ts
@Cron('0 * * * * *', {
  name: 'expire-hold-bookings',
  timeZone: 'Asia/Shanghai',
  waitForCompletion: true,
})
async expireHoldBookings(): Promise<void> {
  const now = new Date();
  const expired = await this.bookings.findExpiredHolds(now);

  for (const booking of expired) {
    await this.bookings.expireIfStillPending(booking.id, now);
  }
}
```

`expireIfStillPending` 必须在数据库里检查状态，不能假设“查出来之后它还是 pending”。任务重试或人工重跑时，已经过期的记录不应再次被处理。

## 多实例部署的重复执行

调度器运行在每个 NestJS 进程里。API 部署两个实例时，两个进程都会各自触发同一个 `@Cron()`，除非把调度器只放在一个 Worker 中。

优先方案是让独立的 `worker` 应用承担定时任务，API 不启动 `ScheduleModule`。Worker 部署一个副本时，任务天然只执行一次；需要多副本高可用时，使用数据库锁或 Redis 锁，确保同一任务在同一时间窗口只由一个实例执行。

“加锁”不能只锁内存。两个容器各有自己的内存，内存互斥无效。锁的过期时间要大于任务最长执行时间，并且成功续租；锁丢失后任务要继续检查幂等。

如果任务只是清缓存，重复执行影响小；如果是扣款、发通知或生成账单，重复执行的代价很高，必须在数据层设计幂等键。

## 启动、时区和关闭边界

定时任务在 `onApplicationBootstrap` 阶段注册，应用还没完成初始化时不会触发。不要在构造器里依赖任务已经启动。

容器默认时区经常是 UTC。业务要求北京时间凌晨 3 点，就必须写 `timeZone: 'Asia/Shanghai'`，不要依赖宿主机设置。表达式里的 `0 0 3 * * *` 在 UTC 执行是北京时间上午 11 点。

在优雅退出时，调度模块会停止调度器，但正在执行的 async 回调未必能被强制取消。任务要检查应用关闭状态，耗时循环要支持 `AbortSignal` 或关闭信号，避免容器退出时数据库连接已关闭但任务还在写。

## 常用装饰器与注册表速查

| 名称 | 位置 | 用途 |
| --- | --- | --- |
| `ScheduleModule.forRoot()` | 根模块 | 启用调度，只调用一次 |
| `@Cron('* * * * * *')` | 方法 | 按日历执行 |
| `@Interval(ms)` | 方法 | 按固定间隔执行 |
| `@Timeout(ms)` | 方法 | 启动后执行一次 |
| `CronExpression` | 枚举 | 常用 cron 常量 |
| `waitForCompletion` | Cron 选项 | 避免上一轮未完成时再次触发 |
| `timeZone` | Cron 选项 | 指定 IANA 时区 |
| `SchedulerRegistry` | 注入服务 | 查询、停止、启动、增删动态任务 |

## 在会议室项目中的位置

定时任务集中在 `apps/worker`，例如每分钟清理临时上传文件、每小时扫描过期未确认预订、每天生成会议室利用率快照。它们不放在 HTTP Controller 的请求路径里，也不使用 `setInterval` 直接写在 Service 中。

API 只负责接收请求和写事实，Worker 通过数据库或队列读取任务。任务脚本与 HTTP 日志分开配置，方便单独查看执行记录和重启 Worker。

## 本章小结

本章围绕“定时任务与 @nestjs/schedule”讲清概念、最小可运行示例、参数解释、失败边界和会议室项目中的位置。

## 参考链接

- [NestJS Task Scheduling](https://docs.nestjs.com/application/task-scheduling)
- [cron 包文档](https://www.npmjs.com/package/cron)
- [crontab.guru](https://crontab.guru/)

---

← [第 48 章 事件驱动与 @nestjs/event-emitter](48-事件驱动与EventEmitter.md) · [返回教程目录](../../README.md) · [第 50 章 响应压缩、静态资源与 SPA 托管](../03-Web工程与安全/50-响应压缩静态资源与SPA托管.md) →
