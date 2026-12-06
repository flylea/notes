# 09.03 PostgreSQL + Prisma 8 + JWT 实现登录注册

同一个邮箱在极短时间内提交两次注册，是并发问题里最小的样本：第一个请求返回 201，第二个请求返回 500。日志里只有一行 `duplicate key value violates unique constraint "users_email_key"`。

代码通常写成“先查邮箱有没有，没有再插入”。两个请求都执行了查询，都得到“没有”，然后一起去插入。数据库只允许一个成功，另一个撞上唯一约束。

这类问题在本地很难复现。手动点两次至少隔几秒，但用户双击、前端重试、弱网重发，都能造出两个几乎同时到达的请求。能被并发打破的检查，就不能当成可靠检查。

这一节从建表开始，把注册、登录和签发串成一条能跑的链。重点有三个：并发注册怎么收场，登录的响应时间怎么不泄漏账号是否存在，密码进入 bcrypt 时会被截掉什么。

## 并发注册为什么会出现 500

注册要做四件事：查邮箱、算密码哈希、写入用户、签发令牌。问题藏在第一步和第三步之间。

`bcrypt.hash` 要算 10 轮，通常需要几十毫秒。两个请求都在这段时间里查到“邮箱不存在”，随后都去执行 `INSERT`。数据库放行第一个，拒绝第二个，第二个请求如果没接住异常，就变成 500。

给应用加锁解决不了根因。进程内的 `Map` 只挡单副本，两个 Pod 各有各的锁；上 Redis 分布式锁能挡，但为一次注册引入锁超时、锁续期和锁泄漏，维护成本比直接让数据库拒绝更高。

数据库的唯一约束本身就是一把原子的锁。它不超时，也不需要应用协调，并且天然知道并发请求最终谁先写入。注册代码要做的是接住它给出的拒绝信号，再把拒绝翻译成 409。

![图 09.03-1 唯一约束把重复关系挡在数据库层](../../assets/0903-1-unique-constraint.jpg)

> **图 09.03-1** 图里的 `uc1` 表示“同一学生同一课程只能出现一次”；注册接口的 `users_email_key` 是同一类约束，把“同一邮箱只能有一条用户记录”写进数据库。图源：[Wikimedia Commons, “07 Specify uniqueness constraints”](https://commons.wikimedia.org/wiki/File:07_Specify_uniqueness_constraints.jpg)

这一节依赖 PostgreSQL、Prisma 8 和 bcryptjs。示例基线是 `prisma 8.0.0-rc.40`、`@prisma/orm-postgres 8.0.0-rc.28`、`@nestjs/jwt 12.0.x` 和 `bcryptjs 3.x`。

## 建表与查询：公开字段单独列出

Prisma 8 的模型写在 `prisma/contract.prisma` 里。第一行必须是 `// use prisma-8`，否则 CLI 会按旧格式解析：

```prisma
// use prisma-8
enum Role {
  ADMIN
  USER
  @@type("pg/text@1")
}

model User {
  id           Uuid               @id @onCreate(uuid())
  name         String
  email        String             @unique
  passwordHash String             @map("password_hash")
  role         Role               @default(USER)
  avatarUrl    String?            @map("avatar_url")
  createdAt    TimestamptzString  @default(now()) @map("created_at")
  updatedAt    DateTime(as: string) @onCreate(now()) @onUpdate(now()) @map("updated_at")

  @@map("users")
}
```

`email String @unique` 是整章的地基。数据库保证同一邮箱只能有一条记录，注册时不再依赖“先查后插”的应用层判断。

`passwordHash` 和 `password_hash` 的命名是给读代码的人看的。看到 `password`，容易写出 `WHERE password = ?`；看到 `passwordHash`，才会想到这里只能做 `bcrypt.compare`。

`id` 用 UUID，不泄漏用户量，将来分库也不用改号段。`createdAt` 用带时区的 `TimestamptzString`，避免跨时区部署后排序错位。

改完契约，按顺序执行三条命令：

```bash
pnpm db:emit                         # 契约 → 重新生成类型与产物
pnpm db:plan --name add-users-auth   # 生成迁移计划（SQL）但不执行
pnpm db:migrate                      # 应用到数据库
```

`db:emit` 只更新客户端类型，`db:plan` 只生成迁移文件，`db:migrate` 才改表。跳过 `plan` 直接推结构，本地会很快，但迁移目录里没有记录。别人拉代码或走发布流程时，没人说得出这张表怎么变成现在这样。

Prisma 8 没有 `PrismaClient`，也没有 `prisma.user.findUnique` 和 `$transaction`。查询通过契约生成的模型访问器完成：

```ts
// src/modules/users/users.service.ts
import { Inject, Injectable } from '@nestjs/common';
import { Role } from '../../common/enums.js';
import { PRISMA } from '../../database/database.constants.js';
import type { Database } from '../../database/prisma.js';

export interface UserRow {
  id: string;
  name: string;
  email: string;
  role: Role;
  avatarUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

const USER_PUBLIC_FIELDS = [
  'id',
  'name',
  'email',
  'role',
  'avatarUrl',
  'createdAt',
  'updatedAt',
] as const;

@Injectable()
export class UsersService {
  constructor(@Inject(PRISMA) private readonly db: Database) {}

  async findById(id: string): Promise<UserRow | null> {
    return this.db.orm.public.User.where({ id })
      .select(...USER_PUBLIC_FIELDS)
      .first();
  }

  async findByEmail(email: string): Promise<UserRow | null> {
    return this.db.orm.public.User.where({ email })
      .select(...USER_PUBLIC_FIELDS)
      .first();
  }

  async findByEmailWithPassword(
    email: string,
  ): Promise<(UserRow & { passwordHash: string }) | null> {
    return this.db.orm.public.User.where({ email })
      .select(...USER_PUBLIC_FIELDS, 'passwordHash')
      .first();
  }

  async create(data: {
    name: string;
    email: string;
    passwordHash: string;
  }): Promise<UserRow> {
    return this.db.orm.public.User.select(...USER_PUBLIC_FIELDS).create({
      name: data.name,
      email: data.email,
      passwordHash: data.passwordHash,
      role: Role.USER,
      avatarUrl: null,
    });
  }
}
```

每条普通查询都带 `select(...USER_PUBLIC_FIELDS)`。响应拦截器、异常过滤器、日志和 APM 都会序列化对象，只要有一条路径带出 `passwordHash`，哈希就可能进入日志平台。

`findByEmailWithPassword` 是唯一带出哈希的查询。登录需要比较密码，其他调用方拿不到这个字段。审计时只要 grep `passwordHash`，就能看清所有出口。

`create` 显式挑字段，不写 `...dto`。请求体来自外部，字段可以由攻击者添加；显式挑字段让多传的 `role: 'ADMIN'` 变成无效输入。

`.first()` 返回 `T | null`，不抛异常。“没查到”是正常分支，交给调用方决定返回 401、404，还是继续注册。

## 注册：让唯一约束当裁判

最直觉的注册是四步：查邮箱、算哈希、插库、签令牌。问题在查询和插入之间留了一个窗口，`bcrypt.hash` 又把窗口拉长到几十毫秒。

有人会改用 `upsert` 或 `ON CONFLICT DO NOTHING`。这两个都不合适。注册的语义是“要么创建，要么拒绝”，`upsert` 遇到冲突会更新，第二次请求返回 200，但密码并没有按用户预期改变。`DO NOTHING` 更隐蔽，插入被静默忽略，后续拿不到用户行。

正确的路径只有一条：直接插入，撞到唯一约束就接住。

```ts
// src/modules/auth/auth.service.ts（节选：注册）
import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import bcrypt from 'bcryptjs';

const BCRYPT_ROUNDS = 10;
const EMAIL_UNIQUE_CONSTRAINT = 'users_email_key';

const isEmailTaken = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const { sqlState, constraint } = error as {
    sqlState?: string;
    constraint?: string;
  };

  return sqlState === '23505' && constraint === EMAIL_UNIQUE_CONSTRAINT;
};

async register(dto: RegisterInput): Promise<AuthResponseDto> {
  if (bcrypt.truncates(dto.password)) {
    throw new BadRequestException('密码不能超过 72 字节');
  }

  const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

  let user: UserRow;
  try {
    user = await this.users.create({
      name: dto.name,
      email: dto.email,
      passwordHash,
    });
  } catch (error) {
    if (isEmailTaken(error)) {
      throw new ConflictException('该邮箱已注册');
    }
    throw error;
  }

  return this.issueTokens(user);
}
```

`try` 只包住 `create`，不把 `issueTokens` 包进去。范围越小，`catch` 的含义越明确。签名失败是另一个问题，不应该落进“邮箱重复”的分支。

`23505` 是 PostgreSQL 的 `unique_violation`。Prisma 8 把底层 `pg` 错误规范成 `SqlQueryError`，SQLSTATE 放在 `sqlState`，约束名放在 `constraint`。这段判断可以对照本机依赖里的 `normalizePgErrorByCode`。

为什么还要比对 `constraint`：`users` 表以后可能增加 `phone` 或 `username`。只认 `23505`，会把“手机号重复”也报成“该邮箱已注册”。约束名是数据库直接给出的信息，能准确说明撞了哪个键。

这里没有先查 `findByEmail`。应用层预检可以改善正常路径的提示，却不能消掉并发窗口。把唯一约束当作最终裁判，预检就只剩“提前提示”的作用，不能承担正确性。

409 也有取舍。“该邮箱已注册”等于给撞库者一个账号存在性探测器。注册接口天生要给反馈，要么接受 409，要么改成永远返回 200，再发确认邮件。后者需要邮件通道和未验证账号状态机，超出这一节。登录接口才是撞库主战场，那里必须统一文案。

## 登录：统一文案与一次假比较

如果“用户不存在”返回 404，“密码错误”返回 401，攻击者拿泄露邮箱列表跑一遍，就能筛出哪些邮箱在本站注册过。所以文案统一成“邮箱或密码错误”，状态码统一 401。

但文案只是表面。下面这种写法会从响应时间泄漏账号是否存在：

```ts
if (!user || !(await bcrypt.compare(dto.password, user.passwordHash))) {
  throw new UnauthorizedException('邮箱或密码错误');
}
```

`user` 为 `null` 时，`||` 直接短路，后面的 `bcrypt.compare` 根本不执行。两条路径的响应体一样，耗时却差一个数量级。攻击者在同一网络采样几十次取中位数，就能把“查无此人”和“密码不对”分开。

修法是让两条路径都跑一次哈希比较：

```ts
// src/modules/auth/auth.service.ts（节选：登录）
import { randomUUID } from 'node:crypto';

private readonly dummyHash = bcrypt.hashSync(randomUUID(), BCRYPT_ROUNDS);

async login(dto: LoginInput): Promise<AuthResponseDto> {
  const user = await this.users.findByEmailWithPassword(dto.email);
  const passwordHash = user?.passwordHash ?? this.dummyHash;
  const passwordOk = await bcrypt.compare(dto.password, passwordHash);

  if (!user || !passwordOk) {
    throw new UnauthorizedException('邮箱或密码错误');
  }

  return this.issueTokens(user);
}
```

`dummyHash` 必须是真实有效的 bcrypt 结果。格式不对时，`compare` 会立刻返回，反而更快，等于没有修。启动时用随机串算一次，代价是多几十毫秒，只发生一次。

这只把时间差压到噪声级，不能做到数学上完全相等。bcryptjs 的 JIT、GC 和 CPU 调频都会抖动。目标是不让响应时间成为可靠的判别信号。

bcrypt 只处理密码的前 72 字节。`bcryptjs` 不会主动拒绝更长的输入，需要调用 `bcrypt.truncates(password)` 判断。schema 里的 `.max(72)` 数的是 JavaScript 字符串长度，不等于 UTF-8 字节数；中文等多字节字符可能超过 72 字节。

```ts
// src/modules/auth/dto/register.schema.ts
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

归一化写在 schema 里。`trim()` 和 `toLowerCase()` 先执行，再校验邮箱格式。PostgreSQL 的普通唯一索引区分大小写，不归一化能注册出 `A@x.com` 和 `a@x.com` 两个账号。

注册和登录两个 schema 都要归一化。只做一个，就会出现“注册成功但登不上”。登录 schema 还需要保留 `password: z.string().min(1)`，因为登录只校验密码是否匹配，不重复注册时的强度规则。

## 签发与跑通

过期时间从配置读取。`jwt.accessExpiresIn` 设为 `15m`，`jwt.refreshExpiresIn` 设为 `7d`，不要写死在代码里。

access 和 refresh 用两把不同的密钥。除了 payload 里的 `type` 检查，密码学隔离还能再挡一层：refresh 用 access 密钥验签必然失败，即使有人漏写类型检查，也拿 refresh 进不来。

```ts
// src/modules/auth/auth.service.ts（节选：签发）
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';

type TokenUser = Pick<UserRow, 'id' | 'name' | 'email' | 'role' | 'avatarUrl'>;

private async issueTokens(
  user: TokenUser,
  familyId: string = randomUUID(),
): Promise<AuthResponseDto> {
  const base = { sub: user.id, email: user.email };

  const accessToken = await this.jwt.signAsync(
    { ...base, type: 'access' },
    {
      secret: this.accessSecret,
      expiresIn: this.accessExpiresIn as JwtSignOptions['expiresIn'],
      algorithm: 'HS256',
    },
  );

  const refreshToken = await this.jwt.signAsync(
    { ...base, type: 'refresh', jti: randomUUID(), familyId },
    {
      secret: this.refreshSecret,
      expiresIn: this.refreshExpiresIn as JwtSignOptions['expiresIn'],
      algorithm: 'HS256',
    },
  );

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
}
```

`sub` 放用户 id，`type` 区分令牌种类，`jti` 指向一条 refresh，`familyId` 把同一轮刷新产生的令牌归为一组。09.06 会用这两个字段做 rotation 和重放检测。

payload 只是 Base64URL，不是密文。密码哈希、手机号、身份证号都不能放进去。任何人拿到 token 都能解开 payload，签名只保证内容没有被改过。

payload 也不放 `role`。角色和权限由 `JwtStrategy` 验签后查库返回，真正授权走 09.04 和 09.05。这样改角色不用等 access 过期。

`JwtModule.register({})` 故意不配置默认密钥。签发时漏传 `secret` 会立即报错，不会悄悄拿另一把钥匙签出可用令牌。密钥从 `ConfigService` 读取，用 `getOrThrow` 让缺失配置在启动时失败。

controller 只做 HTTP 层的翻译：哪些接口公开，成功状态码是什么，请求体交给哪个 schema。

```ts
// src/modules/auth/auth.controller.ts（节选）
import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('register')
  register(@Body({ schema: registerSchema }) dto: RegisterInput) {
    return this.auth.register(dto);
  }

  @Public()
  @HttpCode(200)
  @Post('login')
  login(@Body({ schema: loginSchema }) dto: LoginInput) {
    return this.auth.login(dto);
  }
}
```

`@Public()` 是必须的。09.02 已经把 `JwtAuthGuard` 注册成全局守卫，默认所有接口都要登录。注册和登录忘记放行，就会出现“注册也需要登录”的死循环。

登录加 `@HttpCode(200)`。Nest 对 POST 默认返回 201，但登录没有创建资源。注册保持 201，因为它确实创建了用户。

前置条件是 PostgreSQL 已启动、`DATABASE_URL` 已配置、迁移已经执行：

```bash
pnpm start:dev
# 预期：Nest application successfully started，没有 DATABASE_URL / JWT_* 相关报错
```

启动成功后，用 curl 走一遍注册、登录和受保护接口：

```bash
# 1) 注册，邮箱故意用大写，验证归一化
curl -s -X POST http://127.0.0.1:3000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"张三","email":"ZhangSan@Example.com","password":"Passw0rd1"}' \
  -w '\nHTTP %{http_code}\n'
# 预期：HTTP 201；响应里的 user.email 是 zhangsan@example.com

# 2) 登录拿 access token
TOKEN=$(curl -s -X POST http://127.0.0.1:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"zhangsan@example.com","password":"Passw0rd1"}' \
  | jq -r '.data.accessToken')

# 3) 访问当前用户接口
curl -s -H "Authorization: Bearer $TOKEN" \
  http://127.0.0.1:3000/api/users/me | jq
# 预期：200，data 里没有 passwordHash

# 4) 错密码
curl -s -o /dev/null -w 'HTTP %{http_code}\n' \
  -X POST http://127.0.0.1:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"zhangsan@example.com","password":"WrongPass1"}'
# 预期：HTTP 401，message 是“邮箱或密码错误”

# 5) 弱密码
curl -s -X POST http://127.0.0.1:3000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"李四","email":"lisi@example.com","password":"12345678"}' | jq
# 预期：400，message 里包含“密码必须同时包含字母和数字”

# 6) 不带令牌访问受保护接口
curl -s -o /dev/null -w 'HTTP %{http_code}\n' \
  http://127.0.0.1:3000/api/users/me
# 预期：HTTP 401
```

以上输出依赖示例工程和测试账号。第 3 步返回 200，第 4、6 步返回 401，第 5 步返回 400，才说明注册、登录、全局守卫和校验管道都在工作。

如果注册仍然偶发 500，先看日志里是不是 `users_email_key`。再看 `isEmailTaken` 是否拿到了 `sqlState` 和 `constraint`，不要照抄 Prisma 7 教程里的 `error.code === 'P2002'`。

如果登录耗时仍能区分账号是否存在，先确认 `dummyHash` 是有效的 bcrypt 结果，再确认查询不存在时也执行了 `bcrypt.compare`。只改响应文案，不修短路，时间差还在。

<!-- chapter-nav:start -->
---

← [09.02 在 Nest 里实现 JWT](02-Nest里实现JWT.md) · [返回教程目录](../../README.md) · [09.04 基于 ACL 实现权限控制](04-基于ACL实现权限控制.md) →
<!-- chapter-nav:end -->
