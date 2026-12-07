# 12.03 数据形状：DTO、PO 与 VO

上一节我们把表和技术栈定下来了。

这一节先不急着写模块，先把一个请求里的数据形状定清楚。

不然后面写着写着，注册接口就会把密码哈希返回给前端，创建预订接口又会收下客户端传来的 `status`。

先看注册。

注册页面上有几个输入框：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b03c3012fd17481da7107e7e8a990507~tplv-k3u1fbpfcp-watermark.image?)

用户填完，点注册，前端会发一个 JSON：

```json
{
  "name": "神说要有光",
  "email": "guang@example.com",
  "password": "guang1234"
}
```

后端收到这个 JSON，先校验，再写数据库，最后返回注册结果。

这三个阶段的数据不是同一种东西。

前端发来的叫 DTO。

数据库里存的叫 PO，也可以理解成数据库行。

返回给前端的叫 VO。

名字先记住，下面直接落到代码。

## 先让注册接口跑起来

我们已经在 `apps/nest_example` 里建好了项目。

注册接口在：

`apps/nest_example/src/modules/auth/auth.controller.ts`

```ts
import { Body, Controller, Post } from '@nestjs/common';
import { type RegisterInput, registerSchema } from './dto/register.schema.js';
import { AuthService } from './auth.service.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  register(@Body({ schema: registerSchema }) dto: RegisterInput) {
    return this.authService.register(dto);
  }
}
```

这段代码只把 `POST /api/auth/register` 接到 service，校验交给 schema。

先启动服务：

```bash
cd /Users/dailei/code/notes/apps/nest_example
pnpm start:dev
```

【预期输出】

```text
API 已启动：http://localhost:3000/api
Swagger 文档：http://localhost:3000/api/docs
健康检查：http://localhost:3000/api/health
```

输出里出现启动地址，说明监听成功。

用 curl 调一下：

```bash
curl -X POST http://localhost:3000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{
    "name": "神说要有光",
    "email": "guang@example.com",
    "password": "guang1234"
  }'
```

【预期输出】

```json
{
  "data": {
    "accessToken": "<access-token>",
    "refreshToken": "<refresh-token>",
    "tokenType": "Bearer",
    "expiresIn": "15m",
    "user": {
      "id": "2e9869ee-5e6b-4a4e-8d5a-6f1a1f4f2ae1",
      "name": "神说要有光",
      "email": "guang@example.com",
      "role": "USER",
      "avatarUrl": null
    }
  }
}
```

这段响应只带用户公开字段和两个 token，没有密码哈希。

请求里有三个字段。

响应里有用户信息和两个 token。

这两个 JSON 长得不一样，不是偶然。

请求只允许用户填三样东西。

响应只允许前端看到五样东西。

数据库里还多了一个 `password_hash`，它不能出现在任何一边。

如果 controller 直接把请求体丢给数据库，再把数据库行原样返回，会怎么样？

请求可以多塞一个 `role: "ADMIN"`。

响应可能带出 `passwordHash`。

所以输入、存储、输出要分开。

下面分别来写。

## DTO：只收前端该传的字段

先写一份注册 schema：

`apps/nest_example/src/modules/auth/dto/register.schema.ts`

```ts
import { z } from 'zod';

export const registerSchema = z.object({
  name: z.string().min(2).max(50),
  email: z.preprocess(
    (value) => (typeof value === 'string' ? value.trim().toLowerCase() : value),
    z.email().max(191),
  ),
  password: z
    .string()
    .min(8)
    .max(72)
    .regex(/^(?=.*[A-Za-z])(?=.*\d)/, {
      message: '密码必须同时包含字母和数字',
    }),
});

export type RegisterInput = z.infer<typeof registerSchema>;
```

这段 schema 决定请求体里能出现哪些字段，以及每个字段的长度和格式。

这份 schema 是 DTO 的运行时规则。

`RegisterInput` 是从 schema 推出来的 TypeScript 类型。

类型只在编译时存在，schema 在请求进来时真的会执行。

`@Body({ schema: registerSchema })` 会做几件事：

- 读取 JSON；
- 检查字段类型；
- 去掉没有声明的字段；
- 把校验后的值交给 `register` 方法。

客户端多传一个 `role`，到这里会被剥掉。

做法是从入口就不让这个字段进来，不在 controller 里手写 `delete dto.role`。

故意传一个短密码：

```bash
curl -X POST http://localhost:3000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{
    "name": "神说要有光",
    "email": "guang@example.com",
    "password": "123"
  }'
```

【预期输出】

```json
{
  "statusCode": 400,
  "message": [
    "password: Too small: expected string to have >=8 characters"
  ],
  "error": "Bad Request",
  "requestId": "6b8f0f54-0e3b-4d1e-92ff-81f8f90a1d75"
}
```

这段错误响应说明请求停在校验层，service 没有被调用。

请求停在 handler 之前，数据库不会收到这条记录。

这就是 DTO 的作用。

它不是“和表长得差不多的一个类”。

它是入口合同。

前端能传什么，以它为准。

## PO：数据库里实际有什么

注册成功后，数据库里多了一行。

Prisma 8 的契约在：

`apps/nest_example/prisma/contract.prisma`

```prisma
model User {
  id           Uuid    @id @onCreate(uuid())
  name         String
  email        String  @unique
  passwordHash String  @map("password_hash")
  role         Role    @default(USER)
  avatarUrl    String? @map("avatar_url")
  createdAt    TimestamptzString       @default(now()) @map("created_at")
  updatedAt    DateTime(as: string) @onCreate(now()) @onUpdate(now()) @map("updated_at")

  @@map("users")
}
```

这段契约决定 `users` 表有哪些列，以及哪些列不能为 `null`。

这一行可能长这样：

```json
{
  "id": "2e9869ee-5e6b-4a4e-8d5a-6f1a1f4f2ae1",
  "name": "神说要有光",
  "email": "guang@example.com",
  "password_hash": "$2b$10$Q9uYx1D7...",
  "role": "USER",
  "avatar_url": null,
  "created_at": "2026-12-07T08:30:00.000Z",
  "updated_at": "2026-12-07T08:30:00.000Z"
}
```

这段 JSON 是数据库行，不是接口响应。

这里面有 `password_hash`。

有 `role`。

有数据库的列名 `created_at`。

这些字段对数据库有用。

对登录接口也有用。

但不能原样返回给浏览器。

所以 service 查用户时，要显式选字段：

`apps/nest_example/src/modules/users/users.service.ts`

```ts
const USER_PUBLIC_FIELDS = [
  'id',
  'name',
  'email',
  'role',
  'avatarUrl',
  'createdAt',
  'updatedAt',
] as const;

async findById(id: string): Promise<UserRow | null> {
  return this.db.orm.public.User
    .where({ id })
    .select(...USER_PUBLIC_FIELDS)
    .first();
}
```

这段查询只选出公开字段，`passwordHash` 被挡在查询层。

登录要校验密码，单独开一个方法：

```ts
async findByEmailWithPassword(
  email: string,
): Promise<(UserRow & { passwordHash: string }) | null> {
  return this.db.orm.public.User
    .where({ email })
    .select(...USER_PUBLIC_FIELDS, 'passwordHash')
    .first();
}
```

这里显式加回 `passwordHash`，调用点只放在登录流程。

方法名写得很直白：只有登录能用。

这样查询结果仍然属于 PO 这一层。

它待在 service 里。

它不直接穿过 controller。

## VO：这次响应让前端看什么

注册成功后，前端不需要知道 `passwordHash`。

也不需要知道数据库的 `created_at` 列名。

前端只关心：

- 用户 ID；
- 名字；
- 邮箱；
- 角色；
- 头像；
- 两个 token。

响应 schema 在：

`apps/nest_example/src/modules/auth/dto/auth-response.schema.ts`

```ts
import { z } from 'zod';
import { Role } from '../../../common/enums.js';

export const authUserSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.email(),
  role: z.enum(Role),
  avatarUrl: z.string().nullable(),
});

export const authResponseSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  tokenType: z.literal('Bearer'),
  expiresIn: z.string(),
  user: authUserSchema,
});

export type AuthResponse = z.infer<typeof authResponseSchema>;
```

这段 schema 描述浏览器最终能读到的字段，和数据库列名无关。

这个 schema 就是这次响应的 VO。

VO 不一定非要叫 `XxxVo`。

它描述的是“这一次接口给前端看什么”。

登录和注册共用它。

因为两个页面都要拿到用户信息和 token。

用户列表又需要另一份响应。

`apps/nest_example/src/modules/users/dto/user-response.schema.ts`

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
```

这段 schema 多出时间字段，因为用户列表要显示创建和更新时间。

列表页需要 `createdAt`。

注册响应不需要。

所以同一个用户，可以有两份不同的 VO。

这不是重复。

这是两个页面需要的东西不同。

## 一条请求走完三层

现在把注册请求从头到尾串起来。

第一层，请求进来：

```text
POST /api/auth/register
{
  "name": "神说要有光",
  "email": "guang@example.com",
  "password": "guang1234"
}
```

这段请求体还没有经过校验，只是一份原始输入。

第二层，DTO 校验：

```text
registerSchema.parse(body)
```

这里调用 schema 解析，非法字段在这一步被拒绝。

没声明的字段被剥掉。

格式不对就返回 400。

第三层，service 写库：

```ts
const passwordHash = await bcrypt.hash(dto.password, 10);

const user = await this.users.create({
  name: dto.name,
  email: dto.email,
  passwordHash,
});
```

这段代码先算哈希，再写用户行。

数据库里落下的是一行 PO。

第四层，组装响应：

```ts
return {
  accessToken,
  refreshToken,
  tokenType: 'Bearer',
  expiresIn: this.accessExpiresIn,
  user: {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    avatarUrl: user.avatarUrl ?? null,
  },
};
```

这段返回对象只挑 VO 需要的字段，不直接透传用户行。

返回给前端的是 VO。

整个链路可以画成这样：

```text
请求 JSON
  -> registerSchema 校验
  -> RegisterInput
  -> AuthService
  -> users 表的一行
  -> authResponseSchema 对应的响应
  -> 响应 JSON
```

这段流程把入口、存储和出口拆成三个明确的边界。

这三层各管一件事：

| 数据 | 回答的问题 | 放在哪 | 不能出现什么 |
| --- | --- | --- | --- |
| DTO | 前端能传什么 | `dto/register.schema.ts` | `role`、`passwordHash`、`id` |
| PO | 数据库里有什么 | `contract.prisma`、service 查询结果 | 页面拼出来的 `roomName` 这类字段 |
| VO | 这次返回什么 | `dto/auth-response.schema.ts` | `passwordHash`、内部备注 |

## 再走一遍创建预订

注册只有输入和输出。

创建预订还多了一个关联查询。

请求体在：

`apps/nest_example/src/modules/bookings/dto/create-booking.schema.ts`

```ts
import { z } from 'zod';

export const createBookingSchema = z.object({
  roomId: z.uuid(),
  startTime: z.iso.datetime({ offset: true }),
  endTime: z.iso.datetime({ offset: true }),
  remark: z.string().max(500).optional(),
});
```

这段 schema 不让客户端提交 `status` 和 `userId`。

前端发：

```json
{
  "roomId": "8f4e2f80-5b1a-4f0c-94af-6d2a0f7a3e11",
  "startTime": "2026-12-08T10:00:00+08:00",
  "endTime": "2026-12-08T11:00:00+08:00",
  "remark": "周会"
}
```

这段请求只有会议室、时间和备注，没有审批状态。

`status` 不在 schema 里。

客户端传了也会被丢掉。

服务端创建时自己写：

```ts
return this.db.orm.public.Booking.create({
  userId: user.id,
  roomId: dto.roomId,
  startTime: startTime.toISOString(),
  endTime: endTime.toISOString(),
  status: BookingStatus.PENDING,
  remark: dto.remark ?? null,
});
```

这段写入由服务端补上 `userId` 和 `PENDING`。

数据库里的预订行有 `userId`、`roomId`、`status`。

列表页却还想显示会议室名字和预订人名字。

这些字段不在 `bookings` 表里。

查询时要把关联表带出来：

```ts
filtered
  .include('room')
  .include('user', (relation) =>
    relation.select('id', 'name', 'email', 'role', 'avatarUrl'),
  )
```

这段关联查询只取用户的公开字段，密码不会跟着出来。

返回给前端的详情就可以是：

```json
{
  "id": "6a1f5ee8-1f4d-4a6a-a31f-19f9e8a32c40",
  "roomId": "8f4e2f80-5b1a-4f0c-94af-6d2a0f7a3e11",
  "startTime": "2026-12-08T02:00:00.000Z",
  "endTime": "2026-12-08T03:00:00.000Z",
  "status": "PENDING",
  "remark": "周会",
  "room": {
    "id": "8f4e2f80-5b1a-4f0c-94af-6d2a0f7a3e11",
    "name": "木星",
    "capacity": 10,
    "location": "一层西"
  },
  "user": {
    "id": "2e9869ee-5e6b-4a4e-8d5a-6f1a1f4f2ae1",
    "name": "神说要有光",
    "email": "guang@example.com"
  }
}
```

这段响应里的 `room` 和 `user` 都是查询时拼出来的。

这里的 `room` 和 `user` 是查询时拼出来的。

它们可以进 VO。

但 `user` 里没有 `passwordHash`。

因为 `include('user')` 时只选了公开字段。

## 前端拿到的就是这份形状

注册页提交时，只发 schema 里有的字段：

`apps/web/src/pages/register/index.tsx`

```tsx
const onFinish = async (values: RegisterValues) => {
  const response = await axios.post('/api/auth/register', {
    name: values.name,
    email: values.email,
    password: values.password,
  });

  localStorage.setItem('access_token', response.data.data.accessToken);
  localStorage.setItem('refresh_token', response.data.data.refreshToken);
  navigate('/rooms');
};
```

这段提交只发页面收集到的三个字段，不自己生成用户身份。

前端不需要构造 `id`。

也不需要决定 `role`。

这些字段由服务端生成。

创建预订时，日期控件拿到的是本地时间：

```tsx
const payload = {
  roomId: values.roomId,
  startTime: values.range[0].toISOString(),
  endTime: values.range[1].toISOString(),
  remark: values.remark,
};

await axios.post('/api/bookings', payload);
```

这里先把 Dayjs 时间转成 ISO 字符串，再交给后端。

`toISOString()` 会带 `Z`。

服务端 schema 接受带偏移的时间。

存进 PostgreSQL 的是绝对时刻。

列表页显示时再转回本地时间：

```tsx
dayjs(booking.startTime).format('YYYY-MM-DD HH:mm');
```

这里把服务端时间转成本地显示格式，字段名保持不变。

前端只认 VO 里的字段。

后端不要今天返回 `startTime`，明天改成 `start_time`。

那会让页面悄悄坏掉。

## 什么时候不用拆这么细

小项目里只有一个接口，返回里也没有敏感字段，可以先把查询结果直接返回。

出现下面几种情况，再把 VO 拆出来：

- 响应里要藏密码哈希；
- 同一张表要服务列表页、详情页和导出；
- 响应字段名要和数据库列名不同；
- 需要拼多张表的数据；
- 前端已经按这份响应写死了。

DTO 则建议从第一个写接口开始就用。

因为输入边界一旦放开，后面很难补。

现在再回头看三个名字：

- DTO 管入口；
- PO 管存储；
- VO 管出口。

它们不是三个必须存在的 class。

它们是三个位置的责任。

## 参考链接

- [Zod Documentation](https://zod.dev/)
- [NestJS Validation](https://docs.nestjs.com/application/validation)
- [Prisma 8 Documentation](https://www.prisma.io/docs)
- [NestJS Modules](https://docs.nestjs.com/modules)

<!-- chapter-nav:start -->
---

← [12.02 技术方案与数据库设计](./127-技术方案与数据库设计.md) · [返回教程目录](./README.md) · [12.04 项目骨架与工程约定](./129-项目骨架与工程约定.md) →
<!-- chapter-nav:end -->
