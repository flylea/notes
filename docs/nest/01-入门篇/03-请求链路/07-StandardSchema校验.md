# 03.07 用 Standard Schema 校验请求

创建预订的请求多传了一个 `isAdmin`，接口原样收下；`remark` 传 5000 个字符，接口也接受。JSON body 进来时只是一个普通对象，没有人检查它的形状。

这份检查可以写成一份 schema。schema 是运行时规则，能在请求进入 handler 之前执行。

![图 03.07-1 body 进入 handler 之前的校验与字段裁剪](../../assets/0308-1-validation-pipeline.svg)

> **图 03.07-1** body parser 先解析 JSON，schema 再做运行时校验；通过后 handler 拿到解析值，未声明字段已经被剥掉。

## 先写 schema


```ts
import { z } from 'zod';

export const createBookingSchema = z.object({
  roomId: z.uuid(),
  remark: z.string().trim().max(500).optional(),
  startTime: z.iso.datetime({ offset: true }),
  endTime: z.iso.datetime({ offset: true }),
  attendees: z
    .array(
      z.object({
        name: z.string().min(2),
        email: z.email(),
      }),
    )
    .min(1)
    .max(20),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
```

`createBookingSchema` 是规则，`CreateBookingInput` 是从规则推导出来的类型。规则改了，类型跟着改，不用维护第二份声明。

`z.object` 默认会剥掉未声明字段。`isAdmin` 不会进入解析后的 `input`。

## 控制器怎么接


```ts
@Post()
create(
  @Body({ schema: createBookingSchema }) input: CreateBookingInput,
) {
  return this.bookings.create(input);
}
```

应用需要全局注册 Nest 12 的 `StandardSchemaValidationPipe`：


```ts
app.useGlobalPipes(new StandardSchemaValidationPipe());
```

解析成功，handler 拿到处理后的值。解析失败，管道抛出 400，handler 不会执行。

## query 也要校验

查询串里的值都是字符串，分页参数要转换：


```ts
export const listBookingsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  size: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']).optional(),
});

@Get()
findAll(
  @Query({ schema: listBookingsSchema })
  query: z.infer<typeof listBookingsSchema>,
) {
  return this.bookings.findAll(query);
}
```

`z.coerce` 负责转换，`default` 补默认值，`max` 挡住过大的分页。不要用 `Number(query.page)` 在控制器里手写一次，再在服务里写第二次。

## 解析失败时看什么

【预期输出】HTTP 400，`message` 中包含字段路径和失败原因。具体文案由 Zod 和 `StandardSchemaValidationPipe` 的版本决定。

先看字段路径，再看规则。比如 `attendees.0.email` 说明是第一个参会人的邮箱不合法，不是整个数组缺失。

需要“多一个字段就报错”时，用 `z.strictObject`。需要保留第三方字段时，用 `z.looseObject`，但要明确这些字段不会进入业务逻辑。

## 常见错误

只把 schema 写在 controller 参数上，没有注册全局管道，规则不会执行。

拿解析前的 `body` 去写数据库。要用 `@Body({ schema })` 交出来的 `input`，未声明字段已经被剥掉。

在 schema 里查数据库。schema 适合同步的格式和范围检查，跨表判断放服务层。

## 你现在能做什么

- 用 Zod schema 描述 body 和 query
- 用 `z.infer` 推导类型
- 让非法请求在 handler 之前返回 400
- 知道未声明字段默认会被剥掉

下一节看内置 Parse 管道和自定义管道，在 schema 表达不了的时候怎么补位。

<!-- chapter-nav:start -->
---

← [03.06 为什么 URL 和 JSON 里的值不可信](06-为什么URL和JSON里的值不可信.md) · [返回教程目录](../../README.md) · [03.08 内置 Parse 与自定义 Pipe](08-内置Parse与自定义Pipe.md) →
<!-- chapter-nav:end -->
