# 02.13 DTO、Entity、PO 与 VO 的区别

先看两个前端能立刻遇到的问题：

- `GET /users/me` 返回了 `password_hash`
- `POST /bookings` 允许客户端传 `status: "APPROVED"`

接口都能跑，但一个泄露了内部字段，另一个让客户端改了不该改的字段。根子是同一份数据同时承担了三件事：

- 客户端能传什么
- 数据库里存什么
- 前端该看见什么

DTO、Entity/PO、VO 就是给这三件事起的名字。名字描述的是数据在不同位置的职责，不是三个必须创建的 class。

这一节只讨论数据形状，不带你初始化项目。代码块省略了模块声明和数据库实现，标记为示例，不要把它们当成可直接运行的完整工程。你只需要会读 TypeScript 类型和 JSON，不需要先知道 DTO、Entity、VO。

## 先把三个名字放到一条请求上

创建预订的请求会经过三个位置，每个位置关心的字段不同：

| 名字 | 一句话 | 出现在哪 | 典型字段 | 不该出现 |
| --- | --- | --- | --- | --- |
| DTO | 客户端能传什么 | 控制器参数、请求校验 | `roomId`、`remark`、开始和结束时间 | `id`、`status`、`internalNote` |
| Entity/PO | 数据库里实际存什么 | Repository、ORM 查询结果 | `id`、`userId`、`status`、`internalNote` | `roomName`、`attendeeCount` 这类跨表结果 |
| VO | 这次接口让前端看见什么 | 控制器返回值、序列化 | `id`、`roomName`、状态、参会人数 | `userId`、`internalNote`、`password_hash` |

再各补一句定义：

- DTO（Data Transfer Object，数据传输对象）是输入合同。它规定客户端可以传哪些字段、每个字段长什么样。
- Entity 是领域对象，可能带业务方法；PO（Persistent Object，持久化对象）更窄，只表示数据库里的一行。小项目通常不用把两者拆开，把 ORM 返回的行叫“数据库行”就够了。
- VO（View Object，视图对象）是输出合同。它规定当前接口允许返回哪些字段，字段名可以和数据库列名不同。
- Mapper 是把一种形状转成另一种形状的函数。它只搬字段，不做业务判断。

在 Prisma 8 里，`db.orm.public.Booking` 查出来的结果最接近 PO。它包含表里的列，也可能包含关联查询带回的对象。这个结果可以直接在服务层使用，但不该直接作为接口响应。

![图 02.13-1 同一份预订数据在请求、业务、存储和响应中的形状变化](../../assets/0213-1-data-shapes.svg)

> **图 02.13-1** 请求先经 DTO 或 schema 校验，服务层使用业务参数，数据库返回行记录，最后再由 VO 裁剪成响应。

这三个名字不是为了“显得分层”。它们各自挡住一类错误：DTO 挡住客户端多传字段，Entity/PO 让数据库字段有明确归属，VO 挡住内部字段泄露。

## 先让接口坏一次

先看一个坏版本。它直接接收整个 body，再把数据库行原样返回：


```ts
@Post()
create(@Body() body: any) {
  return this.bookings.insert(body);
}
```

客户端发送：


```json
{
  "roomId": "room_101",
  "remark": "周会",
  "startTime": "2026-12-08T10:00:00+08:00",
  "endTime": "2026-12-08T11:00:00+08:00",
  "isAdmin": true
}
```

接口返回：


```json
{
  "id": "bk_1001",
  "userId": "u_7",
  "roomId": "room_101",
  "remark": "周会",
  "status": "APPROVED",
  "internalNote": "客户投诉过，安排靠窗",
  "isAdmin": true
}
```

这段响应里有两个问题。

第一，`isAdmin` 是客户端自己加的，接口却把它收下，还原样返回。请求的输入没有边界。

第二，`internalNote` 和 `userId` 是数据库里的内部字段，接口却直接给了前端。响应的输出也没有边界。

多写几个字段校验，解决不了根子。根子是同一个对象同时承担了输入、存储和输出。只要这三件事继续混在一起，每加一个字段，就多一次泄露或误收的机会。

## 第一层：DTO 规定客户端能传什么

DTO 是输入合同。它只回答一件事：客户端可以传哪些字段，每个字段长什么样，传错时返回什么。

这里的 DTO 负责接收创建预订所需的数据，不负责数据库里的 `id`、`status` 和 `internalNote`。这些字段由服务端生成，客户端不能自己传。

用 Zod 4 写一份 schema：


```ts
import { z } from 'zod';

export const createBookingSchema = z.object({
  roomId: z.uuid(),
  remark: z.string().trim().min(2).max(100),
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

这段代码做了两件事。`createBookingSchema` 是运行时规则，请求进来后真的会执行；`CreateBookingInput` 是从规则推导出来的 TypeScript 类型，编译后不存在。

控制器只接收解析后的值：


```ts
@Post()
create(
  @Body({ schema: createBookingSchema }) input: CreateBookingInput,
) {
  return this.bookings.create(input);
}
```

这里假设应用已经全局注册了 Nest 12 的 `StandardSchemaValidationPipe`。`@Body({ schema })` 会把原始 JSON 交给 schema；解析成功后，控制器拿到的是 `input`，未声明的 `isAdmin` 会被剥掉。

注意，这里没有 `class CreateBookingDto`。DTO 是这份输入数据的角色，不是语法要求。你在旧项目里会看到用 `class` 加装饰器写 DTO，那是另一条校验路线；这份记录的主线用 schema，所以 DTO 的类型由 `z.infer` 推导。

如果 `remark` 只传一个字符，请求会停在 handler 之前：

【预期输出】HTTP 400，`message` 中包含字段名 `remark`，并说明长度不足。具体文案由 Zod 和 `StandardSchemaValidationPipe` 的版本决定，不要把它当成固定格式。

现在输入有了边界。但数据库里仍然有 `internalNote`，下一步要把“存什么”单独拿出来。

## 第二层：Entity/PO 表示数据库里有什么

Entity/PO 是持久化层的形状。它对应数据库表，回答的是“这一行实际存了什么”，不是“前端应该看到什么”。

同一条预订，在数据库里可能是这样：


```json
{
  "id": "bk_1001",
  "user_id": "u_7",
  "room_id": "room_101",
  "remark": "周会",
  "status": "APPROVED",
  "internal_note": "客户投诉过，安排靠窗",
  "start_time": "2026-12-08T02:00:00.000Z",
  "end_time": "2026-12-08T03:00:00.000Z",
  "created_at": "2026-12-06T09:00:00.000Z"
}
```

这张行里出现了 `user_id`、`status`、`internal_note` 和 `created_at`。它们对数据库有用：有的用来关联用户，有的用来记录状态，有的只给内部人员看。

这些字段不是“坏字段”。问题在于，数据库行只适合待在持久化层。把它直接返回，等于把表结构当成了接口契约。

Entity、PO、Model、Row 这几个名字在不同团队里不统一。严格说，Entity 可能带领域行为，PO 更偏数据库行，Prisma 8 查出来的 model/row 又是另一种叫法。你现在只需要抓住一点：这一层对应表结构，里面会有不能直接给前端的字段。

## 第三层：VO 决定前端该看见什么

VO 是给某一端消费的视图数据。它回答的是“这个页面需要什么”，不是“数据库里有什么”。

同一个预订，列表页可能只需要这些字段：


```json
{
  "id": "bk_1001",
  "roomName": "A301",
  "remark": "周会",
  "startTime": "2026-12-08T10:00:00+08:00",
  "endTime": "2026-12-08T11:00:00+08:00",
  "status": "APPROVED",
  "attendeeCount": 3
}
```

这份 VO 里没有 `userId`，没有 `internalNote`，也没有 `isAdmin`。`roomName` 和 `attendeeCount` 还可能来自其他表，不是 `bookings` 行里现成的字段。

从数据库行到 VO 的转换放在 mapper 里：


```ts
type BookingRow = {
  id: string;
  user_id: string;
  room_id: string;
  remark: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  internal_note: string | null;
  start_time: Date;
  end_time: Date;
};

type BookingVo = {
  id: string;
  roomName: string;
  remark: string;
  startTime: string;
  endTime: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  attendeeCount: number;
};

export function toBookingVo(
  row: BookingRow,
  roomName: string,
  attendeeCount: number,
): BookingVo {
  return {
    id: row.id,
    roomName,
    remark: row.remark,
    startTime: row.start_time.toISOString(),
    endTime: row.end_time.toISOString(),
    status: row.status,
    attendeeCount,
  };
}
```

上面这个函数只搬字段，不改业务状态。`roomName` 和 `attendeeCount` 由 service 查好再传进来。mapper 不负责判断“这个预订能不能取消”，也不负责算价格；那些是业务规则。

这里的 VO 指 View Object，给人看的数据视图。DDD 里的 Value Object 是另一个概念，不要混。

### 把三层连起来看

现在再走一遍同一条预订：

```text
请求 JSON
  -> createBookingSchema 校验并剥掉未声明字段
  -> CreateBookingInput
  -> BookingService
  -> BookingRow
  -> toBookingVo()
  -> BookingVo
  -> 响应 JSON
```

最终返回给前端的就是上面那份 `BookingVo`。响应里没有 `isAdmin`，没有 `internalNote`，也没有 `userId`。

三层各自回答一个问题：

| 你手里的数据 | 回答的问题 | 典型字段 | 不该出现 |
| --- | --- | --- | --- |
| DTO / 输入 schema | 客户端能传什么 | `roomId`、`remark`、时间、参会人 | `id`、`status`、`internalNote` |
| Entity / PO / 数据库行 | 数据库里存什么 | `id`、`userId`、`status`、`internalNote` | `roomName`、`attendeeCount` 这类跨表结果 |
| VO | 前端该看见什么 | `id`、`roomName`、时间、状态、参会人数 | `userId`、`internalNote`、`isAdmin` |

这三层的作用，是把三个判断分开。以后看到任何业务对象，先问这三个问题，不要先想“要不要建一个 class”。

## 举一反三与取舍

### 换一个业务对象，还是先问这三个问题

把会议室预订换成用户资料、订单和评论，判断方法不变。

| 业务对象 | 输入 DTO | 数据库行 | 输出 VO | 关键边界 |
| --- | --- | --- | --- | --- |
| 用户资料 | 邮箱、密码、昵称 | `id`、`email`、`password_hash`、`role`、`created_at` | `id`、`nickname`、`email`、`createdAt` | `password_hash` 永不进 VO |
| 订单 | 商品项、收货地址 | `id`、`user_id`、`total_amount`、`cost_amount`、`status` | `id`、`totalAmount`、`status`、`itemCount` | `cost_amount` 只给后台 |
| 评论 | 正文、评分 | `id`、`user_id`、`content`、`moderation_status` | `id`、`content`、`authorName`、`createdAt` | 审核状态是否展示给用户，要按产品定 |

拿用户资料再走一遍。现在要实现 `PATCH /users/me`，先别写代码，先回答：

1. 客户端允许改哪些字段？
2. 数据库里哪些字段不能被这次修改覆盖？
3. 响应里哪些字段可以出现，哪些必须隐藏？

一个合理的答案是：DTO 只放 `nickname` 和 `avatarUrl`；数据库行里仍然有 `email`、`password_hash` 和 `role`；VO 只返回 `id`、`nickname`、`avatarUrl` 和 `createdAt`。如果 DTO 里出现 `role`，客户端就可能把自己改成管理员。

这就是“举一反三”：业务对象换了，判断顺序没变。

### 什么时候不用拆这么细

小项目、单个接口、响应里没有敏感字段时，可以先把查询结果直接返回。每多一层就多一个维护点，VO 和 mapper 不是越多越好。

出现下面几种情况时，再把 VO 和 mapper 拆出来：

- 响应里要隐藏密码哈希、内部备注、成本价这类字段
- 同一个数据库行要服务多个页面，每个页面的字段不同
- 响应里的字段名和数据库列名不一致
- 需要把多张表的结果拼成一个页面对象
- 前端已经把响应字段当成稳定契约

如果响应里还是出现了 `internalNote`，按这个顺序查：

1. Controller 是不是直接返回了数据库行？
2. 查询是不是把 `internal_note` 也 `select` 出来了？
3. mapper 是不是把它带进了 VO？

不要先在前端过滤字段。前端过滤只能遮住显示，遮不住接口已经泄露的事实。

如果 mapper 里开始出现“根据状态改金额”“判断能不能取消”这类逻辑，说明它已经越界。把业务判断放回 service，mapper 只负责转换形状。

## 你现在能做什么

- 用 DTO 或输入 schema 规定客户端能传什么
- 用 Entity/PO 或数据库行表示持久化层实际有什么
- 用 VO 决定前端该看见什么
- 用 mapper 把数据库行转换成页面需要的形状
- 拿到用户资料、订单或评论时，先判断三个边界，再决定要不要拆 VO

下一步，把这份 `createBookingSchema` 接到 Nest 的请求链路里，观察它在 Guard、Pipe 和 handler 之间的位置。那时你会再次遇到同一条原则：TypeScript 类型只在编译时存在，真正拦住请求的是运行时规则。

<!-- chapter-nav:start -->
---

← [02.12 启动阶段与请求阶段的区别](12-启动阶段与请求阶段.md) · [返回教程目录](../../README.md) · [03.01 Nest 和 HTTP 适配器：只用 NodeAdapter](../03-请求链路/01-Nest和HTTP适配器-只用NodeAdapter.md) →
<!-- chapter-nav:end -->
