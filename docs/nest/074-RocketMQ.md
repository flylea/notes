# 08.07 快速掌握 RocketMQ

先看一个运维命令的输出：

```text
$ sh mqadmin clusterList -n 127.0.0.1:9876
#ClusterName     #BrokerName   #BID  #Addr
DefaultCluster   broker-a      0     172.20.0.2:10911
```

这段输出说明 NameServer 已经知道 Broker 的地址。生产者不需要直接配置每个 Broker，只连 NameServer 就能找到路由。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a89ebbdbe9054f698d926b10a1476e0b~tplv-k3u1fbpfcp-watermark.image?)

RocketMQ 的结构也绕不开生产、Broker、消费三段，只是名字和职责更细。

## NameServer、Broker 和 Topic

NameServer 是路由中心。生产者和消费者先问它：某个 Topic 的消息在哪些 Broker 上。

Broker 是真正存消息的进程。它负责接收、存储和投递。

Topic 是消息的分类。前端监控可以拆成 `monitor-error`、`monitor-performance`、`monitor-business` 三个 Topic。

创建 Topic 的命令通常长这样：

```bash
sh mqadmin updateTopic \
  -n 127.0.0.1:9876 \
  -c DefaultCluster \
  -t monitor-events
```

这段命令创建 Topic，三个参数分别指定 NameServer、集群和 Topic 名。

`-n` 是 NameServer 地址，`-c` 是集群名，`-t` 是 Topic 名。

## Tag、顺序消息和延迟消息

Tag 是 Topic 里的二级分类。一个 Topic 下可以放 `error`、`performance` 两种 Tag，消费者按 Tag 过滤。

顺序消息适合“同一订单的状态变化必须按顺序处理”。RocketMQ 用队列选择保证同一业务键进入同一队列。

延迟消息适合“30 分钟未支付就关闭订单”。消息发送时指定延迟级别或投递时间，到了时间才进入可消费状态。

事务消息适合“本地事务和发消息要一致”。先发半消息，本地事务成功后再提交，失败则回滚。

## Nest 里的封装

Node 项目通常用一个 Provider 管理生产者和消费者：

```ts
// src/mq/rocketmq.service.ts
import { Injectable, OnModuleDestroy } from '@nestjs/common';

@Injectable()
export class RocketmqService implements OnModuleDestroy {
  private producer?: {
    start(): Promise<void>;
    shutdown(): Promise<void>;
    send(message: { topic: string; body: string }): Promise<void>;
  };

  async publish(topic: string, payload: unknown): Promise<void> {
    this.producer ??= await createProducer();
    await this.producer.send({
      topic,
      body: JSON.stringify(payload),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.producer?.shutdown();
  }
}
```

这段代码只定义发布入口。`createProducer` 要换成你所用 Node 客户端的真实构造方式。

不同 RocketMQ 客户端版本的 API 差异较大。写进项目前，先查对应客户端的 README，不要把示例当成固定接口。

## 什么时候选 RocketMQ

RocketMQ 适合这些场景：

- 需要事务消息，比如下单成功后发积分消息。
- 需要延迟消息，比如订单超时关闭。
- 需要严格顺序，比如订单状态流转。
- 团队已经使用阿里云 RocketMQ 或其他托管服务。

如果只是简单的异步任务，RabbitMQ 或 BullMQ 更轻。

## 失败路径

最常见的问题是 NameServer 地址写错：

```text
connect to 127.0.0.1:9876 failed
```

先确认 NameServer 容器是否启动，再确认生产者配置的是容器名还是本机地址。

如果生产者能连上但发不出去，查 Topic 是否创建、Broker 是否注册到 NameServer、队列权限是否正确。

消费重复时，业务要自己保证幂等。消息队列只能保证“至少一次”时，重复消费是正常现象。

前端不需要直接连接 RocketMQ。前端只调用后端接口，后端把异步工作交给消息队列。

## 参考链接

- [Apache RocketMQ](https://rocketmq.apache.org/)：RocketMQ 官方文档。
- [RocketMQ 概念](https://rocketmq.apache.org/docs/domainModel/01main/)：Topic、Tag、Producer 和 Consumer。
- [RocketMQ 运维](https://rocketmq.apache.org/docs/deploymentOperations/01deploy/)：NameServer、Broker 和集群。

<!-- chapter-nav:start -->
---

← [08.06 为什么前端监控系统要用 RabbitMQ](./073-前端监控系统为什么用RabbitMQ.md) · [返回教程目录](./README.md) · [08.08 快速掌握 Kafka](./075-Kafka.md) →
<!-- chapter-nav:end -->
