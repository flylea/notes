# 09.09 如何用 OAuth 2.0 做三方授权

“用 Google 登录”不是把 Google 的用户名密码拿到自己服务器。

用户是在 Google 的页面登录，授权你的应用读取昵称和邮箱。你的应用拿到的是授权码，不是密码。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f67384306a1148a89212ba8e5b0a984a~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=858&h=568&s=353032&e=png&b=fefdfd)

## 四个角色

资源所有者是用户，客户端是你的 Nest 应用，授权服务器是 Google，资源服务器是 Google 的用户信息接口。

客户端不能保存用户的 Google 密码。它拿到的是一张有时间限制的授权凭证。

OAuth 2.0 负责授权，OpenID Connect 在它上面补了身份层。登录场景通常一起用。

## 先在 Google Cloud 建客户端

代码之前，先去 Google Cloud Console 建一个项目：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/210641057bd44f828df63751785986ec~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2506&h=1700&s=800910&e=gif&f=23&b=fdfdfd)

然后在 API & Services 里配置 OAuth consent screen，类型选 External：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dd675dd9c1094ceda5d93e1de9ec4051~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1634&h=1124&s=216029&e=png&b=fefefe)

接着创建 OAuth client ID，应用类型选 Web application：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fd52dfd2e7224fba92e6b5da86d03a54~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1338&h=1626&s=206530&e=png&b=fefefe)

回调地址要和代码里的 `redirect_uri` 完全一致。少一个斜杠，授权时就会报 `redirect_uri_mismatch`。

创建完拿到 client id 和 client secret：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d957e6036feb401f9cc180572dd53517~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1388&h=1216&s=156829&e=png&b=f0f0f0)

写进 `.env`，不要提交到 git：

```bash
GOOGLE_CLIENT_ID=<client-id>
GOOGLE_CLIENT_SECRET=<client-secret>
GOOGLE_REDIRECT_URI=http://localhost:3000/auth/google/callback
```

这段配置里，`<client-id>` 和 `<client-secret>` 换成控制台显示的值。

## 授权码加 PKCE

现代 Web 应用优先用授权码模式，再加 PKCE。

先生成 verifier 和 challenge：

```ts
// src/auth/oauth.service.ts
import { createHash, randomBytes } from 'node:crypto';

const verifier = randomBytes(32).toString('base64url');
const challenge = createHash('sha256')
  .update(verifier)
  .digest('base64url');
```

`verifier` 留在服务端会话里，`challenge` 发给授权服务器。回调时再交 verifier，证明发起请求的还是同一个客户端。

发起授权：

```ts
const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
url.searchParams.set('client_id', process.env.GOOGLE_CLIENT_ID!);
url.searchParams.set('redirect_uri', process.env.GOOGLE_REDIRECT_URI!);
url.searchParams.set('response_type', 'code');
url.searchParams.set('scope', 'openid email profile');
url.searchParams.set('state', state);
url.searchParams.set('code_challenge', challenge);
url.searchParams.set('code_challenge_method', 'S256');
```

浏览器跳转到这个地址。用户同意后，Google 把浏览器重定向到你的回调地址，并带上 `code` 和 `state`。

## 换取 token

```ts
const body = new URLSearchParams({
  grant_type: 'authorization_code',
  code,
  client_id: process.env.GOOGLE_CLIENT_ID!,
  client_secret: process.env.GOOGLE_CLIENT_SECRET!,
  redirect_uri: process.env.GOOGLE_REDIRECT_URI!,
  code_verifier: verifier,
});

const response = await fetch('https://oauth2.googleapis.com/token', {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body,
});
```

这段请求用授权码换 access token 和 id token。`client_secret` 只能放在服务端。

拿到 id token 后，校验签名、issuer、audience 和过期时间，再读取 `sub`、`email`、`name`。

## 前端什么时候参与

前端只负责跳转和展示。登录按钮可以直接跳转到后端提供的授权入口：

```text
window.location.href = '/auth/google/start'
```

不要在前端保存 `client_secret`，也不要把授权码写进 URL 后长期保存。

移动端可以用系统浏览器打开授权页。App 内嵌 WebView 容易被平台限制，也会影响安全判断。

## 失败路径

常见错误：

```text
redirect_uri_mismatch
invalid_grant
```

第一个是回调地址和 Google 后台配置不一致。第二个通常是授权码过期、重复使用或 verifier 不匹配。

恢复时先清掉旧的 state 和 verifier，再重新走一遍授权流程。不要让前端自动无限重试，否则会把错误放大。

## 参考链接

- [OAuth 2.0](https://oauth.net/2/)：OAuth 2.0 规范和授权模式。
- [PKCE](https://oauth.net/2/pkce/)：授权码模式下的 proof key。
- [Google OAuth](https://developers.google.com/identity/protocols/oauth2/web-server)：Web 服务端授权流程。

- [Nest 官方文档：认证](https://docs.nestjs.com/security/authentication)
<!-- chapter-nav:start -->
---

← [09.08 实现单点登录](./093-单点登录.md) · [返回教程目录](./README.md) · [09.10 实现三方扫码登录](./095-三方扫码登录.md) →
<!-- chapter-nav:end -->
