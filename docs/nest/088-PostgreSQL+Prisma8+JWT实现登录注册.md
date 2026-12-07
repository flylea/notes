# 09.03 PostgreSQL、Prisma 8 与 JWT 实现登录注册

学完 PostgreSQL、Prisma 8 和 JWT，我们做一个综合案例：登录注册。

功能不复杂：

- 注册：邮箱、密码存进数据库。
- 登录：核对邮箱和密码。
- 登录成功后签发 JWT。
- 后面的请求带上 JWT。

登录完成后，客户端保存 token，下一次请求再放进请求头：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/43cb79b2d63046e6856417489832c81f~tplv-k3u1fbpfcp-watermark.image?)

服务端只验证签名和有效期。
用户信息从 token 里读，不再每次查密码。

先创建数据库：

```bash
createdb auth_demo
```

上面的命令创建数据库。没有 `createdb` 命令，就在 psql 里执行：

```sql
CREATE DATABASE auth_demo;
```

上面的 SQL 执行后，看到命令没有报错，数据库就创建好了。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/22a3ca51398d46cb8b30356ecd92d45e~tplv-k3u1fbpfcp-watermark.image)

创建 Nest 项目：

```bash
pnpm dlx @nestjs/cli@12 new login-and-register --package-manager pnpm --skip-tests
cd login-and-register
pnpm add @nestjs/jwt@12.0.5 @nestjs/config@^12.1.1 @nestjs/platform-node@^12.6.3
pnpm add prisma@8.0.0-rc.40 @prisma/orm-postgres@8.0.0-rc.28 bcryptjs@3.0.3 zod@4
```

`@prisma/orm-postgres` 和 `prisma` 的版本要配套。这里用教程基线里的 `rc.40` 和 `rc.28`。

入口换成 NodeAdapter：

```ts
// src/main.ts
import { StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestNodeApplication, NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create<NestNodeApplication>(
  AppModule,
  new NodeAdapter(),
);

app.enableCors();
app.useGlobalPipes(new StandardSchemaValidationPipe());

await app.listen(process.env.PORT ?? 3000);
```

这段入口代码同样换成 NodeAdapter，并打开 CORS 和全局 schema 校验。

没有 `StandardSchemaValidationPipe`，`@Body({ schema })` 只挂了一个类型，运行时不会执行校验。

## 定义 User

Prisma 8 用 `contract.prisma` 描述数据库结构：

```prisma
// prisma/contract.prisma
// use prisma-8

enum Role {
  ADMIN
  USER

  @@type("pg/text@1")
}

model User {
  id           Uuid    @id @onCreate(uuid())
  name         String
  email        String  @unique
  passwordHash String  @map("password_hash")
  role         Role    @default(USER)
  createdAt    TimestamptzString       @default(now()) @map("created_at")
  updatedAt    DateTime(as: string) @onCreate(now()) @onUpdate(now()) @map("updated_at")

  @@map("users")
}
```

`email` 上加了 `@unique`。数据库保证同一个邮箱只能有一条记录。

`passwordHash` 存密码哈希，不存明文。

`id` 用 UUID，不暴露用户数量。

改完契约，执行：

```bash
pnpm prisma contract emit
pnpm prisma migration plan --name add-users
pnpm prisma db migrate
```

【预期输出】最后一条命令执行成功，PostgreSQL 里出现 `users` 表。

用 psql 检查：

```bash
psql auth_demo -c '\d users'
```

【预期输出】能看到 `email` 的唯一索引。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b90e820fb3f94f52b7e24cd3b56e4f0f~tplv-k3u1fbpfcp-watermark.image)

## 接上 Prisma 8

数据库客户端只创建一次：

```ts
// src/database/database.constants.ts
export const PRISMA = Symbol('PRISMA');
```

这个 token 用来注入数据库客户端。

```ts
// src/database/database.module.ts
import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from '../generated/prisma8/contract.js';
import contractJson from '../generated/prisma8/contract.json' with { type: 'json' };
import { PRISMA } from './database.constants.js';

const contract = contractFromJson<Contract>(contractJson);

@Global()
@Module({
  providers: [
    {
      provide: PRISMA,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        return postgres({
          contract,
          url: config.getOrThrow<string>('DATABASE_URL'),
        });
      },
    },
  ],
  exports: [PRISMA],
})
export class DatabaseModule {}
```

`@Global()` 让 UsersService 不用重复 import 数据库模块。

`postgres()` 第一次查询时才连接数据库。

业务代码还需要一个类型，描述这个客户端：

```ts
// src/database/database.ts
import type postgres from '@prisma/orm-postgres/runtime';

export type Database = ReturnType<typeof postgres>;
```

`Database` 就是 `postgres()` 返回值的类型。UsersService 注入它，不直接依赖具体实现。

角色也单独定义：

```ts
// src/common/enums.ts
export const Role = {
  ADMIN: 'ADMIN',
  USER: 'USER',
} as const;

export type Role = (typeof Role)[keyof typeof Role];
```

这里的 `Role.USER` 是运行时的值，`Role` 类型是 `'ADMIN' | 'USER'`。

## 查用户

```ts
// src/modules/users/users.service.ts
import { Inject, Injectable } from '@nestjs/common';
import { Role } from '../../common/enums.js';
import { PRISMA } from '../../database/database.constants.js';
import type { Database } from '../../database/database.js';

export interface UserRow {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: string;
  updatedAt: string;
}

const USER_PUBLIC_FIELDS = [
  'id',
  'name',
  'email',
  'role',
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
    return this.db.orm.public.User
      .select(...USER_PUBLIC_FIELDS)
      .create({
        name: data.name,
        email: data.email,
        passwordHash: data.passwordHash,
        role: Role.USER,
      });
  }
}
```

这段 service 的普通查询都只 select 公开字段。

只有登录需要 `passwordHash`，所以单独提供一个方法。

接口响应、日志和异常上报都不会碰到密码哈希。

## 注册和登录

先写校验规则：

```ts
// src/modules/auth/dto/register.schema.ts
import { z } from 'zod';

export const registerSchema = z.object({
  name: z.string().min(2).max(50),
  email: z.preprocess(
    (value) =>
      typeof value === 'string' ? value.trim().toLowerCase() : value,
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

注册规则要求密码同时包含字母和数字。登录规则只校验必填和长度。

```ts
// src/modules/auth/dto/login.schema.ts
import { z } from 'zod';

export const loginSchema = z.object({
  email: z.preprocess(
    (value) =>
      typeof value === 'string' ? value.trim().toLowerCase() : value,
    z.email(),
  ),
  password: z.string().min(1).max(72),
});

export type LoginInput = z.infer<typeof loginSchema>;
```

登录规则也做同样的邮箱归一化。邮箱先 `trim` 再转小写。

PostgreSQL 的唯一索引区分大小写。不归一化，就可能注册出 `A@x.com` 和 `a@x.com` 两个账号。

注册和登录都要归一化。只做一个，会出现“注册成功但登不上”。

认证服务：

```ts
// src/modules/auth/auth.service.ts
import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import type { LoginInput } from './dto/login.schema.js';
import type { RegisterInput } from './dto/register.schema.js';
import {
  UsersService,
  type UserRow,
} from '../users/users.service.js';

const BCRYPT_ROUNDS = 10;
const EMAIL_UNIQUE_CONSTRAINT = 'users_email_key';

function isEmailTaken(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const { sqlState, constraint } = error as {
    sqlState?: string;
    constraint?: string;
  };

  return sqlState === '23505' && constraint === EMAIL_UNIQUE_CONSTRAINT;
}

@Injectable()
export class AuthService {
  private readonly accessSecret: string;

  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    config: ConfigService,
  ) {
    this.accessSecret = config.getOrThrow<string>('JWT_SECRET');
  }

  async register(dto: RegisterInput) {
    if (bcrypt.truncates(dto.password)) {
      throw new BadRequestException('密码不能超过 72 字节');
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    try {
      const user = await this.users.create({
        name: dto.name,
        email: dto.email,
        passwordHash,
      });

      return this.issueToken(user);
    } catch (error) {
      if (isEmailTaken(error)) {
        throw new ConflictException('该邮箱已注册');
      }
      throw error;
    }
  }

  async login(dto: LoginInput) {
    const user = await this.users.findByEmailWithPassword(dto.email);

    if (!user) {
      throw new UnauthorizedException('邮箱或密码错误');
    }

    const passwordOk = await bcrypt.compare(
      dto.password,
      user.passwordHash,
    );

    if (!passwordOk) {
      throw new UnauthorizedException('邮箱或密码错误');
    }

    return this.issueToken(user);
  }

  private issueToken(user: UserRow) {
    const accessToken = this.jwt.sign(
      {
        sub: user.id,
        email: user.email,
        type: 'access',
      },
      {
        secret: this.accessSecret,
        expiresIn: '30m',
      },
    );

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: '30m',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    };
  }
}
```

这段 service 注册时没有先查邮箱。

两个请求同时注册同一个邮箱，都会查到“没有”，然后一起插入。

最终让数据库的唯一约束裁决。撞到 `23505` 就返回 409。

登录的两种失败都返回同一句“邮箱或密码错误”。

分开写“用户不存在”和“密码错误”，攻击者就能判断哪些邮箱注册过。

## Controller

```ts
// src/modules/auth/auth.controller.ts
import {
  Body,
  Controller,
  HttpCode,
  Post,
} from '@nestjs/common';
import { AuthService } from './auth.service.js';
import {
  type LoginInput,
  loginSchema,
} from './dto/login.schema.js';
import {
  type RegisterInput,
  registerSchema,
} from './dto/register.schema.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  register(
    @Body({ schema: registerSchema }) dto: RegisterInput,
  ) {
    return this.auth.register(dto);
  }

  @Post('login')
  @HttpCode(200)
  login(@Body({ schema: loginSchema }) dto: LoginInput) {
    return this.auth.login(dto);
  }
}
```

`@Body({ schema })` 用的是 Nest 12 的 Standard Schema 校验。

注册返回 201，因为创建了用户。

登录返回 200，因为登录没有创建资源。

`AppModule` 把模块接起来：

```ts
// src/app.module.ts
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { DatabaseModule } from './database/database.module.js';
import { AuthController } from './modules/auth/auth.controller.js';
import { AuthService } from './modules/auth/auth.service.js';
import { UsersService } from './modules/users/users.service.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, UsersService],
})
export class AppModule {}
```

上面的 `AppModule` 把数据库、JWT 和认证服务接起来。

环境变量：

```bash
# .env
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/auth_demo
JWT_SECRET=replace-with-a-long-random-secret
```

这段 `.env` 给数据库和 JWT 用。下面跑一遍。

## 跑一遍

启动：

```bash
pnpm start:dev
```

【预期输出】`Nest application successfully started`。

注册：

```bash
curl -X POST http://localhost:3000/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"张三","email":"ZhangSan@Example.com","password":"Passw0rd1"}'
```

【预期输出】201，返回 `accessToken` 和用户信息，`email` 已经变成小写。

重复注册同一邮箱：

```bash
curl -i -X POST http://localhost:3000/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"张三","email":"zhangsan@example.com","password":"Passw0rd1"}'
```

【预期输出】409，消息是“该邮箱已注册”。

登录：

```bash
TOKEN=$(curl -s -X POST http://localhost:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"zhangsan@example.com","password":"Passw0rd1"}' \
  | jq -r '.accessToken')

echo "$TOKEN"
```

【预期输出】打印一长串 JWT。

密码错误：

```bash
curl -i -X POST http://localhost:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"zhangsan@example.com","password":"wrong-password"}'
```

【预期输出】401，消息是“邮箱或密码错误”。

## 前端登录表单

```tsx
// web/src/LoginPage.tsx
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { http } from './lib/http.js';

export function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();

    const { data } = await http.post('/auth/login', {
      email,
      password,
    });

    localStorage.setItem('access_token', data.accessToken);
    navigate('/bookings');
  }

  return (
    <form onSubmit={submit}>
      <input
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        placeholder="邮箱"
      />
      <input
        type="password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder="密码"
      />
      <button type="submit">登录</button>
    </form>
  );
}
```

这个表单登录时调用 `/auth/login`。

成功后保存 `accessToken`。

后面的请求通过 axios 拦截器自动带 `Authorization`。

如果登录失败，后端返回 401。前端统一显示“邮箱或密码错误”，不要提示是邮箱不存在还是密码错。

## 参考链接

- [Prisma 文档](https://www.prisma.io/docs)：Schema、Client 和迁移。
- [PostgreSQL 唯一约束](https://www.postgresql.org/docs/17/ddl-constraints.html)：邮箱为什么不能重复。
- [bcryptjs](https://github.com/dcodeIO/bcrypt.js)：密码哈希。
- [Nest 认证](https://docs.nestjs.com/security/authentication)：JWT 守卫。

<!-- chapter-nav:start -->
---

← [09.02 在 Nest 里实现 JWT](./087-Nest里实现JWT.md) · [返回教程目录](./README.md) · [09.04 基于 ACL 实现权限控制](./089-基于ACL实现权限控制.md) →
<!-- chapter-nav:end -->
