# Serialization 与输出 Schema

`meeting-api` 的 `UsersService.findByEmailWithPassword()` 会把 `passwordHash` 一起查出来。
这个方法只供登录校验使用，可它的返回类型是 `UserRow & { passwordHash: string }`。
TypeScript 的接口采用结构化类型，变量赋值时多出来的字段不会报错。

因此把它交给任何期待 `UserRow` 的地方都能通过编译。
哪天有人在控制器里直接 `return` 这条记录，客户端就会在 JSON 里看到 `passwordHash`。

输入 Schema 管什么能进来。
输出 Schema 管什么能出去。
入口和出口是两条边界，检查了入口不代表出口就安全。

## 为什么“少 return 一个字段”靠不住

很多接口一开始只返回几个字段，写久了就顺手把 Service 查到的对象整个返回。
这在内存数据和查询字段都固定时看起来没问题。

等数据库表加了字段，或者有人为了复用查询改成 `select` 整行，响应就会跟着变。
客户端拿到的字段变多，通常不会立刻报错，泄漏往往到很久以后才被发现。

假如有人在用户控制器里写了下面这个方法，它仍然能通过 TypeScript 编译。

```ts
@Get('profile')
async profile(@CurrentUser() user: AuthUser) {
  const row = await this.usersService.findByEmailWithPassword(user.email);
  if (!row) {
    throw new NotFoundException('用户不存在');
  }
  return row;
}
```

`findByEmailWithPassword()` 返回的对象同时满足 `UserRow`，所以 `return row` 不报类型错误。
Express 风格的响应发送会做 JSON 序列化，对象上所有可枚举的自有属性都会写进去。

`passwordHash` 是自有属性，自然也跟着出现在响应体里。
TypeScript 的类型检查在编译后就消失了，它拦不住运行时的字段泄漏。

Swagger 的 `@ApiOkResponse({ standardSchema: ... })` 也不会拦住它。
这个装饰器只在生成 OpenAPI 文档时被读取，处理请求时不会调用 Schema 去裁剪对象。

项目里 `RoomsController`、`UsersController` 上的响应 Schema 目前都只承担文档职责。
现在真正防泄漏的是查询层的 `select(...USER_PUBLIC_FIELDS)`。

这层保护依赖每个人都记得写 `select`，它是团队约定，不是运行时强制。

给出口加一道运行时检查，就能把“记得别返回”变成“返回了也会被裁掉”。
NestJS 12 内置的 `StandardSchemaSerializerInterceptor` 正是做这件事的。
在用它之前，先把几个容易混的对象名字分清楚。

## Entity、DTO、VO 和输出 Schema 是什么关系

后端文档里常出现三个词：Entity、DTO、VO。
Nest 并没有强制规定这三种类，它们只是对数据在不同阶段角色的命名。

Entity 对应数据库里的一行或一张表，比如 `RoomRow` 描述的是 `Room` 表当前查出来的字段。
DTO 是进入接口的输入，比如 `CreateRoomInput` 由 `createRoomSchema` 推导出来，规定客户端能提交什么。

VO 是返回给客户端的视图对象，`RoomResponse` 对应的就是这一层。

![请求 DTO、Entity 与响应对象在请求处理流程中的位置](../../assets/nest-ref/e756ae66d32d.webp)

*图 1：请求参数作为 DTO 进入控制器，Service 读写 Entity，响应对象再交回客户端。*

参考教程的项目用 TypeORM 实体类和 class-validator，所以实体本身就是带装饰器的类。
它直接在实体上加 `@Exclude()`，再注册 `ClassSerializerInterceptor`，就不必为每个接口手写 VO 类。

`ClassSerializerInterceptor` 在返回流上用 `map` 调用 `serialize()`，数组逐项转换，遇到 `StreamableFile` 直接放行。
参考截图展示的就是这个拦截器的核心路径。

![ClassSerializerInterceptor 在返回流上逐项转换对象](../../assets/nest-ref/228b97abe384.webp)

*图 2：ClassSerializerInterceptor 在返回流上逐项转换对象，StreamableFile 原样放行。*

`meeting-api` 用的是 Prisma 和 Zod，Service 返回的是普通对象，不是类实例。
在普通对象上写 `@Exclude()` 没有意义，class-transformer 读不到类元数据。

这里用 Zod 的响应 Schema 承担 VO 的职责：它既是 TypeScript 类型的来源，也是运行时裁剪字段的规则。
以用户响应为例，Schema 只列出允许公开的字段。

```ts
import { z } from 'zod';
import { Role } from '../../../common/enums.js';

export const userResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.email(),
  role: z.enum(Role),
  avatarUrl: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type UserResponse = z.infer<typeof userResponseSchema>;
```

这份 Schema 里没有 `passwordHash`，所以它不会出现在通过 Schema 的输出里。
`z.uuid()`、`z.email()` 校验格式，`z.enum(Role)` 限定角色取值。
`z.string().nullable()` 表示字段可以为 `null`，不是可省略；`optional()` 才表示可省略。

`z.infer` 把 Schema 推导成类型，Service 层使用这个类型时，编译期也能看到字段清单。
但类型只存在于编译期，运行时能拦住 `passwordHash` 的是 Schema 本身。

## Zod 输出 Schema 默认会剥掉未声明字段

Zod 4 的 `z.object()` 解析成功时会返回一个新对象。
新对象只保留 Schema 里声明过的键，未声明的键默认被剥掉，不报错。
拿它解析刚才的用户记录，返回对象里也不会有 `passwordHash`。

```ts
const result = userResponseSchema.safeParse({
  ...row,
  passwordHash: 'hash-from-db',
});

if (result.success) {
  // result.data 中没有 passwordHash
  return result.data;
}
```

`safeParse()` 不抛异常，用 `success` 区分成功和失败，适合显式处理结果。
直接调用 `parse()` 则会在失败时抛 `ZodError`，在非管道路径忘了捕获就会变成 500。

输出场景更推荐让拦截器统一校验，业务代码只负责这类能看清结果的地方。

既然默认剥字段，也可以考虑用 `z.strictObject()` 直接拒绝多出来的键。
`z.strictObject()` 遇到未声明字段会失败，适合在测试或开发环境暴露“Service 多查了字段”的问题。

生产环境的响应 Schema 我更倾向用默认剥离：多查了一个内部字段，客户端也收不到，不应该因此让整个接口 500。

这是取舍，不是规则；如果这块数据极其敏感，宁可 500 也不放过，就用严格模式。

## 让输出 Schema 参与运行时

只有 Schema 文件还不够，得把它挂到路由上，并注册负责执行它的拦截器。
NestJS 12 的 `StandardSchemaSerializerInterceptor` 从 `@SerializeOptions` 元数据里读取 `schema`。

它支持 Standard Schema 规范，Zod 4 的 Schema 直接满足这个规范。
先在入口注册拦截器。

```ts
import { StandardSchemaSerializerInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

const reflector = app.get(Reflector);

app.useGlobalInterceptors(
  new StandardSchemaSerializerInterceptor(reflector),
);
```

`Reflector` 用来读取控制器或方法上的 `@SerializeOptions()` 元数据。
构造函数第二个参数可以传默认配置：如果传了 `{ schema }`，没有声明 `@SerializeOptions` 的路由也会套用这个 Schema。

项目里按路由声明 Schema，所以不传默认值。
没有挂 Schema 的路由会被这个拦截器直接放行，迁移旧项目时可以一个接口一个接口地加。

```ts
import { Controller, Get, Param, SerializeOptions } from '@nestjs/common';
import { z } from 'zod';
import { pageMetaSchema } from '../../common/dto/pagination.schema.js';
import { roomResponseSchema } from './dto/room-response.schema.js';

const roomListPayloadSchema = z.object({
  items: z.array(roomResponseSchema),
  meta: pageMetaSchema,
});

@Controller('rooms')
export class RoomsController {
  @Get()
  @SerializeOptions({ schema: roomListPayloadSchema })
  findAll() {
    return this.roomsService.findAll();
  }

  @Get(':id')
  @SerializeOptions({ schema: roomResponseSchema })
  findOne(@Param('id') id: string) {
    return this.roomsService.findById(id);
  }
}
```

详情路由声明 `roomResponseSchema`，序列化拦截器在处理器返回后拿这条记录去做校验和裁剪。
拦截器遇到数组时会逐项处理，第一个失败就停止。

列表路由返回的是分页载荷 `{ items, meta }`，所以 Schema 要描述这个载荷，`items` 里每一项都用同一个 `roomResponseSchema`。
遇到 `StreamableFile`、流式响应或非对象值会跳过，不会硬套 Schema。

校验失败时它抛出 `Error("Serialization failed: ...")`，不是 `HttpException`，最终会按 500 处理。
`@SerializeOptions` 挂在类上对所有方法生效，挂在方法上只影响该路由；方法级会按字段覆盖类级配置。

![拦截器套在控制器外层的执行顺序](../../assets/0309-1-interceptor-onion.svg)

*图 3：拦截器包在处理器外面；返回时内层先处理响应，外层后处理。*

## 和统一 `{ data }` 外壳的顺序

项目里还有一个全局的 `ResponseInterceptor`，它负责把成功结果统一包成 `{ data }`。
两个拦截器同时存在时，返回顺序由注册顺序决定。
先注册的在外层，后注册的是内层；响应回来时内层先跑，外层后跑。

当前工程把 `ResponseInterceptor` 注册在 `AppModule` 的 `APP_INTERCEPTOR` 里，它先进入拦截器链。
`main.ts` 里的 `app.useGlobalInterceptors(...)` 在应用创建之后追加，所以序列化拦截器在内层，先看到业务载荷。

因此运行时 Schema 描述的是业务对象：详情是 `roomResponseSchema`，列表是 `{ items, meta }`。
给客户端看的 Swagger 文档描述的是最终响应：详情是 `wrappedSchema(roomResponseSchema)`，列表是 `paginatedSchema(roomResponseSchema)`。

两个位置的形状不一样，是因为它们站在外壳的两侧。
项目里 `RoomsController` 的 `@ApiOkResponse({ standardSchema: roomDoc })` 用的是最终形状，`roomDoc` 由 `wrappedSchema(...)` 生成。

```ts
// 文档：客户端最终收到的 { data, meta? } 形状
const roomDoc = wrappedSchema(roomResponseSchema);
const roomListDoc = paginatedSchema(roomResponseSchema);

// 运行时：序列化拦截器在包装前看到的业务载荷
const roomPayload = roomResponseSchema;
const roomListPayload = z.object({
  items: z.array(roomResponseSchema),
  meta: pageMetaSchema,
});
```

两层各管一件事：序列化负责“这个业务对象能带哪些字段”，响应拦截器负责“业务对象放在响应的哪个位置”。
代价是同一个接口要维护两个 Schema 形状，改动响应字段时两处都要跟。

另一种做法是把序列化拦截器放到最外层，Schema 直接写 `wrappedSchema(roomResponseSchema)`，文档和运行时共用一个。
那种写法下白名单作用在 `{ data }` 外壳上，业务对象的结构写在外壳的 `data` 字段里。

两种都能工作，关键是团队里只留一套约定，不要一半接口用里层、一半接口用外层。

## 输出校验失败意味着什么

输出 Schema 校验的是服务端自己返回的数据。
失败说明返回值和声明的契约不一致，这不是客户端传错了参数，不能返回 400。

`StandardSchemaSerializerInterceptor` 抛出的 `Error` 没有 HTTP 状态，会进入全局异常过滤器，变成 500 `INTERNAL_ERROR`。
响应体只写通用的 `Internal Server Error`，具体哪个字段错了写在服务端日志里。

日志里的 `Serialization failed: Invalid UUID` 就是定位入口。
看到 `Invalid UUID`，先检查对应记录的 `id` 是不是有效 UUID，再检查 Schema 是否用了 `z.uuid()`。

看到 `Unrecognized key`，说明某个响应对象带了 Schema 没声明的字段，而且当前用了严格模式。
看到字段缺失，检查 Service 的 `select` 是否漏了字段，或者 `Date` 没有转换成 Schema 要求的字符串。

修复方向只有两种：要么修 Service 或类型转换，要么更新 Schema 让它反映真实契约。
不要为了让校验通过，把输出 Schema 改成 `z.any()` 或给所有字段加 `optional()`。

那等于把刚建立的出口边界又拆掉了。
如果确实要兼容新字段，先在 Schema 里加字段，再改 Service；顺序反过来会让线上先出现 500。

## 文件流、SSE 与异常路径

文件下载返回的是 `StreamableFile`，序列化拦截器会跳过它。
`UploadsController.download()` 里的 `@Res({ passthrough: true })` 只用来设置响应头，返回值仍然交给 Nest 发送。
下载接口不需要也不应该挂 `roomResponseSchema` 这类 JSON 输出 Schema。

SSE 路由（`@Sse()`）返回的是一个持续产出事件的流。
输出 Schema 会被应用到每个流式分片，事件对象并不是会议室对象，挂上 Schema 只会让第一个事件失败。

这种路由不要声明业务输出 Schema；如果它同时被统一外壳拦截器包住，还需要下一章说的跳过标记。
异常也不会经过序列化：处理器抛错时 `map` 的回调根本不执行，错误直接流向异常过滤器。

## 常见失败与恢复

- 文档里没有 `passwordHash`，实际响应里还有：`@ApiOkResponse` 只是文档声明，检查是否注册了序列化拦截器，以及该路由有没有 `@SerializeOptions({ schema })`。
- 所有带 Schema 的接口都返回 500：先看日志里的 `Serialization failed:` 后面跟了什么，通常是 Schema 比 Service 的实际返回更窄，或者字段类型不一致。
- 列表接口 500，详情正常：常见原因是把 `paginatedSchema(roomResponseSchema)` 用在了运行时。它描述包装后的 `{ data, meta }`，内层拦截器收到的是 `{ items, meta }`；运行时改用 `items` 形状，或把拦截器移到外层。
- 一个数组里只有一条坏数据，整个接口 500：数组逐项校验，遇到第一条失败就抛出，修复那条数据再重试。
- 加了严格模式后，原本正常的接口开始 500：Service 返回了 Schema 未声明的字段，这通常是你想发现的问题，先在开发或测试环境修掉，再决定生产是否保留严格模式。
- `@SerializeOptions` 看起来没生效：确认注册的是 `StandardSchemaSerializerInterceptor`，不是只对类实例生效的 `ClassSerializerInterceptor`；普通对象经过后者不会按 Zod Schema 裁剪。

现在出口有了白名单，多查的字段会被裁掉。
下一章处理成功响应的外层：所有接口的 `{ data }` 到底在哪里加上，哪些响应不能被包。
