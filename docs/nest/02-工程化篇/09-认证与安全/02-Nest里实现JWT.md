# 09.02 在 Nest 里实现 JWT

用户在登录接口拿到 token，下一步就是把 token 带进业务请求。Nest 要回答三个问题：token 是谁签的，内容有没有过期，验签之后把用户放到哪里。

这一节只跑 JWT 主线，统一使用 `NodeAdapter`。登录校验、注册建号和 refresh 轮换分别放在 09.03 与 09.06，这里先把“签发凭证”和“识别身份”这一段接通。

## JWT 从登录到受保护接口

一次完整的访问要经过五个动作：

1. 客户端用邮箱和密码请求 `POST /api/auth/login`。
2. 服务端核对密码，签发 access token 和 refresh token。
3. 客户端保存令牌，访问业务接口时带上 `Authorization: Bearer <access>`。
4. `JwtStrategy` 验签，检查令牌类型，再按 `sub` 查询用户。
5. 业务代码从 `request.user` 读取当前用户。

JWT 只负责第 4 步的“这张令牌确实由服务端签发，内容没有被改过”。用户是否仍然存在、角色是否被撤销，仍然要查数据库或缓存。

![图 09.02-1 jwt.io 调试器把 JWT 拆成 header、payload、signature](../../assets/0902-1-jwt-debugger.png)

> **图 09.02-1** 左边是编码后的 token，右边是解码出的 header 和 payload；签名用来验证前两段没有被改过。图源：[jwt.io Debugger](https://jwt.io/#debugger-io)

一次完整访问的时序如下：

```mermaid
sequenceDiagram
  participant C as 客户端
  participant A as AuthController
  participant S as JwtStrategy
  participant U as UsersService
  participant B as 业务接口

  C->>A: POST /api/auth/login
  A-->>C: access + refresh
  C->>B: GET /api/bookings/mine<br/>Bearer access
  B->>S: 全局 JwtAuthGuard
  S->>S: 验签 + 检查 type=access
  S->>U: findById(payload.sub)
  U-->>S: 当前用户
  S->>B: request.user
  B-->>C: 200 当前用户的预订
```

图里的顺序很关键。验签只证明令牌来自本服务，查库才决定这个用户现在还能不能访问。

## 签发和验签

先安装 JWT 与 Passport 依赖：

```bash
pnpm add @nestjs/jwt@12.0.5 @nestjs/passport@12.0.0 passport@0.7.0 passport-jwt@4.0.1
pnpm add -D @types/passport-jwt@4.0.1
```

`@nestjs/jwt` 负责签发和校验，`passport-jwt` 负责把 `Authorization` 头里的 Bearer token 取出来。两者分开，后面更换认证方式时不用改业务代码。

模块里不配置默认密钥。这个项目要签 access 和 refresh 两种令牌，密钥不同，显式传入更不容易混：

```ts
// src/modules/auth/auth.module.ts（节选）
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtStrategy } from './jwt.strategy.js';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.register({}),
    UsersModule,
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy],
  exports: [AuthService],
})
export class AuthModule {}
```

`JwtModule.register({})` 表示模块只提供 `JwtService`，不提供默认密钥。签发时漏传 `secret` 会立即报错，不会悄悄用另一把钥匙签出可用令牌。

验签用到的两个类型放在公共类型文件里，策略和守卫都从这里导入：

```ts
// src/common/types/auth-user.ts
import type { Role } from '../enums.js';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface JwtPayload {
  sub: string;
  email: string;
  type: 'access' | 'refresh';
  jti?: string;
  familyId?: string;
  iat?: number;
  exp?: number;
}
```

`AuthUser` 只装可以公开的字段，`passwordHash` 不进来。`JwtPayload` 里的 `jti` 和 `familyId` 是 refresh 专用，access token 不会带；09.06 会用到它们。

策略类只做“验签、检查类型、加载用户”三件事：

```ts
// src/modules/auth/jwt.strategy.ts
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import passportJwt from 'passport-jwt';
import type { AuthUser, JwtPayload } from '../../common/types/auth-user.js';
import { UsersService } from '../users/users.service.js';

const { ExtractJwt, Strategy } = passportJwt;

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly users: UsersService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('jwt.accessSecret'),
      algorithms: ['HS256'],
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    if (payload.type !== 'access') {
      throw new UnauthorizedException('token 类型不正确');
    }

    const user = await this.users.findById(payload.sub);
    if (!user) {
      throw new UnauthorizedException('用户不存在或已被删除');
    }

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    };
  }
}
```

`algorithms: ['HS256']` 是算法白名单，防止实现接受 `none` 或另一种算法。`ignoreExpiration: false` 让过期令牌直接失败。

`payload.type !== 'access'` 用来挡住 refresh token。两种令牌都由本服务签名，如果不检查类型，有效期 7 天的 refresh 就能直接访问业务接口。

`validate` 返回的对象会由 Passport 挂到 `request.user`。这里只返回公开字段，`passwordHash` 不进入请求上下文，也不会被日志和下游服务看到。

## 把身份挂到 request.user

不要在每个 controller 上重复写守卫。把 `JwtAuthGuard` 注册成全局守卫，默认所有接口都要登录：

```ts
// src/common/guards/jwt-auth.guard.ts
import { type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  override canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    return isPublic ? true : super.canActivate(context);
  }
}
```

`getAllAndOverride` 先查方法，再查类。这样 `@Public()` 既能标在单个路由上，也能标在整个 controller 上。

在 `AppModule` 注册：

```ts
// src/app.module.ts（节选）
import { APP_GUARD } from '@nestjs/core';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard.js';

providers: [
  {
    provide: APP_GUARD,
    useClass: JwtAuthGuard,
  },
]
```

`APP_GUARD` 的注册顺序就是执行顺序。后面加入角色守卫时，认证必须排在授权前面，否则授权守卫拿到的是 `undefined` 的 `request.user`。

公开接口挂 `@Public()`。controller 取当前用户时用自定义装饰器，不直接碰 `Request`：

```ts
// src/common/decorators/current-user.decorator.ts
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { AuthUser } from '../types/auth-user.js';

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser | undefined =>
    ctx.switchToHttp().getRequest<{ user?: AuthUser }>().user,
);
```

装饰器把“从哪里取用户”收在一处。以后身份来源改成别的方案，业务 controller 的写法不变。

业务接口只关心当前用户是谁：

```ts
// src/modules/bookings/bookings.controller.ts（节选）
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get('mine')
  findMine(@CurrentUser() user: AuthUser) {
    return this.bookings.findByUser(user.id);
  }
}
```

`findMine` 没有手动验 token。全局守卫验完，`JwtStrategy` 把用户写入 `request.user`，controller 直接取 `user.id`。

## 失败路径和检查点

JWT 的 401 通常只来自几类原因。先看响应里的 `message`，再查对应位置：

| 现象 | 原因 | 先查什么 |
| --- | --- | --- |
| `Unauthorized`，没有自定义文案 | 请求没带 token，或 Bearer 前缀写错 | `Authorization` 头是否存在，格式是不是 `Bearer <token>` |
| `token 类型不正确` | 把 refresh 当成 access 使用 | 前端保存令牌时是否存反，签发时 `type` 是否写对 |
| `用户不存在或已被删除` | 验签通过，但数据库里查不到 `sub` | 用户是否被删，令牌是否来自另一套数据库 |
| `invalid signature` | access 密钥不一致，或令牌被改过 | 环境变量、密钥轮换、代理是否改写了请求头 |
| `jwt expired` | access 超过 15 分钟 | 前端是否在 401 后调用刷新接口 |

大部分“登录成功，下一个请求 401”多半是请求没带凭证，守卫本身没错。用 curl 手动打一次，比反复读守卫代码更快：

```bash
# 1) 登录拿 access token
TOKEN=$(curl -s -X POST http://127.0.0.1:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@example.com","password":"Passw0rd!""}' \
  | jq -r '.data.accessToken')

# 2) 带 access token 访问受保护接口
curl -s -H "Authorization: Bearer $TOKEN" \
  http://127.0.0.1:3000/api/bookings/mine | jq
# 预期：200，返回当前用户的预订数组

# 3) 不带 token
curl -s -o /dev/null -w '%{http_code}\n' \
  http://127.0.0.1:3000/api/bookings/mine
# 预期：401

# 4) 验证 refresh 不能冒充 access
REFRESH=$(curl -s -X POST http://127.0.0.1:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@example.com","password":"Passw0rd!""}' \
  | jq -r '.data.refreshToken')

curl -s -o /dev/null -w '%{http_code}\n' \
  -H "Authorization: Bearer $REFRESH" \
  http://127.0.0.1:3000/api/bookings/mine
# 预期：401
```

以上命令依赖示例工程的登录接口和测试账号。第 3 步返回 401、第 4 步返回 401，才说明全局守卫和令牌类型检查都在工作。

JWT 签发后，在过期前一直有效。提前撤销要额外引入状态：黑名单、用户版本号，或者短 access 加 refresh 轮换。本项目采用最后一种，09.06 会把 Redis 台账、轮换和重放检测写完整。

<!-- chapter-nav:start -->
---

← [09.01 两种登录状态保存方式：JWT、Session](01-两种登录状态保存方式：JWT、Session.md) · [返回教程目录](../../README.md) · [09.03 PostgreSQL、Prisma 8 与 JWT 实现登录注册](03-PostgreSQL+Prisma8+JWT实现登录注册.md) →
<!-- chapter-nav:end -->
