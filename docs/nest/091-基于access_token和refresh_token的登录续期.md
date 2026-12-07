# 09.06 基于 access token 与 refresh token 的登录续期

前面实现了 JWT 登录。

登录成功后，服务端把用户信息放进 JWT 返回：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/43cb79b2d63046e6856417489832c81f~tplv-k3u1fbpfcp-watermark.image)

访问接口时带上 JWT，Guard 验证通过才放行：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2b4ef812d409492d90ab8c9ac72ccefd~tplv-k3u1fbpfcp-watermark.image)

但 JWT 有有效期。

为了安全，access token 通常设置得很短，比如 30 分钟。

用户正在操作页面，接口突然返回 401，让他重新登录。

体验很差。

解决办法是双 token：

- access_token 用来认证身份。
- refresh_token 用来换新 token。

登录成功后，一次返回两个：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/88f3b502a99545b7ac05e74ea2283089~tplv-k3u1fbpfcp-watermark.image)

access 用于业务请求：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dae93c8a46d04169bc1c85fd387cd550~tplv-k3u1fbpfcp-watermark.image)

refresh 用于刷新：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/de50c9a6f381499182f4ffb49a0cad0c~tplv-k3u1fbpfcp-watermark.image)

access 设 30 分钟，refresh 设 7 天。

7 天内只要访问过系统，access 过期就自动刷新。

超过 7 天没访问，refresh 也过期，这时才需要重新登录。

常用 App 基本就是这个机制。

## 服务端怎么签两个 token

环境变量：

```bash
# .env
JWT_ACCESS_SECRET=replace-with-access-secret
JWT_REFRESH_SECRET=replace-with-refresh-secret
```

上面的 `.env` 把上一节的 `JWT_SECRET` 换成 `JWT_ACCESS_SECRET`，再加一个 `JWT_REFRESH_SECRET`。

这段 `.env` 里，两个 token 用不同密钥。

这样 refresh 拿去访问业务接口，验签就会失败。

签发和验证都显式传 secret，不依赖 `JwtModule` 的默认值。

在 `AuthService` 里签发：

```ts
// src/modules/auth/auth.service.ts
import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { RefreshTokenService } from './refresh-token.service.js';
import type { LoginInput } from './dto/login.schema.js';
import {
  UsersService,
  type UserRow,
} from '../users/users.service.js';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: string;
}

interface RefreshPayload {
  sub: string;
  type: 'refresh';
  jti: string;
}

@Injectable()
export class AuthService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;

  constructor(
    private readonly jwt: JwtService,
    private readonly users: UsersService,
    private readonly refreshTokens: RefreshTokenService,
    config: ConfigService,
  ) {
    this.accessSecret = config.getOrThrow<string>('JWT_ACCESS_SECRET');
    this.refreshSecret = config.getOrThrow<string>('JWT_REFRESH_SECRET');
  }

  async login(dto: LoginInput): Promise<TokenPair> {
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

    return this.issueTokens(user);
  }

  async issueTokens(user: UserRow): Promise<TokenPair> {
    const accessToken = await this.jwt.signAsync(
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

    const jti = randomUUID();

    const refreshToken = await this.jwt.signAsync(
      {
        sub: user.id,
        type: 'refresh',
        jti,
      },
      {
        secret: this.refreshSecret,
        expiresIn: '7d',
      },
    );

    await this.refreshTokens.save(jti, user.id);

    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: '30m',
    };
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    const payload = await this.verifyRefresh(refreshToken);
    const record = await this.refreshTokens.consume(payload.jti);

    if (!record || record.userId !== payload.sub) {
      throw new UnauthorizedException('refresh token 已失效，请重新登录');
    }

    const user = await this.users.findById(payload.sub);

    if (!user) {
      throw new UnauthorizedException('用户不存在');
    }

    try {
      return await this.issueTokens(user);
    } catch (error) {
      await this.refreshTokens
        .save(payload.jti, payload.sub)
        .catch(() => undefined);
      throw error;
    }
  }

  async logout(refreshToken: string): Promise<void> {
    const payload = await this.verifyRefresh(refreshToken);
    await this.refreshTokens.revoke(payload.jti, payload.sub);
  }

  private async verifyRefresh(token: string): Promise<RefreshPayload> {
    let payload: RefreshPayload;

    try {
      payload = await this.jwt.verifyAsync<RefreshPayload>(token, {
        secret: this.refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('refresh token 无效或已过期');
    }

    if (payload.type !== 'refresh') {
      throw new UnauthorizedException('token 类型不正确');
    }

    return payload;
  }
}
```

这段 `AuthService` 里，access 放 `sub`、`email` 和 `type`。

refresh 里放 `sub`、`type` 和 `jti`。

`jti` 是这条 refresh 的唯一 id。服务端用它在 Redis 里记录这一条 token 是否还存在。

`issueTokens` 生成 `jti` 后，马上调用 `save` 写入 Redis。不写这一步，后面的 `consume` 永远查不到记录。

刷新接口的 body 也要校验：

```ts
// src/modules/auth/dto/refresh.schema.ts
import { z } from 'zod';

export const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

export type RefreshInput = z.infer<typeof refreshSchema>;
```

`refreshSchema` 只接受一个非空字符串。refresh token 放在 body 里，不放在 URL 里，避免被日志和浏览器历史记录带走。

登录接口调用 `issueTokens`：

```ts
// src/modules/auth/auth.controller.ts
import {
  Body,
  Controller,
  HttpCode,
  Post,
} from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { Public } from '../../common/decorators/public.decorator.js';
import {
  type LoginInput,
  loginSchema,
} from './dto/login.schema.js';
import {
  type RefreshInput,
  refreshSchema,
} from './dto/refresh.schema.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body({ schema: loginSchema }) dto: LoginInput) {
    return this.auth.login(dto);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body({ schema: refreshSchema }) dto: RefreshInput) {
    return this.auth.refresh(dto.refreshToken);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(
    @Body({ schema: refreshSchema }) dto: RefreshInput,
  ): Promise<void> {
    await this.auth.logout(dto.refreshToken);
  }
}
```

这个完整的 controller 提供登录、刷新和退出三个接口。登录成功后，前端拿到两个 token。

## refresh 记录存 Redis

refresh 要能撤销，所以服务端要保存一条记录。

在 Redis 里存：

```text
rt:{jti} = { userId, createdAt }
```

TTL 设 7 天，和 refresh 的过期时间一致。

封装服务：

```ts
// src/modules/auth/refresh-token.service.ts
import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS_CLIENT } from '../../redis/redis.constants.js';

interface RefreshRecord {
  userId: string;
  createdAt: number;
}

@Injectable()
export class RefreshTokenService {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis | null,
  ) {}

  private client(): Redis {
    if (!this.redis || this.redis.status !== 'ready') {
      throw new ServiceUnavailableException('会话服务暂不可用');
    }

    return this.redis;
  }

  async save(
    jti: string,
    userId: string,
    ttlSeconds = 7 * 24 * 3600,
  ): Promise<void> {
    const record: RefreshRecord = {
      userId,
      createdAt: Date.now(),
    };

    const client = this.client();

    await client
      .multi()
      .set(`rt:${jti}`, JSON.stringify(record), 'EX', ttlSeconds)
      .sadd(`rt:user:${userId}`, jti)
      .expire(`rt:user:${userId}`, ttlSeconds)
      .exec();
  }

  async consume(jti: string): Promise<RefreshRecord | null> {
    const client = this.client();
    const raw = await client.getdel(`rt:${jti}`);

    if (!raw) {
      return null;
    }

    const record = JSON.parse(raw) as RefreshRecord;
    await client.srem(`rt:user:${record.userId}`, jti);
    return record;
  }

  async revoke(jti: string, userId: string): Promise<void> {
    const client = this.client();

    await client
      .multi()
      .del(`rt:${jti}`)
      .srem(`rt:user:${userId}`, jti)
      .exec();
  }

  async revokeAll(userId: string): Promise<void> {
    const client = this.client();
    const jtis = await client.smembers(`rt:user:${userId}`);

    if (jtis.length > 0) {
      await client.del(...jtis.map((jti) => `rt:${jti}`));
    }

    await client.del(`rt:user:${userId}`);
  }
}
```

`save` 写入记录，同时把 `jti` 放进 `rt:user:{userId}` 集合。这样管理员能按用户找到全部 refresh 记录。

`consume` 用 `getdel` 读一次并删除。两个并发请求只有一个能拿到。

`revoke` 删除一条记录，`revokeAll` 删除一个用户的全部记录。

Redis 不可用时直接返回 503。`client()` 在每次操作前检查连接状态。

refresh 是安全状态，不能像普通缓存那样静默失败。

## 刷新接口

`refresh` 方法已经在上面完整的 `AuthService` 里。它先验证签名和类型，再消费 Redis 记录。

刷新成功后，服务端返回新的 access 和 refresh。

旧 refresh 已经被 `getdel` 删除，再用就失败。

这就是 refresh token 轮换。

签新 token 失败时，代码会把旧 jti 写回 Redis，避免用户被迫重新登录。

刷新接口和登出接口都在上面的完整 controller 里。

请求：

```http
POST /auth/refresh
Content-Type: application/json

{"refreshToken":"<refresh-token>"}
```

上面的请求成功时，返回新的一对 token。

## 业务接口只认 access

登录守卫只验证 access：

```ts
// src/common/guards/login.guard.ts
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import type { NodeRequest } from '@nestjs/platform-node';

interface AccessPayload {
  sub: string;
  email: string;
  type: 'access';
}

export interface AuthenticatedRequest extends NodeRequest {
  user?: AccessPayload;
}

@Injectable()
export class LoginGuard implements CanActivate {
  private readonly accessSecret: string;

  constructor(
    private readonly jwt: JwtService,
    config: ConfigService,
  ) {
    this.accessSecret = config.getOrThrow<string>('JWT_ACCESS_SECRET');
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>();

    const authorization = request.headers.authorization;

    if (!authorization) {
      throw new UnauthorizedException('用户未登录');
    }

    const [type, token] = authorization.split(' ');

    if (type !== 'Bearer' || !token) {
      throw new UnauthorizedException('token 格式错误');
    }

    let payload: AccessPayload;

    try {
      payload = await this.jwt.verifyAsync<AccessPayload>(token, {
        secret: this.accessSecret,
      });
    } catch {
      throw new UnauthorizedException('access token 无效或已过期');
    }

    if (payload.type !== 'access') {
      throw new UnauthorizedException('token 类型不正确');
    }

    request.user = payload;
    return true;
  }
}
```

这段守卫只认 access。refresh 用另一把密钥，拿它访问业务接口会验签失败。

即使有人漏写类型检查，也进不来。

验签失败只捕获 `verifyAsync` 的异常。类型判断放在 `try` 外面，否则自己抛出的“token 类型不正确”会被改写成“access token 无效或已过期”。

## 前端什么时候存、什么时候带

登录成功后保存：

```ts
// web/src/lib/auth.ts
export function saveTokens(pair: {
  accessToken: string;
  refreshToken: string;
}): void {
  localStorage.setItem('access_token', pair.accessToken);
  localStorage.setItem('refresh_token', pair.refreshToken);
}

export function getAccessToken(): string | null {
  return localStorage.getItem('access_token');
}

export function getRefreshToken(): string | null {
  return localStorage.getItem('refresh_token');
}

export function clearTokens(): void {
  localStorage.removeItem('access_token');
  localStorage.removeItem('refresh_token');
}
```

登录成功后立刻保存两个 token。access token 用来访问业务接口，refresh token 只在刷新和退出时用。

刷新页面后 localStorage 还在，所以这套学习项目先用它。生产项目更推荐把 refresh token 放 HttpOnly cookie。

每次请求前自动带 access：

```ts
// web/src/lib/http.ts
import axios from 'axios';
import { getAccessToken } from './auth.js';

export const http = axios.create({
  baseURL: 'http://localhost:3000',
});

http.interceptors.request.use((config) => {
  const token = getAccessToken();

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});
```

这段请求拦截器统一带上 access。这样业务组件不用每次手写 `Authorization`。

## 401 后自动刷新

响应拦截器里判断 401：

```ts
// web/src/lib/http.ts
import axios, { type InternalAxiosRequestConfig } from 'axios';
import {
  clearTokens,
  getRefreshToken,
  saveTokens,
} from './auth.js';

async function refreshToken(): Promise<string> {
  const token = getRefreshToken();

  if (!token) {
    throw new Error('没有 refresh token');
  }

  const { data } = await axios.post(
    'http://localhost:3000/auth/refresh',
    { refreshToken: token },
  );

  saveTokens(data);
  return data.accessToken as string;
}

http.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (!error.config) {
      return Promise.reject(error);
    }

    const status = error.response?.status;
    const url = String(error.config?.url ?? '');
    const config = error.config as InternalAxiosRequestConfig & {
      _retry?: boolean;
    };

    if (
      !config ||
      status !== 401 ||
      url.includes('/auth/refresh') ||
      config._retry
    ) {
      return Promise.reject(error);
    }

    config._retry = true;

    try {
      const accessToken = await refreshToken();
      config.headers.Authorization = `Bearer ${accessToken}`;
      return http(config);
    } catch {
      clearTokens();
      window.location.href = '/login';
      return Promise.reject(error);
    }
  },
);
```

这段拦截器在 401 后先刷新 token，再重发原请求。

刷新接口自己 401 时，不再递归刷新，直接回登录页。

## 多个请求同时 401

页面同时发 3 个请求，access 刚好过期，3 个请求都会 401。

如果每个都去刷新，会发 3 次 refresh。

加一个共享的刷新 Promise：

```ts
// web/src/lib/http.ts
import type { InternalAxiosRequestConfig } from 'axios';

let refreshing: Promise<string> | null = null;

http.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (!error.config) {
      return Promise.reject(error);
    }

    const status = error.response?.status;
    const url = String(error.config?.url ?? '');
    const config = error.config as InternalAxiosRequestConfig & {
      _retry?: boolean;
    };

    if (
      status !== 401 ||
      url.includes('/auth/refresh') ||
      config._retry
    ) {
      return Promise.reject(error);
    }

    config._retry = true;

    refreshing ??= refreshToken().finally(() => {
      refreshing = null;
    });

    try {
      const accessToken = await refreshing;
      config.headers.Authorization = `Bearer ${accessToken}`;
      return http(config);
    } catch {
      clearTokens();
      window.location.href = '/login';
      return Promise.reject(error);
    }
  },
);
```

这段拦截器里，`refreshing ??= ...` 的含义是：

第一次 401 创建 Promise。

后面的 401 直接等同一个 Promise。

刷新完成后，3 个请求都拿到新 access，再各自重发。

## 验证

登录拿一对 token：

```bash
PAIR=$(curl -s -X POST http://localhost:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"zhangsan@example.com","password":"12345678"}')

ACCESS=$(echo "$PAIR" | jq -r '.accessToken')
REFRESH=$(echo "$PAIR" | jq -r '.refreshToken')
```

上面的命令登录并取出两个 token。访问受保护接口：

```bash
curl -H "Authorization: Bearer $ACCESS" http://localhost:3000/bbb
```

【预期输出】`bbb`。

用一个坏掉的 access：

```bash
curl -i -H 'Authorization: Bearer bad-token' http://localhost:3000/bbb
```

【预期输出】401，消息是“access token 无效或已过期”。

刷新：

```bash
NEW=$(curl -s -X POST http://localhost:3000/auth/refresh \
  -H 'Content-Type: application/json' \
  -d "{\"refreshToken\":\"$REFRESH\"}")

echo "$NEW" | jq
```

【预期输出】返回新的 `accessToken` 和 `refreshToken`。

再用旧 refresh：

```bash
curl -i -X POST http://localhost:3000/auth/refresh \
  -H 'Content-Type: application/json' \
  -d "{\"refreshToken\":\"$REFRESH\"}"
```

【预期输出】401，消息是“refresh token 已失效，请重新登录”。

旧 refresh 被消费后就作废，这叫 token 轮换。

## 退出登录和踢人

退出登录时，前端把 refresh token 发到 `POST /auth/logout`。服务端验证后删除记录：

```ts
await this.refreshTokens.revoke(payload.jti, payload.sub);
```

上面的 `revokeAll` 给管理员踢人用。它按用户 id 删除全部 refresh 记录：

```ts
await this.refreshTokens.revokeAll(userId);
```

上面的 `revokeAll` 会读出 `rt:user:{userId}` 里的所有 jti，再逐个删除 `rt:{jti}`。

access 只有 30 分钟，删掉 refresh 后，最多 30 分钟彻底下线。

要求“立刻下线”，再加一个用户版本号，每个请求校验一次。

## 为什么双 token 更安全

access 泄漏，攻击者最多用 30 分钟。

refresh 泄漏，服务端可以撤销，也可以靠轮换发现重放。

refresh 不要放 localStorage 太久。

生产项目更推荐把 refresh 放 HttpOnly cookie，再配 `SameSite` 和 CSRF 防护。

这套教程先用 localStorage 跑通流程，重点是理解 token 的生命周期和刷新链路。

## 参考链接

- [RFC 6749 OAuth 2.0](https://datatracker.ietf.org/doc/html/rfc6749)：access token 和 refresh token。
- [OWASP JWT](https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_for_Java_Cheat_Sheet.html)：JWT 的安全边界。
- [Redis GETDEL](https://redis.io/docs/latest/commands/getdel/)：原子读取并删除 refresh token。
- [Nest JWT](https://docs.nestjs.com/security/authentication)：JWT 守卫。

<!-- chapter-nav:start -->
---

← [09.05 基于 RBAC 实现权限控制](./090-基于RBAC实现权限控制.md) · [返回教程目录](./README.md) · [09.07 使用 Passport 做身份认证](./092-Passport身份认证.md) →
<!-- chapter-nav:end -->
