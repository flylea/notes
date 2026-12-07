# 03.12 用 Standard Schema 校验请求

创建预订时，请求多传了一个 `isAdmin`。
响应没有收下它：

【实测】

```text
HTTP/1.1 201 Created
Content-Type: application/json; charset=utf-8
Content-Length: 122

{"accepted":{"roomId":"550e8400-e29b-41d4-a716-446655440000","remark":"周会","attendees":["张三"]},"hasIsAdmin":false}
```

请求里的 `remark` 前后有空格。
响应里的 `remark` 已经被去掉空格。
`isAdmin` 没有进入 handler。

做这两件事的规则叫 schema。
schema 是运行时对象，不是 TypeScript 类型。
Nest 12 在参数进入 handler 前执行它。

![](./assets/0312-1-validation-pipeline.svg)

校验发生在参数进入 handler 之前：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/85882d3e4a6e424e91c032bfbfc115c5~tplv-k3u1fbpfcp-watermark.image?)

管道拿到原始值，交给 schema。
schema 通过，handler 才执行。
schema 失败，请求不会进入业务代码。

错误响应会指出具体字段：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dfb8e96a92eb454d8240f878e6ee3637~tplv-k3u1fbpfcp-watermark.image?)

前端可以直接把 `path` 映射到表单字段。
用户看到的错误，就能落在具体输入框旁边。

## 先写一份 schema

`meeting-api/src/dev/booking.schema.ts`

```ts
import { z } from 'zod';

export const createBookingSchema = z.object({
  roomId: z.uuid(),
  remark: z.string().trim().min(2).max(10).optional(),
  attendees: z.array(z.string().min(2)).min(1).max(3),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const listBookingsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  size: z.coerce.number().int().min(1).max(5).default(2),
});

export type ListBookingsQuery = z.infer<typeof listBookingsSchema>;
```

这段 schema 描述 body 和 query 的运行时规则。
`z.object()` 描述对象形状。
`z.uuid()` 检查 UUID。
`trim()` 先去掉前后空格。
`min()` 和 `max()` 限制长度或数量。

`z.infer()` 从 schema 推出 TypeScript 类型。
schema 改了，类型跟着改。
不用再手写一份同名类型。

`z.object()` 默认剥掉未声明字段。
所以 `isAdmin` 不会进入 `CreateBookingInput`。

## 把 schema 交给管道

`meeting-api/src/dev/standard-schema-demo.ts`

```ts
import {
  Body,
  Controller,
  Get,
  Module,
  Post,
  Query,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  NestNodeApplication,
  NodeAdapter,
} from '@nestjs/platform-node';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import {
  createBookingSchema,
  listBookingsSchema,
  type CreateBookingInput,
  type ListBookingsQuery,
} from './booking.schema.js';

@Controller('bookings')
class BookingsController {
  @Post()
  create(@Body({ schema: createBookingSchema }) input: CreateBookingInput) {
    return {
      accepted: input,
      hasIsAdmin: 'isAdmin' in input,
    };
  }

  @Get()
  findAll(
    @Query({ schema: listBookingsSchema }) query: ListBookingsQuery,
  ) {
    return query;
  }
}

@Module({ controllers: [BookingsController] })
class DemoModule {}

async function bootstrap() {
  const app = await NestFactory.create<NestNodeApplication>(
    DemoModule,
    new NodeAdapter(),
  );
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  await app.listen(3112);
}
await bootstrap();
```

这段代码把 schema 挂在参数上，再在应用启动时注册校验管道。
`@Body({ schema })` 把规则挂在 body 参数上。
`@Query({ schema })` 把规则挂在查询对象上。
真正执行规则的是全局注册的 `StandardSchemaValidationPipe`。

只写 `@Body({ schema })`，却没有注册管道，规则不会执行。
这是最常见的漏配。

`StandardSchemaValidationPipe` 从参数元数据里读取 schema。
校验失败时抛 400。
校验成功时返回 schema 处理后的值。

## 看一次成功请求

启动：

```bash
pnpm build
node dist/dev/standard-schema-demo.js
```

这里先编译，再启动校验示例。

发送带多余字段的 body：

```bash
curl -i -X POST http://localhost:3112/bookings \
  -H 'content-type: application/json' \
  -d '{"roomId":"550e8400-e29b-41d4-a716-446655440000","remark":"  周会  ","attendees":["张三"],"isAdmin":true}'
```

这里同时验证转换、字段裁剪和多余字段处理。

得到开头那组 201 响应。
handler 收到的 `input` 只有三个字段。

## 失败请求停在哪里

把 `roomId` 改成普通字符串，`remark` 只留一个字符，`attendees` 传空数组：

```bash
curl -i -X POST http://localhost:3112/bookings \
  -H 'content-type: application/json' \
  -d '{"roomId":"not-a-uuid","remark":"x","attendees":[]}'
```

这里制造三个同时失败的字段。

响应是：

【实测】

```text
HTTP/1.1 400 Bad Request
Content-Type: application/json; charset=utf-8
Content-Length: 192

{"message":["roomId: Invalid UUID","remark: Too small: expected string to have >=2 characters","attendees: Too small: expected array to have >=1 items"],"error":"Bad Request","statusCode":400}
```

三个错误都带字段路径。
`attendees` 说明整个数组为空，不是某个元素出错。

handler 没有执行。
请求停在参数处理阶段。

## query 也要转换

查询串里的值都是字符串。
`z.coerce.number()` 负责把 `"2"` 转成 `2`。
`default()` 负责补缺省值。

请求：

```bash
curl -i 'http://localhost:3112/bookings?page=2&size=2'
```

这里验证 query 的转换和默认值。

响应：

【实测】

```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
Content-Length: 19

{"page":2,"size":2}
```

把 `size` 改成 `500`：

```bash
curl -i 'http://localhost:3112/bookings?size=500'
```

这里把分页上限撑破。

得到 400：

【实测】

```text
{"message":["size: Too big: expected number to be <=5"],"error":"Bad Request","statusCode":400}
```

`max(5)` 挡住过大的分页。
前端可以显示自己的提示，但服务端仍要保留这条规则。

## 前端也用 schema

前端也可以共享同一份 schema。
React Hook Form 可以用 `zodResolver` 接它。
下面用 `safeParse()` 写一个最小提交函数。

`web/src/submit-booking.ts`

【示例，未验证】

```ts
import {
  createBookingSchema,
  type CreateBookingInput,
} from '../shared/booking.schema.js';

export async function submitBooking(values: CreateBookingInput) {
  const result = createBookingSchema.safeParse(values);
  if (!result.success) {
    return { ok: false as const, issues: result.error.issues };
  }

  const response = await fetch('/api/bookings', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(result.data),
  });

  return { ok: response.ok, status: response.status };
}
```

这段前端代码没有在当前项目运行。
它说明前端可以在提交前先提示错误。
但浏览器代码可以被绕过。
服务端仍要用同一份 schema 再校验一次。

## 常见错误

只在参数上写 `schema`，忘了注册 `StandardSchemaValidationPipe`。
规则不会执行，坏数据会直接进 handler。

把未处理的 `body` 继续传下去。
应该使用 `@Body({ schema })` 交给你的值，不要回到原始请求对象里取值。

把数据库查询写进 schema。
schema 适合形状、格式和范围检查。
跨表判断放到服务层。

以为 `z.object()` 会拒绝所有多余字段。
它默认剥掉多余字段。
要拒绝多余字段，用 `z.strictObject()`。

## 你现在能做什么

schema 同时负责运行时校验和类型推导。
`z.object()` 写规则，`z.infer` 拿类型。
`@Body({ schema })` 要配合 `StandardSchemaValidationPipe`，多传的 `isAdmin` 会在进入 handler 前被丢掉。
前端校验不能替代服务端校验。

下一节看内置 Parse 管道和自定义管道。
schema 处理整组字段，管道可以只处理一个值，也可以补一组转换规则。

## 参考链接

- [Nest 校验](https://docs.nestjs.com/application/validation)：官方校验管道的用法，可与本章的 Standard Schema 方案对照。
- [Zod 文档](https://zod.dev/)：本章 schema 使用的库。
- [Standard Schema](https://standardschema.dev/)：跨库 schema 接口的规范。

<!-- chapter-nav:start -->
---

← [03.11 为什么 URL 和 JSON 里的值不可信](./026-为什么URL和JSON里的值不可信.md) · [返回教程目录](./README.md) · [03.13 内置 Parse 与自定义 Pipe](./028-内置Parse与自定义Pipe.md) →
<!-- chapter-nav:end -->
