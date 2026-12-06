# 09.01 两种登录状态保存方式：JWT、Session

登录接口核对完邮箱和密码，真正的问题才开始：下一次请求带着什么，服务端凭什么相信“这就是刚才那个人”？

真正的分水岭是：这份“已登录”的状态，你打算存在客户端，还是存在服务端。能不能踢人、能不能水平扩容、令牌放 cookie 还是 localStorage，都由这一句决定。

## 登录状态放在客户端，还是服务端

HTTP 请求本身不保存身份。连接可以复用，但协议不会记住上一位访客。服务器因此不必为每个打开页面的人留一块内存。

登录要打破这个前提，只有两条路。

Session 把状态留在服务端。服务端维护一张会话表，客户端只拿一个编号，也就是 session id。之后每次请求带上这个编号，服务端查表，找到对应的用户和角色。

JWT 把状态放进令牌。服务端把身份信息编码进令牌，再用密钥签名。之后每次请求把整张令牌带回来，服务端验签即可，不必查会话表。签名保证内容没被改过，但不会隐藏内容。

JWT 的结构是三段 Base64URL，用点分隔：

```text
eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyXzEyMyIsInR5cGUiOiJhY2Nlc3MiLCJpYXQiOjE3NjM1MDAwMDAsImV4cCI6MTc2MzUwMDkwMH0.5m1o...
   header（算法）payload（数据）signature（签名）
```

![JWT 的三段结构](../../assets/0901-1-jwt-structure.png)

> **图 09.01-1** JWT 由 header、payload 和 signature 三段组成。图里只是通用示例，用了 RS256，payload 里也放了 `admin`；本文统一用 HS256，并且不把角色写进 payload。来源：[FusionAuth](https://fusionauth.io/img/shared/json-web-token.png)

上面这段是 JWT 的典型形态。payload 只是 Base64URL，不是加密，拿到令牌的人不需要密钥就能读：

```bash
TOKEN='<JWT>'
node -e "console.log(JSON.parse(Buffer.from(process.argv[1].split('.')[1], 'base64url')))" "$TOKEN"
# { sub: 'user_123', type: 'access', iat: 1763500000, exp: 1763500900 }
```

这段代码只解码中间那段，不验证签名。签名保证的是“内容没被改过”，不保证“内容看不见”。所以身份证号、手机号、内部金额这类东西不能塞进 payload。

上面示例中，`split('.')[1]` 取到的就是 payload。你能直接读出 `sub` 和 `exp`，攻击者拿到 token 后也能做同样的事。

## 两种方案各付什么代价

把两套方案放在一起看：

| 对比项 | Session | JWT |
| --- | --- | --- |
| 撤销 / 踢下线 | 删一条记录，立即生效 | 需要黑名单、版本号，或等过期 |
| 水平扩容 | 必须共享 store，通常是 Redis | 天然无状态，加副本就行 |
| 单请求开销 | 一次 store 查询 | 一次验签，纯 CPU |
| 客户端可见信息 | 只有随机 sid | payload 可被任何人解码 |
| CSRF 暴露面 | 高，cookie 会自动携带 | 低，前提是放在 Authorization header |
| XSS 暴露面 | 低，cookie 可以设 HttpOnly | 高，放在 localStorage 就会被脚本读走 |
| 实现复杂度 | 低，中间件加 store | 中，要处理签发、刷新、轮换和时钟偏差 |

看完这张表会发现：安全性不取决于选哪个，取决于细节做没做对。Session 没配 `SameSite` 一样会被 CSRF；JWT 把密钥写进仓库、不校验算法、把 `exp` 设成 30 天，一样能被伪造和重放。

三个最常见的配置错误：

- 密钥写进仓库。把 `JWT_SECRET: 'change-me'` 提交到 Git，历史里就永久留了一份。修复动作是轮换密钥；只改环境变量不够，因为拿到密钥的人可以自签任意用户的令牌。换密钥会让所有已签发令牌失效，代价是全员重新登录。
- payload 进了日志。把手机号塞进 JWT，方便下游直接取用。只要网关把 `Authorization` 头原样打进访问日志，payload 就等于明文外泄。JWT 的 payload 不是密文。
- sid 只配了一半。设了 `HttpOnly`，漏了 `SameSite`，第三方页面构造一个表单 POST 过来，浏览器照样带 cookie。修法是 `SameSite=Lax`，关键写操作再校验 `Origin` 头或 CSRF token。

这三个错误都不是选型问题。换成另一种方案，同样的疏忽照样出事。

## 算法和存放位置

JWT 的签名算法有三种常见选择：

| 算法 | 密钥形态 | 验签侧是否持有签名密钥 | 适用 |
| --- | --- | --- | --- |
| HS256 | 对称共享密钥 | 是，泄露即失守 | 单体或同一信任域内的服务 |
| RS256 | RSA 公私钥 | 否，只拿公钥 | 多服务、第三方对接，配 JWKS 轮换 |
| EdDSA | Ed25519 公私钥，更短更快 | 否 | 新项目可选，Node 18+ 可用，具体看 JWT 库的 engines 和封装 |

这个项目是单体 API 加多副本，先用 HS256。配置简单，一个 `JWT_ACCESS_SECRET` 就够。规则有两条：

- 验证时显式指定算法白名单，例如 `algorithms: ['HS256']`。不指定的话，某些实现会接受 `alg: none`，或者把 HS256 当成 RS256 处理。
- 轮换密钥时预留 `kid`。旧密钥只用于验签，不用于签发，过渡一周后删除。没有这一步，轮换密钥就等于强制全员掉线。

令牌放在哪里，比用什么算法更容易出事：

| 存放位置 | XSS 风险 | CSRF 风险 | 跨域 / 多端 | 适用 |
| --- | --- | --- | --- | --- |
| `localStorage` | 高，任何注入脚本都能读 | 无 | 需要处理 CORS | 内部工具、纯 SPA 且 CSP 严格 |
| `HttpOnly` Cookie | 低，JS 读不到 | 有，需要 `SameSite` 和 CSRF token | 同站最省事，跨站要配置 | 浏览器端首选 |
| `Authorization` header | 中，由前端代码保管 | 无 | 移动端和第三方调用标准做法 | App、开放 API |

这个项目选的是第三种组合：access token 放前端内存，刷新页面时用 refresh 换回来；refresh token 放 `HttpOnly` cookie。浏览器端拿不到 access 的长期副本，API 调用走 header，也不吃 CSRF。代价是前端要处理“刷新页面后重新换 token”这一步，09.06 会展开。

## 短 access + 长 refresh

JWT 最大的代价是签发之后、过期之前收不回来。把 access 的有效期压短，再用一条可撤销的 refresh 续期，就能把“收不回来”的窗口控制住：

```mermaid
flowchart LR
  L["登录成功"] --> A["access 15 分钟<br/>放内存"]
  L --> R["refresh 7 天<br/>HttpOnly cookie"]
  A -->|过期| X["401"]
  X --> S["POST /auth/refresh<br/>带 refresh cookie"]
  S -->|校验 Redis 中的 refresh 记录| N["新 access + 新 refresh"]
  N --> A
  U["登出 / 封号"] --> D["删 Redis 里的 refresh 记录"]
  D --> F["refresh 立即失效<br/>access 最多再活 15 分钟"]
```

上面这张图里，access 只负责短期访问，refresh 负责续期，Redis 只保存可撤销的 refresh 记录。三者各管一段，撤销窗口才会落在 15 分钟以内。

1. refresh 记录存 Redis。撤销重新变得便宜，删 key 即可，不用维护 JWT 黑名单。
2. 每次刷新都轮换。旧 refresh 用掉就作废，换发新的。同一个 refresh 被用第二次，说明它可能已经泄漏，整个家族全部作废。
3. access 只带最小信息。 `sub`、`type`、`exp` 就够。角色不要塞进去，否则改权限要等 access 过期才生效。

多端登录也按这个模型扩展。refresh 记录里带 `deviceId`，另建一个 `user:{userId}:sessions` 集合存这个用户的所有会话。踢单台就删对应记录，全踢就遍历集合删除。因为 access 只有 15 分钟，删掉 refresh 之后最多 15 分钟彻底下线；要求“立刻”的话，再加一层 `tokenVersion`，每个请求比一次版本号。

真实系统里，Session 和 JWT 也经常同时存在。浏览器到 BFF 用 Session，BFF 到内部微服务用 JWT。边缘用 cookie 省事，内部服务之间验签即可。代价是多一层令牌转换，好处是每种方案都用在自己擅长的位置。

## 这个项目为什么选 JWT 双 token

结论要看项目约束：这个项目用 JWT 双 token，成本最低。

1. 服务要能水平扩。compose 里的 API 允许起多个副本。Session 必须额外维护一个高可用 store，JWT 在这条上是零成本。
2. 既要无感，也要能踢人。access 15 分钟保证撤销窗口可接受，refresh 存 Redis 保证登出和封号能立即生效。
3. 前后端分离加移动端。 `Authorization` header 让同一套接口同时服务 Web 和 App，不需要为两端各写一套会话逻辑。

边界也要写清楚，否则 JWT 会被用坏：

- 角色、权限、余额不进 payload。
- 密钥至少 32 字节，只从环境变量读，开发和生产分两套。
- 时钟偏差按 30 秒容忍，`iat` 和 `nbf` 不要拿来做业务判断。
- 任何“立即封号”的需求都走 refresh 撤销，不指望 JWT 自己过期。

下一节把这些选择落成代码：JWT 怎么签发、怎么验签、怎么挂到 `request.user`，以及哪些接口必须显式放行。

<!-- chapter-nav:start -->
---

← [08.18 基于 Redis 实现王者荣耀段位排行榜](../08-Redis与缓存/18-基于Redis实现王者荣耀段位排行榜.md) · [返回教程目录](../../README.md) · [09.02 在 Nest 里实现 JWT](02-Nest里实现JWT.md) →
<!-- chapter-nav:end -->
