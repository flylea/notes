# HTTP 认证：会话、JWT 与 Bearer

浏览器可以用 Cookie 携带会话 ID，移动端和命令行工具更常用请求头证明身份。

如果每个请求都要先查服务端 Session，API 调用方需要携带的信息就落在一个 Cookie 上。

另一种做法是签发一段带签名的访问令牌，让服务端在每次请求中验证它。

这两种方式解决的都是“这个请求代表谁”，后面的权限判断仍然要单独进行。

![登录后签发访问令牌和刷新令牌，之后的请求先验证身份再进入业务处理](../../assets/20-auth-flow.png)

*图 1：登录只发生一次，后续每个请求都要重新验证凭证；认证通过不代表拥有所有权限。*

## Bearer 请求头携带访问令牌

客户端在登录成功后取得一个访问令牌。

访问受保护接口时，把令牌放进 `Authorization` 请求头。

```http
GET /api/bookings HTTP/1.1
Host: localhost:3000
Authorization: Bearer <access-token>
```

`Bearer` 表示持有这段令牌的人就可以代表该用户发请求。

服务端从 `Authorization` 取出令牌，验证签名、过期时间和签发者。

令牌缺失、格式错误或验证失败时返回 401，客户端应重新登录或尝试刷新。

令牌有效但当前用户无权访问某条预订时返回 403，客户端不要把它当成登录过期。

浏览器也可以把访问令牌保存在内存中，再通过 `Authorization` 发送。

与自动携带的 Cookie 不同，普通跨站表单不会自动附带 `Authorization` 请求头。

只要页面出现 XSS，脚本仍可能读取内存中的令牌，所以 XSS 防护不能省略。

## JWT 中保存了哪些信息

JSON Web Token（JWT）由头部、载荷和签名三部分组成，用两个点分隔。

头部说明签名算法，载荷保存声明，签名用于验证前两部分没有被修改。

常见声明有 `sub`、`iss`、`aud`、`iat`、`exp` 和 `jti`。

`sub` 通常是用户 ID，`iss` 是签发者，`aud` 是允许接收该令牌的服务。

`iat` 和 `exp` 分别表示签发时间和过期时间。

JWT 的头部和载荷只做了 Base64URL 编码，任何拿到令牌的人都能解码阅读。

签名证明内容没被篡改，不能阻止别人看到内容。

载荷里不能放密码、刷新令牌、密钥或完整个人身份信息。

服务端验证令牌时，至少检查签名、算法、`iss`、`aud` 和 `exp`。

还要把 `sub` 当成内部用户 ID，检查用户是否仍然存在、是否被禁用。

只验证签名而不查用户状态时，账号被禁用后旧令牌仍能使用到过期。

官方认证包通过 `JwtBearerProvider` 接收验证后的声明。

```ts
@Injectable()
export class JwtAuth extends JwtBearerProvider<AuthUser> {
  constructor(
    private readonly users: UsersService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }

  protected async validate(claims: JwtClaims): Promise<AuthUser | null> {
    if (!claims.sub) return null;

    const user = await this.users.findById(claims.sub);
    if (!user || user.disabled) return null;

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      avatarUrl: user.avatarUrl,
    };
  }
}
```

上面的 `validate()` 把令牌中的用户 ID 换成当前用户信息。

用户被禁用或角色变化后，下一次请求读取到新状态。

代价是每个受保护请求都要查找一次用户。

如果业务要求访问令牌在有效期内完全不查库，就必须接受令牌撤销会有延迟。

## 访问令牌与刷新令牌的分工

访问令牌有效期短，通常只有几分钟到十几分钟。

刷新令牌有效期长，用来在访问令牌过期后换取新的一对令牌。

访问令牌泄露后只能在短窗口内使用，刷新令牌泄露的影响时间更长。

刷新令牌应当是一次性不透明随机值，服务端只保存它的哈希。

每次刷新都会让旧刷新令牌失效，并签发一个新刷新令牌。

同一个旧刷新令牌再次出现时，说明它可能被复制过，服务端应撤销它所属的整个令牌族。

![刷新令牌被使用后立即失效，旧令牌再次出现会触发整个令牌族撤销](../../assets/45-refresh-rotation.png)

*图 2：正常刷新每次换发新令牌；重复使用旧令牌会触发重用检测，让整组登录会话失效。*

浏览器项目通常把刷新令牌放进 `HttpOnly; Secure; SameSite` Cookie，降低页面脚本直接读取的风险。

短时访问令牌可以保存在内存中，页面刷新后再用 Cookie 中的刷新令牌换一次。

如果刷新接口依赖 Cookie，它同样要检查 CSRF。

本教程的 API 示例先以 JSON 返回令牌对，方便用 `curl` 观察协议。

移动端可以把刷新令牌放进系统安全存储，服务端逻辑不需要跟着改变。

## 会话与 JWT 怎样选择

服务端 Session 每次请求查会话存储，注销后立即生效。

它适合浏览器应用和需要即时踢下线的后台系统。

JWT 访问令牌在有效期内只验证签名，适合多个服务验证身份和横向扩展。

它的弱点是没有额外状态时无法立刻撤销，需要短有效期、用户状态查询或黑名单。

本教程在进阶篇用内存 Session 解释状态保存，在正式认证模块中使用短时 JWT 和一次性刷新令牌。

如果业务要求封禁账号后所有设备立刻失去访问权限，可以在 `JwtBearerProvider.validate()` 中查用户状态。

也可以把高风险操作改为每次检查当前会话版本。

没有一种方案同时做到完全不查存储、立即撤销和任意扩展。

选择前先写清泄露后的恢复路径，再决定令牌有效期和存储内容。

## 常见失败与恢复

客户端收到 401 时，先看是否缺少 `Authorization` 头或仍在使用过期令牌。

只有一个请求可以发起刷新，其他并发请求应等待同一个刷新结果。

刷新成功后只重放一次原请求，刷新失败就清理登录态并回到登录页。

禁止在拦截器里收到 401 后无限刷新，否则可能把一个请求变成循环风暴。

刷新接口持续返回 401 时，检查刷新令牌是否已经被使用、令牌族是否被撤销以及服务端时间是否正确。

多次触发重用检测通常不是网络抖动问题，而是客户端保存或并发逻辑有误。

签名密钥更换后，旧访问令牌都会失效。

密钥轮换要提前设计过渡窗口，不能直接替换所有实例的环境变量后观察线上大面积 401。

## 本章小结

Bearer Token 通过 `Authorization` 请求头证明调用方身份。

JWT 把声明写在可读载荷里，通过签名防止篡改，验证时还要检查签发者、受众、过期时间和用户状态。

访问令牌短时有效，刷新令牌一次性轮换并保存哈希，重复使用会撤销整个令牌族。

Session 便于即时撤销，JWT 便于无状态验证，选择取决于撤销、扩展和性能要求。

下一篇处理账号建立和恢复流程，讲清邮箱验证、重置密码后怎样让旧会话一起失效。

## 参考链接

- [RFC 7519: JSON Web Token](https://www.rfc-editor.org/rfc/rfc7519)
- [OWASP: JSON Web Token Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_for_Java_Cheat_Sheet.html)
- [NestJS：Authentication](https://docs.nestjs.com/security/authentication)
