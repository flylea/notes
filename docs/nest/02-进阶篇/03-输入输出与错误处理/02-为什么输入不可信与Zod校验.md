# 为什么输入不可信与 Zod 校验

客户端向 `POST /api/rooms` 发送创建会议室的请求体。
请求体里可能有缺失的字段、错误的类型、不要的字段，甚至根本不是对象。
TypeScript 在编译后会被擦除，运行中的 Node.js 进程看不到 `CreateRoomInput` 这个类型。

上一章的 `ParseIntPipe` 能处理一个查询字段。
创建会议室要同时检查 `name`、`capacity`、`location` 和 `equipment`。
把这些规则写成一个 Zod Schema，再交给 Nest 12 的校验管道，维护起来更直接。

## TypeScript 类型为什么拦不住请求体

先看一个只看类型的例子。

```ts
interface CreateRoomInput {
  name: string;
  capacity: number;
  location: string;
}

const input = JSON.parse(
  '{"name":"302","capacity":20.111,"location":"A 座"}',
) as CreateRoomInput;

console.log(input.capacity + 1);
```

`JSON.parse` 返回的是运行时对象，`as CreateRoomInput` 只是编译期断言。
它不会检查 `capacity` 是否为整数，也不会给缺失字段补值。
这段代码打印的 `21.111` 仍然带着小数。

很多教程会把请求体声明成一个 DTO class。
DTO 是 Data Transfer Object 的缩写，中文常说数据传输对象。
它的作用是描述一次请求或响应里有哪些字段，本身并不等于校验。

![用 Postman 向接口发送原始 JSON 请求体](../../assets/nest-ref/00856ee712ab.png)

*图 1：请求体以原始 JSON 文本发送，服务端拿到的是运行时值，不是 TypeScript 类型。*

参考教程里用 `@Body() aaaDto: AaaDto` 接收请求体。
服务端打印出来的对象中，`age` 声明成 `number`，实际值仍然可以是 `20.111`。
类型声明只能帮助你在编辑器里发现错误，不能阻止客户端发来浮点数。

![服务端打印出声明为 number 的 age 却是 20.111](../../assets/nest-ref/2d8c3aa6d7d7.png)

*图 2：运行时对象里的字段值可以和 TypeScript 声明不一致，`age` 仍是浮点数。*

为了拦住这类请求，参考教程使用了 `ValidationPipe`。
它在旧方案里先借助 `class-transformer` 把普通对象转成 DTO 类的实例。
然后交给 `class-validator`，根据类属性上的 `@IsInt()`、`@IsEmail()` 等装饰器检查。

![旧版 ValidationPipe 拒绝不合格的 age 并返回消息数组](../../assets/nest-ref/587aec0eaa55.png)

*图 3：参考教程给 DTO 增加校验规则后，非法 `age` 被拒绝，`message` 是数组。*

这套写法在维护旧项目时很常见，读旧代码时要能看懂。
当前教程的 2026 基线使用 Zod 4 和 `StandardSchemaValidationPipe`。
新代码不把 `class-validator` 和 `class-transformer` 当作主线依赖。

## Zod 怎样描述运行时规则

Zod 用 Schema 对象描述一个值在运行时需要满足的条件。
Schema 既能执行校验和转换，也能通过 `z.infer` 推导 TypeScript 类型。
`meeting-api` 把创建会议室的规则放在 `src/modules/rooms/dto/create-room.schema.ts`。

```ts
import { z } from 'zod';
import { RoomStatus } from '../../../common/enums.js';

export const createRoomSchema = z.object({
  name: z.string().min(2).max(100),
  capacity: z.coerce.number().int().min(1).max(500),
  location: z.string().min(2).max(200),
  equipment: z.array(z.string()).max(20).optional(),
  status: z.enum(RoomStatus).optional(),
});

export type CreateRoomInput = z.infer<typeof createRoomSchema>;
```

这段 Schema 要求请求体是一个对象。
`name` 必须是 2 到 100 个字符的字符串。
`capacity` 会先尝试转成数字，再检查它是否在 1 到 500 之内的整数。
`equipment` 可以省略，存在时最多包含 20 个字符串。
`status` 只能取 `RoomStatus` 里的值，也可以省略。

`z.infer<typeof createRoomSchema>` 从同一份定义推导出 `CreateRoomInput`。
控制器、Service 和 TypeScript 类型都围绕这份 Schema 对齐。
字段改名时只需要改一处，不会出现类型和校验规则各写一套的分叉。

转换和校验是两个动作。
`z.string()` 只确认值是字符串。
`z.coerce.number()` 先把输入转成数字，再继续检查整数和范围。
查询参数到达后端时是字符串，所以查询 Schema 经常需要 `z.coerce`。

```ts
import { z } from 'zod';
import { paginationSchema } from '../../../common/dto/pagination.schema.js';
import { RoomStatus } from '../../../common/enums.js';

export const queryRoomsSchema = paginationSchema.extend({
  keyword: z.string().max(100).optional(),
  status: z.enum(RoomStatus).optional(),
  minCapacity: z.coerce.number().int().min(1).optional(),
});

export type QueryRoomsInput = z.infer<typeof queryRoomsSchema>;
```

`paginationSchema` 里的 `page` 和 `pageSize` 已经有默认值。
`minCapacity` 只在传入时转换，没传时保持 `undefined`。
`keyword` 先限制长度，避免超长字符串进入后续查询。

转换要写得具体，不能随手用 `z.coerce.boolean()`。
JavaScript 里字符串 `"false"` 会被当成真值。
需要布尔开关时，先限定可接受的字符串，再用 `transform` 转换。

![输入值先经过 Schema 转换和校验](../../assets/0312-1-validation-pipeline.svg)

*图 4：Schema 在管道里完成转换和校验，失败时返回带字段路径的问题列表。*

## 把 Schema 接到 StandardSchemaValidationPipe

Nest 12 内置了 `StandardSchemaValidationPipe`。
它读取参数装饰器上的 `schema`，调用 Standard Schema 标准的校验方法。
Zod 4 实现了这个标准，所以不需要额外的桥接包。

在入口把管道注册成全局管道。

```ts
import { StandardSchemaValidationPipe } from '@nestjs/common';

app.useGlobalPipes(
  new StandardSchemaValidationPipe(),
);
```

这段配置只影响确实挂了 Schema 的参数。
没有 Schema 的 `@Param('name')`、`@Headers()` 等参数会原样通过。
因此可以放心把它注册成全局管道。

控制器用对象选项把 Schema 挂到参数上。

```ts
import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import {
  createRoomSchema,
  type CreateRoomInput,
} from './dto/create-room.schema.js';
import {
  queryRoomsSchema,
  type QueryRoomsInput,
} from './dto/query-rooms.schema.js';
import { RoomsService } from './rooms.service.js';

@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get()
  findAll(
    @Query({ schema: queryRoomsSchema }) query: QueryRoomsInput,
  ) {
    return this.roomsService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id', { schema: z.uuid() }) id: string) {
    return this.roomsService.findById(id);
  }

  @Post()
  create(
    @Body({ schema: createRoomSchema }) input: CreateRoomInput,
  ) {
    return this.roomsService.create(input);
  }
}
```

请求进入 `create()` 前，管道会读取 `createRoomSchema`。
合法请求体被转换成 `CreateRoomInput`，控制器才收到对象。
非法请求体在管道阶段抛出 400，方法不会执行。
路径参数上的 `z.uuid()` 也走同一套机制。

`StandardSchemaValidationPipe` 默认会返回 Schema 转换后的值。
它还默认跳过自定义参数装饰器，因为自定义装饰器往往自己承担解析逻辑。
这两项行为可以通过构造参数调整，但改动前要先确认项目里有相同的约定。

提交一个不满足规则的请求体，观察错误定位。

```bash
curl -X POST http://localhost:3000/api/rooms \
  -H 'Content-Type: application/json' \
  -d '{"name":"A","capacity":0,"location":""}'
```

控制器不会收到这个方法参数。
管道默认抛出 `BadRequestException`，状态码是 400。
错误消息是数组，每条消息前面带着 `name`、`capacity` 或 `location` 这样的字段路径。
客户端可以按字段展示提示，不必在一句 `Bad Request` 里猜原因。

## 默认剥离、严格拒绝和部分更新

Zod 对象默认会剥离未声明的字段。
客户端多传一个 `isAdmin` 时，校验后的对象里不会保留它。
控制器和 Service 只能看到 Schema 声明的字段。
想让多余字段直接报错，可以在 Schema 上调用 `.strict()`。

```ts
export const strictCreateRoomSchema =
  createRoomSchema.strict();
```

用严格模式后，多传 `{ "isAdmin": true }` 会得到 400。
默认剥离和严格拒绝都能保护业务对象。
差别在客户端能不能发现自己传错了字段名。

这里我建议先采用默认剥离，把 `.strict()` 放到接口测试或开发环境里检查拼写。
线上接口突然因为调用方多传一个调试字段就返回 500 或 400，代价往往比收益大。
真正需要拒绝未知字段的支付、权限类接口，再单独启用严格模式。

更新接口经常复用创建规则。

```ts
import { createRoomSchema } from './create-room.schema.js';

export const updateRoomSchema = createRoomSchema.partial();
```

`partial()` 会把所有字段变成可选。
PATCH 请求可以只传 `capacity`，也可以一次传多个字段。
如果更新接口要求至少修改一个字段，可以在 `partial()` 后增加 `refine()`。

```ts
export const nonEmptyUpdateRoomSchema =
  createRoomSchema
    .partial()
    .refine(
      (value) => Object.keys(value).length > 0,
      { message: '至少提供一个要修改的字段' },
    );
```

空对象会被这次的 `refine()` 拒绝。
有一个以上字段时，规则的其余部分继续生效。
`meeting-api` 当前的更新接口允许空对象并返回原记录，所以没有加这条限制。
要不要拒绝空 PATCH，是接口约定，不是 Zod 自动替你决定的事。

## 在业务代码里用 safeParse

经过 Nest 管道的值可以直接使用。
接触队列消息、回调请求体、文件内容或第三方响应时，数据没有经过参数装饰器。
这时在边界上调用 `safeParse()`。

```ts
import { BadRequestException } from '@nestjs/common';
import { createRoomSchema } from './dto/create-room.schema.js';

export const parseRoomPayload = (raw: unknown) => {
  const parsed = createRoomSchema.safeParse(raw);

  if (!parsed.success) {
    throw new BadRequestException(
      parsed.error.issues.map(
        (issue) => `${issue.path.join('.')}: ${issue.message}`,
      ),
    );
  }

  return parsed.data;
};
```

`safeParse()` 不抛异常，而是返回带 `success` 的结果。
成功时读取 `data`，失败时读取 `error.issues`。
每个 issue 包含路径和原因，消息可以保留给调用方。

`parse()` 也能校验，但失败时抛出 `ZodError`。
`ZodError` 不是 Nest 的 `HttpException`，没有接管时会变成 500。
如果你确实用 `parse()`，要在边界上捕获并转换成 `BadRequestException`。

## 常见失败与恢复

接口收到空对象却仍然进入了 Service，先检查三件事。
入口有没有注册 `StandardSchemaValidationPipe`。
参数装饰器是不是写成了 `@Body({ schema: createRoomSchema })`。
Schema 是否导入了正确的文件。

只写 `input: CreateRoomInput` 不会触发任何运行时校验。
类型声明和 Schema 是两件事，前者的作用只在编译期。

请求里缺少字段时，错误消息会带字段路径。
如果客户端传来的是 `"capacity": "abc"`，检查 Schema 是否用了 `z.coerce.number()`。
空字符串经过 `z.coerce.number()` 会变成 `0`。
业务上不允许 0 时，在范围里写 `.min(1)`，或者先用预处理明确拒绝空字符串。

客户端多传字段时，先确认你要的是剥离还是拒绝。
默认 `z.object()` 会静默剥离，`.strict()` 会返回错误。
不要一会儿用剥离、一会儿用拒绝，让同一组接口行为不一致。

接口报 500 且日志里出现 `ZodError`，通常是在非管道路径调用了 `parse()` 却没有捕获。
恢复方式是在调用 `parse()` 的地方改成 `safeParse()`，把 `issues` 转成可读的 400 响应。
如果是 `StandardSchemaValidationPipe` 抛出的错误，它本身已经是 `BadRequestException`。

下一章会把这个校验边界前移到请求头。
请求头不在请求体里，`@Headers()` 也不能直接挂 Schema，需要先把取值和校验封装起来。
