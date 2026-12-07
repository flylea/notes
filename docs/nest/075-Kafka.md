# 08.08 快速掌握 Kafka

先看一段消费端日志：

```text
topic=monitor-events partition=2 offset=1042 key=user_1
topic=monitor-events partition=0 offset=887 key=user_2
```

同一个 Topic 的消息被分到不同分区，每个分区有自己的 offset。

这就是 Kafka 的核心模型：消息按分区追加，消费者按 offset 前进。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a89ebbdbe9054f698d926b10a1476e0b~tplv-k3u1fbpfcp-watermark.image?)

## Topic、Partition 和 Offset

Topic 是消息分类，Partition 是 Topic 的物理分片，Offset 是分区内每条消息的位置。

Kafka 不删除已经消费的消息，而是按保留时间或大小清理。消费者可以重置 offset，重新读历史消息。

这让 Kafka 很适合日志、监控、事件流和需要回放的场景。

## 用 kafkajs 发消息

安装客户端：

```bash
pnpm add kafkajs
```

这段命令安装 Kafka 的 Node 客户端。安装后提交 `pnpm-lock.yaml`，版本就固定下来。

创建生产者：

```ts
// src/monitor/kafka.producer.ts
import { Kafka } from 'kafkajs';

const kafka = new Kafka({
  clientId: 'meeting-api',
  brokers: ['localhost:9092'],
});

const producer = kafka.producer();
await producer.connect();

await producer.send({
  topic: 'monitor-events',
  messages: [
    {
      key: 'user_1',
      value: JSON.stringify({ type: 'error', message: 'boom' }),
    },
  ],
});
```

`key` 决定消息进入哪个分区。同一个用户的错误事件用同一个 key，就能保证同一用户的事件顺序。

生产者要统一在模块销毁时 `disconnect()`，否则进程退出时可能丢消息。

## 用消费者组分担流量

```ts
// 片段：src/monitor/kafka.consumer.ts
const consumer = kafka.consumer({ groupId: 'monitor-sink' });

await consumer.connect();
await consumer.subscribe({
  topic: 'monitor-events',
  fromBeginning: false,
});

await consumer.run({
  eachMessage: async ({ message }) => {
    const event = JSON.parse(message.value?.toString() ?? '{}');
    await this.events.insert(event);
  },
});
```

同一个 `groupId` 下的消费者会分担分区。一个分区同一时刻只由一个消费者处理。

消费者数量超过分区数时，多出来的消费者会空闲。扩容前先看分区数。

## 失败路径

常见错误：

```text
ECONNREFUSED 127.0.0.1:9092
```

先查 Broker 是否启动、端口是否映射、`advertised.listeners` 是否写成了容器内部地址。

另一个常见问题是消费者处理太慢，lag 一直上涨。先看消费耗时，再决定加分区、加消费者还是优化写库。

前端上报可以批量发送，减少网络请求。Kafka 适合接收高吞吐事件，不适合让前端直接连接。

## 参考链接

- [Kafka 文档](https://kafka.apache.org/documentation/)：Kafka 官方文档。
- [kafkajs](https://kafka.js.org/)：Node 客户端。
- [Kafka 消费者组](https://kafka.apache.org/documentation/#intro_consumers)：分区分配和 offset。

- [Nest 官方文档：Kafka 传输](https://docs.nestjs.com/microservices/kafka)
<!-- chapter-nav:start -->
---

← [08.07 快速掌握 RocketMQ](./074-RocketMQ.md) · [返回教程目录](./README.md) · [08.09 消息队列选型](./076-消息队列选型.md) →
<!-- chapter-nav:end -->
