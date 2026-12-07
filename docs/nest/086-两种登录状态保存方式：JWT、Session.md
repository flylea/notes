# 09.01 两种登录状态保存方式：JWT、Session

几乎每个网站都有登录功能。

登录之后，再次请求依然是登录状态。

但 HTTP 是无状态的。上一次请求和下一次请求之间，没有任何关联。

那登录状态怎么保存？

常见方案有两种：

- 服务端保存 session，客户端保存 session id。
- 客户端保存 JWT token，服务端只负责验签。

两种方案都能用，都有各自的坑。

## Session + Cookie

给 HTTP 加状态，最直接的办法是给每个请求打一个标记。

服务端保存这个标记对应的数据。

这个标记要自动带上，于是 HTTP 有了 cookie。cookie 里的数据，每次请求都会自动携带。

服务端根据 cookie 里的标记，查到对应的数据。

这份服务端数据叫 session，标记就是 session id。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7a447e0090f047c5ba6d5ed4df8d3207~tplv-k3u1fbpfcp-watermark.image)

如图，请求自动带上 cookie，两次请求都能找到 id 为 1 的 session。

服务端自然知道当前用户是谁，也能存其他状态。

这就是 session + cookie 的方案。

它有几个问题。

### CSRF

cookie 会自动带上。

你在一个网站登录了，再访问另一个网站。另一个网站如果发一个请求到原网站，cookie 依然会带上。

这就是 CSRF，跨站请求伪造。

攻击者可以在钓鱼网站放一个按钮，诱导你点击。

点击后，请求带着你的登录 cookie，服务端会当成你本人操作。

常见防护是校验 `Referer`，再加一个随机 token。

这个随机 token 可以放在参数或 header 里。钓鱼网站拿不到 token，就算带上 cookie 也过不了校验。

### 分布式 Session

session 存在单台服务器的内存里。

服务扩到多台后，用户在 A 机器登录，下一次请求可能打到 B 机器。

B 机器没有这份 session，就认不出用户。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/84a780b5c8ba496b8c72bd60c7d7e1cc~tplv-k3u1fbpfcp-watermark.image)

解决办法有两种：

- 在多台服务器之间复制 session。
- 把 session 统一存到 Redis。

项目里更常用第二种。所有服务器都去 Redis 读写同一份 session。

### 跨域

cookie 有 domain 限制。

设置 cookie 时指定了 domain，只有这个 domain 的请求才会带上。

`a.example.com` 和 `b.example.com` 可以把 domain 设为 `example.com`。

顶级域名不同就没办法。

AJAX 跨域请求默认也不带 cookie。

要带 cookie，前端要设置 `withCredentials: true`，后端要返回：

```http
Access-Control-Allow-Origin: https://app.example.com
Access-Control-Allow-Credentials: true
```

`Access-Control-Allow-Origin` 不能写 `*`，必须写具体域名。

Session 能实现登录状态，但要处理 CSRF、分布式和跨域。

## JWT

换一个思路。

状态不存服务端，直接放进请求里。

也不放 cookie，放 header。

这样能不能绕开上面那些问题？

可以。

这种 token 常用 JSON 保存，叫 JSON Web Token，简称 JWT。

JWT 是 request header 里的一段字符串，header 名通常叫 `authorization`。

它分三部分：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8fc3b58e61d34f4a9096c55aad5bd8c7~tplv-k3u1fbpfcp-watermark.image)

三部分分别是：

- header：保存签名算法。
- payload：保存具体数据。
- signature：把 header、payload 和密钥一起签名后的结果。

三部分分别做 Base64，再用点连起来：

```text
authorization: Bearer xxxxx.xxxxx.xxxxx
```

请求时带上这个 header，服务端就能拆出三部分。

服务端按 header 里的算法，用同一把密钥再算一次签名。

结果和 signature 一样，就说明 token 没被改过。

用户数据放在 payload 里。这样 HTTP 就有状态了：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8b161071501442dfa83e639dac13a89b~tplv-k3u1fbpfcp-watermark.image)

JWT 避开了 session 的几个问题：

- 不靠自动携带的 cookie，没有 CSRF。
- 状态不在服务端，天然支持多台服务器。
- 不靠 cookie 的 domain，跨域只要手动带 header。

但 JWT 也有问题。

### 安全性

JWT 的 payload 只是 Base64，不是加密。

拿到 token 的人都能解开 payload。

所以 JWT 要搭配 HTTPS。payload 里也不要放手机号、身份证号、余额这类敏感数据。

### 性能

JWT 把所有状态都放在 header 里。

每次请求都带，比只带一个 session id 大。

payload 越大，请求越慢。

所以 JWT 里只放必要字段。

### 没法立即失效

session 存在服务端。想踢人，删掉对应数据就行。

JWT 存在客户端。签发后，在过期前一直有效。

想让它立即失效，要额外记录状态：

- 黑名单。
- 用户版本号。
- 短 access token 加 refresh token。

短 access 加 refresh 是后端最常用的方案。

## 前端到底把 token 放哪

JWT 可以放三个地方：

| 位置 | 优点 | 风险 |
| --- | --- | --- |
| localStorage | 写起来简单，刷新页面还在 | XSS 能直接读走 |
| HttpOnly Cookie | JS 读不到 | 有 CSRF，要配 SameSite 和 CSRF token |
| 内存变量 | XSS 拿不到长期副本 | 刷新页面就没了 |

这套教程用双 token：

- access token 放内存或 localStorage，请求时放 `Authorization`。
- refresh token 放 HttpOnly cookie，只在刷新接口使用。

如果项目只做学习，也可以先把两个 token 都放 localStorage。

代价是 XSS 一旦发生，两个 token 都会泄漏。

## 一次请求怎么走

登录：

```http
POST /api/auth/login
Content-Type: application/json

{"email":"demo@example.com","password":"12345678"}
```

这段请求把邮箱和密码发给登录接口。服务端核对密码，返回：

```json
{
  "accessToken": "xxx",
  "refreshToken": "yyy",
  "tokenType": "Bearer",
  "expiresIn": "15m"
}
```

上面的响应里有 access 和 refresh 两个 token。前端保存 token。

访问受保护接口时带上：

```http
GET /api/bookings/mine
Authorization: Bearer xxx
```

这段请求把 access token 放进 `Authorization`。服务端 Guard 验签：

- 没带 token，返回 401。
- token 过期，返回 401。
- 签名不对，返回 401。
- 验签通过，把用户信息挂到 `request.user`。

前端收到 401：

- 如果是 access 过期，用 refresh 换新 token，再重试原请求。
- 如果 refresh 也失效，清空登录态，跳登录页。

不要把 401 当成普通错误弹窗。它代表登录态已经不能用了。

## 这个项目为什么选 JWT

这套教程的项目要支持多副本部署，也要支持 Web 和 App。

JWT 加 refresh 更合适：

- access 有效期短，泄漏后窗口小。
- refresh 存 Redis，可以撤销。
- 同一套接口服务 Web 和 App，不依赖 cookie。

Session 不是不能用。单体应用、同域页面、想立即踢人，Session 更简单。

选择要看项目约束，不要只看哪个词更流行。

## 参考链接

- [MDN HTTP Cookie](https://developer.mozilla.org/zh-CN/docs/Web/HTTP/Cookies)：Cookie 的作用域和安全属性。
- [RFC 7519 JWT](https://datatracker.ietf.org/doc/html/rfc7519)：JWT 的结构和声明。
- [OWASP CSRF](https://owasp.org/www-community/attacks/csrf)：跨站请求伪造和防护。
- [Nest 认证](https://docs.nestjs.com/security/authentication)：守卫和认证模块。

<!-- chapter-nav:start -->
---

← [08.18 基于 Redis 实现王者荣耀段位排行榜](./085-基于Redis实现王者荣耀段位排行榜.md) · [返回教程目录](./README.md) · [09.02 在 Nest 里实现 JWT](./087-Nest里实现JWT.md) →
<!-- chapter-nav:end -->
