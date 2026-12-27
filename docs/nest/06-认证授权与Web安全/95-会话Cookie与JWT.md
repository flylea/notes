# 第 95 章 会话、Cookie、JWT 与刷新令牌

HTTP 请求本身没有记忆。
登录之后，服务端要让下一次请求知道“这是同一个用户”，常见方式有两种：服务端保存会话并给浏览器一个会话 ID，或签发带签名的访问令牌。
两者都可以配合 Cookie 传输。

![登录签发访问令牌和刷新令牌，后续请求验证身份](../assets/20-auth-flow.png)

*图 1：登录成功后签发短时访问令牌和一次性刷新令牌，受保护接口先验证令牌再进入业务。*

## 会话和 Cookie

会话模式下，服务端保存 `sessionId -> user` 的映射，浏览器只保存随机的会话 ID。
Cookie 是浏览器自动附带在请求头中的键值对，设置 `HttpOnly` 后 JavaScript 无法读取，设置 `Secure` 只通过 HTTPS 发送，设置 `SameSite` 限制跨站请求是否携带。

Cookie 带来的风险是 CSRF：浏览器会自动带上同站 Cookie，因此写操作要使用 SameSite、CSRF Token 或校验 Origin。
会话存储需要清理过期数据，多实例部署要使用 Redis 或数据库等共享存储。

### Cookie 属性分别做什么

服务端用 `Set-Cookie` 写入 Cookie 时，常见属性有：

- `HttpOnly`：JavaScript 的 `document.cookie` 读不到，降低 XSS 读取会话 ID 的风险，但不能阻止服务端被攻破后的伪造；
- `Secure`：只在 HTTPS 请求中发送，生产环境不能让 Cookie 通过明文 HTTP 传输；
- `SameSite=Lax/Strict`：限制跨站请求携带 Cookie，Lax 对顶层导航较宽容，Strict 更严格，需要结合登录跳转和前后端是否同站选择；
- `Path` 和 `Domain`：限制作用路径和域名，不要无必要把 Cookie 作用域开得过大；
- `Max-Age` / `Expires`：决定浏览器何时删除，服务端仍要独立检查会话/令牌是否过期。

Cookie 适合浏览器自动携带，这正是 CSRF 的前提。
Bearer token 放在 `Authorization` 请求头时，浏览器不会自动为跨站表单附上它，但页面 XSS 能读到 JavaScript 存储的访问令牌。
因此没有“把令牌放哪里就永远安全”的单一答案，需要结合 XSS、CSRF、HTTPS 和令牌有效期一起设计。

## JWT 是什么

JWT 由头部、载荷和签名三部分组成，用点分隔。
载荷中可以放 `sub`（用户 ID）、`iss`（签发者）、`aud`（受众）、`iat`、`exp` 等声明。
载荷只是 Base64URL 编码，不是加密，不能放密码、令牌或敏感个人数据。

服务端用密钥验证签名，确认令牌没有被篡改。
签名有效不代表令牌永远有效：还要检查过期时间、签发者、受众和用户当前状态。
密钥泄露后所有令牌都可能被伪造，必须通过环境变量或密钥管理系统保存并在泄露时轮换。

### JWT 的声明不能代替服务端状态

常见 JWT 声明有 `sub`（主体/用户 ID）、`iss`（签发者）、`aud`（受众）、`iat`、`exp`（签发/过期时间）和 `jti`。
客户端只应信任服务端验证签名后的声明；服务端至少检查签名算法、`iss`、`aud`、`exp`，并把 `sub` 当成内部标识而不是展示文本。
不要把角色永久写死在长时间有效的令牌里：角色被降级后，旧令牌在过期前仍会被信任。
对权限变化敏感的接口，可以在 `JwtBearerProvider.validate()` 中读取当前用户状态并拒绝已禁用账号。

JWT 不自动加密。
任何拿到令牌的人都可以 Base64URL 解码看到载荷，因此不能放密码、完整身份证号、密钥或内部错误堆栈。
需要加密令牌时使用专门的 JWE 或仅依赖 TLS 传输，不能把普通 JWT 当成保密容器。
时钟偏差可以给过期检查留很小容差，但不要把容差设成几十分钟；签发密钥和验证密钥的轮换需要保留过渡窗口并记录 `kid` 等线索。

## 访问令牌和刷新令牌

访问令牌有效期短，例如 15 分钟，用来访问 API。
刷新令牌有效期长，例如 7 天，用来换取新的访问令牌。
刷新令牌应当是一次性不透明随机字符串，服务端只保存它的哈希，并把它归属于一个令牌族。

每次刷新都会把旧刷新令牌标记为已使用并签发新令牌对。
如果旧刷新令牌再次出现，说明它可能被复制，服务端应撤销整个令牌族，要求用户重新登录。
这个机制叫刷新令牌轮换和重用检测。

## 浏览器该放哪里

把令牌放 `localStorage` 方便前端读取，但页面出现 XSS 时会被脚本取走。
把刷新令牌放 `HttpOnly; Secure; SameSite=Lax/Strict` Cookie 可以降低脚本读取风险，但要配合 CSRF 防护。

本教程 API 演示使用 JSON 返回令牌对，方便移动端和 API 客户端理解协议；浏览器接入时把刷新令牌放入 HttpOnly Cookie，访问令牌短时保存在内存或受 protections 的环境里，并在收到 401 时最多刷新一次，刷新失败就跳到登录页，不要在拦截器里无限重试。

浏览器实践通常把刷新令牌放进 `HttpOnly; Secure; SameSite=Lax/Strict` Cookie，把短时访问令牌放在内存中，刷新时由服务端返回新的访问令牌。
这样页面每次刷新后重新调用一次刷新接口，XSS 很难直接读到刷新令牌；但 Cookie 会被浏览器自动携带，因此刷新/登出入口仍需要 CSRF 防护。
若把刷新令牌也返回给 JavaScript 存 `localStorage`，部署简单却把长期凭证暴露在 XSS 下，安全性更差。

前端收到 401 后只尝试一次刷新：先判断当前请求是否已经重试过，再调用独立的刷新入口，成功后重放原请求，失败则清理本地状态并回到登录页。
多个并发请求同时 401 时，应共用同一个刷新 Promise，避免十个请求各自刷新导致刷新令牌被轮换十次。
刷新接口不要经过递归拦截器，否则可能死循环。

### Session 与 JWT 的取舍

服务端 Session 依赖共享存储，查询成本稳定，撤销直接，浏览器自动携带 Cookie；缺点是每次请求通常要查会话存储，多实例需要 Redis/数据库等共享状态，CSRF 防护必不可少。
JWT 访问令牌在有效期内不需要查询用户会话表，适合 API 和多端调用；缺点是撤销不即时，必须依赖短有效期、刷新令牌状态或黑名单，密钥管理也更关键。

本教程 API 先采用短时访问 JWT + 服务端保存的刷新令牌族，兼顾无状态访问和可撤销长期会话。
支付、改密码、封禁账号等高风险操作可以在 Service 再验证当前状态；如果业务需要即时踢出所有访问令牌，应使用共享黑名单或直接切换为服务端会话。
没有一种 token 方案适合所有系统，关键是明确泄露后的恢复路径。

## 本章小结

会话 ID 由服务端查存储识别用户，JWT 用签名和声明识别会话；Cookie 的 HttpOnly、Secure、SameSite 降低风险但不消除 CSRF。
访问令牌短时有效，刷新令牌一次性轮换、存哈希、支持重用检测和撤销；Session 更适合需要即时撤销的场景，JWT 更适合短时无状态验证。
客户端收到 401 最多刷新一次并合并并发刷新，令牌与载荷都不能进入日志。

## 参考链接

- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [RFC 7519: JSON Web Token](https://www.rfc-editor.org/rfc/rfc7519)
- [MDN HTTP Cookies](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Cookies)
- [OAuth 2.0 Security Best Current Practice](https://www.rfc-editor.org/rfc/rfc9700)

---

← [第 94 章 认证、授权、加密、哈希、盐与慢哈希](94-认证授权与密码学基础.md) · [返回教程目录](../README.md) · [第 96 章 XSS、CSRF、CORS、SQL 注入、IDOR、限流与 HTTPS](96-Web攻击与防护.md) →
