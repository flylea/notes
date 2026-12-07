# 08.10 基于 Redis 实现消息队列

不是每个项目一开始就需要 RabbitMQ 或 Kafka。

会议室系统要发一封预订成功邮件。消息量不大，团队已经有 Redis，这时用 Redis 的列表就能先跑起来。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/88f04cf5f768461cbd142679f4c19d7e~tplv-k3u1fbpfcp-watermark.image?)

## 生产者和消费者

生产者把任务从左边推进去：

```ts
// src/jobs/email.queue.ts
import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';

@Injectable()
export class EmailQueue {
  constructor(@Inject('REDIS_CLIENT') private readonly redis: Redis) {}

  async enqueue(payload: { bookingId: string; email: string }) {
    await this.redis.lpush('queue:email', JSON.stringify(payload));
  }
}
```

这段代码把邮件任务序列化后写入 Redis 列表，接口只负责入队，不在这里发邮件。

`LPUSH` 把新任务放到列表左侧。消费者从右侧取，先进入的任务先被处理。

消费者用 `BRPOP` 阻塞等待：

```ts
// src/jobs/email.worker.ts
@Injectable()
export class EmailWorker implements OnModuleInit {
  constructor(
    @Inject('REDIS_CLIENT') private readonly redis: Redis,
    private readonly mailer: MailerService,
  ) {}

  onModuleInit() {
    void this.loop();
  }

  private async loop() {
    while (true) {
      const item = await this.redis.brpop('queue:email', 5);
      if (!item) continue;

      const [, raw] = item;
      const job = JSON.parse(raw) as { bookingId: string; email: string };
      await this.mailer.sendBookingConfirmed(job);
    }
  }
}
```

`BRPOP` 的第二个参数是等待秒数。没有任务时，它会阻塞，不会空转占满 CPU。

## 消费者崩溃会丢消息

`BRPOP` 取出消息后，消息就从 Redis 列表里消失了。

如果消费者刚取出消息就崩溃，这封邮件不会再被处理。这是列表队列最容易被忽略的问题。

要更可靠一点，可以先把任务移到 processing 列表：

```ts
const raw = await this.redis.brpoplpush(
  'queue:email',
  'queue:email:processing',
  5,
);

if (!raw) return;

const job = JSON.parse(raw) as EmailJob;

try {
  await this.mailer.sendBookingConfirmed(job);
  await this.redis.lrem('queue:email:processing', 1, raw);
} catch (error) {
  this.logger.error('邮件发送失败，保留在 processing 列表', error);
}
```

处理成功后，才从 processing 列表删掉。处理失败就保留，等人工或补偿任务重试。

真实项目还要给 processing 列表加超时和重入机制。否则消费者崩溃后，消息会永远卡在里面。

## 什么时候该换队列

Redis 列表适合轻量任务，不适合这些场景：

- 需要多个消费者组各自消费一份消息。
- 需要消息确认、重试和死信队列。
- 需要按 Topic 和 Tag 路由。
- 消息量很大，Redis 内存会成为主要成本。

出现这些需求时，换 RabbitMQ、Kafka 或 RocketMQ。不要在一个列表上不断加补丁。

前端提交预订后，后端可以先返回 201，再异步发邮件。用户不需要等邮件发送完成。

## 失败路径

Redis 连接断开时，`BRPOP` 会抛错。消费者要捕获错误，等待后重连。

如果 processing 列表持续增长，说明消费者处理失败或没有启动。先查消费者日志，再查邮件服务是否可用。

不要在 `while` 循环里省略异常处理。一次未捕获异常会让整个消费者进程退出。

## 参考链接

- [Redis Lists](https://redis.io/docs/latest/develop/data-types/lists/)：列表和阻塞命令。
- [Redis BRPOPLPUSH](https://redis.io/docs/latest/commands/brpoplpush/)：在列表之间安全移动消息。
- [Redis LREM](https://redis.io/docs/latest/commands/lrem/)：删除处理完成的消息。

- [Nest 官方文档：Redis 传输](https://docs.nestjs.com/microservices/redis)
<!-- chapter-nav:start -->
---

← [08.09 消息队列选型](./076-消息队列选型.md) · [返回教程目录](./README.md) · [08.11 基于 Redis 实现分布式锁](./078-Redis分布式锁.md) →
<!-- chapter-nav:end -->
