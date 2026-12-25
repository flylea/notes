# 第 33 章 Zod 与 StandardSchemaValidationPipe

## 在 NestJS 中接入

NestJS 12 使用 `StandardSchemaValidationPipe` 配合 Zod 4：

```ts
@Post()
create(
  @Body({ schema: createBookingSchema }) input: CreateBookingInput,
) {
  return this.bookingsService.create(input);
}
```

Schema 可以挂在 `@Body`、`@Query`、`@Param` 上。

全局管道把 Zod 的校验失败转换成 `BadRequestException`。

异常过滤器统一输出 400 响应和 `requestId`。

路径参数 `@Param('id', { schema: z.uuid() })` 同样会校验。

它可以在查询数据库前拦住非法 ID。

## 校验、转换和默认值

`z.coerce.number()` 会把字符串转成数字，适合查询参数。

`z.string().default(...)` 提供缺省值。

`.optional()` 表示可省略，但仍要处理 `undefined`。

不要把默认值写成“缺字段就当作空字符串”。

否则数据库的 `NULL` 和空字符串会混在一起。

校验失败信息要能定位字段：

```json
{
  "statusCode": 400,
  "message": ["startTime: Invalid ISO datetime"],
  "error": "Bad Request",
  "requestId": "7f6a6d6e-..."
}
```

消息可以中文化，但不要把数据库字段名、堆栈或内部 SQL 暴露给客户端。

对于跨字段规则，例如结束时间必须晚于开始时间，可以在 Schema 上用 `.refine()`。

需要结合数据库状态的校验放在 Service 更合适。

## 对象、数组和查询参数的形状

`z.object()` 默认是否会剥离未声明字段，取决于版本和写法。

写接口通常使用 `z.strictObject()` 或配置未知字段报错。

这样可以避免客户端偷偷修改 `role`、`createdAt` 等字段。

响应 DTO 应显式挑选字段，不把数据库实体整体返回。

嵌套对象要设置合理的最大深度和数组长度。

例如标签数组可以写成 `z.array(z.string().max(30)).max(10)`。

不限制数组大小会让一个请求携带几十万项。

它会拖慢校验和数据库写入。

查询参数都是字符串。

`?page=2&size=20` 需要 `z.coerce.number()` 或显式 transform。

转换后还要设置 `min(1)` 和最大值。

`?roomId=a&roomId=b` 在某些解析器下会变成数组。

Schema 如果只接受字符串，运行时就会失败。

这是预期行为还是需要支持多值，要在接口契约中明确。

布尔值从查询字符串解析时不能直接 `z.coerce.boolean()`。

因为非空字符串 `"false"` 也可能变成 true。

应使用枚举或自定义转换。

日期时间字符串要统一使用带时区的 ISO 8601。

转换后还要确认真实时间有效。

## refine、transform 与业务校验的顺序

`.refine()` 用于同一对象内部的跨字段规则。

例如结束时间晚于开始时间，两次输入的新密码一致。

`.transform()` 用于把已验证输入转换成内部类型。

例如把 ISO 字符串转成 Date，或者把邮箱规范化为小写。

转换后的类型要同步到 `z.infer`。

这样 Controller 声明的类型才会与实际值一致。

复杂路径用 `.superRefine()` 把错误挂到具体字段。

前端才能定位输入框。

错误信息不要包含数据库内容或安全敏感提示。

输入 Schema 不能判断“会议室现在是否可用”或“这个用户是否已预订”。

这些规则需要读取数据库状态，应放在 Service 并使用事务和锁。

Schema 也不能替代数据库约束。

客户端绕过 API 直接写库，或者两个请求并发通过同一校验，只能由数据库兜底。

唯一约束、外键、CHECK 和事务负责守住这些不变量。

分层原则是格式和范围放 Schema，业务规则放 Service，跨行不变量放事务和数据库约束。

## 全局管道、错误映射与版本

全局启用 `StandardSchemaValidationPipe` 时，只有声明了 `schema` 的参数才会被校验。

没有挂 Schema 的 `@Body()` 仍可能拿到任意 JSON 对象。

团队应约定所有外部入口都必须声明 Schema，或者在代码审查中检查。

管道抛出的校验错误由统一异常过滤器转换为 400。

消息数组包含字段路径，不要在 Controller 捕获后改成 200。

不同路由共享 Schema 时放在公共模块。

改字段时用版本或新字段兼容旧客户端，避免突然拒绝已有请求。

验证校验规则时不仅检查合法输入。

还要检查缺字段、错类型、超长、额外字段、数组超限、时区边界和 XSS 字符。

校验不等于安全消毒。

输出时仍要做转义或使用安全模板，数据库仍然使用参数绑定。

Zod 4 的 API 与旧版本有差异。

项目锁定版本并以官方文档为准，不把其他版本的错误消息格式和转换方法直接套用。

## 全局管道的选项

`StandardSchemaValidationPipe` 本身也有配置。

```ts
import {
  BadRequestException,
  StandardSchemaValidationPipe,
} from '@nestjs/common';

app.useGlobalPipes(
  new StandardSchemaValidationPipe({
    transform: true,
    validateCustomDecorators: false,
    exceptionFactory: (issues) =>
      new BadRequestException({
        message: issues.map((issue) => issue.message),
      }),
  }),
);
```

`transform` 默认为 `true`，管道会把 Zod 转换后的值交给 Controller。

`z.coerce.number()`、`.trim()` 和 `.default()` 的结果因此能够真正进入业务方法。

把 `transform` 设为 `false` 时，管道只检查输入，Controller 仍收到原始值。

`validateCustomDecorators` 默认为 `false`。

使用 `createParamDecorator()` 生成的参数装饰器默认不会触发标准 Schema 校验，需要在自定义工厂里自行校验，或者显式打开这个选项。

打开后要重新检查自定义装饰器的返回值是否符合 Schema。

`exceptionFactory` 接收 Standard Schema 报告的全部 issue。

可以在这里统一改为项目错误响应，也可以留给全局异常过滤器处理。

修改 `exceptionFactory` 后要检查业务错误是否仍保留字段路径。

不要把“所有校验失败都返回同一个字符串”当成统一响应。

客户端需要知道哪个字段失败。

## Schema 文件放在哪里

一个业务模块可以这样组织：

```text
src/modules/rooms/
  dto/
    create-room.schema.ts
    update-room.schema.ts
    query-rooms.schema.ts
    room-response.schema.ts
  rooms.controller.ts
  rooms.service.ts
  rooms.module.ts
```

`dto` 表示数据传输对象。

这里文件后缀使用 `.schema.ts`，明确里面导出的是 Zod Schema。

每个文件同时导出运行时的 Schema 和推断类型：

```ts
import { z } from 'zod';

export const createRoomSchema = z.strictObject({
  name: z.string().trim().min(2).max(50),
  capacity: z.coerce.number().int().min(1).max(100),
  location: z.string().trim().min(1).max(100),
  equipment: z.array(z.string().trim().min(1).max(30)).max(20).default([]),
});

export type CreateRoomInput = z.infer<typeof createRoomSchema>;
```

不要另外手写一个同名 TypeScript 接口。

手写接口和 Schema 会逐渐不一致。

`z.infer` 直接从 Schema 推导类型，只有一份事实来源。

## 安装和全局管道

项目已经安装 Zod：

```bash
pnpm add zod@4.6.7
```

NestJS 12 在 `@nestjs/common` 中提供 `StandardSchemaValidationPipe`。

入口注册：

```ts
import { StandardSchemaValidationPipe } from '@nestjs/common';

app.useGlobalPipes(new StandardSchemaValidationPipe());
```

全局管道本身不知道每个参数用什么 Schema。

它只是统一执行器。

具体 Schema 由参数装饰器提供：

```ts
@Post()
create(
  @Body({ schema: createRoomSchema })
  input: CreateRoomInput,
) {
  return this.roomsService.create(input);
}
```

`@Body({ schema })` 把请求体交给指定 Schema。

管道执行的结果替换原始参数。

Controller 收到的 `input` 已经经过 `.trim()`、数字转换和默认值填充。

如果没有注册全局管道，参数上的 `schema` 选项不会自动执行。

所以检查校验是否运行时，先确认入口里的 `useGlobalPipes()`。

## 路径参数 Schema

路径参数永远是字符串。

UUID 路由：

```ts
import { z } from 'zod';

const idSchema = z.uuid();

@Get(':id')
findOne(
  @Param('id', { schema: idSchema })
  id: string,
) {
  return this.roomsService.findById(id);
}
```

请求 `/rooms/not-a-uuid` 在进入 Service 前就返回 400。

Service 不需要反复判断 ID 格式。

数字 ID 路由：

```ts
const roomIdSchema = z.coerce.number().int().positive();

@Get(':id')
findOne(
  @Param('id', { schema: roomIdSchema })
  id: number,
) {
  return this.roomsService.findById(id);
}
```

`z.coerce.number()` 把字符串 `"42"` 转成数字。

`int()` 拒绝小数，`positive()` 拒绝 0 和负数。

也可以用 Nest 内置 `ParseIntPipe`。

一旦项目统一使用 Schema，路径、查询和请求体的错误结构就能保持一致。

## 查询参数 Schema

查询参数常见问题是分页和布尔值。

```ts
export const queryRoomsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(['available', 'maintenance']).optional(),
  minCapacity: z.coerce.number().int().min(1).max(100).optional(),
  keyword: z.string().trim().min(1).max(50).optional(),
});

export type QueryRoomsInput = z.infer<typeof queryRoomsSchema>;
```

Controller：

```ts
@Get()
findAll(
  @Query({ schema: queryRoomsSchema })
  query: QueryRoomsInput,
) {
  return this.roomsService.findAll(query);
}
```

请求：

```bash
curl 'http://localhost:3000/rooms?page=2&pageSize=10&minCapacity=8'
```

经过 Schema 后，`page`、`pageSize` 和 `minCapacity` 都是数字。

没有传 `page` 时，默认值是 `1`。

`pageSize` 被限制在 50 以内，避免一次查询拖走太多数据。

### 为什么不能直接 `Number()` 所有字段

`Number('')` 是 `0`。

`Number('abc')` 是 `NaN`。

`Number('8.5')` 是 `8.5`。

业务需要的是“缺省、默认值、范围或明确错误”，不是静默产生这些结果。

Schema 把这些转换规则写清楚。

### 布尔查询不能直接强制转换

`Boolean('false')` 的结果是 `true`，因为非空字符串在 JavaScript 中为真。

查询参数使用明确枚举：

```ts
const includeInactiveSchema = z.enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');
```

接受 `true` 或 `false` 字符串，再转换出真正的布尔值。

其他拼写直接返回 400。

这比猜测“1、yes、on”等各种客户端习惯更稳定。

## 更新请求为什么用独立 Schema

创建需要名称、容量和位置。

更新允许只传一个字段。

```ts
export const updateRoomSchema = z
  .strictObject({
    name: z.string().trim().min(2).max(50).optional(),
    capacity: z.coerce.number().int().min(1).max(100).optional(),
    location: z.string().trim().min(1).max(100).optional(),
    equipment: z
      .array(z.string().trim().min(1).max(30))
      .max(20)
      .optional(),
  })
  .refine(
    (value) => Object.keys(value).length > 0,
    '至少需要提供一个要修改的字段',
  );
```

不要用 `createRoomSchema.partial()` 后直接当更新 Schema。

创建时的默认值在部分更新中可能产生额外含义。

如果完整对象有跨字段规则，局部更新还需要回答“只改其中一个字段时怎样验证”。

独立写 `updateRoomSchema`，规则更清楚。

### 区分“没有传”和“传了空值”

`optional()` 允许字段不存在。

`nullable()` 允许字段值是 `null`。

对会议室名称来说，`null` 不是合法名称。

写请求通常只使用 `optional()`，不随意加 `nullable()`。

只有数据库和业务明确支持“清空某个可选值”时，才设计 `null` 语义。

Service 判断：

```ts
if (input.name !== undefined) {
  payload.name = input.name;
}
```

不要写成 `if (input.name)`。

`capacity: 0` 的非法值已经被 Schema 拦住，但空字符串等其他字段也不能因假值判断被悄悄忽略。

## 拒绝多余字段

`z.object()` 默认会剥离 Schema 未声明的键。

`z.strictObject()` 遇到未知键时返回错误。

写接口通常更适合严格对象：

```ts
const inputSchema = z.strictObject({
  name: z.string().min(2),
});
```

客户端发送：

```json
{
  "name": "青松厅",
  "role": "ADMIN"
}
```

严格 Schema 会拒绝 `role`，即使 Service 本来就不会使用它。

这样能尽早发现客户端拼写错误或越权企图。

读取查询对象的接口可能希望忽略未知筛选字段，用于向后兼容。

是否严格要按接口契约决定，不能所有地方机械使用同一种。

无论是否严格，Service 都只能显式挑选允许更新的字段。

不要执行 `Object.assign(entity, body)`。

## Zod 转换的先后顺序

下面这个 Schema：

```ts
z.string().trim().min(2)
```

先确认值是字符串，再执行 `trim`，最后检查最小长度。

`"  a  "` 会先变成 `"a"`，然后因长度不足失败。

如果把 `min(2)` 写在 `trim()` 前面，检查的是原始空格长度。

顺序决定结果。

数字转换也要考虑输入范围：

```ts
z.coerce.number().int().min(1).max(100)
```

先把字符串转数字，再检查整数和范围。

`"8"` 能通过。

`"8.5"` 被 `int()` 拒绝。

`"abc"` 转换失败。

## `refine()` 用于对象内部规则

预订开始和结束时间需要满足先后关系：

```ts
export const createBookingSchema = z
  .strictObject({
    roomId: z.uuid(),
    startTime: z.iso.datetime(),
    endTime: z.iso.datetime(),
    remark: z.string().trim().max(200).optional(),
  })
  .refine(
    (value) =>
      new Date(value.endTime).getTime() >
      new Date(value.startTime).getTime(),
    {
      message: '结束时间必须晚于开始时间',
      path: ['endTime'],
    },
  );
```

`refine` 只读取已经通过字段校验的值。

`path` 指向 `endTime`，前端能把错误显示在对应输入框。

这里只比较输入本身，不访问数据库。

是否存在时间重叠需要查询同房间的预订，应放在 Service。

营业时间、最大预订时长如果来自配置，也可以在构造 Schema 时注入固定配置后判断。

但如果配置会在运行时变化，先明确 Schema 是每次请求创建还是应用启动时固定。

不要让一个模块级 Schema 隐式读取可变全局变量。

## `transform()` 把字符串转成内部值

时间输入通常是字符串，Service 可能需要 `Date` 或专门的时间对象。

```ts
const bookingTimeSchema = z
  .iso
  .datetime({ offset: true })
  .transform((value) => new Date(value));

const createBookingSchema = z.object({
  roomId: z.uuid(),
  startTime: bookingTimeSchema,
  endTime: bookingTimeSchema,
});

type CreateBookingInput = z.infer<typeof createBookingSchema>;
```

推断类型里的 `startTime` 不再只是字符串，而是转换后的类型。

Controller 接收到的是转换结果。

`offset: true` 要求带时区偏移，避免把“本地时间”当成 UTC。

如果客户端只发送 `2026-12-26 10:00`，时区含义不明确，应拒绝。

统一使用带时区的 ISO 8601，服务端才能正确比较不同地区的时间。

## 错误响应要提供字段路径

校验失败由管道转换成 400。

异常过滤器把错误输出成稳定结构：

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "message": [
    "capacity: Too small: expected number to be >=1",
    "equipment.2: Too long: must have at most 30 character(s)"
  ],
  "requestId": "d7fe7f0d-..."
}
```

字段路径来自 Zod 的 issue path。

前端可以把它映射到表单字段。

不要把所有校验错误压成一个 `"参数不合法"`。

也不要返回内部堆栈和整个输入对象。

错误消息可能包含用户输入时要注意长度，不需要原样反射。

## 输出也要有契约

输入 Schema 保护服务端不接收错误数据。

输出 Schema 保护客户端不收到敏感字段或意外形状。

```ts
export const roomResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  capacity: z.number().int(),
  location: z.string(),
  status: z.enum(['available', 'maintenance']),
});

export type RoomResponse = z.infer<typeof roomResponseSchema>;
```

Service 查询时只选择这些列。

不要把数据库整行直接返回后希望响应 Schema 自动删字段。

输出 Schema 还可以接入 NestJS 12 内置的序列化拦截器：

```ts
import { APP_INTERCEPTOR } from '@nestjs/core';
import {
  Module,
  StandardSchemaSerializerInterceptor,
} from '@nestjs/common';

@Module({
  providers: [
    {
      provide: APP_INTERCEPTOR,
      useClass: StandardSchemaSerializerInterceptor,
    },
  ],
})
export class AppModule {}
```

在控制器或方法上声明输出契约：

```ts
import { Controller, Get, Param, SerializeOptions } from '@nestjs/common';
import { z } from 'zod';

@Controller('rooms')
export class RoomsController {
  @Get(':id')
  @SerializeOptions({ schema: roomResponseSchema })
  findOne(@Param('id', { schema: z.uuid() }) id: string) {
    return this.roomsService.getPublicRoom(id);
  }
}
```

`StandardSchemaSerializerInterceptor` 会从 `@SerializeOptions()` 读取 Schema。

它会验证并转换 Controller 返回的对象。

数组响应会逐个元素处理。

`null`、原始值和 `StreamableFile` 不会被当成普通对象强行套 Schema。

校验失败表示服务端生成的数据不符合契约，属于内部错误，会被全局过滤器记录为 500。

输入校验失败是客户端问题，输出 Schema 失败是服务端问题，两者不能混成同一种 400。

`StandardSchemaSerializerInterceptor` 不能代替数据库列选择。

如果 Service 已经把 password 字段读出来，序列化失败时的日志和异常对象仍可能带有它。

先在数据库查询选择列、在 Service 映射公开字段，再用输出 Schema 检查返回形状。

使用全局 `ResponseInterceptor` 包装 `{ data }` 时，还要确认拦截器顺序。

输出 Schema 应该校验业务数据本身，再让响应包装器加上外壳。

否则 Schema 会被要求描述 `{ data: ... }`，两个职责会缠在一起。

Schema 的使用顺序可以写成：

```text
数据库列选择
  -> Service 映射公开字段
  -> StandardSchemaSerializerInterceptor 校验业务返回值
  -> ResponseInterceptor 包装 data
  -> HTTP 适配器序列化 JSON
```

这条顺序既保护内部数据，也把错误留在正确的层级。

## 校验配置放在哪里

参数 Schema 和业务 DTO 一起放在 `dto/`。

公共分页 Schema 放在 `common/dto/`。

跨模块共享的 Schema 应该移动到明确的共享位置，而不是从另一个控制器文件互相导入。

不要把所有 Schema 放在一个巨型 `schemas.ts`。

Schema 与拥有它的模块放在一起，修改业务字段时更容易找到调用方。

![管道先转换并校验单个参数，再让控制器收到可预测的方法参数](../../assets/0311-1-pipe-transform.svg)

*图 01.09-2：Pipe 位于参数进入控制器之前；Schema 负责对象级校验和转换，自定义 Pipe 更适合单个标量的转换。*

## 常见错误检查顺序

Schema 看似没有执行，先检查全局 `StandardSchemaValidationPipe`。

查询参数依然是字符串，确认使用了 `z.coerce.number()` 且 Schema 挂在正确装饰器上。

多余字段没有报错，确认使用 `z.strictObject()`。

错误路径不对，检查 `refine()` 是否设置 `path`。

时间差了一小时，检查 ISO 字符串是否带正确时区偏移。

Schema 里开始调用数据库，说明业务规则放错层。

## 细讲：03.12 用 Standard Schema 校验请求

创建预订时，请求多传了一个 `isAdmin`。
响应没有收下它：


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

![](../../assets/0312-1-validation-pipeline.svg)

校验发生在参数进入 handler 之前：

![](../../assets/p1-027-01.png)

管道拿到原始值，交给 schema。
schema 通过，handler 才执行。
schema 失败，请求不会进入业务代码。

错误响应会指出具体字段：

![](../../assets/p1-027-02.png)

前端可以直接把 `path` 映射到表单字段。
用户看到的错误，就能落在具体输入框旁边。

### 先写一份 schema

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

### 把 schema 交给管道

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

### 看一次成功请求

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

### 失败请求停在哪里

把 `roomId` 改成普通字符串，`remark` 只留一个字符，`attendees` 传空数组：

```bash
curl -i -X POST http://localhost:3112/bookings \
  -H 'content-type: application/json' \
  -d '{"roomId":"not-a-uuid","remark":"x","attendees":[]}'
```

这里制造三个同时失败的字段。

响应是：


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

### query 也要转换

查询串里的值都是字符串。
`z.coerce.number()` 负责把 `"2"` 转成 `2`。
`default()` 负责补缺省值。

请求：

```bash
curl -i 'http://localhost:3112/bookings?page=2&size=2'
```

这里验证 query 的转换和默认值。

响应：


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


```text
{"message":["size: Too big: expected number to be <=5"],"error":"Bad Request","statusCode":400}
```

`max(5)` 挡住过大的分页。
前端可以显示自己的提示，但服务端仍要保留这条规则。

### 前端也用 schema

前端也可以共享同一份 schema。
React Hook Form 可以用 `zodResolver` 接它。
下面用 `safeParse()` 写一个最小提交函数。

`web/src/submit-booking.ts`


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

### 常见错误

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


schema 同时负责运行时校验和类型推导。
`z.object()` 写规则，`z.infer` 拿类型。
`@Body({ schema })` 要配合 `StandardSchemaValidationPipe`，多传的 `isAdmin` 会在进入 handler 前被丢掉。
前端校验不能替代服务端校验。

下一节看内置 Parse 管道和自定义管道。
schema 处理整组字段，管道可以只处理一个值，也可以补一组转换规则。

## 本章小结

本章围绕“Zod 与 StandardSchemaValidationPipe”展开，依次讲清：在 NestJS 中接入、校验、转换和默认值、对象、数组和查询参数的形状、refine、transform 与业务校验的顺序、全局管道、错误映射与版本、全局管道的选项、Schema 文件放在哪里、安装和全局管道、路径参数 Schema、查询参数 Schema、更新请求为什么用独立 Schema、拒绝多余字段、Zod 转换的先后顺序、`refine()` 用于对象内部规则、`transform()` 把字符串转成内部值、错误响应要提供字段路径、输出也要有契约、校验配置放在哪里、常见错误检查顺序。


运行时校验把不可信的 HTTP 输入转成可信数据。

Zod 4 Schema 通过 `z.infer` 同时提供运行时校验和 TypeScript 类型。

NestJS 的 `StandardSchemaValidationPipe` 在参数进入 Controller 前执行它。

校验失败统一返回 400，业务规则和权限判断留在 Service。

## 参考链接

- [Zod Documentation](https://zod.dev/)
- [NestJS Validation](https://docs.nestjs.com/techniques/validation)
- [NestJS Pipes](https://docs.nestjs.com/pipes)
- [NestJS Serialization](https://docs.nestjs.com/techniques/serialization)
- [Zod: Schema methods](https://zod.dev/api)
- [Nest 校验](https://docs.nestjs.com/application/validation)：官方校验管道的用法，可与本章的 Standard Schema 方案对照。
- [Zod 文档](https://zod.dev/)：本章 schema 使用的库。
- [Standard Schema](https://standardschema.dev/)：跨库 schema 接口的规范。

---

← [第 32 章 为什么输入不可信](32-为什么输入不可信.md) · [返回教程目录](../../README.md) · [第 34 章 请求头校验与错误消息](34-请求头校验与错误消息.md) →
