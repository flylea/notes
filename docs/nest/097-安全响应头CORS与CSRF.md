# 09.12 Helmet、CORS、CSRF 与安全响应头

浏览器打开接口时，响应头会告诉它：哪些脚本能执行、哪些域名能请求、cookie 能不能跨站带。

这些头配错，前端可能报 CORS，也可能把用户暴露在 CSRF 和 XSS 下。

![](./assets/1008-1-nginx-request-flow.png)

## Helmet 设置基础响应头

```ts
// src/main.ts
import helmet from 'helmet';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());

app.use(
  helmet({
    contentSecurityPolicy: false,
  }),
);

await app.listen(3000);
```

Helmet 会加 `X-Content-Type-Options`、`X-Frame-Options`、`Referrer-Policy` 等响应头。

`contentSecurityPolicy: false` 只是先关闭 CSP，避免把前端脚本全部挡掉。生产环境要按实际资源重新配置 CSP。

如果前面有 Nginx，响应头可能由 Nginx 统一加。两处都加时，先确认有没有重复或冲突。

## CORS 只放行白名单

```ts
app.enableCors({
  origin: ['https://meeting.example.com'],
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
});
```

`origin` 写具体域名，不要写 `*`。浏览器在带 cookie 时不允许 `*` 和 `credentials: true` 一起用。

前端请求要带 cookie 时，设置 `credentials: 'include'`：

```ts
await fetch('https://api.example.com/api/bookings', {
  credentials: 'include',
});
```

这段请求会让浏览器带上同站 cookie。服务端必须返回明确的 `Access-Control-Allow-Origin`。

## CSRF 双提交

CSRF 利用的是“cookie 会自动带上”。攻击者不需要读 cookie，只要诱导浏览器发请求。

双提交的做法是：服务端发一个随机 token 到非 HttpOnly cookie，前端请求时再放到 header 里。

```ts
// src/common/guards/csrf.guard.ts
import { timingSafeEqual } from 'node:crypto';

@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<NodeRequest>();

    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      return true;
    }

    const cookie = parseCookie(req.headers.cookie ?? '')['csrf_token'];
    const header = req.headers['x-csrf-token'];

    if (!cookie || typeof header !== 'string') {
      throw new ForbiddenException('缺少 CSRF token');
    }

    const a = Buffer.from(cookie);
    const b = Buffer.from(header);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new ForbiddenException('CSRF token 不正确');
    }

    return true;
  }
}
```

`timingSafeEqual` 避免比较过程泄露 token 长度和内容。

这个 Guard 只适合 cookie 认证。纯 Bearer token 的接口不靠自动携带 cookie，CSRF 风险不同。

## 失败路径

CORS 报错时，先看浏览器 Network 里的响应头，不要只看控制台。

常见错误：

```text
The value of the 'Access-Control-Allow-Origin' header must not be '*'
```

把 `origin` 改成具体域名，并确认 Nginx 没有覆盖这个头。

CSRF 报 403 时，检查前端有没有把 `csrf_token` 放到 `X-CSRF-Token`，以及 cookie 的 `SameSite` 是否让它跨站丢失。

## 参考链接

- [Helmet](https://helmetjs.github.io/)：安全响应头。
- [MDN CORS](https://developer.mozilla.org/zh-CN/docs/Web/HTTP/CORS)：跨域和凭证。
- [OWASP CSRF](https://owasp.org/www-community/attacks/csrf)：跨站请求伪造。
- [Nest 官方文档：CORS](https://docs.nestjs.com/security/cors)：`enableCors()` 和跨域选项。

<!-- chapter-nav:start -->
---

← [09.11 微信支付、支付宝支付](./096-微信支付支付宝支付.md) · [返回教程目录](./README.md) · [09.13 限流防刷与验证码](./098-限流防刷与验证码.md) →
<!-- chapter-nav:end -->
