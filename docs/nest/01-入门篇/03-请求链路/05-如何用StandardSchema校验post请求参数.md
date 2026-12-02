# 03.05 如何用StandardSchema校验post请求参数

## 多出来的那个 isAdmin

给 `POST /api/demo/reservations` 多传一个 `isAdmin: true`，接口照样返回 201，响应里还把它原样回显了。三天后，有人把 title 改成 5000 字，把 attendees 传成字符串，列表页直接 500。

两件事看着像前端乱传，根子上是同一个问题：JSON body 进来时只是一个普通对象，TypeScript 的 interface 编译完就没了，运行时没有任何人检查它。

`@Body() dto: ReservationInput` 只是给编辑器看的声明。客户端在 JSON 里多塞一个字段，或者把字符串写成 5000 字，这行声明一个都拦不住。

先给结论：body 需要一份运行时契约。用 schema 写规则，用 StandardSchemaValidationPipe 在进入 handler 之前执行，非法请求停在 400，不流进数据库。

三个词先分清。**校验**是拆开请求体、对照规则逐项检查：字段在不在、类型对不对、长度超没超。**schema** 是这份规则本身，一个能在运行时执行的对象。**管道**是执行校验的位置，一次处理一个参数，站在守卫之后、handler 之前。

守卫回答“你能不能进这个接口”，校验回答“你带来的东西对不对”。中间件更早，处理的是原始请求（03.02）；拦截器包的是 handler 和返回值（03.03）；过滤器在最后收错误（03.06）。这五类组件的位置，第 2 章（02.03）那张表画过一遍。

官方文档：
- [Validation](https://docs.nestjs.com/application/validation)：StandardSchemaValidationPipe 与 ValidationPipe 都在这里。
- [Standard Schema](https://standardschema.dev)：这份协议本身，Zod、Valibot、ArkType 都实现了它。
- [Zod](https://zod.dev)：本节使用的 schema 库。

## 400 是谁返回的

StandardSchemaValidationPipe 是 Nest 12 内置的管道，挂在路由匹配之后、handler 之前。它只做一件事：拿到参数上声明的 schema，调用协议的 validate 方法。

通过时，它把解析后的值交出去。schema 里写过 trim、toLowerCase、coerce，handler 拿到的就是处理过的值。不通过时，它把 issue 列表拼成 BadRequestException，每个 issue 的路径前缀在消息里，响应就是 400。

顺序不能反：先取 schema，再用 schema 解析原始值，最后有 issue 就抛 400，没问题才交给 handler。

![图 03.05-1 一个 JSON body 在进入 handler 之前经历的校验与转换](../../assets/0305-1-validation-pipeline.svg)

> **图 03.05-1** 解析失败停在 400，解析成功才进入 handler，未声明的键在解析时被剥掉。

为什么不能直接写 interface？看这段：

```ts
interface ReservationInput {
  roomId: string;
  title: string;
  attendees: { name: string; email: string }[];
}
```

编译成 JavaScript 之后，它只剩一个空壳。运行时拿到的 `{ roomId: 'abc', title: '', isAdmin: true }` 完全符合这个声明，因为声明根本不存在了。

schema 不一样。它是运行时对象，带一组可以真正执行的解析函数。类型可以从 schema 反推，规则和类型同源，不会出现改了一边忘了另一边。

## 把 body 写成一份 schema

先装依赖：

```bash
pnpm add zod
```

新建 `src/modules/demo/dto/reservation.schema.ts`：

```ts
import { z } from 'zod';

export const reservationSchema = z.object({
  roomId: z.uuid(),
  title: z.string().trim().min(2).max(100),
  startTime: z.iso.datetime({ offset: true }),
  endTime: z.iso.datetime({ offset: true }),
  attendees: z
    .array(z.object({ name: z.string().min(2), email: z.email() }))
    .min(1)
    .max(20),
  equipment: z.array(z.enum(['PROJECTOR', 'WHITEBOARD', 'VIDEO'])).optional(),
  remark: z.string().trim().max(500).optional(),
});

export type ReservationInput = z.infer<typeof reservationSchema>;
```

注意 Zod 4 的写法：z.email()、z.uuid()、z.iso.datetime() 都是顶层函数，不再用 `z.string().email()` 那种链式写法。`z.iso.datetime({ offset: true })` 接受带时区偏移的 ISO 时间，也会检查 `2026-02-30` 这种不存在的日期。

z.infer 从 schema 反推类型。规则改了，类型跟着改，不用维护第二份声明。

schema 是纯数据、纯函数，没有装饰器，也不需要 `emitDecoratorMetadata`。这带来两个实际好处。前端可以直接 import 同一份规则做表单校验；Swagger 能从 schema 的 `~standard.jsonSchema` 生成请求体文档，不用手写一堆 ApiProperty。

需要跨字段比较时，schema 里可以用 refine，但它只适合纯函数判断，比如两个时间的大小。要查库、要读配置的判断别放进来，schema 是同步的，异步校验会让管道变成瓶颈。

## 控制器怎么接，多出来的键怎么办

控制器只多三处：`@Body()` 带 schema、参数类型用 z.infer 的结果、确认全局管道已注册。

```ts
@Public()
@Controller('demo')
export class DemoController {
  @Post('reservations')
  create(
    @Body({ schema: reservationSchema }) dto: ReservationInput,
  ): ReservationInput & { id: string } {
    return { id: randomUUID(), ...dto };
  }
}
```

全局注册只需要一行：

```ts
import { StandardSchemaValidationPipe } from '@nestjs/common';

app.useGlobalPipes(new StandardSchemaValidationPipe());
```

构造函数还有几个开关，需要时再动：transform 默认 true，设为 false 时把原始输入交给 handler；validateCustomDecorators 默认 false，自定义参数装饰器要校验时打开；errorHttpStatusCode 默认 400；exceptionFactory 用来自己造异常；maxErrorMessagesLength 默认一百万字符，超长时截断，防止 issue 撑爆响应。

多出来的键默认会被剥掉。z.object 的效果类似原来 ValidationPipe 的 whitelist，`isAdmin` 进不了 handler，也就进不了数据库。

两种例外。z.strictObject 多一个键就报错，消息是 `Unrecognized key: "isAdmin"`，适合“客户端传错字段名必须立刻发现”的接口。z.looseObject 保留未声明的键，只做部分校验，适合透传第三方 payload，慎用。嵌套对象同理，每一层都按同样的规则处理。

query 和 param 也能用同一套。URL 里的值永远是字符串，用 z.coerce 完成转换，再校验：

```ts
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(10).default(10),
});

@Get(':id')
findOne(@Param('id', { schema: z.uuid() }) id: string) {
  return this.roomsService.findOne(id);
}
```

default 的作用是字段缺省时补值，handler 拿到的就是数字，service 里不用再写 `query.page ?? 1`。

`z.coerce.number()` 有一个坑：空字符串会转成 0，`abc` 会转成 NaN。前者被 min 拦下，后者被 int 拦下，所以校验链后面一定要有边界，别只写 coerce 就收工。

## 跑一遍，看 400 长什么样

发一次坏数据：

```bash
curl -s -X POST http://localhost:3000/api/demo/reservations \
  -H 'content-type: application/json' \
  -d '{"roomId":"3f1c2a9e-7b4d-4c8e-9f10-2a6b7c8d9e0f","title":"x","startTime":"2026-02-30T09:00:00+08:00","endTime":"2026-11-20T10:00:00+08:00","attendees":[{"name":"张三","email":"not-an-email"}]}'
# 【预期输出】400，message 是三条：title 太短、startTime 不是合法日期、email 格式错误
```

三条 issue 的路径分别是 title、startTime、attendees.0.email。路径由 schema 生成，前端能直接定位到字段。

再发一次带 isAdmin 的合法请求：返回 201，响应的 data 里不会有 isAdmin。多传的键被 schema 剥掉了，这是默认行为。

检查点：坏数据必须返回 400，且三条消息分别指向 title、startTime、email；合法请求返回 201，且响应里搜不到 isAdmin。如果坏数据返回 500，先确认全局管道有没有注册；如果 isAdmin 被保留，检查是不是用了 z.looseObject。

schema 擅长“这一个值长得对不对”，不擅长“这两个值能不能同时成立”和“这个值在库里存不存在”。结束时间必须晚于开始时间、会议室这个时段有没有被占、用户余额够不够，这些要么跨字段、要么要查库，塞进 schema 会越来越难读。

边界可以这样分：字段类型、长度、格式、枚举、嵌套结构、字符串归一化交给 schema；跨字段比较、状态机、唯一性、权限条件交给 service 或 handler。

```ts
if (Date.parse(dto.endTime) <= Date.parse(dto.startTime)) {
  throw new BadRequestException('endTime 必须晚于 startTime');
}
```

好处是错误消息可以说人话，也能带业务背景；代价是它不在 schema 的 issue 数组里，message 是字符串而不是数组。全局过滤器要同时接住这两种形状，下一节处理。

## 不止 body：header 与自定义装饰器

schema 不绑定 body。Body、Query、Param 都接受同一个 schema 选项：

```ts
@Get('search')
search(
  @Query({ schema: queryRoomsSchema }) query: QueryRoomsInput,
  @Param('id', { schema: z.uuid() }) id: string,
) {
  return this.roomsService.search(id, query);
}
```

@Headers 在 @nestjs/common 12.6.3 里的签名只有 property?: string，不能直接挂 schema。要校验请求头，只能自己写管道，或者读出来在守卫里检查。读的时候注意键名已经是小写，用 X-Tenant-Id 去取永远拿不到，要用 x-tenant-id。这类协议层已经处理过一次的细节，schema 校验不出来，只能靠对运行时的了解。

自定义参数装饰器同理：把 schema 放进装饰器选项，再在注册管道时打开 validateCustomDecorators，内置管道就会去读它。具体写法在第 2 章（02.06）展开过。

## class-validator 还能用，注册层级要选对

Nest 12 之前的默认写法是 DTO 类加装饰器，配合 class-validator、class-transformer 和 ValidationPipe。这套东西没有被移除：`@nestjs/common` 的 peerDependencies 里还写着这两个包，都标了 optional，ValidationPipe 里也还在运行时加载它们。要用，装上班就能跑。

本书和示例工程统一用 schema，原因有三个。类型和规则同源，不会出现 DTO 改了类型忘了改校验；转换层更干净，不用再维护一个多年没发版的 class-transformer；前后端复用，schema 是纯数据，前端表单可以直接 import。

老项目继续用 ValidationPipe 没问题，它是官方支持路径。新项目从 schema 起手，省掉一层转换依赖。

管道可以挂在三个层级上，生效范围不同：

| 挂载方式 | 写法 | 生效范围 |
| --- | --- | --- |
| 全局 | useGlobalPipes | 所有路由的所有参数 |
| 控制器或方法 | UsePipes | 该类或该方法的所有参数 |
| 参数级 | `@Body({ schema, pipes })` | 只这一个参数 |

解析顺序是参数级、方法级、控制器级、全局级。同一个参数可能被多个管道处理，前一个的输出就是后一个的输入。不要在两处重复注册同一个校验管道，schema 会被解析两遍，错误也容易出现两份。

## 错误消息、schema 复用与生产坑

默认的 400 响应是 `message: ["title: Too small...", ...]`，前端要自己按冒号切字符串，很脆。更稳的做法是用 exceptionFactory 把 issue 列表转成字段错误：

```ts
const validationPipe = new StandardSchemaValidationPipe({
  exceptionFactory: (issues) =>
    new BadRequestException({
      message: '参数校验失败',
      errors: issues.map((issue) => ({
        field: issue.path
          ?.map((seg) => String(typeof seg === 'object' ? seg.key : seg))
          .join('.') ?? '',
        message: issue.message,
      })),
    }),
});
```

issue.path 的每一段可能是字符串，也可能是 `{ key }` 对象，数组下标和联合类型分支都会出现对象段，拼之前要归一化。返回体形状变了以后，前端的错误处理要同步改。

一个资源通常有创建、更新、查询、详情响应四种形状，规则大量重叠。zod 的对象 schema 自带组合方法：

```ts
const roomBase = z.object({
  name: z.string().trim().min(2).max(100),
  capacity: z.coerce.number().int().min(1).max(500),
});

export const createRoomSchema = roomBase;
export const updateRoomSchema = roomBase.partial();
export const queryRoomSchema = roomBase.pick({ capacity: true }).partial();
```

pick 和 omit 挑字段，extend 加字段，partial 全变可选，required 反向操作。这正是原来 PartialType、OmitType、PickType 想解决的问题，现在不用再引入 `@nestjs/mapped-types`，类型由 z.infer 自动出来。

有一个边界要注意：updateRoomSchema 允许全空对象，业务上“至少要改一个字段”属于 service 的判断。schema 管形状，service 管语义。

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 怎么传都不报错 | 只写了 interface，或忘了挂 schema | 加 schema，全局注册管道 |
| 多余字段被静默删掉 | z.object 默认剥键 | 想报错用 strictObject，想保留用 looseObject |
| handler 里还是字符串 | 没写 default 也没写 coerce | query 参数统一 coerce |
| page=abc 的消息很奇怪 | coerce 把非法值转成 NaN | 后面接 int 和 min |
| 2026-02-30 通过了 | 用了宽松的 string | 用 z.iso.datetime |
| 可选字段传了空串 | optional 只放过 undefined | 用 transform 或 nullable |
| 全局过滤器拿不到 message 数组 | 切了 errorFormat 或自定义工厂 | 过滤器同时支持三种形状 |
| 大 body 直接 413 | Express json 默认 100kb | 调大 limit，别靠 schema 兜底 |

三件事记住就够了：schema 决定形状，管道决定什么时候执行、错了怎么返回，service 决定业务上允不允许。现在参数错了会返回 400，但 401、403、404、500 还是 Nest 的默认形状，错误体里也没有 requestId。下一节把这些出口收成一个异常过滤器，让所有失败长一个样。


<!-- chapter-nav:start -->
---

← [03.04 内置Pipe和自定义Pipe](04-内置Pipe和自定义Pipe.md) · [本章目录](README.md) · [03.06 如何自定义ExceptionFilter](06-如何自定义ExceptionFilter.md) →
<!-- chapter-nav:end -->
