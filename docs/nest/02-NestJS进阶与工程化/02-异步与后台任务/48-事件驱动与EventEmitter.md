# 第 48 章 事件驱动与 @nestjs/event-emitter

预订创建成功后，后面跟着一串动作：发送通知、写审计记录、清理统计缓存、通知实时页面。

把这些动作都写在 `BookingsService.create()` 里，预订服务会逐渐认识用户、短信、统计、文件和 WebSocket 模块。每增加一个副作用，都要修改同一个方法。

发布/订阅把“发生了什么”和“谁关心它”分开。预订服务只发布 `booking.created`；通知、审计和统计分别监听。NestJS 通过 `@nestjs/event-emitter` 提供进程内事件总线。

![进程内事件解耦](../../assets/48-events-decouple.png)

*图 48-1：发布者只发送事实，多个监听器独立决定后续动作（本教程自绘）。*

## 事件驱动、直接调用与消息队列的区别

直接调用是同步的：`await notification.send()` 完成之前，创建接口不会返回。调用者和被调用者必须同时存在，错误也会沿着调用栈回到写入流程。

进程内事件是“发出去就继续”：`emit()` 把事件交给当前进程里的监听器，不经过网络。它适合把非关键副作用从主流程中拆开，但没有持久化保证。

消息队列跨进程传递消息，支持确认、重试和死信，但也需要消费者、连接和部署。只有需要可靠投递或跨实例消费时，才引入队列。

| 机制 | 调用关系 | 失败后事件会怎样 | 适合 |
| --- | --- | --- | --- |
| 直接调用 | 调用者等待被调用者 | 异常回到调用者 | 必须立即知道结果的逻辑 |
| EventEmitter | 当前进程内广播 | 进程退出或重启可能丢失 | 审计、统计、低价值通知 |
| 消息队列 | 独立进程异步消费 | 可以重试、进入死信 | 必须执行的副作用 |

## 安装与注册

安装事件模块：

```bash
pnpm add @nestjs/event-emitter
```

在根模块注册一次：

```ts
// src/app.module.ts
import { Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { BookingsModule } from './bookings/bookings.module.js';

@Module({
  imports: [
    EventEmitterModule.forRoot({
      wildcard: false,
      delimiter: '.',
      maxListeners: 20,
      ignoreErrors: false,
    }),
    BookingsModule,
  ],
})
export class AppModule {}
```

`forRoot()` 会注册全局模块并扫描应用里的 `@OnEvent()` 监听器。扫描发生在应用启动阶段，确保各模块已加载完再绑定处理函数。

只在一个模块调用 `forRoot()`。在多个模块重复调用会让同一个监听器按注册次数重复执行，日志里会出现同一条通知发送多次。

常用选项：

| 选项 | 作用 | 建议 |
| --- | --- | --- |
| `wildcard` | 允许 `booking.*` 这样的通配符监听 | 只有需要批量订阅时开启 |
| `delimiter` | 事件名分隔符 | 统一用 `.` |
| `maxListeners` | 单个事件允许的最大监听器数 | 超过默认值时显式设置 |
| `ignoreErrors` | 错误事件没有监听器时是否忽略 | 保持默认，避免掩盖问题 |

## 发布事件

注入 `EventEmitter2`：

```ts
// src/bookings/booking-events.publisher.ts
import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

export const BookingEvent = {
  Created: 'booking.created',
  Approved: 'booking.approved',
  Cancelled: 'booking.cancelled',
} as const;

export type BookingCreatedPayload = {
  bookingId: string;
  roomId: string;
  userId: string;
  createdAt: string;
};

@Injectable()
export class BookingEventsPublisher {
  constructor(private readonly events: EventEmitter2) {}

  created(payload: BookingCreatedPayload): void {
    this.events.emit(BookingEvent.Created, payload);
  }
}
```

事件名使用过去式，表示已经发生的事实。`sendEmail` 是命令，`booking.created` 是事实；监听者可以自行决定是否发邮件、是否写日志。

载荷只放必要标识和字段。不要传整个 ORM 对象，后续业务修改字段时会破坏不知道这个变化的监听器。

发布方不需要知道有几个监听器，也不应该读取监听器的返回值。事件不是隐藏的远程调用。

## 监听事件

在需要处理副作用的 Provider 中声明监听器：

```ts
// src/notifications/booking-created.listener.ts
import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  BookingEvent,
  type BookingCreatedPayload,
} from '../bookings/booking-events.publisher.js';

@Injectable()
export class BookingCreatedListener {
  private readonly logger = new Logger(BookingCreatedListener.name);

  @OnEvent(BookingEvent.Created)
  async handle(payload: BookingCreatedPayload): Promise<void> {
    this.logger.log(`准备发送预订通知: ${payload.bookingId}`);
    // await this.mailer.sendBookingCreated(payload)
  }
}
```

默认情况下，`emit()` 按注册顺序调用同步监听器，并等待同步监听器返回。监听器抛出的异常会影响发布方；如果通知失败不应该阻止预订响应，就在监听器内部捕获并记录，或者使用异步监听选项。

声明 `{ async: true }`：

```ts
@OnEvent(BookingEvent.Created, { async: true })
async sendNotification(payload: BookingCreatedPayload): Promise<void> {
  try {
    await this.mailer.sendBookingCreated(payload);
  } catch (error) {
    this.logger.error(`通知发送失败: ${payload.bookingId}`, error);
  }
}
```

异步监听不会阻塞发布方，但错误不会自动回到 HTTP 请求。它只适合允许失败且有人监控的副作用。必须执行的通知要根据业务决定使用 Outbox 和队列，而不是盲目加 `async: true`。

需要等待所有 Promise 监听器完成时用 `emitAsync()`：

```ts
await this.events.emitAsync(BookingEvent.Created, payload);
```

`emitAsync()` 仍然不提供跨进程持久化，也不能把监听器已经失败的事实回滚，因为你已经在之前提交了数据库事务。它只适合当前进程内需要等待处理完成的场景。

## 监听器优先级、通配符和启动时机

同一事件的多个监听器可以设置优先级：

```ts
@OnEvent(BookingEvent.Created, { priority: 10 })
checkAuditRequirement(payload: BookingCreatedPayload) {}

@OnEvent(BookingEvent.Created)
sendNotification(payload: BookingCreatedPayload) {}

@OnEvent(BookingEvent.Created, { priority: -5 })
refreshStats(payload: BookingCreatedPayload) {}
```

优先级高的先执行，默认优先级是 `0`。但优先级只决定“开始调用的顺序”，前一个监听器抛错并不会阻止后面的监听器运行；安全校验不能只靠“高优先级抛异常”。

通配符更适合日志和审计，不适合把业务逻辑藏在一堆模糊模式里：

```ts
@OnEvent('booking.*')
handleAnyBookingEvent(payload: unknown): void {
  this.logger.debug({ event: 'booking.*', payload });
}
```

启用 `wildcard: true` 后，`booking.*` 匹配一层事件名，`booking.**` 匹配多层。监听通配符会收到不同载荷类型，处理函数要先判断结构。

应用启动早期，监听器可能还没注册完成。如果启动钩子需要发事件，用 `EventEmitterReadinessWatcher`：

```ts
import {
  EventEmitterReadinessWatcher,
  EventEmitter2,
} from '@nestjs/event-emitter';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';

@Injectable()
export class StartupEventService implements OnApplicationBootstrap {
  constructor(
    private readonly events: EventEmitter2,
    private readonly readiness: EventEmitterReadinessWatcher,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.readiness.waitUntilReady();
    this.events.emit('booking.created', {
      bookingId: 'startup-warmup',
      roomId: 'warmup-room',
      userId: 'system',
      createdAt: new Date().toISOString(),
    });
  }
}
```

`waitUntilReady()` 等待所有声明式监听器注册完成。它不解决监听器失败，但能避免“启动时发出的唯一事件没人收到”。

## 作用域与监听器实例

普通 Provider 是单例，监听器方法共享一个实例。不要在字段里保存某个请求或某个用户的临时状态。

请求作用域的 Provider 每次加监听器都会创建新实例，事件载荷会代替 `REQUEST` 注入。它适合把一次事件的处理上下文隔离到实例里，但实例化更频繁，也可能改变优先级行为的直觉。

```ts
import { Inject, Injectable, Scope } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';

@Injectable({ scope: Scope.REQUEST })
export class AuditContextService {
  constructor(@Inject(REQUEST) private readonly payload: unknown) {}
}
```

在事件场景里，`REQUEST` 注入的值就是该次事件载荷。没有充分理由时使用默认单例作用域。

## 失败边界：事件丢了还是监听器没执行

先区分三种情况：

- 发布者没有调用 `emit()`：先检查事件名和业务分支是否执行。
- 发布者调用了，但监听器未注册：检查 `AppModule` 是否只导入一次 `forRoot()`，以及监听器 Provider 是否在某个模块注册。
- 事件发布在事务内，事务随后回滚：监听器已经收到过一次“假成功”。事件应在事务提交后发布，不应在事务回调里发布。

进程崩溃时，已 `emit()` 但还没完成的异步监听器会丢失。进程重启后，内存里的监听器不会知道曾经有一条预订通知需要发送。

![可靠事件与 Outbox](../../assets/48-events-outbox.png)

*图 48-2：直接 emit 解决解耦但不持久化；可靠副作用要把待发送事件和业务写入放进同一事务（本教程自绘）。*

需要可靠副作用时，做法是 Outbox：

1. 在同一个数据库事务里写业务表和 `outbox` 表。
2. 提交后，由后台 Worker 读取未发送的 `outbox` 记录。
3. Worker 把消息发给队列，成功后再标记已发送。
4. 消费方使用幂等键，允许至少一次投递带来的重复。

这套流程会把事件总线从“可靠性来源”降级为“通知提醒”。`EventEmitter2` 在这个设计里可以负责提醒 Worker 有新记录，但数据库才是最终依据。

## 常用命令与参数速查

| 操作 | 写法 | 说明 |
| --- | --- | --- |
| 注册全局总线 | `EventEmitterModule.forRoot()` | 整个应用只调用一次 |
| 发布事件 | `events.emit(name, payload)` | 同步监听器会先执行 |
| 等待监听器 | `await events.emitAsync(name, payload)` | 等待当前进程中的 Promise |
| 声明监听 | `@OnEvent(name)` | 处理器方法 |
| 异步监听 | `@OnEvent(name, { async: true })` | 不阻塞发布方 |
| 设置优先级 | `@OnEvent(name, { priority: 10 })` | 数值越大越先调用 |
| 等待监听器就绪 | `await watcher.waitUntilReady()` | 用于应用启动钩子 |

监听器不是越异步越好。需要回滚的写入留在原事务里；可以重试的通知放进队列；只影响本次可观察状态的事情再使用进程内事件。

## 在会议室项目中的位置

`BookingsService` 完成 `db.transaction()` 后调用 `BookingEventsPublisher.created()`。通知监听器发送站内信，统计监听器清理缓存，审计监听器写独立日志。

如果通知失败，预订已经成功，API 仍然返回 201，日志里记录失败原因。不要在监听器里重新抛出让请求返回 500，否则客户端会以为预订失败并重新提交，造成重复预订。

清理缓存失败也不能回滚数据库。下一次读取时缓存未命中会重新查询数据库，最终恢复一致；这正是缓存和事件解耦的边界。

## 模块接线的最小完整例子

事件总线是全局模块，但发布者和监听器仍然必须各自在自己所属的模块登记：

```ts
// src/bookings/bookings.module.ts
import { Module } from '@nestjs/common';
import { BookingsController } from './bookings.controller.js';
import { BookingsService } from './bookings.service.js';
import { BookingEventsPublisher } from './booking-events.publisher.js';

@Module({
  controllers: [BookingsController],
  providers: [BookingsService, BookingEventsPublisher],
})
export class BookingsModule {}
```

```ts
// src/notifications/notifications.module.ts
import { Module } from '@nestjs/common';
import { BookingCreatedListener } from './booking-created.listener.js';

@Module({
  providers: [BookingCreatedListener],
})
export class NotificationsModule {}
```

```ts
// src/app.module.ts
import { Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { BookingsModule } from './bookings/bookings.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';

@Module({
  imports: [
    EventEmitterModule.forRoot(),
    BookingsModule,
    NotificationsModule,
  ],
})
export class AppModule {}
```

`AppModule` 导入 `EventEmitterModule` 后，`EventEmitter2` 可以被构造器注入。`NotificationsModule` 导入的只是自己模块，不需要再 import EventEmitterModule；全局模块负责注入 token，但监听器类仍要在 providers 中实例化。

如果开始页面写着“为什么一个事件只有一部分监听器执行”，优先检查两个地方：监听器类是否登记在 providers，事件名是否拼写一致。

## 发布事件的事务顺序

错误的顺序：

```ts
async create(input: CreateBookingInput) {
  return this.db.transaction(async (tx) => {
    const booking = await tx.orm.public.Booking.create(input);

    this.events.emit(BookingEvent.Created, {
      bookingId: booking.id,
      roomId: booking.roomId,
      userId: booking.userId,
      createdAt: booking.createdAt.toISOString(),
    });

    await this.cache.clearRoom(booking.roomId);
    return booking;
  });
}
```

问题在于：监听器可能在事务提交之前就开始发送通知，缓存也开始删除。事务如果因为冲突或约束失败而回滚，通知已经发出去，外部系统无法回滚。

正确的顺序：

```ts
async create(input: CreateBookingInput) {
  const booking = await this.db.transaction(async (tx) => {
    return this.bookings.create(tx, input);
  });

  this.events.emit(BookingEvent.Created, {
    bookingId: booking.id,
    roomId: booking.roomId,
    userId: booking.userId,
    createdAt: booking.createdAt.toISOString(),
  });

  return booking;
}
```

提交成功后才发事件，通知和缓存不会看到回滚的数据。代价是提交与发布之间可能进程崩溃而丢失事件，这就是 Outbox 要补的缝隙。

## 监听器失败与重试

不同副作用对失败的敏感度不同：

| 副作用 | 失败是否影响主请求 | 处理方式 |
| --- | --- | --- |
| 写审计日志 | 通常不影响 | 同步或异步记录，失败写应用日志 |
| 发站内通知 | 不应影响创建 | 内部捕获，异步或 Outbox |
| 更新统计缓存 | 不应影响创建 | 删除缓存，让下一次读取重建 |
| 扣款或发送验证码 | 必须知道结果 | 不放进普通事件，使用可靠队列或显式调用 |

同步监听器抛异常会回到 `emit()` 的调用方。若预订创建后 `this.events.emit()` 抛出，接口可能返回 500，而数据库已经提交，用户再次提交就会重复预订。

需要把错误集中处理时，在监听器里做边界：

```ts
@OnEvent(BookingEvent.Created, { async: true, suppressErrors: true })
async handleBookingCreated(payload: BookingCreatedPayload): Promise<void> {
  try {
    await this.notifications.sendBookingCreated(payload);
  } catch (error) {
    this.logger.error(
      `booking notification failed: ${payload.bookingId}`,
      error instanceof Error ? error.stack : String(error),
    );
  }
}
```

`suppressErrors` 可以把监听器错误记录到内置日志，但不要依赖它替代业务日志；你仍然需要知道哪条预订的哪一步失败。

## 在事务中写入 Outbox

一个更可靠的最小 Outbox 表可以包含这些字段：

```sql
CREATE TABLE outbox_events (
  id uuid PRIMARY KEY,
  aggregate_type text NOT NULL,
  aggregate_id text NOT NULL,
  event_type text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  CONSTRAINT outbox_events_event_key
    UNIQUE (aggregate_type, aggregate_id, event_type)
);
```

写入业务行和 Outbox 行使用同一个 `tx`：

```ts
await this.db.transaction(async (tx) => {
  const booking = await tx.orm.public.Booking.create(input);

  await tx.orm.public.OutboxEvent.create({
    id: crypto.randomUUID(),
    aggregateType: 'booking',
    aggregateId: booking.id,
    eventType: BookingEvent.Created,
    payload: {
      bookingId: booking.id,
      roomId: booking.roomId,
      userId: booking.userId,
    },
  });
});
```

Worker 读取未发布记录时要处理并发：两个 Worker 不能同时把同一条记录发给队列。可以使用 `FOR UPDATE SKIP LOCKED` 占用记录，或者在发送前后做条件更新并接受重复投递。发送成功后更新 `published_at`，失败则增加 `attempts` 并按退避策略重试。

Outbox 不是“绝不重复”的魔法。网络在“发送成功但标记失败”时会重发，所以消息消费者也需要唯一幂等键。Outbox 提供的是“至少一次”，不是“恰好一次”。

## 事件命名、版本和清理

事件名一旦发布就变成契约。重命名前先评估有哪些监听器，必要时同时发新旧两个事件，升级完监听器后再移除旧事件。

载荷新增可选字段通常是兼容的；删除字段、改变类型或把 ID 从字符串改成对象，需要新版本事件名，例如 `booking.created.v2`。把所有事件都写成 `booking.changed` 会让监听器无法区分创建与取消，也会让载荷越来越臃肿。

在测试环境和本地开发中，使用日志查看事件：

```ts
@OnEvent('**')
logEvent(payload: unknown): void {
  this.logger.debug({ event: 'any', payload });
}
```

不要在生产环境对包含个人信息的完整载荷打印 debug。对事件日志保留事件名、关联 ID 和结果即可。

## 何时应该直接调用而不是发事件

必须拿到返回值才能继续的逻辑应直接调用，例如校验时段冲突、扣减名额和计算价格。把这类逻辑改成事件，会让写入流程在不知道结果的情况下继续，最后产生不一致。

只在“事实已经发生、后续动作可能失败”时使用进程内事件。这个判断比“事件驱动听起来更高级”更重要。

## 常用事件 API 对照

| 需求 | 方法 | 行为 |
| --- | --- | --- |
| 发布一个事件 | `emit(name, payload)` | 调用当前进程监听器，默认等待同步部分 |
| 发布并等待 Promise | `emitAsync(name, payload)` | 返回所有监听器结果的 Promise |
| 监听一个事件 | `@OnEvent(name)` | 方法级装饰器 |
| 异步监听 | `@OnEvent(name, { async: true })` | 不阻塞发布方 |
| 调整顺序 | `priority` 选项 | 同事件监听器的注册优先级 |
| 防止启动早期丢失 | `waitUntilReady()` | 等待监听器扫描注册完成 |
| 一次性监听 | `waitFor(name, timeout)` | 取得一次事件结果的 Promise |

`waitFor()` 适合等待一次性事件，例如脚本在启动后等待某个初始化完成信号。它不是业务队列，进程退出后等待也会消失。

## 本章小结

`EventEmitterModule.forRoot()` 注册进程内事件总线，`EventEmitter2.emit()` 发布事件，`@OnEvent()` 订阅事件。事件名描述已经发生的事实，载荷携带必要标识，发布方不依赖监听器。

同步监听器会影响发布方，异步监听器要自行处理错误。`emitAsync()` 只等待当前进程，不提供持久化。

事件适合解耦同进程非关键副作用。需要可靠投递时使用事务 Outbox 和消息队列，消费方必须幂等。

## 参考链接

- [NestJS 官方文档：Events](https://docs.nestjs.com/application/events)
- [EventEmitter2 官方文档](https://github.com/EventEmitter2/EventEmitter2)
- [NestJS 官方文档：Lifecycle events](https://docs.nestjs.com/fundamentals/lifecycle-events)

---

← [第 47 章 WebSocket Gateway 与实时通信](../01-外部通信/47-WebSocketGateway与实时通信.md) · [返回教程目录](../../README.md) · [第 49 章 定时任务与 @nestjs/schedule](49-定时任务与Schedule.md) →
