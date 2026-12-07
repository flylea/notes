# 09.02 在 Nest 里实现 JWT

上一节知道了 JWT 是什么。

这一节把它跑起来：怎么签发，怎么验证，验证完把用户放到哪，前端什么时候带 token。

先创建项目：

```bash
pnpm dlx @nestjs/cli@12 new jwt-and-session --package-manager pnpm --skip-tests
cd jwt-and-session
pnpm add @nestjs/jwt@12.0.5 @nestjs/config@^12.1.1 @nestjs/platform-node@^12.6.3
```

上面命令创建项目并装好 JWT 依赖。入口换成 NodeAdapter：

```ts
// src/main.ts
import { NestFactory } from '@nestjs/core';
import { NestNodeApplication, NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create<NestNodeApplication>(
  AppModule,
  new NodeAdapter(),
);

await app.listen(process.env.PORT ?? 3000);
```

这样请求从 NodeAdapter 进来，跟后面守卫、controller 的写法一致。

## 配好 JwtModule

先加环境变量：

```bash
# .env
JWT_SECRET=replace-with-a-long-random-secret
```

这段 `.env` 只放密钥，不提交到 Git。在 `AppModule` 里注册：

```ts
// src/app.module.ts
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { LoginGuard } from './login.guard.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: '30m',
        },
      }),
    }),
  ],
  controllers: [AppController],
  providers: [AppService, LoginGuard],
})
export class AppModule {}
```

`JwtModule` 是动态模块。`registerAsync` 允许从 `ConfigService` 取密钥。

`global: true` 表示别的模块不用重复 import，也能注入 `JwtService`。

`expiresIn: '30m'` 表示 token 30 分钟后过期。

密钥不要写死在代码里。提交到 Git 后，任何人都能签出可用 token。

## 签发 token

先写一个最简单的登录接口：

```ts
// src/app.controller.ts
import { Body, Controller, Post } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

interface LoginBody {
  username: string;
  password: string;
}

@Controller()
export class AppController {
  constructor(private readonly jwtService: JwtService) {}

  @Post('login')
  login(@Body() body: LoginBody) {
    if (body.username !== 'guang' || body.password !== '12345678') {
      return {
        message: '用户名或密码错误',
      };
    }

    const token = this.jwtService.sign({
      userId: 1,
      username: body.username,
    });

    return {
      token,
    };
  }
}
```

这里的账号密码写死，只为了先看 JWT 流程。下一节会接 PostgreSQL。

`jwtService.sign` 把对象签成 token。

payload 里放了 `userId` 和 `username`。不要放密码。

启动后请求：

```bash
curl -X POST http://localhost:3000/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"guang","password":"12345678"}'
```

【预期输出】

```json
{
  "token": "eyJhbGciOiJIUzI1NiIs..."
}
```

上面的响应里只有 token 一个字段。把 token 复制出来。

JWT 的三段结构，可以在 jwt.io 里看到：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2a622591c25041c2bec8b2c73630aa97~tplv-k3u1fbpfcp-watermark.image)

## 验证 token

客户端访问受保护接口时，把 token 放进 `Authorization`：

```http
Authorization: Bearer eyJhbGciOiJIUzI1NiIs...
```

这段 header 就是浏览器请求里要带的内容。服务端从 header 里取出来，调用 `verify`。

创建守卫：

```ts
// src/login.guard.ts
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { NodeRequest } from '@nestjs/platform-node';

export interface JwtUser {
  userId: number;
  username: string;
}

export interface AuthenticatedRequest extends NodeRequest {
  user?: JwtUser;
}

@Injectable()
export class LoginGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  canActivate(context: ExecutionContext): boolean {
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

    try {
      const payload = this.jwtService.verify<JwtUser>(token);
      request.user = payload;
      return true;
    } catch {
      throw new UnauthorizedException('token 失效，请重新登录');
    }
  }
}
```

`request.headers.authorization` 拿到完整 header。

`split(' ')` 后应该得到 `Bearer` 和 token 两段。

`jwtService.verify` 会检查签名和过期时间。

验签通过后，把 payload 挂到 `request.user`。

这样后面的 controller 就能直接拿当前用户。

加两个接口请求：

```ts
// src/app.controller.ts
import {
  Controller,
  Get,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  LoginGuard,
  type AuthenticatedRequest,
} from './login.guard.js';

@Controller()
export class AppController {
  constructor(private readonly jwtService: JwtService) {}

  @Get('aaa')
  aaa(): string {
    return 'aaa';
  }

  @Get('bbb')
  @UseGuards(LoginGuard)
  bbb(@Req() request: AuthenticatedRequest) {
    return {
      message: 'bbb',
      user: request.user,
    };
  }
}
```

这里的 `/aaa` 不需要登录。

`/bbb` 先过 `LoginGuard`，通过后返回当前用户。

先不带 token：

```bash
curl -i http://localhost:3000/bbb
```

【预期输出】`HTTP/1.1 401 Unauthorized`，消息是“用户未登录”。

再带 token：

```bash
TOKEN='<上一步返回的 token>'
curl -H "Authorization: Bearer $TOKEN" http://localhost:3000/bbb
```

【预期输出】

```json
{
  "message": "bbb",
  "user": {
    "userId": 1,
    "username": "guang",
    "iat": 1765000000,
    "exp": 1765001800
  }
}
```

上面的响应里能看到 JWT 解出来的用户字段。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3a5889d842654a5d811b4ce7054e76cc~tplv-k3u1fbpfcp-watermark.image)

换一个错误的 token：

```bash
curl -i -H 'Authorization: Bearer bad-token' http://localhost:3000/bbb
```

【预期输出】`401 Unauthorized`，消息是“token 失效，请重新登录”。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bdf2a2485c3641e7ae0c8883f3825f34~tplv-k3u1fbpfcp-watermark.image)

## 前端什么时候带 token

登录成功后，前端把 token 存起来：

```ts
// web/src/lib/auth.ts
export function saveToken(token: string): void {
  localStorage.setItem('access_token', token);
}

export function getToken(): string | null {
  return localStorage.getItem('access_token');
}

export function clearToken(): void {
  localStorage.removeItem('access_token');
}
```

这段代码把 token 存进 localStorage。请求前自动带上：

```ts
// web/src/lib/http.ts
import axios from 'axios';
import { clearToken, getToken } from './auth.js';

export const http = axios.create({
  baseURL: 'http://localhost:3000',
});

http.interceptors.request.use((config) => {
  const token = getToken();

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

http.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      clearToken();
      window.location.href = '/login';
    }

    return Promise.reject(error);
  },
);
```

这段拦截器里，`interceptors.request` 负责带 token。

`interceptors.response` 负责处理 401。

现在还没有 refresh token，所以 401 直接回登录页。

下一节把登录接上 PostgreSQL。09.06 再补 refresh，做到无感续期。

## 参考链接

- [Nest 认证](https://docs.nestjs.com/security/authentication)：守卫和 JWT 认证。
- [@nestjs/jwt](https://github.com/nestjs/jwt)：JWT 模块的 API。
- [MDN Authorization](https://developer.mozilla.org/zh-CN/docs/Web/HTTP/Headers/Authorization)：请求头格式。

<!-- chapter-nav:start -->
---

← [09.01 两种登录状态保存方式：JWT、Session](./086-两种登录状态保存方式：JWT、Session.md) · [返回教程目录](./README.md) · [09.03 PostgreSQL、Prisma 8 与 JWT 实现登录注册](./088-PostgreSQL+Prisma8+JWT实现登录注册.md) →
<!-- chapter-nav:end -->
