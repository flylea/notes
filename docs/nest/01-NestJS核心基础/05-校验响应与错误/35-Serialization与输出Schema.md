# 第 35 章 Serialization 与输出 Schema

登录接口需要返回用户信息，但用户表里还有密码哈希、重置令牌和内部备注。Service 为了完成业务逻辑往往要查询整行记录，Controller 如果把它原样返回，这些字段就会一起出现在 JSON 响应里。

输入校验解决“客户端能传什么”，输出序列化解决“服务端能返回什么”。两者方向相反，使用的是同一种思路：用一份明确的 Schema 做白名单。

本章继续使用 Zod 4 和 NestJS 12 的 `StandardSchemaSerializerInterceptor`，把“哪些字段可以离开 API”变成可检查的契约。

## 响应为什么会泄露字段

先看一个直白的错误示例。

数据库查询返回完整的用户记录：

```ts
export interface UserRecord {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  resetToken: string | null;
  internalNote: string | null;
  createdAt: Date;
}
```

控制器直接返回它：

```ts
@Get(':id')
async findOne(@Param('id') id: string) {
  return this.usersService.findRecord(id);
}
```

浏览器收到的 JSON 会包含 `passwordHash` 和 `resetToken`。

问题不在 Service 查询了整行记录。业务校验、登录比对都需要这些字段。

问题在响应离开应用前，没有任何一层规定“外部只能看到哪些字段”。

在 Controller 里手写对象字面量可以暂时解决：

```ts
@Get(':id')
async findOne(@Param('id') id: string) {
  const user = await this.usersService.findRecord(id);
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
  };
}
```

但每个返回用户的方法都要手写一遍。

新增一个 `phone` 字段要改五处，漏掉一个接口就会不一致，也无法在启动或测试阶段发现遗漏。

## Serialization 在请求链路的哪个位置

序列化发生在处理方法的返回值离开应用之前。

Nest 通过拦截器 `intercept()` 拿到 `next.handle()` 的结果，在结果发给 HTTP 适配器之前做转换。

```text
数据库记录 -> Service -> Controller 返回值 -> Serializer 拦截器 -> ResponseInterceptor -> JSON
```

![拦截器包住处理方法的返回路径，序列化只改写正常返回的值](../../assets/0309-1-interceptor-onion.svg)

*图 01.11-1：拦截器进入时由外到内，返回时由内到外；序列化器放在返回路径上，只处理正常返回值，异常仍交给异常过滤器。*

异常不会进入序列化流程。

错误响应由第 37 章的异常过滤器负责，成功 Schema 不应该套到错误对象上。

NestJS 提供两种官方拦截器。

| 拦截器 | 依据 | 适合的模型 |
| --- | --- | --- |
| `ClassSerializerInterceptor` | `class-transformer` 装饰器 | 已有类实体和装饰器风格 |
| `StandardSchemaSerializerInterceptor` | 任意 Standard Schema，例如 Zod | 以 Schema 作为契约的项目 |

本教程的输入和输出都使用 Zod，因此主线选择第二种。

第二种不需要额外安装 `class-transformer`，也不会把两份字段规则分散到类装饰器和 Schema 中。

下面先完整讲第二种，再看第一种的适用场景。

## 用 Zod 定义响应白名单

为会议室详情定义输出 Schema：

```ts
import { z } from 'zod';

export const roomResponseSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  capacity: z.number().int().positive(),
  floor: z.number().int(),
  status: z.enum(['active', 'maintenance', 'retired']),
});

export type RoomResponse = z.infer<typeof roomResponseSchema>;
```

这个 Schema 同时描述三件事。

- 响应里只允许出现 `id`、`name`、`capacity`、`floor`、`status`。
- 每个字段必须符合指定类型。
- `RoomResponse` 类型由 Schema 推导，不再手写一份接口。

`z.object()` 默认会剥离未声明的键。

Service 返回的 `RoomRecord` 里即使有 `internalCost`、`maintenanceNote`、`createdBy`，序列化后的对象里也只会留下五个字段。

这正是白名单的含义：没有写进 Schema 的字段，客户端看不到。

不要把 `z.looseObject()` 用在响应契约上。

`z.looseObject()` 会保留未声明的键，等于放弃白名单。

`z.strictObject()` 会在出现多余字段时报错，让服务端返回 500。

如果已经把 Service 返回结构整理成 DTO，严格模式能发现“多塞了字段”的编码错误；如果 Service 直接返回数据库整行，用默认的 `z.object()` 剥离更合适。

## 绑定 `StandardSchemaSerializerInterceptor`

先安装并引入需要的符号：

```ts
import {
  Controller,
  Get,
  Param,
  SerializeOptions,
  StandardSchemaSerializerInterceptor,
  UseInterceptors,
} from '@nestjs/common';
```

它们都来自 `@nestjs/common`，不需要额外安装包。

在 Controller 上绑定拦截器，并为整个控制器设置默认 Schema：

```ts
import { UsersService } from './users.service.js';
import { userResponseSchema } from './user-response.schema.js';

@Controller('users')
@UseInterceptors(StandardSchemaSerializerInterceptor)
@SerializeOptions({ schema: userResponseSchema })
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.usersService.findRecord(id);
  }
}
```

请求 `GET /users/42` 时，`findOne()` 返回整行记录。

拦截器在返回路径上按 `userResponseSchema` 处理它。

客户端收到的响应只剩 Schema 声明的字段：

```json
{
  "id": "8f2c1f50-5a11-4a17-9e23-0a7e4a4f1b2c",
  "email": "lin@example.com",
  "displayName": "林老师"
}
```

没有写进 Schema 的 `passwordHash` 不会出现。

`@UseInterceptors(StandardSchemaSerializerInterceptor)` 也可以只贴在某一个方法上。

方法级绑定只影响那个路由。

## 方法级 Schema 覆盖 Controller 级 Schema

列表和详情返回的字段通常不同。

列表只需要摘要，详情需要完整信息。

为详情定义另一个 Schema：

```ts
import { z } from 'zod';
import { userResponseSchema } from './user-response.schema.js';

export const userDetailResponseSchema = userResponseSchema.extend({
  bio: z.string().nullable(),
  createdAt: z.string(),
});
```

方法上的 `@SerializeOptions()` 会覆盖类上的同名设置：

```ts
@Get(':id')
@SerializeOptions({ schema: userDetailResponseSchema })
findOne(@Param('id') id: string) {
  return this.usersService.findRecord(id);
}
```

类上的 Schema 仍然是其他方法的默认值。

`@SerializeOptions` 的合并是按字段进行的：方法只设置 `validateOptions` 时，类上的 `schema` 仍然生效。

这一点在需要给某个方法传 Schema 库选项时很有用。

## 数组、分页对象与嵌套对象

### 返回数组时传单个元素的 Schema

列表处理方法通常返回数组：

```ts
@Get()
findAll() {
  return this.usersService.findAllRecords();
}
```

此时仍然使用 `userResponseSchema`，不要额外再套一层 `z.array()`。

拦截器会对数组里的每个元素分别应用 Schema。

```ts
@Get()
@SerializeOptions({ schema: userResponseSchema })
findAll() {
  return this.usersService.findAllRecords();
}
```

返回 `[user1, user2]` 时，结果是 `[serialize(user1), serialize(user2)]`。

如果元素不符合 Schema，例如 `id` 不是 UUID，整个响应会失败。

不会出现“前两个成功、第三个变成空对象”的部分序列化结果。

### 返回分页对象时给整个对象写 Schema

分页接口通常返回一个对象而不是裸数组：

```ts
@Get()
async findAll(@Query() query: ListRoomsQuery) {
  const { items, total } = await this.roomsService.page(query);
  return {
    items,
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}
```

这时 Schema 描述整个分页对象：

```ts
import { z } from 'zod';
import { roomResponseSchema } from './room-response.schema.js';

export const paginatedRoomsSchema = z.object({
  items: z.array(roomResponseSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});

export type PaginatedRooms = z.infer<typeof paginatedRoomsSchema>;
```

绑定方式不变：

```ts
@Get()
@SerializeOptions({ schema: paginatedRoomsSchema })
findAll(@Query({ schema: listRoomsQuerySchema }) query: ListRoomsQuery) {
  return this.roomsService.page(query);
}
```

拦截器只对整个返回值应用一次 Schema。

`items` 内部的数组规则由 Schema 自己的 `z.array()` 负责。

### 嵌套对象只暴露需要的外键摘要

预订详情里通常带着会议室摘要。

数据库记录可能包含会议室的内部成本，但响应只需要名称和位置：

```ts
export const bookingResponseSchema = z.object({
  id: z.string().uuid(),
  startTime: z.string(),
  endTime: z.string(),
  status: z.enum(['pending', 'approved', 'rejected', 'cancelled']),
  room: z.object({
    id: z.string().uuid(),
    name: z.string(),
    floor: z.number().int(),
  }),
});
```

嵌套的 `z.object()` 同样会剥离未声明字段。

结果里的 `room` 只有三个属性，不会把整条会议室记录带出去。

## 用 Schema 转换响应字段

序列化不只是删除字段，也可以在输出契约里做稳定的转换。

### 拼接展示名

数据库通常存 `firstName` 和 `lastName`，前端需要 `fullName`：

```ts
import { z } from 'zod';

const userRecordSchema = z.object({
  id: z.string().uuid(),
  firstName: z.string(),
  lastName: z.string(),
  role: z.object({
    id: z.string().uuid(),
    name: z.string(),
  }),
});

export const userResponseSchema = userRecordSchema.transform(
  (user) => ({
    id: user.id,
    fullName: `${user.firstName} ${user.lastName}`,
    role: user.role.name,
  }),
);
```

输入是数据库形状，输出是接口形状。

`transform()` 之后的结果就是发给客户端的数据。

`userResponseSchema` 的输入和输出类型不同，推导输出类型仍然使用 `z.infer`：

```ts
export type UserResponse = z.infer<typeof userResponseSchema>;
```

如果需要在类型层面同时区分输入和输出，可以使用 `z.input` 与 `z.output`。

### 把 Date 转成 ISO 字符串

数据库驱动返回的日期可能是 `Date` 对象。

JSON 序列化 `Date` 会调用 `toJSON()`，但明确写成字符串更稳定：

```ts
export const auditResponseSchema = z
  .object({
    id: z.string().uuid(),
    action: z.string(),
    createdAt: z.date(),
  })
  .transform((row) => ({
    id: row.id,
    action: row.action,
    createdAt: row.createdAt.toISOString(),
  }));
```

如果数据库驱动已经返回 ISO 字符串，就把字段写成 `z.string().datetime()`。

不要在 Schema 里访问数据库或调用外部服务。

Schema 只做字段投影和纯数据转换。

需要补充的数据应在 Service 里查好后再交给序列化器。

## 全局绑定与默认 Schema

逐个 Controller 写 `@UseInterceptors()` 容易遗漏。

可以全局注册：

```ts
import { NestFactory } from '@nestjs/core';
import { Reflector } from '@nestjs/core';
import { StandardSchemaSerializerInterceptor } from '@nestjs/common';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
app.useGlobalInterceptors(
  new StandardSchemaSerializerInterceptor(app.get(Reflector)),
);
await app.listen(Number(process.env.PORT ?? 3000));
```

全局注册后，没有 `@SerializeOptions({ schema })` 的方法不会被处理。

可以只给需要的 Controller 或方法补 Schema。

也可以用依赖注入方式注册：

```ts
import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { StandardSchemaSerializerInterceptor } from '@nestjs/common';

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

这种方式让容器创建拦截器并自动注入 `Reflector`。

`APP_INTERCEPTOR` 还会应用依赖注入和生命周期管理，比在 `main.ts` 手工实例化更一致。

构造函数还可以传默认选项：

```ts
app.useGlobalInterceptors(
  new StandardSchemaSerializerInterceptor(app.get(Reflector), {
    schema: userResponseSchema,
    validateOptions: {},
  }),
);
```

默认 Schema 只在方法或 Controller 都没有配置 Schema 时生效。

默认选项里的 `validateOptions` 会传给 Schema 的 `~standard.validate()`。

不同校验库支持的选项不同，Zod 不使用这个参数时保持默认即可。

## Serialization 与统一响应包装的顺序

第 36 章会用全局 `ResponseInterceptor` 把成功返回值包成 `{ data, meta? }`。

这两个拦截器同时存在时，顺序非常关键。

正确的顺序是：

```text
数据库列 -> Service 映射 -> StandardSchemaSerializerInterceptor -> ResponseInterceptor -> JSON
```

也就是序列化器在返回路径上先运行，包装器后运行。

如果包装器先运行，序列化器看到的对象就变成了 `{ data: roomRow }`。

用 `roomResponseSchema` 校验 `{ data: ... }` 会失败，因为顶层没有 `id`、`name` 等字段。

一种可靠的注册方式是：

- 全局注册 `ResponseInterceptor`，负责统一外壳。
- 在需要的 Controller 或方法上绑定 `StandardSchemaSerializerInterceptor` 和 Schema。

控制器级拦截器位于全局拦截器内层，返回时先执行序列化，再交给全局包装器。

如果把两个都注册为全局拦截器，顺序取决于注册顺序：

```ts
app.useGlobalInterceptors(
  new ResponseInterceptor(),
  new StandardSchemaSerializerInterceptor(app.get(Reflector)),
);
```

先注册的在外层，进入时先执行、返回时后执行。

所以这里 `ResponseInterceptor` 在外层，`StandardSchemaSerializerInterceptor` 在内层，返回时序列化器先运行。

顺序写反，接口会全部变成 500。

![成功响应只在返回路径上包一层，业务对象先经过序列化再生成统一外壳](../../assets/0310-1-response-envelope.svg)

*图 01.11-2：序列化器把业务对象裁剪成输出契约，外层拦截器再补 `data` 等固定字段；错误响应走异常过滤器，不套成功 Schema。*

分页、错误和文件响应都不应该被强行套进单条记录的 Schema。

状态码 204 的响应没有响应体，序列化器应跳过。

`StreamableFile` 文件流也不经过 JSON 序列化。

这些放行规则由拦截器自身处理，不需要在业务 Schema 里写分支。

## 序列化失败是服务端错误

响应不符合 Schema，说明服务端返回了与契约不一致的数据。

常见原因包括：

- 数据库字段为 `null`，Schema 却写成了必填字符串。
- Service 改了字段名，Schema 没同步。
- 日期字段类型在不同驱动下变成字符串或数字。
- 方法返回了和预期完全不同的对象，例如错误包装或空对象。

拦截器会抛出错误，默认异常过滤器把问题记录到服务端日志，客户端收到 `500 Internal Server Error`。

不要把这类错误转换成 400。

400 表示客户端请求有问题；500 表示服务端自己的输出契约被破坏。

排查时先看服务端日志里的 Schema 问题列表，再对照 Service 实际返回的对象。

日志会包含字段路径和错误原因，但不会把完整响应体主动返回给客户端。

在生产环境，不要让未知异常的 `message` 直接进入响应体。

## 与 `ClassSerializerInterceptor` 的关系

Nest 还提供基于 `class-transformer` 的拦截器。

它通过类装饰器排除字段：

```ts
import { Exclude } from 'class-transformer';

export class UserEntity {
  id!: string;
  email!: string;
  displayName!: string;

  @Exclude()
  passwordHash!: string;

  constructor(partial: Partial<UserEntity>) {
    Object.assign(this, partial);
  }
}
```

绑定方式：

```ts
import { ClassSerializerInterceptor } from '@nestjs/common';

@UseInterceptors(ClassSerializerInterceptor)
@Get(':id')
findOne(): UserEntity {
  return new UserEntity({
    id: 'u_1',
    email: 'lin@example.com',
    displayName: '林老师',
    passwordHash: 'hash',
  });
}
```

它只对类的实例正确生效。

返回普通对象 `{ user: new UserEntity(...) }` 时，嵌套对象的装饰器不会自动应用。

如果确实要用类风格，可以用 `@SerializeOptions({ type: UserEntity })` 把普通对象先转成实例。

常用装饰器还有：

- `@Exclude()`：排除字段。
- `@Expose()`：暴露或重命名字段，也可以用于 getter。
- `@Transform()`：自定义字段转换。

`@SerializeOptions({ excludePrefixes: ['_'] })` 可以排除下划线开头的字段。

不过，类装饰器依赖 `reflect-metadata` 和 `class-transformer`，字段规则写在类定义里，很难像 Zod 一样复用、推导类型和生成文档。

项目主线已经使用 Zod，因此不为输出再引入第二套规则体系。

`ClassSerializerInterceptor` 适合维护既有类实体项目，不是本教程的主线。

## 与流式响应和 `StreamableFile` 的边界

两种序列化拦截器都不会序列化 `StreamableFile`。

文件下载返回的是二进制流，不能按 JSON 字段裁剪。

文件元数据如果需要裁剪，应在构造 `StreamableFile` 之前由 Service 完成。

对于 HTTP 路由上返回的异步生成器、对象模式的 `Readable` 或 `ReadableStream`，`StandardSchemaSerializerInterceptor` 会逐对象序列化。

每个非字符串、非二进制的块都会经过 Schema，再作为一行 JSON 写出。

字符串和二进制块原样发送。

`Response` 对象和非对象模式的 Node.js `Readable` 不做逐块序列化。

在 WebSocket、微服务等其他传输层上，流不会逐块序列化。

完整的流式响应规则会在文件与上传部分展开。

本章只需要记住：文件流不要套 JSON 输出 Schema。

## 在会议室项目中的完整接入

把用户章节的例子落到会议室业务。

先定义会议室输出：

```ts
import { z } from 'zod';

export const roomResponseSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  capacity: z.number().int().positive(),
  floor: z.number().int(),
  status: z.enum(['active', 'maintenance', 'retired']),
});
```

再定义预订输出：

```ts
export const bookingResponseSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  startTime: z.string(),
  endTime: z.string(),
  status: z.enum(['pending', 'approved', 'rejected', 'cancelled']),
  room: z.object({
    id: z.string().uuid(),
    name: z.string(),
  }),
});
```

控制器只声明契约：

```ts
@Controller('rooms')
@UseInterceptors(StandardSchemaSerializerInterceptor)
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get()
  @SerializeOptions({ schema: roomResponseSchema })
  list() {
    return this.roomsService.findAll();
  }

  @Get(':id')
  @SerializeOptions({ schema: roomResponseSchema })
  findOne(@Param('id') id: string) {
    return this.roomsService.findOneRecord(id);
  }
}
```

`roomsService.findAll()` 可以返回包含内部字段的整行记录。

序列化器负责把输出裁剪成前端需要的五个字段。

预订控制器同理：

```ts
@Controller('bookings')
@UseInterceptors(StandardSchemaSerializerInterceptor)
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Get(':id')
  @SerializeOptions({ schema: bookingResponseSchema })
  findOne(@Param('id') id: string) {
    return this.bookingsService.findOneWithRoom(id);
  }
}
```

如果某个接口要返回 `{ booking, canCancel }` 这样的组合对象，就为组合对象单独写 Schema。

不要把这个临时结构硬塞进 `bookingResponseSchema`。

### 查询层仍要只选需要的列

序列化只影响响应，不会改变数据库已经读取的数据。

列表接口如果只需要五个字段，数据库查询也应该只选这五列。

把整行读出来再裁剪，会增加内存和网络开销，也让敏感字段进入进程内存。

输出 Schema 是最后一道保险，不是代替数据库列选择的理由。

后续使用 Prisma 8 时，查询的 `select` 与输出 Schema 应保持一致。

### 不要把令牌字段加回响应

刷新令牌接口需要在响应里返回新的访问令牌和刷新令牌。

这是极少数需要把令牌写给客户端的场景。

为这个接口单独定义 `TokenResponse` Schema，字段只有 `accessToken`、`refreshToken` 和过期时间。

不要把它合并进通用的用户或会话 Schema。

重置密码、验证邮箱等流程同理，只返回“操作已受理”或必要的短期凭证。

## 常见错误与检查顺序

### 接口突然返回 500，日志里是 Serialization failed

先看日志中的字段路径。

确认 Service 实际返回的字段类型是否与 Schema 一致。

数据库可空字段要写成 `.nullable()`，不要用 `.optional()` 代替。

`.optional()` 表示“键可以不存在”，`.nullable()` 表示“键存在但值为 null”。

### 响应里仍然出现密码哈希

先确认拦截器是否真的作用于这个方法。

若拦截器只绑在别的 Controller 上，当前 Controller 不会自动继承。

再检查 Schema 是否使用了 `z.looseObject()` 或透传对象。

最后检查响应是否经过了另一个拦截器把原始对象重新带回来。

### 分页接口返回 500，但单条详情正常

检查响应的顶层结构。

如果方法返回 `{ items, total, page, pageSize }`，Schema 也必须是这个形状。

只写 `roomResponseSchema` 会把顶层对象当成会议室来校验，必然失败。

### 包装之后字段全消失

检查两个拦截器的顺序。

如果序列化器对外层 `{ data, meta }` 应用了单条记录的 Schema，输出会被剥离成空对象或直接报错。

把序列化器调整到包装器内层，让它先看到业务对象。

### 文件下载接口报 Schema 错误

确认文件接口没有配置对应的输出 Schema。

`StreamableFile` 会被拦截器跳过。

问题通常来自文件接口外面还套了全局 `ResponseInterceptor`，需要按第 36 章的规则放行文件流。

## 本章小结

本章围绕“Serialization 与输出 Schema”展开，依次讲清：响应为什么会泄露字段、Serialization 在请求链路的哪个位置、用 Zod 定义响应白名单、绑定 `StandardSchemaSerializerInterceptor`、方法级 Schema 覆盖 Controller 级 Schema、数组、分页对象与嵌套对象、用 Schema 转换响应字段、全局绑定与默认 Schema、Serialization 与统一响应包装的顺序、序列化失败是服务端错误、与 `ClassSerializerInterceptor` 的关系、与流式响应和 `StreamableFile` 的边界、在会议室项目中的完整接入、常见错误与检查顺序。


Serialization 决定响应离开应用前的形状，核心价值是用白名单防止敏感字段泄露，并统一输出类型。`StandardSchemaSerializerInterceptor` 通过 `@SerializeOptions({ schema })` 选择 Zod 输出 Schema，支持类级默认值和方法级覆盖；普通对象按 Schema 剥离字段，数组逐元素应用单元素 Schema，`null`、基本类型和 `StreamableFile` 不处理。序列化失败属于服务端契约错误，应返回 500。使用统一响应包装时，序列化器必须先于包装器执行。数据库查询仍应只选需要的列，输出 Schema 是最后一道保险。

## 参考链接

- [NestJS Serialization](https://docs.nestjs.com/application/serialization)
- [NestJS Interceptors](https://docs.nestjs.com/interceptors)
- [NestJS Streaming responses](https://docs.nestjs.com/http/streaming-responses)
- [Zod Documentation](https://zod.dev/)
- [class-transformer](https://github.com/typestack/class-transformer)

---

← [第 34 章 请求头校验与错误消息](34-请求头校验与错误消息.md) · [返回教程目录](../../README.md) · [第 36 章 统一成功响应](36-统一成功响应.md) →
