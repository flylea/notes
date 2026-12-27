# 第 9 章 幂等、ETag 与条件请求

## 幂等键的基本流程

![ETag 与条件请求](../../assets/0109-1-conditional-request.svg)

*图 9-1：客户端把上次响应的 ETag 放进 `If-None-Match`；内容未变时返回 304，变化时才重新传正文。*

HTTP 方法只说明语义。

创建预订仍需要一个业务幂等键，防止客户端因超时重发而生成两条记录。

客户端在第一次发送前生成随机键：

```text
Idempotency-Key: 8af2a6de-19c7-4ec0-8f64-6f30a8177abc
```

Controller 从请求头读取它：

```ts
import { Headers, Post } from '@nestjs/common';

@Post()
createBooking(
  @Headers('idempotency-key') key: string | undefined,
  @Body({ schema: createBookingSchema }) input: CreateBookingInput,
) {
  if (!key) {
    throw new BadRequestException('缺少 Idempotency-Key');
  }
  return this.bookingsService.createOnce(key, input);
}
```

`Service` 必须把键和业务记录放在同一个持久化事务里。

第一次请求保存“键、请求摘要、处理结果”。

相同键再次到达时，比较请求摘要并返回之前的处理结果。

相同键却携带不同请求内容时，应返回 409，提示客户端生成了冲突的键。

只在内存 `Map` 里记录键无法跨进程重启，也无法在多实例之间共享。

后面第 102 章会把幂等记录、唯一约束、过期清理和重试一起实现。

这里先记住：幂等不能只靠 Controller 加一行缓存，它需要持久化保存请求结果。

![客户端用同一幂等键重试时，服务端返回第一次请求已经保存的业务结果](../../assets/24-idempotency.png)

*图 01.03-2：第一次请求把结果与幂等键一起保存；网络超时后的重试只读取已有结果，不再次创建预订。*

## 用 ETag 避免覆盖别人的修改

两个管理员同时打开同一会议室。

管理员 A 修改容量为 12，管理员 B 随后提交容量为 10。

如果接口只看最后提交的请求，A 的修改会被悄悄覆盖。

条件请求用 `ETag` 表示资源版本，用 `If-Match` 检查提交时的版本。

服务端根据资源内容生成版本摘要：

```ts
import { createHash } from 'node:crypto';

const etagFor = (room: Room): string => {
  const payload = JSON.stringify({
    id: room.id,
    name: room.name,
    capacity: room.capacity,
    status: room.status,
  });
  return `"${createHash('sha256').update(payload).digest('base64url')}"`;
};
```

读取详情时返回 `ETag`：

```ts
@Get(':id')
findOne(
  @Param('id') id: string,
  @Res({ passthrough: true }) res: NodeResponse,
) {
  const room = this.roomsService.findOne(id);
  res.setHeader('ETag', etagFor(room));
  return room;
}
```

客户端修改时把拿到的版本放进 `If-Match`：

```bash
curl -i -X PATCH http://localhost:3000/rooms/r1 \
  -H 'Content-Type: application/json' \
  -H 'If-Match: "<etag>"' \
  -d '{"capacity":12}'
```

服务端重新计算当前版本的 ETag。

不匹配时返回 412 Precondition Failed，不执行更新。

客户端需要重新读取最新资源，再把修改意图应用到新版本上。

数据库里用版本号列加 `WHERE id = ? AND version = ?` 是更可靠的实现。

第 91 章会在 Prisma 8 和事务中完成真正的条件更新。

这里的 ETag 代码展示的是 HTTP 条件请求的形状，不是完整的并发方案。

### `NodeAdapter` 不会自动生成 ETag 或 304

在 Express 默认配置下，响应可能有自动 ETag，条件请求也可能自动变成 304。

`NodeAdapter` 的行为不同。

它不会给 JSON 响应自动添加 `ETag`。

即使处理方法自己设置了 `ETag` 或 `Last-Modified`，它也不会自动比较 `If-None-Match`、`If-Modified-Since` 并返回 304。

客户端带条件头访问时，默认仍然收到完整响应。

只有 `res.sendFile()` 与 `useStaticAssets()` 仍然会发送 `ETag` 并响应 304。

普通 API 要做条件读取，需要显式比较请求头：

```ts
import {
  Controller,
  Get,
  Param,
  Req,
  Res,
} from '@nestjs/common';
import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';

@Get(':id')
findOne(
  @Param('id') id: string,
  @Req() req: NodeRequest,
  @Res() res: NodeResponse,
) {
  const room = this.roomsService.findOne(id);
  const etag = etagFor(room);
  res.setHeader('ETag', etag);

  if (req.get('if-none-match') === etag) {
    res.status(304).end();
    return;
  }

  res.json(room);
}
```

这里使用不带 `passthrough` 的 `@Res()`，响应完全由方法自己发送。

如果使用 `@Res({ passthrough: true })`，注意仍然要显式设置 304 状态并结束响应。

写操作同样要自己检查 `If-Match`：

```ts
import {
  Body,
  Patch,
  PreconditionFailedException,
  Req,
} from '@nestjs/common';
import type { NodeRequest } from '@nestjs/platform-node';

@Patch(':id')
update(
  @Param('id') id: string,
  @Body({ schema: updateRoomSchema }) dto: UpdateRoomDto,
  @Req() req: NodeRequest,
) {
  const room = this.roomsService.findOne(id);
  if (req.get('if-match') !== etagFor(room)) {
    throw new PreconditionFailedException('会议室已被修改');
  }
  return this.roomsService.update(id, dto);
}
```

真实实现还要解析逗号分隔的多个实体标签，处理 `*`、弱标签 `W/` 和缺失请求头。

这里的两段代码用于说明 `NodeAdapter` 需要应用自己完成条件判断。

不匹配时返回 412，匹配时才执行更新。

如果把 ETag 或 Last-Modified 加进响应，就要同时实现条件响应，不能只发头不比较。

## 把幂等键做成 NestJS 参数装饰器

创建预订的客户端需要提供 `Idempotency-Key`。

每个 Controller 都手写读取和校验会很重复，可以用自定义参数装饰器把它收成一层：

```ts
import {
  BadRequestException,
  createParamDecorator,
  type ExecutionContext,
} from '@nestjs/common';
import type { NodeRequest } from '@nestjs/platform-node';
import { z } from 'zod';

const idempotencyKeySchema = z.uuid();

export const IdempotencyKey = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string => {
    const request = context.switchToHttp().getRequest<NodeRequest>();
    const value = request.get('idempotency-key');
    const parsed = idempotencyKeySchema.safeParse(value);

    if (!parsed.success) {
      throw new BadRequestException(
        'Idempotency-Key 必须是有效的 UUID',
      );
    }

    return parsed.data;
  },
);
```

`createParamDecorator()` 返回一个新的参数装饰器。

工厂函数在每个请求进入方法时执行，可以读取当前 `ExecutionContext`。

`switchToHttp().getRequest<NodeRequest>()` 取得当前适配器的请求对象。

`request.get('idempotency-key')` 按 HTTP 头规则读取值。

`safeParse()` 把格式错误转成可判断的失败结果。

自定义装饰器抛出的 `BadRequestException` 仍然会经过异常过滤器。

在 Controller 中使用：

```ts
import { Body, Controller, Post } from '@nestjs/common';

@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post()
  create(
    @IdempotencyKey() key: string,
    @Body({ schema: createBookingSchema }) input: CreateBookingInput,
  ) {
    return this.bookingsService.createOnce(key, input);
  }
}
```

Controller 不再直接处理头名和 UUID 解析。

Service 仍然需要把幂等键、请求摘要和业务写入放进同一个事务。

自定义装饰器只解决“从哪里取值、值是否像 UUID”，不会自动保证只处理一次。

## 本章小结

读完并跑过本章示例后，你应该能用 ETag 和条件请求减少重复传输，并处理并发更新冲突。

需要记住的边界是：ETag 只能检测变化，不能代替权限检查。


## 参考链接

- [MDN HTTP request methods](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Methods)
- [MDN HTTP response status codes](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status)
- [RFC 9110: HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110)
- [RFC 9110: Idempotent Methods](https://www.rfc-editor.org/rfc/rfc9110#name-idempotent-methods)
- [NestJS Controllers](https://docs.nestjs.com/controllers)
