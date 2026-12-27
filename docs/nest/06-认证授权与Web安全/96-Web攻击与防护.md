# 第 96 章 XSS、CSRF、CORS、SQL 注入、IDOR、限流与 HTTPS

认证只回答“你是谁”，安全还要回答“输入是否可信、请求是否由用户本人发起、这个用户能否操作这条资源”。
下面这些问题经常一起出现，必须分别理解边界。

![Web 常见攻击面与对应的分层防线](../assets/43-web-attacks.png)

*图 1：XSS 在浏览器执行脚本，CSRF 利用浏览器自动带 Cookie，注入把数据当代码执行，越权直接访问别人的资源。*

## XSS：把不可信内容当代码

跨站脚本（XSS）发生在页面把用户输入当作 HTML 或 JavaScript 执行时。
存储型 XSS 把恶意内容存进数据库，反射型 XSS 把请求参数直接拼进页面。
前端框架默认转义文本，但 `v-html`、`dangerouslySetInnerHTML`、手写模板拼接会绕过保护。

API 侧要做的是返回正确的 `Content-Type`，不把用户上传的 HTML/SVG 当同源页面渲染，设置 Content-Security-Policy，避免把敏感令牌放在脚本可读位置。
输入过滤不能替代输出编码。

### 输入过滤和输出编码不是同一件事

输入校验决定“愿不愿意接收这个值”，输出编码决定“把值放到 HTML、属性、URL 或 JavaScript 的哪个上下文时怎样转义”。
同一个字符串放进 `<div>`、`href` 和 `<script>` 的转义规则不同，不能靠把所有 `<` 替换掉解决。
API 返回 JSON 时使用 `Content-Type: application/json`，前端默认按文本渲染；只有经过可信白名单消毒的 HTML 才允许 `v-html` 或 `dangerouslySetInnerHTML`。

上传文件也要防止把任意 HTML/SVG 在同源路径直接打开：按魔数识别真实类型，设置 `Content-Disposition: attachment` 和 `X-Content-Type-Options: nosniff`，把不可信文件放在隔离的域名或对象存储。
CSP 是降低 XSS 影响的外层防线，不是允许拼接 HTML 的借口。

## CSRF：浏览器自动带上的凭证

跨站请求伪造（CSRF）利用浏览器会自动携带 Cookie 的特性，让用户在不知情时向已登录站点提交请求。
使用 Cookie 保存登录态时，写操作要开启 SameSite，使用 CSRF Token 或校验 Origin/Referer。
仅使用 `Authorization: Bearer` 头且令牌不被脚本读取时，浏览器不会自动附带它，CSRF 风险不同。

CSRF 的攻击前提是“浏览器会自动带凭证”和“服务端仅凭凭证判断请求来自用户本人”。
防御要从两端一起做：

1. Cookie 设置 `SameSite=Lax` 或 `Strict`，降低跨站自动携带；
2. 对修改状态的请求校验一次性 CSRF Token（与会话绑定）或严格校验 Origin；
3. 不接受 GET 查询参数执行删除、审批或修改；
4. 刷新令牌放在 HttpOnly Cookie 时，刷新和登出接口同样需要 CSRF 防护。

`Authorization: Bearer` 不会被普通跨站表单自动附带，但这不表示接口天然安全：如果访问令牌被 XSS 读取，攻击者仍能直接发请求。
CSRF 防护解决“借浏览器已有的凭证”，XSS 防护解决“脚本窃取或冒用页面”，二者不能互相替代。

CORS 是浏览器跨域资源共享策略，它决定哪些来源可以读取响应，不是身份认证，也不能阻止同源 XSS。
配置 CORS 时白名单使用明确来源，不要在生产环境写 `origin: true` 并同时允许所有敏感接口。

涉及 Cookie 的跨域请求，前端需要 `credentials: 'include'`，服务端 `Access-Control-Allow-Credentials` 必须为 true，且 `Access-Control-Allow-Origin` 不能是 `*`，只能是明确允许的来源。
预检请求会先询问允许的方法和头，不要让允许头无限反射请求里的 `Access-Control-Request-Headers`。
开发和生产的来源列表配置化，默认关闭未知来源，比一个全局 `origin: true` 更安全。
CORS 只是浏览器执行的安全策略，curl/Postman 和服务端到服务端调用不会受它保护。

## SQL 注入与输入校验

SQL 注入来自把用户输入拼接进 SQL 字符串。
参数化查询、Prisma 8 的绑定参数和模板插值会把它当数据而不是代码。
动态排序字段、表名和列名不能用绑定参数解决，必须使用白名单。

```ts
const sortable = new Set(['createdAt', 'startTime', 'endTime']);
if (!sortable.has(input.sort)) {
  throw new BadRequestException('不支持的排序字段');
}
```

输入校验防止非法形状，不负责权限。
所有字符串都经过长度和格式限制，错误信息不要回显数据库语句。

`ILIKE '%' || input || '%'` 里的 `%` 和 `_` 是通配符，用户输入需要转义或采用全文搜索，否则可能构造极慢的模式匹配。
raw SQL 的 `VALUES`、`WHERE` 值都走参数绑定；`ORDER BY`、`SELECT` 列名和表名只从后端白名单映射到固定字符串。
ORM 并非免疫注入：Prisma 8 的动态字段、原始 SQL 模板、`unsafe` 字符串拼接仍然可能把用户输入当 SQL 片段。
不要为了“查询灵活”把前端传来的 sort 直接拼进去。

## IDOR：对象级越权

不安全的直接对象引用（IDOR）是修改 URL 或请求体里的 ID 访问别人的资源，例如把 `/api/bookings/123` 改成 `/api/bookings/124`。
前端隐藏按钮不具备安全性，服务端每次读取、修改、删除都要根据数据库记录检查归属或管理员身份。

资源不存在返回 404，存在但无权限返回 403，两种结果要分清。
列表接口按当前用户过滤，详情接口调用资源策略，批量接口也不能漏掉逐行归属检查。

资源级授权要绑定“当前认证主体 + 动作 + 具体资源”，不能只检查角色。
普通用户可以创建预订，不代表可以查看任意预订；管理员可以审批某会议室，不代表可以读取所有用户的私密文件。
按 ID 查询资源时要先取记录再检查归属，不能先返回数据再让前端隐藏。
批量接口和导出接口是 IDOR 高发处，必须逐项过滤，无法确定归属的项不能被静默跳过或越界返回。

对象级授权（BOLA）常与批量赋值（BOPLA）一起出现：请求体里如果直接传入 `role`、`ownerId`、`status`，用户可能把自己的角色改成 ADMIN 或把预订归属改给别人。
输入 DTO 只能包含当前操作允许修改的字段，角色、所有者、审批状态由服务端根据当前身份和状态机决定。
Zod 校验结构只是第一关，字段级权限仍需 Service 明确赋值。

## 限流、HTTPS 和日志

登录、验证码、上传等接口要限流，降低暴力破解和资源滥用风险。
HTTPS 保护传输中的密码、令牌和 Cookie；反向代理转发时要正确信任 `X-Forwarded-Proto`。
日志脱敏，密码、令牌、完整 Cookie、连接串和完整请求体不能写进日志或错误上报。

限流要区分用户、IP、账号和接口成本：登录失败按账号和来源组合计数并指数退避，短信验证码按接收者和来源双限，上传按大小与频率限制，昂贵报表按用户配额限制。
返回 429 并带 `Retry-After`，不要把限流状态放在单个进程内存里，否则多实例部署时每个实例各有自己的计数；但也不要因为引入 Redis 就把限流逻辑写成阻塞主请求的长事务。

HTTPS 保护的是传输中的机密性和完整性，不能防止 XSS 读取页面内令牌，也不能替代访问控制。
生产环境使用 HSTS 前先确认 HTTPS 稳定，避免把有证书问题的站点锁死在浏览器里。
信任代理头时要限定可信代理地址；应用直接暴露公网时，不能随便相信客户端伪造的 `X-Forwarded-For` 来做审计或限流。

## 本章小结

XSS 防输出执行和脚本窃取，CSRF 防浏览器自动带凭证，CORS 只控制浏览器跨域读取；SQL 注入靠参数化查询和动态标识符白名单，IDOR/BOLA 靠服务端逐资源鉴权，批量赋值靠字段白名单。
限流降低滥用，HTTPS 保护传输，日志脱敏和密钥管理防止二次泄露；每一层都只解决自己那一类问题，不能互相替代。

## 参考链接

- [OWASP Top 10](https://owasp.org/www-project-top-ten/)
- [OWASP API Security Top 10](https://owasp.org/API-Security/)
- [OWASP Cross Site Scripting Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html)
- [MDN CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)

---

← [第 95 章 会话、Cookie、JWT 与刷新令牌](95-会话Cookie与JWT.md) · [返回教程目录](../README.md) · [第 97 章 用官方认证包实现注册、登录与刷新](97-注册登录与刷新.md) →
