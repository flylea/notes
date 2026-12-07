# 09.07 使用 Passport 做身份认证

上一节已经手写过 JWT 验签。

项目变大后，Google、GitHub、微信等登录方式会越来越多。每接一种登录，都要重复写“取 token、验签、把用户挂到 request”这套流程。

Passport 把这段流程抽成策略（Strategy）。Nest 再用 Guard 调策略。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a61d415919c94c6287c2a2f92a215859~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1484&h=1814&s=352175&e=png&b=fefefe)

## 安装和注册

```bash
pnpm add @nestjs/passport@12.0.0 passport@0.7.0 passport-jwt@4.0.1
pnpm add -D @types/passport-jwt
```

这段命令安装 Passport、JWT 策略和对应的类型声明。

在 `AuthModule` 里注册：

```ts
// src/auth/auth.module.ts
import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { JwtStrategy } from './jwt.strategy.js';

@Module({
  imports: [PassportModule.register({ defaultStrategy: 'jwt' })],
  providers: [JwtStrategy],
  exports: [PassportModule],
})
export class AuthModule {}
```

`defaultStrategy: 'jwt'` 表示默认用名为 `jwt` 的策略。策略名要和 `PassportStrategy` 的配置一致。

## 写 JWT 策略

```ts
// src/auth/jwt.strategy.ts
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import {
  ExtractJwt,
  Strategy,
} from 'passport-jwt';

interface AccessPayload {
  sub: string;
  email: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
    });
  }

  validate(payload: AccessPayload) {
    return {
      userId: payload.sub,
      email: payload.email,
    };
  }
}
```

`ExtractJwt.fromAuthHeaderAsBearerToken()` 只从 `Authorization: Bearer <token>` 里取 token。

`validate` 返回的对象会挂到 `request.user`。控制器里可以直接读 `@Req() req` 或自定义参数装饰器。

## 写 Guard

```ts
// src/auth/jwt-auth.guard.ts
import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}
```

这个 Guard 继承 Passport 的 `AuthGuard`，策略名要和上面注册的一致。

控制器上挂 Guard：

```ts
// 片段：src/bookings/bookings.controller.ts
@UseGuards(JwtAuthGuard)
@Get('mine')
findMine(@CurrentUser() user: CurrentUser) {
  return this.bookings.findByUser(user.userId);
}
```

这段代码只声明需要登录，取 token、验签和挂用户都由 Guard 完成。

没带 token、token 过期、签名不对，Guard 都会返回 401。控制器不需要自己判断。

## 常见错误

启动后请求受保护接口，出现：

```text
Unknown authentication strategy "jwt"
```

说明策略没有被注册。检查 `JwtStrategy` 是否在模块的 `providers` 里，`PassportModule` 是否导入。

如果返回 401 但 token 看起来没过期，检查 `secretOrKey` 和签发时用的是不是同一个密钥。

前端仍然把 token 放在 `Authorization` 头里。Passport 只是后端换了读取方式，接口契约没有变。

## 参考链接

- [Nest 认证](https://docs.nestjs.com/security/authentication)：Passport 和 Guard。
- [Passport JWT](https://www.passportjs.org/packages/passport-jwt/)：JWT 策略配置。
- [Nest Passport](https://docs.nestjs.com/recipes/passport)：策略和 Guard 的接入方式。

<!-- chapter-nav:start -->
---

← [09.06 基于 access token 与 refresh token 的登录续期](./091-基于access_token和refresh_token的登录续期.md) · [返回教程目录](./README.md) · [09.08 实现单点登录](./093-单点登录.md) →
<!-- chapter-nav:end -->
