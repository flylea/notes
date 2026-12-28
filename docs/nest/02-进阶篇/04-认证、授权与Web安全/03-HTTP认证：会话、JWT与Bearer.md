# HTTP 认证：会话、JWT 与 Bearer

用户登录会议室 API 后，下一次请求创建预订时需要告诉服务器“我是谁”。
浏览器会自动携带 Cookie；手机应用、命令行工具和另一个后端服务通常直接带 `Authorization` 请求头。
不管凭证放在哪里，服务端都要先确认身份，再判断这个身份能不能操作目标资源。

`meeting-api` 当前走的是 Bearer Token 路线。
`AuthController` 返回访问令牌和刷新令牌，`JwtAuth` 负责把访问令牌换成当前用户，权限判断留给后面的授权模块。

![登录后签发访问令牌和刷新令牌，之后的请求先验证身份再进入业务处理](../../assets/20-auth-flow.png)

*图 1：登录只发生一次，后续每个请求都要重新验证凭证；认证通过只代表“知道你是谁”。*

## Authorization 头里放什么

登录成功后，客户端拿到 `accessToken`。
调用受保护接口时，把它放进标准的 `Authorization` 请求头。

```http
GET /api/bookings HTTP/1.1
Host: localhost:3000
Authorization: Bearer <access-token>
```

`Bearer` 的意思是“持有这段令牌的人就可以代表该用户”。
令牌本身不需要再附带用户名或密码，服务端验证签名和有效期后就能识别身份。
令牌缺失、格式不对、签名错误或过期时返回 401，客户端应该清理登录状态并重新登录，或者尝试用刷新令牌换新令牌。

令牌有效但用户没有权限操作某个会议室或预订时返回 403。
401 表示“你还没有证明自己是谁”，403 表示“已经知道你是谁，但你不能做这件事”，客户端对两者的处理完全不同。

浏览器也可以把访问令牌放在内存里，再用 `Authorization` 发送。
普通跨站 HTML 表单不会自动附带这个请求头，这是 Bearer 相比 Cookie 少一类 CSRF 风险的原因。
如果页面发生 XSS，攻击者仍能用脚本读取内存中的令牌或直接发起请求，所以 XSS 防护不能因为用了 Bearer 就省略。

## JWT 里存了什么，怎么校验

JSON Web Token 由头部、载荷和签名三部分组成，中间用两个点隔开。
头部说明签名算法，载荷保存声明，签名用来验证前两部分没有被篡改。
常见的声明有 `sub`、`iss`、`aud`、`iat`、`exp` 和 `jti`。

`sub` 通常是用户 ID，`iss` 是签发者，`aud` 是允许接收这个令牌的服务。
`iat` 和 `exp` 分别表示签发时间和过期时间。
JWT 的头部和载荷只是 Base64URL 编码，任何拿到令牌的人都能解码阅读，不要往里面放密码、刷新令牌、密钥或完整个人身份信息。

服务端校验时至少检查签名、算法、`iss`、`aud` 和 `exp`。
`meeting-api` 的 `AuthenticationModule.forRootAsync()` 已经配置了访问令牌的密钥、签发者、受众和有效时间。

```ts
accessToken: {
  key: config.getOrThrow<string>('jwt.secret'),
  issuer: config.getOrThrow<string>('jwt.issuer'),
  audience: config.getOrThrow<string>('jwt.audience'),
  ttl: config.getOrThrow<string>('jwt.accessTtl') as Duration,
}
```

`key` 用于 HMAC 签名时至少要有 32 字节，最长有效时间和密钥都不应该硬编码。
`issuer` 和 `audience` 防止另一个服务签发的同密钥令牌被误用，生产环境应明确配置。
`ttl` 是访问令牌的有效时间，通常设置在几分钟到几十分钟之间，过期后由刷新令牌续期。

签名正确不代表用户还能使用系统。
用户可能已经被禁用、删除或者角色已经改变，因此 `JwtBearerProvider.validate()` 还要把 `sub` 对应的用户读出来。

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
    if (!claims.sub) {
      return null;
    }

    const user = await this.users.findById(claims.sub);
    if (!user) {
      return null;
    }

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

`validate()` 返回当前用户对象，`AuthenticationGuard` 会把它写进请求上下文，控制器用 `@CurrentUser()` 读取。
当前实现每个受保护请求都查一次用户表，换来的是禁用账号和角色变化在下一次请求立刻生效。
如果为了减少数据库查询而把角色和状态直接放在 JWT 里，就要接受令牌过期前的新旧状态延迟。

`AuthenticationModule` 注册了全局认证守卫。
没有额外标记的路由默认需要登录，公开接口要显式加 `@Public()`。
需要可选登录时使用 `@Authenticate({ optional: true })`，它会让匿名用户得到 `null`，无效凭证仍然返回 401。
默认只要求登录，不检查邮箱是否已验证；只有显式写 `@Authenticate({ verifiedEmail: true })`，未验证邮箱时才会返回 403 `email_unverified`。
不要手写第二个守卫重复解析令牌。

## 访问令牌、刷新令牌与重用检测

访问令牌有效期短，主要用于每个业务请求。
刷新令牌有效期长，专门用来换新的访问令牌和新的刷新令牌。
访问令牌泄露时影响窗口短，刷新令牌泄露时影响时间长，所以两者保存和传输方式不同。

刷新令牌本身是一次性不透明随机字符串，服务端只保存它的哈希和所属令牌族。
每次刷新都会把旧令牌标记为已使用，并签发一条新的刷新令牌，新的令牌仍然属于同一个 `familyId`。
同一个旧刷新令牌第二次出现时，服务端会认为两端都持有它，撤销整个令牌族，要求用户重新登录。

![刷新令牌被使用后立即失效，旧令牌再次出现会触发整个令牌族撤销](../../assets/45-refresh-rotation.png)

*图 2：正常刷新每次换发新令牌；重复使用旧令牌会触发重用检测，让整组登录会话失效。*

`meeting-api` 的 `PrismaRefreshTokenStore` 把令牌族保存到数据库。
关键方法是 `markRefreshTokenUsed()`，它用条件更新保证并发请求只有一个能把 `usedAt` 从空改成时间。

```ts
async markRefreshTokenUsed(id: string, at: Date): Promise<boolean> {
  const updated = await this.db.orm.public.RefreshToken.where((token, { fns }) =>
    fns.and(token.id.eq(id), token.usedAt.isNull()),
  ).updateFirst({ usedAt: at });

  return updated !== null;
}
```

如果先查 `usedAt` 再更新，两个并发请求会同时读到空值，两个都成功刷新，重用检测就失效了。
数据库的条件更新把判断和写入放在同一条语句里，只有一个请求能拿到 `true`。
这里的 `id` 是刷新令牌的哈希，不是原始令牌；即使数据库泄露，也无法直接拿记录去换访问令牌。

刷新令牌族还要有 `familyExpiresAt`，防止用户每次刷新都无限续期。
一个用户可以有多个令牌族，比如手机一个、电脑一个，登出时只撤销当前那一个。
刷新接口应同时返回新的访问令牌和新的刷新令牌，客户端要用新值替换本地保存的旧值。

前端同时收到多个 401 时，只允许一个请求去刷新令牌。
其他请求先排队，等刷新完成后再拿着新访问令牌重放一次。
如果每个请求都各自调用 `/auth/refresh`，第二个请求会继续使用已经被轮换掉的旧刷新令牌，服务端会判定为重放并撤销整个令牌族，用户会在并发刷新时突然被登出。
刷新失败后清空本地登录态，不要无限重试，也不要在刷新接口本身返回 401 时继续触发刷新。

## 会话与 Bearer 怎么选

Session 适合浏览器后台和需要即时踢下线的系统。
服务端每次请求查询会话，注销、禁用账号和退出所有设备都能立刻生效。
代价是每个请求都要访问会话存储，并且多实例要共享存储、处理过期和并发轮换。

Bearer Token 适合移动端、命令行、服务间调用和多实例无状态校验。
服务端验证签名就能知道身份，不需要先查会话存储；但令牌签发后无法直接收回，只能靠短有效期、刷新令牌族撤销或在每个请求里查询用户状态。

`meeting-api` 可以用同一套认证模块同时支持两种方式。
浏览器登录走 `SignInService` 设置 HttpOnly Cookie，移动端登录走 `TokenService` 返回令牌对。
两种方式最终都通过 `AuthenticationGuard` 得到同一个 `AuthUser`，后面的授权逻辑不需要区分凭证来自 Cookie 还是 Bearer。

选择时可以按泄露后的恢复路径倒推：

- 要求用户改密码后所有设备立即失效，选服务端 Session，或实现用户级令牌版本查询。
- 服务分布在多个区域、希望减少中心存储访问，选短时 JWT，并接受撤销窗口。
- 浏览器需要无感续期，使用 HttpOnly 刷新 Cookie，同时处理 CSRF 和跨域。
- 移动端把刷新令牌放进系统安全存储，避免放进普通日志或网页存储。

不要把浏览器 Cookie 和 Bearer 的存储方式混在一起。
Cookie 登录的刷新接口如果接受请求体里的令牌，攻击者可能绕过 SameSite 限制；Bearer 客户端如果把令牌放进浏览器全局变量，刷新页面又要重新登录。
先确定客户端是什么，再决定哪种凭证放在哪里。

## 401、403 和刷新失败怎么排查

请求返回 401 时，先看响应头有没有 `WWW-Authenticate`，再看日志里的认证原因。
没有 `Authorization` 头、令牌过期、签名算法不符、`iss` 或 `aud` 不匹配、用户已被禁用，都会得到 401。
浏览器客户端还要检查是否把令牌误放进了 `Cookie` 而不是请求头，或者本地存储的还是上一次登录的旧令牌。

请求返回 403 时，令牌已经通过认证，问题在授权策略或资源归属。
检查当前用户的角色和策略参数，不要因为 403 就去刷新令牌，刷新令牌不会让一个没有权限的用户获得权限。
如果响应体里没有业务错误码，先看异常过滤器是否把认证模块的错误转换成了统一的错误结构。

刷新接口持续返回 401，按顺序检查：

1. 刷新令牌是否已经从数据库删除或被标记为已使用。
2. 同一个用户是否在多个标签页并发刷新了同一个令牌。
3. 服务端的密钥、签发者或受众配置是否刚刚更换，导致新旧令牌不兼容。
4. 服务器时间是否偏差过大，导致 `exp` 判断提前过期。

如果日志里出现大量 `refresh-token-reused`，通常说明客户端没有做刷新互斥，或者令牌在日志、监控和错误上报里被复制。
撤销整个令牌族是预期行为，不要为了减少掉线而关闭重用检测。
给用户保留重新登录的入口，并在事件监控里单独观察重放指标，既能发现客户端 bug，也能发现令牌泄露。

如果服务需要更换签名密钥，不能直接替换所有实例的环境变量后观察线上大面积 401。
密钥轮换要提前设计兼容窗口：新密钥先用于签发，旧密钥在一段时间内继续接受验证，再在确认旧令牌自然过期后移除。
访问令牌有效期越短，密钥轮换窗口越容易控制。
