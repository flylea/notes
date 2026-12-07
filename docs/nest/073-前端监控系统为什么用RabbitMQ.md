# 08.06 为什么前端监控系统要用 RabbitMQ

前端监控 SDK 会不停上报错误、性能和埋点。

如果上报接口收到一条就写一次 PostgreSQL，流量一上来，先撑不住的往往是数据库连接池。

更稳的做法是先把事件写进消息队列，再让消费者按数据库能承受的速度写入。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c5ecdcb680cd4014a13e85c2c9b60b00~tplv-k3u1fbpfcp-watermark.image?)

瓶颈不在 HTTP 服务，而在数据库。HTTP 服务可以横向扩容，数据库的写入能力却有限。

RabbitMQ 在这里做的是缓冲。接收服务把消息放进队列就返回，消费者慢慢写库。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bbbb2b6a4a8343faaefe616d7106596f~tplv-k3u1fbpfcp-watermark.image?)

## 先看一个直接写库的接口

```ts
// src/monitor/monitor.controller.ts
@Controller('monitor')
export class MonitorController {
  constructor(private readonly events: MonitorEventService) {}

  @Post('events')
  async report(@Body() body: MonitorEventInput) {
    await this.events.insert(body);
    return { accepted: true };
  }
}
```

这段代码等数据库插入完成才返回。上报量大时，前端会看到请求越来越慢，最后超时。

把插入改成发消息：

```ts
@Post('events')
async report(@Body() body: MonitorEventInput) {
  await this.events.publish(body);
  return { accepted: true };
}
```

接口只负责接收和入队。入队成功后返回 202，表示“已接收，稍后处理”。

## RabbitMQ 的几个名词

RabbitMQ 是消息代理（Broker）。生产者把消息发给 Broker，消费者从 Broker 取消息。

连接（Connection）是一条 TCP 连接。频道（Channel）是连接里的轻量通道，一个连接可以有多个频道。

队列（Queue）是真正存消息的地方。交换机（Exchange）负责把消息路由到一个或多个队列。

前端监控这种场景，通常用一个 topic exchange，把 `error`、`performance`、`business` 分到不同队列。

## 在 Nest 里发一条消息

安装客户端：

```bash
pnpm add amqplib
pnpm add -D @types/amqplib
```

安装后提交 `pnpm-lock.yaml`，客户端版本就固定在 lockfile 里。

封装一个发布服务：

```ts
// src/monitor/rabbitmq.service.ts
import { Injectable, OnModuleDestroy } from '@nestjs/common';
import * as amqp from 'amqplib';

@Injectable()
export class RabbitmqService implements OnModuleDestroy {
  private connection?: amqp.ChannelModel;
  private channel?: amqp.Channel;

  async publish(event: unknown): Promise<void> {
    const connection = await this.getConnection();
    const channel = await connection.createChannel();

    await channel.assertQueue('monitor.events', { durable: true });
    channel.sendToQueue(
      'monitor.events',
      Buffer.from(JSON.stringify(event)),
      { persistent: true },
    );

    await channel.close();
  }

  private async getConnection(): Promise<amqp.ChannelModel> {
    if (!this.connection) {
      this.connection = await amqp.connect(
        process.env.RABBITMQ_URL ?? 'amqp://localhost:5672',
      );
    }
    return this.connection;
  }

  async onModuleDestroy(): Promise<void> {
    await this.channel?.close();
    await this.connection?.close();
  }
}
```

这段代码用 durable 队列和 persistent 消息，尽量保证 RabbitMQ 重启后消息还在。

真实项目里，连接和 channel 应该复用，不要每发一条消息就新建连接。示例为了看清流程，省略了连接池封装。

## 消费端怎么控制速度

消费者可以设置 `prefetch`，限制一次取回多少条消息：

```ts
channel.prefetch(100);
channel.consume('monitor.events', async (message) => {
  if (!message) return;

  await this.events.insert(JSON.parse(message.content.toString()));
  channel.ack(message);
});
```

`prefetch(100)` 让消费者最多同时处理 100 条。数据库压力大时，把这个数调小。

处理成功后调用 `ack`。如果消费者崩溃，没有 ack 的消息会重新投递。

## 失败路径

常见错误是队列不持久、消息不持久，RabbitMQ 重启后消息丢了。

另一种错误是消费者一直不 ack，消息会堆在 unacked 状态，最后把队列拖满。

恢复顺序：

1. 在管理页面看 ready、unacked 和 consumers。
2. unacked 持续增长，先查消费者是否卡住。
3. 队列没有消费者，查消费服务是否启动。
4. 消息可以重放时，再考虑死信队列和补偿任务。

前端上报接口要尽快返回 202。前端 SDK 在本地失败时做批量重试，不要把重试压力直接打回后端。

## 参考链接

- [RabbitMQ 教程](https://www.rabbitmq.com/tutorials)：生产者、消费者和队列。
- [amqplib](https://www.npmjs.com/package/amqplib)：Node 的 AMQP 客户端。
- [RabbitMQ 可靠性](https://www.rabbitmq.com/docs/reliability)：持久化、ack 和重投。

- [Nest 官方文档：RabbitMQ 传输](https://docs.nestjs.com/microservices/rabbitmq)
<!-- chapter-nav:start -->
---

← [08.05 缓存穿透、击穿与雪崩](./072-缓存穿透击穿雪崩.md) · [返回教程目录](./README.md) · [08.07 快速掌握 RocketMQ](./074-RocketMQ.md) →
<!-- chapter-nav:end -->
