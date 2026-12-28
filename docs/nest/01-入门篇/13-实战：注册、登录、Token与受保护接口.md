# 实战：注册、登录、Token 与受保护接口

会议室 CRUD 已经完成，但写接口仍然靠请求头里的 `x-user-id` 模拟身份。

这个请求头谁都可以伪造，不能代表真实登录状态。

这一章接入 `@nestjs/authentication`，完成注册、登录、获取当前用户、刷新令牌和登出。

用户和令牌先保存在内存里，重点是跑通完整认证流程。

![注册、登录、刷新令牌和访问受保护接口的完整顺序](../assets/20-auth-flow.png)

*图 1：用户先注册或登录，服务端签发访问令牌和刷新令牌，客户端再用 Bearer 令牌访问受保护接口；来源：本教程整理。*

登录、认证、授权、Session、Token、JWT 和密码哈希的含义，第 2 章已经完整讲过。

第 9 章的 Guard 已经用 401 和 403 区分了身份失败和权限失败。

这一章不做新的概念介绍，只把模拟的 `x-user-id` 换成真实登录以后的身份证明。

用户提交邮箱和密码，认证服务验证通过后签发访问令牌和刷新令牌。

后续请求在 `Authorization` 请求头里携带 Bearer 访问令牌。

全局认证守卫验证令牌并查询当前用户，没有有效令牌时返回 401。

需要权限判断的接口再检查角色和资源归属，不允许时返回 403。

密码用慢哈希保存，刷新令牌轮换并保存哈希。

## 安装认证包并准备用户对象

密码登录涉及几件不能自己临时拼的事情。

密码必须用慢哈希保存，不能存明文。

访问令牌需要签名、过期时间、签发者和接收方。

刷新令牌需要轮换，重复使用旧令牌时要能发现。

`@nestjs/authentication` 1.1.0 提供 `PasswordHasher`、`TokenService`、`JwtBearerProvider`、全局认证守卫和 `@Public()`、`@CurrentUser()` 装饰器。

当前只需要这些角色协作：

```text
客户端
  → AuthController
  → AuthService
  → UsersService 保存用户
  → PasswordHasher 计算和验证密码哈希
  → TokenService 签发和刷新令牌

受保护请求
  → 全局认证守卫
  → JwtBearerProvider 验证令牌并查询用户
  → RoomsController
```

认证模块默认注册全局守卫。

没有标记 `@Public()` 的路由都需要携带有效访问令牌。

在 `meeting-api` 项目根目录安装官方认证包：

```bash
pnpm add @nestjs/authentication@1.1.0
```

上面的安装命令完成后，新建 `src/common/types/auth-user.ts`：

```ts
export type Role = 'user' | 'admin';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthUser;
  }
}
```

上面的 `AuthUser` 是验证通过以后交给业务代码的用户信息。

它不包含密码哈希、令牌或其他敏感字段。

最后的模块增强让 `@CurrentUser()` 的参数类型变成 `AuthUser`。

## 建立内存用户服务

新建 `src/auth/users.service.ts`：

```ts
import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { AuthUser } from '../common/types/auth-user.js';

export interface UserRow extends AuthUser {
  passwordHash: string;
}

@Injectable()
export class UsersService {
  private readonly users = new Map<string, UserRow>();

  findById(id: string): UserRow | undefined {
    return this.users.get(id);
  }

  findByEmail(email: string): UserRow | undefined {
    const normalized = email.trim().toLowerCase();

    return [...this.users.values()].find(
      (user) => user.email === normalized,
    );
  }

  create(input: {
    name: string;
    email: string;
    passwordHash: string;
  }): UserRow {
    const user: UserRow = {
      id: randomUUID(),
      name: input.name,
      email: input.email.trim().toLowerCase(),
      role: 'user',
      passwordHash: input.passwordHash,
    };

    this.users.set(user.id, user);
    return user;
  }

  updatePasswordHash(id: string, passwordHash: string): void {
    const user = this.users.get(id);

    if (user) {
      user.passwordHash = passwordHash;
    }
  }
}
```

上面的 UsersService 用 `Map` 保存用户。

`UserRow` 包含 `passwordHash`，只能在服务端内部使用。

控制器返回用户信息时，必须重新挑选 `id`、`email`、`name` 和 `role`。

不要直接把 `UserRow` 返回给客户端。

## 注册、登录、刷新和登出

新建 `src/auth/auth.service.ts`：

```ts
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthUser } from '../common/types/auth-user.js';
import type { LoginInput } from './dto/login.schema.js';
import type { RegisterInput } from './dto/register.schema.js';
import { UsersService, type UserRow } from './users.service.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokenService: TokenService,
  ) {}

  async register(input: RegisterInput) {
    if (this.users.findByEmail(input.email)) {
      throw new ConflictException('该邮箱已注册');
    }

    const passwordHash = await this.passwordHasher.hash(
      input.password,
    );
    const user = this.users.create({
      name: input.name,
      email: input.email,
      passwordHash,
    });

    return this.issueResponse(user);
  }

  async login(input: LoginInput) {
    const user = this.users.findByEmail(input.email);
    const passwordOk = await this.passwordHasher.verify(
      input.password,
      user?.passwordHash,
    );

    if (!user || !passwordOk) {
      throw new UnauthorizedException('邮箱或密码错误');
    }

    if (this.passwordHasher.needsRehash(user.passwordHash)) {
      this.users.updatePasswordHash(
        user.id,
        await this.passwordHasher.hash(input.password),
      );
    }

    return this.issueResponse(user);
  }

  async refresh(refreshToken: string) {
    const tokens = await this.tokenService.refresh(refreshToken);
    return { ...tokens, tokenType: 'Bearer' };
  }

  async logout(refreshToken?: string) {
    if (refreshToken) {
      await this.tokenService.revoke(refreshToken);
    }

    return { success: true };
  }

  private async issueResponse(user: UserRow) {
    const tokens = await this.tokenService.issue(user.id, {
      method: 'password',
    });

    return {
      ...tokens,
      tokenType: 'Bearer',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      } satisfies AuthUser,
    };
  }
}
```

上面的 `register()` 先检查邮箱是否已经使用。

密码交给 `PasswordHasher.hash()` 计算慢哈希。

`login()` 对用户不存在和密码错误返回同一个 401，避免泄露邮箱是否注册。

`PasswordHasher.verify()` 在用户不存在时也能执行等量工作，减少时间差泄露。

`needsRehash()` 用来在算法参数升级后更新旧哈希。

`TokenService.issue()` 返回访问令牌、刷新令牌和访问令牌过期秒数。

响应里的 `tokenType: 'Bearer'` 告诉客户端怎样放进 `Authorization` 请求头。

返回用户信息时只挑选公开字段。

## 定义认证请求 Schema

新建 `src/auth/dto/register.schema.ts`：

```ts
import { z } from 'zod';

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(50),
  email: z.preprocess(
    (value) =>
      typeof value === 'string'
        ? value.trim().toLowerCase()
        : value,
    z.email().max(191),
  ),
  password: z
    .string()
    .min(8)
    .max(72)
    .regex(/^(?=.*[A-Za-z])(?=.*\d)/, {
      message: 'password 必须同时包含字母和数字',
    }),
});

export type RegisterInput = z.infer<typeof registerSchema>;
```

上面的注册 Schema 建好后，新建 `src/auth/dto/login.schema.ts`：

```ts
import { z } from 'zod';

export const loginSchema = z.object({
  email: z.preprocess(
    (value) =>
      typeof value === 'string'
        ? value.trim().toLowerCase()
        : value,
    z.email().max(191),
  ),
  password: z.string().max(72),
});

export type LoginInput = z.infer<typeof loginSchema>;
```

新建 `src/auth/dto/refresh-token.schema.ts`：

```ts
import { z } from 'zod';

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1),
});

export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
```

上面的刷新 Schema 建好后，新建 `src/auth/dto/logout.schema.ts`：

```ts
import { z } from 'zod';

export const logoutSchema = z.object({
  refreshToken: z.string().optional(),
});

export type LogoutInput = z.infer<typeof logoutSchema>;
```

上面的注册 Schema 限制名称和密码长度。

邮箱先去掉首尾空格并转成小写，再检查格式。

登录只检查请求格式，密码是否正确由 AuthService 判断。

## 验证访问令牌并查询当前用户

新建 `src/auth/jwt-auth.provider.ts`：

```ts
import {
  AuthenticationRegistry,
  JwtBearerProvider,
  type JwtClaims,
} from '@nestjs/authentication';
import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../common/types/auth-user.js';
import { UsersService } from './users.service.js';

@Injectable()
export class JwtAuth extends JwtBearerProvider<AuthUser> {
  constructor(
    private readonly users: UsersService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }

  protected async validate(
    claims: JwtClaims,
  ): Promise<AuthUser | null> {
    if (!claims.sub) {
      return null;
    }

    const user = this.users.findById(claims.sub);

    if (!user) {
      return null;
    }

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    };
  }
}
```

全局认证守卫收到 `Authorization: Bearer <token>` 后，会把令牌交给已注册的 Provider 验证。

签名、有效期、签发者和接收方由 `JwtBearerProvider` 检查。

验证通过后，`validate()` 根据 `claims.sub` 查询当前用户。

返回 `null` 表示用户已不存在或没有身份，令牌会被拒绝。

这里每次都重新查用户。

用户被删除以后，旧访问令牌还没过期也不能继续访问。

## 认证控制器和模块

新建 `src/auth/auth.controller.ts`：

```ts
import { CurrentUser, Public } from '@nestjs/authentication';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
} from '@nestjs/common';
import type { AuthUser } from '../common/types/auth-user.js';
import { AuthService } from './auth.service.js';
import {
  loginSchema,
  type LoginInput,
} from './dto/login.schema.js';
import {
  logoutSchema,
  type LogoutInput,
} from './dto/logout.schema.js';
import {
  refreshTokenSchema,
  type RefreshTokenInput,
} from './dto/refresh-token.schema.js';
import {
  registerSchema,
  type RegisterInput,
} from './dto/register.schema.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  register(
    @Body({ schema: registerSchema })
    input: RegisterInput,
  ) {
    return this.authService.register(input);
  }

  @Public()
  @HttpCode(200)
  @Post('login')
  login(
    @Body({ schema: loginSchema })
    input: LoginInput,
  ) {
    return this.authService.login(input);
  }

  @Public()
  @HttpCode(200)
  @Post('refresh')
  refresh(
    @Body({ schema: refreshTokenSchema })
    input: RefreshTokenInput,
  ) {
    return this.authService.refresh(input.refreshToken);
  }

  @HttpCode(200)
  @Post('logout')
  logout(
    @Body({ schema: logoutSchema })
    input: LogoutInput,
  ) {
    return this.authService.logout(input.refreshToken);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser): AuthUser {
    return user;
  }
}
```

上面的 `@Public()` 让注册、登录和刷新可以匿名访问。

登出和获取当前用户没有 `@Public()`，请求必须携带有效访问令牌。

`@CurrentUser()` 取出认证守卫已经验证并查询出的用户对象。

新建 `src/auth/auth.module.ts`：

```ts
import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuth } from './jwt-auth.provider.js';
import { UsersService } from './users.service.js';

@Module({
  controllers: [AuthController],
  providers: [UsersService, AuthService, JwtAuth],
  exports: [AuthService],
})
export class AuthModule {}
```

上面的 AuthModule 把 `UsersService` 和 `JwtAuth` 放在同一个模块中。

`JwtAuth` 构造时把自身注册到全局认证仓库。

## 在根模块启用认证

打开 `src/app.module.ts`，导入认证模块和 `AuthModule`：

```ts
import {
  AuthenticationModule,
  type Duration,
} from '@nestjs/authentication';
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { RoomsModule } from './rooms/rooms.module.js';

@Module({
  imports: [
    AuthenticationModule.forRootAsync({
      useFactory: () => {
        const key = process.env.JWT_SECRET;

        if (!key || Buffer.byteLength(key) < 32) {
          throw new Error('JWT_SECRET 至少需要 32 字节');
        }

        return {
          accessToken: {
            key,
            issuer: 'meeting-api',
            audience: 'meeting-api-web',
            ttl: '15m' as Duration,
          },
          refreshToken: {
            ttl: '7d' as Duration,
            absoluteTtl: '30d' as Duration,
          },
          allowInMemoryStorage: true,
        };
      },
    }),
    AuthModule,
    RoomsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

上面的认证配置把 `accessToken.ttl` 设置为 15 分钟。

访问令牌寿命短，泄露后的影响时间也短。

`refreshToken.ttl` 控制单个刷新令牌的有效期。

`absoluteTtl` 控制整条刷新令牌家族最长能持续多久。

`allowInMemoryStorage` 只适合当前教学应用。

它让刷新令牌保存在单进程内存中，应用重启后全部失效。

生产环境需要数据库或 Redis 存储。

## 把会议室接口切换到真实认证

打开 `src/rooms/rooms.module.ts`，删除 `DemoAuthGuard` 的导入和 Provider：

```ts
import { Module } from '@nestjs/common';
import { RoomsController } from './rooms.controller.js';
import { ROOMS_OPTIONS, RoomsService } from './rooms.service.js';

@Module({
  controllers: [RoomsController],
  providers: [
    RoomsService,
    {
      provide: ROOMS_OPTIONS,
      useValue: { maxCapacity: 50 },
    },
  ],
  exports: [RoomsService],
})
export class RoomsModule {}
```

可以删除不再使用的 `src/rooms/demo-auth.guard.ts`。

打开 `src/rooms/rooms.controller.ts`，删除 `UseGuards` 和 `DemoAuthGuard` 的导入。

再导入公开标记：

```ts
import { Public } from '@nestjs/authentication';
```

上面的 `Public` 导入完成后，给四个只读方法加上 `@Public()`：

```ts
  @Public()
  @Header('cache-control', 'no-store')
  @Get()
  list(
    @Query({ schema: queryRoomsSchema })
    query: QueryRoomsDto,
  ): Room[] {
    return this.roomsService.list(query);
  }

  @Public()
  @Header('cache-control', 'no-store')
  @Get('available')
  available(@Res({ passthrough: true }) response: NodeResponse): Room[] {
    const rooms = this.roomsService.list({ status: 'available' });
    response.setHeader('x-result-count', String(rooms.length));
    return rooms;
  }

  @Public()
  @Get('export.csv')
  exportCsv(@Res() response: NodeResponse) {
    const rows = this.roomsService
      .list()
      .map((room) => `${room.id},${room.name}`);

    response.setHeader('content-type', 'text/csv; charset=utf-8');
    response.setHeader(
      'content-disposition',
      'attachment; filename="rooms.csv"',
    );
    response.end(`id,name\n${rows.join('\n')}`);
  }

  @Public()
  @Get(':id')
  findOne(@Param('id') id: string): Room {
    return this.roomsService.findOne(id);
  }
```

创建、替换、修改和删除方法去掉原来的 `@UseGuards(DemoAuthGuard)`。

这些方法没有 `@Public()`，认证守卫会要求有效 Bearer 令牌。

创建方法保留 Schema、Location 和普通返回：

```ts
  @Post()
  create(
    @Body({ schema: createRoomSchema })
    dto: CreateRoomDto,
    @Res({ passthrough: true }) response: NodeResponse,
  ): Room {
    const room = this.roomsService.create(dto);
    response.setHeader('Location', `/rooms/${room.id}`);
    return room;
  }
```

上面的创建方法保留原有参数，原来导入的 `DemoAuthGuard` 和 `UseGuards` 不再使用。

应用默认的根接口也加上 `@Public()`：

```ts
import { Public } from '@nestjs/authentication';
import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Public()
  @Get()
  getHello() {
    return this.appService.getHello();
  }
}
```

上面的 `@Public()` 标记让全局认证守卫不会挡住默认问候接口。

![内存版本中用户服务、认证模块和全局守卫的连接关系](../assets/0326-1-memory-auth-wiring.svg)

*图 2：认证模块启动时注册 Provider，请求进来后验证令牌，再把 `AuthUser` 交给控制器。*

### 启动前设置签名密钥

访问令牌使用 HS256 签名，密钥至少需要 32 字节。

在启动应用的终端中设置开发密钥：

```bash
export JWT_SECRET='meeting-api-development-secret-2026'
pnpm start:dev
```

上面的命令设置环境变量，再用同一环境启动开发进程。

已经运行的开发进程不会自动读取新变量。

修改环境变量后需要按一次 `Ctrl+C`，再重新启动。

密钥泄漏以后，攻击者可以伪造访问令牌。

生产环境要从密钥管理工具读取，并保证所有实例使用同一个密钥。

## 注册、登录并访问当前用户

注册一个用户：

```bash
curl -i -X POST http://localhost:3000/auth/register \
  -H 'content-type: application/json' \
  -d '{"name":"小周","email":"zhou@example.com","password":"{{SECRET_g8jm4w2k}}"}'
```

上面的注册请求响应状态为 201。

响应体包含 `accessToken`、`refreshToken`、`expiresIn`、`tokenType` 和 `user`。

令牌字符串每次签发都会变化，不要把真实令牌提交到 Git 或贴到公开日志。

把响应中的 `accessToken` 临时放进终端变量：

```bash
TOKEN='这里粘贴 accessToken'
```

上面的 `TOKEN` 变量赋值后，携带访问令牌请求当前用户：

```bash
curl -i http://localhost:3000/auth/me \
  -H "authorization: Bearer $TOKEN"
```

响应体只包含 `id`、`name`、`email` 和 `role`，没有 `passwordHash`。

不带令牌再次请求：

```bash
curl -i http://localhost:3000/auth/me
```

上面的匿名 `/auth/me` 请求返回 401。

读取会议室列表允许匿名：

```bash
curl -i http://localhost:3000/rooms
```

上面的会议室列表请求返回 200。

不带令牌创建会议室：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -d '{"name":"星河厅","capacity":10}'
```

上面的匿名创建请求返回 401。

携带令牌创建：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -H "authorization: Bearer $TOKEN" \
  -d '{"name":"星河厅","capacity":10}'
```

上面的带令牌创建请求返回 201，并返回新会议室对象。

查询接口公开，写接口需要登录。

这符合本章的访问策略。

### 登录、刷新和登出

用刚注册的邮箱和密码登录：

```bash
curl -i -X POST http://localhost:3000/auth/login \
  -H 'content-type: application/json' \
  -d '{"email":"zhou@example.com","password":"{{SECRET_g8jm4w2k}}"}'
```

上面的登录请求返回 200 和新的一对令牌。

密码错误时，同一接口返回 401“邮箱或密码错误”。

重复注册同一邮箱返回 409“该邮箱已注册”。

把已有刷新令牌放进变量：

```bash
REFRESH_TOKEN='这里粘贴 refreshToken'
```

上面的 `REFRESH_TOKEN` 变量赋值后，调用刷新接口：

```bash
curl -i -X POST http://localhost:3000/auth/refresh \
  -H 'content-type: application/json' \
  -d "{\"refreshToken\":\"$REFRESH_TOKEN\"}"
```

上面的刷新请求返回新的访问令牌、刷新令牌和过期时间。

刷新令牌只能使用一次。

再次提交旧的 `REFRESH_TOKEN` 会得到 401。

重复使用意味着可能有两方持有同一令牌，服务端会撤销整条令牌家族。

带访问令牌登出：

```bash
curl -i -X POST http://localhost:3000/auth/logout \
  -H 'content-type: application/json' \
  -H "authorization: Bearer $TOKEN" \
  -d "{\"refreshToken\":\"$REFRESH_TOKEN\"}"
```

上面的登出请求返回 200 和 `{"success":true}`。

登出会撤销对应的刷新令牌。

已经签发的访问令牌会继续有效到过期时间，访问令牌寿命被设置为 15 分钟。

## 常见失败与恢复

启动时报 `JWT_SECRET 至少需要 32 字节`，说明环境变量没有设置或长度不足。

设置更长的密钥，在同一个终端重新启动。

访问令牌过期后返回 401，用刷新令牌调用 `/auth/refresh`。

刷新也返回 401，重新登录。

访问受保护接口仍然收到旧的 401，检查是否真的替换了新的访问令牌。

注册返回 409，说明邮箱已经存在。

登录返回 401，邮箱和密码至少有一项不正确。

不要把“邮箱不存在”和“密码错误”拆成两种响应，以免泄露账号是否存在。

应用重启后，内存用户和刷新令牌全部消失。

之前的令牌会失效。

`allowInMemoryStorage` 和内存 `UsersService` 都只用于这一章的教学演示。

持久化版本会在实战篇接入 PostgreSQL、Prisma 和 Redis。

## 本章小结

现在 API 已经有注册、登录、刷新令牌、登出和受保护接口。

密码使用 `PasswordHasher` 保存哈希。

访问令牌使用短时 JWT，刷新令牌轮换并保存哈希。

`JwtAuth` 验证令牌后按用户 ID 查询当前用户。

全局认证守卫默认阻止匿名访问，公开接口显式加 `@Public()`。

`@CurrentUser()` 把已验证用户交给业务代码。

原来自定义的 `x-user-id` 请求头已经彻底移除。

入门篇到这里形成了完整闭环：创建项目、声明路由、接收参数、拆分 Service、组织 Module、注入 Provider、检查权限、校验输入、记录耗时、统一错误、完成 CRUD 和接入真实认证。

## 参考链接

- [@nestjs/authentication](https://github.com/nestjs/authentication#readme)
- [NestJS Authentication](https://docs.nestjs.com/security/authentication)
- [NestJS Authorization](https://docs.nestjs.com/security/authorization)
- [NestJS Guards](https://docs.nestjs.com/guards)
- [RFC 7519: JSON Web Token](https://www.rfc-editor.org/rfc/rfc7519)
- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
