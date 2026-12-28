# 实战：注册、登录、Token 与受保护接口

上一章的内存版会议室 CRUD 已经能跑，但写接口仍然靠请求头里的 `x-user-id` 模拟身份。
这个请求头谁都可以伪造，删掉它并不代表用户已经登录，带上它也不代表请求一定来自某个真实用户。

这一章接入 NestJS 官方的 `@nestjs/authentication`，完成注册、登录、刷新令牌、登出和受保护接口。
用户和令牌仍然先保存在内存里，但密码哈希、访问令牌和刷新令牌都由认证模块按标准做法处理。

## 为什么需要访问令牌和刷新令牌

第 2 章已经讲过 session 和 JWT 的区别，也讲了认证与授权各自解决什么问题。
这里把 JWT 这条线单独拿出来，接到会议室 API 的登录流程上。

基本所有网站都有登录功能，登录之后再次请求依然是登录状态。
但 HTTP 是无状态的，也就是说上一次请求和下一次请求之间没有任何关联。
为了让后续请求知道自己是谁，客户端要在每次请求里带上一份身份证明。
JWT 就是这样一段放在请求头里的字符串，服务端验证签名和有效期后，就知道它属于哪个用户。

前面我们实现了基于 JWT 的登录，流程是这样的：登录认证通过之后，把用户信息放到 JWT 里返回：

![](../assets/nest-ref/e48918fff178.png)

*图 1：参考教程里的 JWT 登录流程，登录成功后返回访问令牌。*

访问接口的时候带上 JWT，在 Guard 里取出来判断是否有效，有效的话才能继续访问：

![](../assets/nest-ref/6002649e0928.png)

*图 2：参考教程在 Guard 里校验 JWT，通过后把用户信息交给后续处理。*

但是这样有个问题：
JWT 是有有效期的，参考教程里设置的过期时间比较长，实际上为了安全考虑会设置得很短，比如 15 分钟或 30 分钟。
这时候用户正在访问系统的某个页面，下一次请求却收到 401，页面提示要重新登录。
体验是不是就很差？

为了解决这个问题，服务端一般会返回两个 token：access_token 和 refresh_token。
access_token 就是用来认证用户身份的，之前我们返回的就是这个 token。
而 refresh_token 是用来刷新 token 的，服务端会返回新的 access_token 和 refresh_token。
也就是这样的流程：

登录成功之后，返回两个 token：

![](../assets/nest-ref/7c07f394c037.png)

*图 3：参考教程登录成功时同时签发 access_token 和 refresh_token。*

access_token 用来做登录鉴权：

![](../assets/nest-ref/47816d0bd0df.png)

*图 4：业务请求携带 access_token，由服务端校验。*

而 refresh_token 用来刷新，拿到新 token：

![](../assets/nest-ref/9bfc15decd19.png)

*图 5：access_token 过期后，用 refresh_token 换取一对新令牌。*

参考教程里 access_token 设置 30 分钟过期，refresh_token 设置 7 天过期。
这样 7 天内，如果 access_token 过期了，那就可以用 refresh_token 刷新下，拿到新 token。

只要不超过 7 天未访问系统，就可以一直是登录状态，可以续签，不需要频繁登录。
如果超过 7 天未访问系统，那 refresh_token 也就过期了，这时候就需要重新登录了。

想想你常用的 app，登录过几次？
常用的 app 基本不用每次进来都重新登录。
如果超过一段时间没使用这个 app，是不是又会让你重新登录了？
一般 app 里用的就是这种双 token 来做登录鉴权。
本章沿用这个思路，只是 token 的签发、校验和轮换交给 `@nestjs/authentication`。

## 为什么要抽成认证 Provider

参考教程后面又介绍了 Passport。
它先把身份认证抽象成一组可替换的策略类。
不同认证方式虽然逻辑不同，但做的事情很类似：

- 用户名密码登录从 request 的 body 里取出用户名和密码来认证。
- JWT 从 request 的 `Authorization` 请求头里取出 token 来认证。

不同策略都会从 request 里取一些信息来认证，认证通过后把 user 信息放到 request.user 上。

![](../assets/nest-ref/753f820d4e02.webp)

*图 6：参考教程用 Passport 的本地用户名密码策略演示“从请求取凭证并认证”的思路。*

![](../assets/nest-ref/f835078e71a8.webp)

*图 7：参考教程的 JWT 策略同样从请求头取令牌，认证后返回 user。*

这个封装思路理解了，再看当前版本的第一方认证方案就很容易明白。
2026 基线使用 NestJS 官方的 `@nestjs/authentication` 1.1.0。
它提供 `PasswordHasher`、`TokenService`、`JwtBearerProvider`、全局认证守卫，以及 `@Public()`、`@CurrentUser()` 装饰器。

`JwtBearerProvider` 就是一个认证 Provider，负责验证 Bearer 访问令牌并返回用户对象。
当前的认证模块默认注册全局守卫，没有标记 `@Public()` 的路由都需要有效访问令牌。
所以这一章不再把 Passport 或 `@nestjs/jwt` 接进主线，也不自己拼一份刷新令牌表。

先看整个流程里各对象的分工：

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

客户端只跟 Controller 打交道。
Controller 把注册、登录、刷新和登出请求交给 `AuthService`。

`AuthService` 用 `UsersService` 找用户，用 `PasswordHasher` 处理密码，用 `TokenService` 处理令牌。
受保护请求进入 Controller 之前，先由全局认证守卫和 `JwtBearerProvider` 验证身份。

## 安装认证包并准备用户类型

在 `meeting-api` 项目根目录安装认证包：

```bash
pnpm add @nestjs/authentication@1.1.0
```

安装完成后，新建 `src/common/types/auth-user.ts`：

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

`AuthUser` 是验证通过以后交给业务代码的用户信息。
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

`UsersService` 用 `Map` 保存用户，`UserRow` 包含 `passwordHash`，只能在服务端内部使用。
控制器返回用户信息时，必须重新挑选 `id`、`email`、`name` 和 `role`。

不要直接把 `UserRow` 返回给客户端，否则密码哈希会跟着 JSON 一起出去。
邮箱查找前统一去掉首尾空格并转成小写，避免 `Zhou@example.com` 和 `zhou@example.com` 被当成两个账号。

## 定义认证请求 Schema

参考教程在用户模块里用 DTO 接收登录参数。
这里继续用 Zod 4，把注册和登录要传的字段先固定下来。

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

注册 Schema 限制名称、邮箱和密码。
邮箱先去掉首尾空格并转成小写，再检查格式。
密码要求 8 到 72 位，并且同时包含字母和数字。
限制最大长度是为了避免有人提交超长字符串拖慢哈希计算。

新建 `src/auth/dto/login.schema.ts`：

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

登录只检查请求格式是否齐全，密码是否正确由 `AuthService` 判断。
登录时不暴露“邮箱不存在”还是“密码错误”，两种失败走同一个 401 响应。

新建 `src/auth/dto/refresh-token.schema.ts`：

```ts
import { z } from 'zod';

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1),
});

export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
```

刷新接口接收一个非空的 `refreshToken` 字符串，令牌本身是否有效由 `TokenService` 判断。

新建 `src/auth/dto/logout.schema.ts`：

```ts
import { z } from 'zod';

export const logoutSchema = z.object({
  refreshToken: z.string().optional(),
});

export type LogoutInput = z.infer<typeof logoutSchema>;
```

登出时 `refreshToken` 可以先省略，这样客户端只清理本地状态也能调用成功。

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

`register()` 先检查邮箱是否已经使用，再调用 `PasswordHasher.hash()` 计算慢哈希。
`PasswordHasher` 默认使用 `node:crypto` 的 scrypt，数据库里保存的是哈希，不是明文密码。
`login()` 对用户不存在和密码错误返回同一个 401，避免通过响应内容判断某个邮箱是否注册过。

调用 `PasswordHasher.verify()` 时即使没找到用户也把 `user?.passwordHash` 传进去，认证包会拿一个假哈希做同样耗时的校验，减少响应时间泄露。
`needsRehash()` 用来在算法参数升级以后更新旧哈希，下一次登录就能平滑迁移。

`TokenService.issue()` 返回访问令牌、刷新令牌和访问令牌的有效秒数。
响应里的 `tokenType: 'Bearer'` 告诉客户端怎样放进 `Authorization` 请求头。
`TokenService.refresh()` 每次返回一对新令牌，旧的刷新令牌只能使用一次。

`TokenService.revoke()` 撤销对应的刷新令牌家族，也就是让这次登录派生出来的所有刷新令牌失效。
返回用户信息时只挑选公开字段，不把 `UserRow` 里的 `passwordHash` 带出去。

## 用 Provider 验证访问令牌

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
这里每次都重新查用户，用户被删除以后，旧访问令牌还没过期也不能继续访问。

这也说明访问令牌里不适合长期保存角色之类的可变信息，需要实时的用户字段时，就像这里一样查询当前用户。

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

`@Public()` 让注册、登录和刷新可以匿名访问。
登出和获取当前用户没有 `@Public()`，请求必须携带有效访问令牌。
`@CurrentUser()` 取出认证守卫已经验证并查询出的用户对象。
注意全局认证守卫默认要求登录，新加的公开关口一定要显式标 `@Public()`，否则会被 401 拦住。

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

`AuthModule` 把 `UsersService` 和 `JwtAuth` 放在同一个模块中。
`JwtAuth` 在构造时把自身注册到全局认证仓库，这样全局守卫就能找到 Bearer 令牌的校验逻辑。

## 在根模块启用认证

打开 `src/app.module.ts`，加上认证模块，并保留第 11 章注册的全局 Interceptor 和 Filter：

```ts
import {
  AuthenticationModule,
  type Duration,
} from '@nestjs/authentication';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { LoggingInterceptor } from './common/logging.interceptor.js';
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
  providers: [
    AppService,
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },
  ],
})
export class AppModule {}
```

认证配置把 `accessToken.ttl` 设置为 15 分钟。
访问令牌寿命短，泄露后的影响时间也短。
`refreshToken.ttl` 控制单个刷新令牌的有效期，这里设置为 7 天。

`absoluteTtl` 控制整条刷新令牌家族最长能持续多久，这里设置为 30 天。
`allowInMemoryStorage` 只适合当前教学应用，它让刷新令牌保存在单进程内存中，应用重启后全部失效。

生产环境需要数据库或 Redis 等持久化存储，不能把 `allowInMemoryStorage` 当成上线配置。

### 启动前设置签名密钥

访问令牌默认使用 HS256 签名，密钥至少需要 32 字节。
在启动应用的终端中生成并设置开发密钥：

```bash
export JWT_SECRET="$(openssl rand -base64 32)"
pnpm start:dev
```

这条命令在终端里生成一个随机密钥并导出为环境变量，再用同一环境启动开发进程。
已经运行的开发进程不会自动读取新变量，修改后需要按一次 `Ctrl+C` 再重新启动。
密钥泄漏以后，攻击者可以伪造访问令牌。
生产环境要从密钥管理工具读取，并保证所有实例使用同一个密钥。

## 把会议室接口切换到真实认证

打开 `src/rooms/rooms.module.ts`，删除 `DemoAuthGuard` 的导入和 Provider，容量配置仍然使用第 8 章和第 12 章的 `ROOM_LIMITS`：

```ts
import { Module } from '@nestjs/common';
import { RoomsController } from './rooms.controller.js';
import {
  ROOM_LIMITS,
  RoomsService,
  type RoomLimits,
} from './rooms.service.js';

@Module({
  controllers: [RoomsController],
  providers: [
    RoomsService,
    {
      provide: ROOM_LIMITS,
      useValue: { maxCapacity: 50 } satisfies RoomLimits,
    },
  ],
  exports: [RoomsService],
})
export class RoomsModule {}
```

可以删除不再使用的 `src/rooms/demo-auth.guard.ts`。
打开 `src/rooms/rooms.controller.ts`，删除 `UseGuards` 和 `DemoAuthGuard` 的导入，再导入公开标记：

```ts
import { Public } from '@nestjs/authentication';
```

给四个只读方法加上 `@Public()`：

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
  available(
    @Res({ passthrough: true }) response: NodeResponse,
  ): Room[] {
    const rooms = this.roomsService.list({ status: 'available' });
    response.setHeader('x-result-count', String(rooms.length));
    return rooms;
  }

  @Public()
  @Get('export.csv')
  exportCsv(@Res() response: NodeResponse): void {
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
创建方法保留 Schema、`Location` 和普通返回：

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

创建方法原来导入的 `DemoAuthGuard` 和 `UseGuards` 不再使用，记得一起删掉，否则 TypeScript 会提示未使用导入。
应用默认的根接口也要加上 `@Public()`：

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

`@Public()` 标记让全局认证守卫不会挡住默认问候接口。
根接口忘了标时，访问 `/` 也会得到 401，这属于全局守卫生效后的正常表现。

## 注册、登录并访问当前用户

注册一个用户：

```bash
curl -i -X POST http://localhost:3000/auth/register \
  -H 'content-type: application/json' \
  -d '{"name":"小周","email":"zhou@example.com","password":"{{SECRET_g8jm4w2k}}"}'
```

注册请求响应状态为 201。
响应体包含 `accessToken`、`refreshToken`、`expiresIn`、`tokenType` 和 `user`。
令牌字符串每次签发都会变化，不要把真实令牌提交到 Git，也不要贴到公开日志。
把响应中的 `accessToken` 临时放进终端变量：

```bash
TOKEN='这里粘贴 accessToken'
```

携带访问令牌请求当前用户：

```bash
curl -i http://localhost:3000/auth/me \
  -H "authorization: Bearer $TOKEN"
```

响应体只包含 `id`、`name`、`email` 和 `role`，没有 `passwordHash`。
不带令牌再次请求：

```bash
curl -i http://localhost:3000/auth/me
```

匿名 `/auth/me` 请求返回 401。
读取会议室列表允许匿名：

```bash
curl -i http://localhost:3000/rooms
```

会议室列表请求返回 200。
不带令牌创建会议室：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -d '{"name":"星河厅","capacity":10}'
```

匿名创建请求返回 401。
携带令牌创建：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -H "authorization: Bearer $TOKEN" \
  -d '{"name":"星河厅","capacity":10}'
```

带令牌创建请求返回 201，并返回新会议室对象。
查询接口公开，写接口需要登录，这符合本章的访问策略。

### 登录、刷新和登出

用刚注册的邮箱和密码登录：

```bash
curl -i -X POST http://localhost:3000/auth/login \
  -H 'content-type: application/json' \
  -d '{"email":"zhou@example.com","password":"{{SECRET_g8jm4w2k}}"}'
```

登录请求返回 200 和新的一对令牌。
密码错误时，同一接口返回 401“邮箱或密码错误”。
重复注册同一邮箱返回 409“该邮箱已注册”。
把已有刷新令牌放进变量：

```bash
REFRESH_TOKEN='这里粘贴 refreshToken'
```

调用刷新接口：

```bash
curl -i -X POST http://localhost:3000/auth/refresh \
  -H 'content-type: application/json' \
  -d "{\"refreshToken\":\"$REFRESH_TOKEN\"}"
```

刷新请求返回新的访问令牌、刷新令牌和过期时间。
刷新令牌只能使用一次。
再次提交旧的 `REFRESH_TOKEN` 会得到 401，重复使用意味着可能有两方持有同一令牌，服务端会撤销整条令牌家族。
带访问令牌登出：

```bash
curl -i -X POST http://localhost:3000/auth/logout \
  -H 'content-type: application/json' \
  -H "authorization: Bearer $TOKEN" \
  -d "{\"refreshToken\":\"$REFRESH_TOKEN\"}"
```

登出请求返回 200 和 `{"success":true}`。
登出会撤销对应的刷新令牌。
已经签发的访问令牌会继续有效到过期时间，访问令牌寿命被设置为 15 分钟。
如果真实项目要求“登出立即踢掉所有实例”，就要换成服务端 session 或维护访问令牌拒绝名单，这是另一个取舍。

## 常见失败与恢复

启动时报 `JWT_SECRET 至少需要 32 字节`，说明环境变量没有设置或长度不足。
设置更长的密钥，在同一个终端重新启动。
如果 `openssl` 命令找不到，可以按系统安装 OpenSSL，或者用其他方式生成 32 字节以上的随机字符串。

访问令牌过期后返回 401，用刷新令牌调用 `/auth/refresh`。
刷新也返回 401，重新登录。
访问受保护接口仍然收到旧的 401，检查是否真的替换了新的访问令牌。
已经访问过的公开接口突然 401，检查对应 Controller 方法有没有加 `@Public()`。

注册返回 409，说明邮箱已经存在。
登录返回 401，邮箱和密码至少有一项不正确。
不要把“邮箱不存在”和“密码错误”拆成两种响应，以免泄露账号是否存在。
某次刷新失败后连新的令牌也不能用，通常是旧刷新令牌被重复使用，认证模块已经撤销了整条令牌家族，重新登录即可。

应用重启后，内存用户和刷新令牌全部消失，之前的令牌会失效。
`allowInMemoryStorage` 和内存 `UsersService` 都只用于这一章的教学演示。
持久化版本会在后面的实战篇接入 PostgreSQL、Prisma 和 Redis。

参考教程用双 token 解决访问令牌过期后的无感刷新：access_token 短时有效，refresh_token 用于换取一对新令牌。
这一章使用 2026 基线的 `@nestjs/authentication` 完成同一套机制，密码由 `PasswordHasher` 保存为慢哈希。
访问令牌使用短时 JWT，刷新令牌单次使用并轮换，重复使用会撤销整条令牌家族。

`JwtAuth` 继承 `JwtBearerProvider`，验证令牌后按用户 ID 查询当前用户。
全局认证守卫默认阻止匿名访问，公开接口显式加 `@Public()`。
`@CurrentUser()` 把已验证用户交给业务代码，原来自定义的 `x-user-id` 请求头已经彻底移除。

入门篇到这里形成了完整流程：创建项目、声明路由、接收参数、拆分 Service、组织 Module、注入 Provider、检查权限、校验输入、记录耗时、统一错误、完成 CRUD 和接入真实认证。

接下来进入 [进阶篇](../02-进阶篇/README.md)，继续用同一个 `meeting-api` 处理配置、作用域、生命周期、日志、文档、WebSocket 和更多工程化问题。
