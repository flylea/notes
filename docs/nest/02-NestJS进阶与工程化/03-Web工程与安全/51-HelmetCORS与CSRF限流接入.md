# 第 51 章 Helmet、CORS、CSRF 与限流接入

Web 安全不是某一个中间件，而是按攻击入口分层设防。

响应头告诉浏览器启用哪些保护；CORS 决定哪些网页可以读取跨域响应；CSRF 阻止其他站点利用用户已登录的 Cookie 发起写操作；限流降低暴力破解和资源耗尽的风险。

这些机制经常被放在一起配置，但它们的职责不同，也不能互相替代。先看清每层防什么，再把它们放到正确位置。

![Web 攻击面与分层防护](../../assets/43-web-attacks.png)

*图 51-1：XSS、CSRF、CORS、注入、IDOR 和限流分别对应不同边界（本教程自绘）。*

## 安全响应头：告诉浏览器怎么处理页面

浏览器收到响应后，会按照 `Content-Security-Policy`、`X-Frame-Options`、`Referrer-Policy` 等头决定是否加载脚本、是否允许被嵌入、是否发送来源信息。

NestJS 12.1 起提供 `app.useSecurityHeaders()`，默认值与 Helmet 8 一致，并且在 Express、Fastify 和 NodeAdapter 上都能工作，不需要额外安装包。

在 `main.ts` 中尽早调用：

```ts
// src/main.ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());

app.useSecurityHeaders({
  strictTransportSecurity: {
    maxAge: 31_536_000,
    includeSubDomains: true,
  },
  referrerPolicy: {
    policy: 'strict-origin-when-cross-origin',
  },
});

await app.listen(Number(process.env.PORT ?? 3000));
```

`useSecurityHeaders()` 必须在 `app.init()` 或 `app.listen()` 之前调用。它会在当前注册点安装中间件，晚于它的 `app.use()` 可能绕过这些头；调用两次也会抛错。

默认会发送的主要响应头：

| 响应头 | 默认作用 |
| --- | --- |
| `Content-Security-Policy` | 限制脚本、样式、图片和连接来源 |
| `Strict-Transport-Security` | 要求浏览器后续使用 HTTPS |
| `X-Frame-Options` | 防止页面被其他站点嵌入 |
| `X-Content-Type-Options` | 禁止浏览器猜测 MIME 类型 |
| `Referrer-Policy` | 控制跳转时发送多少来源信息 |
| `Cross-Origin-Opener-Policy` | 隔离跨源窗口引用 |
| `X-Powered-By` | 默认移除，避免暴露框架信息 |

默认 CSP 不允许内联脚本。前端如果有内联 `<script>`、第三方 CDN 脚本或 WebSocket，需要明确加入 `scriptSrc`、`connectSrc` 等指令，而不是直接关闭 CSP。

如果项目已经使用 Helmet，也可以继续 `app.use(helmet())`。迁移到内置 API 时要注意选项名称变化：`hsts` 改为 `strictTransportSecurity`，`frameguard` 改为 `xFrameOptions`，`hidePoweredBy` 改为 `xPoweredBy`。

## CORS：浏览器允许谁读取跨域响应

CORS 是浏览器安全机制，不是服务端鉴权。它允许浏览器向某个源发起跨域请求，并在服务端同意时把响应交给页面脚本。

“源”由协议、主机和端口组成。`https://app.example.com` 和 `https://admin.example.com` 是两个不同源，端口不同也是不同源。

配置明确的前端来源：

```ts
app.enableCors({
  origin: [
    'https://app.example.com',
    'https://admin.example.com',
    'http://localhost:5173',
  ],
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
  credentials: true,
  maxAge: 600,
});
```

`credentials: true` 允许浏览器在跨域请求中携带 Cookie 或 HTTP 认证信息。此时服务端不能返回通配符 `Access-Control-Allow-Origin: *`，必须返回具体来源。

不要把 `origin` 写成 `true` 再同时开 `credentials`。`origin: true` 会回显请求里的任意 Origin，相当于任何网站都可以带着用户凭证调用并读取你的 API。

| CORS 选项 | 作用 | 注意 |
| --- | --- | --- |
| `origin` | 允许的来源 | 生产环境列白名单 |
| `methods` | 允许的方法 | Fastify/NodeAdapter 跨域时显式列出 |
| `allowedHeaders` | 预检允许的请求头 | 包含自定义 token 头 |
| `credentials` | 是否允许浏览器携带凭证 | 不能与 `*` 来源同用 |
| `maxAge` | 预检缓存秒数 | 不要设得过长导致策略更新慢 |
| `exposedHeaders` | 允许页面读取的响应头 | 如分页游标、请求 ID |

开发环境的 Vite 端口与生产域名不同，可以按 `NODE_ENV` 决定来源列表。CORS 写错时，浏览器控制台的报错通常明确写“response to preflight request doesn't pass access control check”，先用浏览器 Network 看 OPTIONS 响应。

## CSRF：防止其他站点借用户 Cookie 写数据

CSRF 攻击不偷走 Cookie，而是让用户已经登录的浏览器向另一个站点发请求。

例如用户登录了 `app.example.com`，又打开恶意站点；恶意页面提交一个隐藏表单到 `app.example.com/api/bookings`。浏览器自动带上登录 Cookie，服务端必须分辨这个写请求是否来自自己的前端。

NestJS 12.1 起内置 `enableCsrfProtection()`，不需要额外包、Session 或客户端 token。它依据浏览器的 `Sec-Fetch-Site` 和 `Origin` 头判断请求是否来自同源页面。

```ts
import { RequestMethod } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());

app.useSecurityHeaders();

app.enableCsrfProtection({
  trustedOrigins: ['http://localhost:5173'],
  exclude: [
    {
      path: 'webhooks/payment',
      method: RequestMethod.POST,
    },
  ],
});

await app.listen(Number(process.env.PORT ?? 3000));
```

默认规则是：

- `GET`、`HEAD`、`OPTIONS` 始终放行。
- `Sec-Fetch-Site` 为 `same-origin` 或 `none` 时放行。
- 没有这两个头且没有 `Origin` 的请求视为非浏览器请求，放行。
- `Origin` 的主机与请求 `Host` 不匹配时拒绝，返回 403。

被拒绝的请求在路由、Guard、Interceptor 之前终止。它仍然经过全局异常过滤器，所以统一错误响应会生效。

`trustedOrigins` 只接受 `scheme://host[:port]`，不能带路径、查询、片段或通配符。CORS 白名单里的来源不会自动加入 CSRF 信任列表；跨域前端如果使用 Cookie 提交写请求，两处都要配置。

有些回调必须从其他站点 POST 进入，例如支付 webhook、SAML 回调或 OAuth `form_post`。这些路由应放在 `exclude` 中，并单独做签名校验。排除路径没有全局前缀；如果路由前缀是 `/api`，配置里写 `webhooks/payment` 而不是 `/api/webhooks/payment`。

CSRF 保护依赖浏览器头，不保护 WebSocket 握手；如果 Gateway 用 Cookie 认证，仍要检查握手的 `Origin`。老浏览器不发送 `Sec-Fetch-Site` 时，内置保护可能把请求当成非浏览器；需要兼容时再引入 `csrf-csrf` 的 token 方案。

## 限流：降低暴力破解和资源滥用

安装 Nest 官方限流包：

```bash
pnpm add @nestjs/throttler
```

在根模块配置短、中、长三个时间窗口：

```ts
// src/app.module.ts
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { BookingsModule } from './bookings/bookings.module.js';

@Module({
  imports: [
    ThrottlerModule.forRoot([
      { name: 'short', ttl: 1_000, limit: 5 },
      { name: 'medium', ttl: 10_000, limit: 30 },
      { name: 'long', ttl: 60_000, limit: 120 },
    ]),
    BookingsModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
```

`ttl` 的单位是毫秒，`limit` 是在该窗口内允许的请求数。上例限制每个跟踪键每秒 5 次、十秒 30 次、每分钟 120 次。多个窗口会同时检查，任何一个超限都会返回 429。

`APP_GUARD` 是应用级绑定，所有路由都会受到保护。登录、验证码、密码重置等高风险接口可以覆盖为更严格的值：

```ts
import { Throttle, SkipThrottle } from '@nestjs/throttler';
import { Controller, Get, Post } from '@nestjs/common';

@Controller('auth')
export class AuthController {
  @Throttle({ short: { limit: 2, ttl: 60_000 } })
  @Post('login')
  login() {}

  @SkipThrottle()
  @Get('health')
  health() {
    return { ok: true };
  }
}
```

`@Throttle()` 覆盖对应命名窗口的 `limit` 和 `ttl`；没有命名的默认窗口用键 `default`。`@SkipThrottle()` 适合探针和健康检查，不建议把整个业务控制器跳过。

默认存储是进程内存。多实例部署后，每个实例各算各的，实际允许量会成倍增加。生产环境要换成共享存储（Redis 是常见选择），第 104 章会把 Redis 客户端与限流放在同一运行环境里配置。

在 Nginx 后面部署时，必须让 Nest 信任代理，否则 `request.ip` 都是代理容器地址。NodeAdapter 通过构造参数设置：

```ts
const app = await NestFactory.create(
  AppModule,
  new NodeAdapter({ trustProxy: '10.0.0.0/8' }),
);
```

`trustProxy` 应填写实际代理的地址或网段，不能盲目填 `true`。如果代理层没有传 `X-Forwarded-For`，限流键依然不可靠；Nginx 配置要设置 `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`。

## 配置顺序与代理边界

推荐启动顺序：

```ts
const app = await NestFactory.create(AppModule, new NodeAdapter());
app.useSecurityHeaders();
app.enableCsrfProtection({
  trustedOrigins: ['https://app.example.com'],
});
app.enableCors({
  origin: ['https://app.example.com'],
  credentials: true,
});
await app.listen(Number(process.env.PORT ?? 3000));
```

- 安全头尽早注册，错误响应和 SSE 响应也能带上。
- CSRF 在 Session、Parsing、路由前检查写请求。
- CORS 处理浏览器的预检请求，不影响服务端到服务端的调用。
- 限流通过 Guard 执行，在路由处理函数之前计数。

![认证与浏览器安全边界](../../assets/20-auth-flow.png)

*图 51-2：认证确认身份，授权判断操作；CORS、CSRF 和安全头保护浏览器边界（本教程自绘）。*

代理层需要保留原始协议和 Host：`X-Forwarded-Proto`、`X-Forwarded-For` 和 `Host`。如果 Nginx 改写了 `Host`，CSRF 的 `Origin`/`Host` 回退比较就会失败；把公网 Origin 加进 `trustedOrigins`，或让 Nginx 保留 Host。

## 常见失败边界

- 浏览器报 CORS 错误，但服务端日志没有请求：先看 OPTIONS 预检是否被安全中间件、限流或错误代理拦截。
- 登录后写请求返回 403：检查 `Origin` 是否在 `trustedOrigins`，代理是否保留了 Host，前端是否真的从同源页面发起请求。
- 所有用户共享同一个限流额度：设置 `trustProxy`，并确认代理传了 `X-Forwarded-For`。
- 密码登录接口被暴力尝试：把登录限流单独收紧，同时配合账户锁定或验证码策略。
- CSP 阻挡了第三方脚本：在 `contentSecurityPolicy.directives` 中精确加入来源，不用 `unsafe-eval` 全量放开。
- 本地 `http://localhost` 正常，HTTPS 生产提示混合内容：检查 CSP 的 `upgrade-insecure-requests` 和前端请求地址。

## 在会议室项目中的位置

安全配置集中在 `main.ts` 的启动阶段，不散落在业务 Controller。认证与授权在后续第 94–99 章实现；本章先把浏览器边界搭好，避免后面接入 Cookie 或令牌时补一堆分散的补丁。

生产前做一张检查表：允许的前端来源、可信 CSRF 来源、登录限流、健康检查例外、代理网段、安全头策略，每一项都要有明确值。不要用“先全部放开，之后再收”作为默认值。

## 一份按环境切换的完整启动配置

开发环境要允许 Vite 的本地来源，生产环境只允许真实域名。把来源放进配置而不是硬编码：

```ts
// src/main.ts
import { RequestMethod } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
const config = app.get(ConfigService);

const webOrigins = config
  .getOrThrow<string>('WEB_ORIGINS')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.useSecurityHeaders({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'", ...webOrigins],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", 'https:', "'unsafe-inline'"],
    },
  },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
});

app.enableCsrfProtection({
  trustedOrigins: webOrigins,
  exclude: [
    { path: 'webhooks/payment', method: RequestMethod.POST },
  ],
});

app.enableCors({
  origin: webOrigins,
  credentials: true,
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
  exposedHeaders: ['X-Request-Id'],
  maxAge: 600,
});

await app.listen(Number(process.env.PORT ?? 3000));
```

`WEB_ORIGINS` 可以写 `http://localhost:5173,https://app.example.com`。CORS 与 CSRF 都接收数组，但语义不同：CORS 决定浏览器能否把响应交给页面脚本；CSRF 决定是否允许跨源写请求。两者必须分别明确，不能因为“我已经开了 CORS 所以 CSRF 自然安全”。

`styleSrc` 里保留 `'unsafe-inline'` 是兼容部分组件库的折中，不是默认推荐。CSP 越宽松，XSS 的利用空间越大；先明确页面实际加载哪些来源，再逐项放开。

## 验证安全头与跨域响应的命令

检查安全头：

```bash
curl -I https://<domain>/api/rooms
```

观察 `Content-Security-Policy`、`Strict-Transport-Security`、`X-Content-Type-Options` 和 `X-Frame-Options`。`X-Powered-By` 应该不出现；如果仍然存在，检查是否有其他代理或中间件重新加回来。

模拟跨域预检：

```bash
curl -i -X OPTIONS https://<domain>/api/bookings   -H 'Origin: https://app.example.com'   -H 'Access-Control-Request-Method: POST'   -H 'Access-Control-Request-Headers: content-type,authorization'
```

观察 `Access-Control-Allow-Origin` 是否等于请求的 Origin，`Access-Control-Allow-Credentials` 是否为 `true`。预检响应是 204 或 200 都可以，但不能返回 403 或 500。

模拟恶意站点写请求：

```bash
curl -i -X POST https://<domain>/api/bookings   -H 'Origin: https://evil.example'   -H 'Content-Type: application/json'   --data '{"roomId":"room-1"}'
```

在只接受同源写请求的配置下，应得到 403。若服务端对非浏览器客户端开放 API，这个请求可能因为没有 Cookie 而不代表真实用户，但 CSRF 保护仍应按来源判断；不要把“没有 Cookie”当作 CSRF 无害的理由。

限流验证可以连续请求：

```bash
for i in {1..10}; do
  curl -s -o /dev/null -w '%{http_code}\n' https://<domain>/api/rooms
done
```

超过限制后出现 429，响应头应包含重试时间提示。不要在公网生产环境用脚本大量轰炸，先在本机或测试实例验证阈值。

## 限流键、反向代理和分布式存储

默认的限流跟踪键通常由 IP 和路由组成。部署在 Nginx 后面时，所有请求从 Nginx 容器 IP 进入，如果不信任代理，所有用户会被当成同一个 IP。

NodeAdapter 的 `trustProxy` 只信任指定来源：

```ts
const adapter = new NodeAdapter({
  trustProxy: '172.16.0.0/12',
});
const app = await NestFactory.create(AppModule, adapter);
```

实际网段由 Compose 网络决定，不能照抄一个教程里的地址。代理链有多层时，要确认每一层都只接受可信的 `X-Forwarded-For`，否则客户端可以伪造该头绕过限流。

如果按用户限流，可以在自定义 Guard 中覆盖跟踪键，把用户 ID 与会话信息拼进去：

```ts
import { ThrottlerGuard } from '@nestjs/throttler';
import { ExecutionContext, Injectable } from '@nestjs/common';

@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, unknown>): Promise<string> {
    const user = req.user as { id?: string } | undefined;
    if (user?.id) return `user:${user.id}`;
    return `ip:${String(req.ip ?? 'unknown')}`;
  }
}
```

这里展示的是扩展思路；不要把未验证的 `req.user` 当成可信对象，身份必须由认证 Guard 先建立。登录接口没有用户 ID 时仍按 IP 限流，并在认证成功后改用账户维度。

多实例部署要替换默认内存存储，否则 A 实例被限流、B 实例仍放行，攻击者可以轮询实例。Redis 存储由后续 Redis 容器和 Nest 集成章节完成；本章先把接口和边界定清楚。

## CORS 的预检与凭证

浏览器发送跨域请求前，可能先发 `OPTIONS` 预检。预检失败时，真正的 POST/DELETE 不会到达 Controller。

只有内容类型、方法或请求头属于简单请求时，浏览器会跳过预检；`application/json`、`Authorization` 通常都会触发预检。

`credentials: true` 影响登录 Cookie 和浏览器的凭证附带规则。服务端的响应头必须是具体 Origin，不能是 `*`。如果使用 Bearer token 放在 `Authorization` 头，而不是 Cookie，`credentials` 可以不开，但服务端仍要用认证 Guard 校验 token。

不要把 CORS 配置成所有来源方便调试后忘记收紧。可以在本地用配置项 `WEB_ORIGINS` 允许 `http://localhost:5173`，生产只填域名；把两者的差异写进部署配置，而不是代码分支。

## CSRF、Cookie 与 WebSocket

CSRF 保护主要针对浏览器自动附带的 Cookie。Bearer token 存在 JavaScript 内存里时，攻击者页面无法读取它，CSRF 面相对小；但只要项目使用 Cookie 保存会话或刷新令牌，就必须启用 CSRF。

如果认证令牌保存在 `SameSite=Lax` Cookie 中，跨站 POST 通常不会带上；`SameSite=None` 为了跨站嵌入必须使用 `Secure`，此时 Origin 校验和 CSRF 保护尤其重要。

WebSocket 握手不受 `enableCsrfProtection()` 的普通 HTTP 检查覆盖。使用 Cookie 认证的 Socket.IO 连接要额外检查 `handshake.headers.origin`，并将允许的来源写进 `cors.origin`。Bearer token 放在 `handshake.auth` 时，也要验证签名和过期时间。

## 常见安全头配置对照

| 场景 | 建议 | 不要做 |
| --- | --- | --- |
| 本地开发前端 5173 | 在 CORS/CSRF 白名单放本地来源 | 把 `origin: true` 提交到主分支 |
| Swagger UI 开发 | 只在开发环境挂载，CSP 明确允许其来源 | 开发文档暴露到公网且无认证 |
| 微信/支付 webhook | CSRF 排除并通过签名验证 | 为了 webhook 关闭全局 CSRF |
| 多实例限流 | Redis 共享存储 + `trustProxy` | 每个实例内存计数 |
| 含用户数据响应 | `Cache-Control: private, no-store` | 让 CDN 缓存登录后的响应 |

## 在会议室项目中的位置与边界

启动阶段的顺序和配置集中在 `main.ts`，而“哪些路由是可公开的”“哪些角色能审批”属于认证授权章节，不要用 CORS 或限流代替。

限流只降低请求频率，不阻止已登录用户访问其无权访问的资源；CORS 只阻止浏览器脚本读取响应，不阻止服务端到服务端请求；安全头只提醒浏览器，不能修复 SQL 注入或 XSS 漏编码。

上线前把每个安全机制对应的失败现象写清楚：CORS 失败看 OPTIONS，CSRF 失败看 Origin/403，限流失败看 429 和跟踪键，安全头失败看响应头。这样排查时能很快定位到哪一层。

## 本章小结

`useSecurityHeaders()` 设置浏览器安全头，NestJS 12.1+ 内置且跨适配器一致。CORS 设置明确的前端来源，开启 `credentials` 时不能使用通配符来源。

`enableCsrfProtection()` 通过浏览器 Metadata 与 Origin 拦截跨站写请求；跨域前端要同时加入 CORS 和 CSRF 信任来源，webhook 等特殊回调显式排除。

`@nestjs/throttler` 用多时间窗口限制请求，生产环境要使用共享存储并正确设置 `trustProxy`。这些机制各自负责一层，不能替代认证、授权和输入校验。

## 参考链接

- [NestJS 官方文档：Security headers](https://docs.nestjs.com/security/helmet)
- [NestJS 官方文档：CORS](https://docs.nestjs.com/security/cors)
- [NestJS 官方文档：CSRF Protection](https://docs.nestjs.com/security/csrf)
- [NestJS 官方文档：Rate Limiting](https://docs.nestjs.com/security/rate-limiting)
- [MDN：Cross-Origin Resource Sharing](https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS)
- [MDN：Sec-Fetch-Site](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Sec-Fetch-Site)

---

← [第 50 章 响应压缩、静态资源与 SPA 托管](50-响应压缩静态资源与SPA托管.md) · [返回教程目录](../../README.md) · [第 52 章 Nest CLI 工程化：workspace、library 与 scripts](../04-工程化与工具/52-NestCLI工程化.md) →
