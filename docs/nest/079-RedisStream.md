# 08.12 Redis 的 Stream 数据结构

Redis 列表做队列，消息取走就没了，也没有消费者组。

Redis Stream 补上了这两块：消息有 id，消费者有组，未确认的消息会留在 pending 列表里。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a89ebbdbe9054f698d926b10a1476e0b~tplv-k3u1fbpfcp-watermark.image?)

## 写入和读取

```redis
XADD stream:monitor * type error message "boom"
XRANGE stream:monitor - +
```

【预期输出】

```text
1) 1) "1733550000000-0"
   2) 1) "type"
      2) "error"
      3) "message"
      4) "boom"
```

`*` 让 Redis 自动生成消息 id。id 由毫秒时间戳和序号组成，按时间递增。

## 消费者组

创建消费者组：

```redis
XGROUP CREATE stream:monitor monitor-workers 0 MKSTREAM
```

这段命令创建消费者组，`MKSTREAM` 表示 stream 不存在时一并创建。

消费者读取新消息：

```redis
XREADGROUP GROUP monitor-workers worker-1 COUNT 10 STREAMS stream:monitor >
```

`>` 表示读取从未投递给这个组的新消息。处理成功后用 `XACK` 确认：

```redis
XACK stream:monitor monitor-workers 1733550000000-0
```

这段命令把已处理的消息标记为确认，确认后它才离开 pending 列表。

没有确认的消息会出现在 pending 列表里：

```redis
XPENDING stream:monitor monitor-workers
```

这段命令列出已投递但还没确认的消息，用来发现卡住的任务。

消费者崩溃后，另一个消费者可以用 `XAUTOCLAIM` 接管超时消息：

```redis
XAUTOCLAIM stream:monitor monitor-workers worker-2 60000 0-0 COUNT 10
```

这段命令让空闲超过 60 秒的消息转给 `worker-2` 处理。

## 在 Nest 里封装

```ts
// 片段：src/monitor/stream.service.ts
async publish(event: MonitorEvent): Promise<string> {
  return this.redis.xadd(
    'stream:monitor',
    '*',
    'type',
    event.type,
    'payload',
    JSON.stringify(event),
  );
}

async consume(consumer: string): Promise<void> {
  const result = await this.redis.xreadgroup(
    'GROUP',
    'monitor-workers',
    consumer,
    'COUNT',
    10,
    'STREAMS',
    'stream:monitor',
    '>',
  );

  for (const [, messages] of result ?? []) {
    for (const [id, fields] of messages) {
      await this.handle(fields);
      await this.redis.xack('stream:monitor', 'monitor-workers', id);
    }
  }
}
```

这段代码里的 `xreadgroup` 返回嵌套数组。第一层是 stream，第二层是消息 id 和字段。

确认要在业务处理成功后执行。先 ack 再处理，消费者崩溃时消息就丢了。

## 什么时候用 Stream

Stream 适合：

- 已经有 Redis，想少维护一个中间件。
- 消息量中等，能接受 Redis 的内存成本。
- 需要消费者组、ack 和 pending 重试。

消息量很大，或者需要长期保存和回放时，用 Kafka 更合适。

## 失败路径

如果消费者组不存在，`XREADGROUP` 会报错：

```text
NOGROUP No such key 'stream:monitor' or consumer group 'monitor-workers'
```

启动时先执行 `XGROUP CREATE ... MKSTREAM`，或者检查 group 名是否写错。

pending 数量一直上涨，说明消息没有被 ack。先查消费者是否抛错，再查是不是处理时间太长。

前端不需要直接读 Stream。后端处理完后，再通过接口或 SSE 把结果推给前端。

## 参考链接

- [Redis Streams](https://redis.io/docs/latest/develop/data-types/streams/)：Stream 和消费者组。
- [XREADGROUP](https://redis.io/docs/latest/commands/xreadgroup/)：消费者组读取。
- [XAUTOCLAIM](https://redis.io/docs/latest/commands/xautoclaim/)：接管超时消息。
- [Nest 官方文档：Redis 传输](https://docs.nestjs.com/microservices/redis)：用 Redis Streams 做消息传输。

<!-- chapter-nav:start -->
---

← [08.11 基于 Redis 实现分布式锁](./078-Redis分布式锁.md) · [返回教程目录](./README.md) · [08.13 Redis 的布隆过滤器](./080-Redis布隆过滤器.md) →
<!-- chapter-nav:end -->
