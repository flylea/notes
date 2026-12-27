# CSRF 与 Cookie

用户已经登录会议室站点，又打开了另一个恶意页面。

恶意页面提交一个隐藏表单到会议室 API 的删除或预订接口。

浏览器会自动带上会议室站点的 Cookie，服务端如果只看到有效 Cookie 就执行操作，用户的登录态就被借用了。

这种让用户在不知情时发出已认证写请求的问题就是 CSRF。

![恶意站点借浏览器自动携带的 Cookie，向已登录站点发出用户不知情的写请求](../../assets/0330-1-csrf-attack.svg)

*图 1：攻击者不需要读取 Cookie，只需要让浏览器带着它向目标站点提交请求。*

## CORS 拦不住所有 CSRF

跨站请求能读取响应与能产生副作用是两件事。

浏览器用 CORS 阻止恶意页面读取响应。

普通 HTML 表单或不带预检的请求仍可能到达服务端并完成写入。

所以服务端必须确认“这个写请求是否由本站前端发起”。

Cookie 的 `SameSite` 属性是第一层限制。

`SameSite=Lax` 通常不随跨站 POST 携带，`SameSite=Strict` 更严格。

但 `SameSite=None` 场景、旧浏览器或同站子域仍需服务端检查。

服务端可以根据 `Origin`、`Referer` 或一次性 CSRF Token 判断请求来源。

检查 `Origin` 比依赖 `Referer` 更稳定，因为很多页面不发送完整来源。

NestJS 12 的 `enableCsrfProtection()` 通过请求头和来源判断浏览器写请求。

它在路由进入前运行，不需要额外安装包。

```ts
import { RequestMethod } from '@nestjs/common';

app.enableCsrfProtection({
  trustedOrigins: ['http://localhost:5173'],
  exclude: [
    {
      path: 'webhooks/payment',
      method: RequestMethod.POST,
    },
  ],
});
```

上面配置里的 `trustedOrigins` 写允许提交写请求的前端来源。

`exclude` 用于必须由外部站点回调的入口，例如支付 webhook。

排除的入口不能失去保护，服务端仍需验证 webhook 签名和重放窗口。

配置里的路径不带全局前缀。

项目有 `/api` 前缀时，排除项仍写 `webhooks/payment`。

`GET`、`HEAD` 和 `OPTIONS` 通常被视为读取方法，但业务也不能用 GET 删除预订。

任何改变状态的按钮或链接都使用 POST、PUT、PATCH 或 DELETE。

## Cookie 与 Bearer Token 的 CSRF 边界

Cookie 由浏览器自动附加到同站请求，攻击者可以借它发请求但读不到它。

Bearer Token 放在 JavaScript 内存或 `Authorization` 请求头中，普通跨站表单不会自动附加。

所以纯 Bearer API 通常不需要为每个请求加 CSRF Token。

这不代表 Bearer API 天然安全。

页面发生 XSS 后，脚本可以读取内存中的访问令牌，再主动发请求。

CSRF 防护解决“借用浏览器已有凭证”，XSS 防护解决“脚本冒充页面执行操作”。

浏览器项目把刷新令牌放进 `HttpOnly` Cookie 时，刷新和登出入口仍要检查 CSRF。

`HttpOnly` 只阻止脚本读取值，不阻止浏览器自动发送。

如果前端和 API 在不同站点，允许来源要同时写入 CORS 和 CSRF 配置。

CORS 决定能否读取响应，CSRF 配置决定能否执行写操作，两者不能互相替代。

WebSocket 握手也不经过普通 HTTP 表单链路。

用 Cookie 认证 WebSocket 时，服务端要检查握手请求的 `Origin`，并在连接建立后继续验证每条消息的权限。

![Cookie 会话需要 SameSite、服务端来源校验和业务授权共同保护](../../assets/0330-2-csrf-defense.svg)

*图 2：浏览器属性限制自动携带，服务端校验来源并确认当前用户具有写权限。*

## 配置顺序与代理边界

CSRF 检查要早于路由处理和业务 Guard。

它应读取原始 `Origin`、`Host` 和代理转发的协议信息。

Nginx 改写 `Host` 或终止 HTTPS 后，API 看到的协议可能与应用公开地址不同。

代理要保留原始主机，并把外部协议传给受信任的应用。

应用只能信任明确配置的代理来源。

本地调试时允许 `http://localhost:5173`，生产环境只允许正式域名。

不要把 `Origin` 缺失的所有请求都当成安全请求。

脚本、移动端和内部服务调用不会自然带浏览器头，需要按调用方设计单独认证路径。

面向浏览器的 Cookie 写接口应在没有可信来源时拒绝。

## 常见失败与恢复

浏览器写请求返回 403，但读取接口正常时，先检查 Network 面板里的 `Origin`。

确认它是否在 `trustedOrigins` 中，以及反向代理是否保留了正确的协议和 `Host`。

本地开发正常、部署后失败时，检查生产环境是否漏掉前端域名。

登录后跨子域写请求失败时，检查前端的 `credentials` 设置和服务端允许来源。

webhook 返回 403 时，可以为它添加精确的 `exclude`，再验证签名、时间戳和幂等键。

不要把整个 `/api` 前缀加入排除，否则业务写接口也会失去 CSRF 检查。

如果攻击者可以通过 GET 删除预订，应把删除接口改成 DELETE 并同步修改前端。

CSRF 配置只检查写请求来源，不能修复接口本身的越权。

Controller 和 Service 仍要执行认证、角色策略与资源归属检查。

## 本章小结

CSRF 利用浏览器自动附带 Cookie 的特性，让恶意站点借用户的登录态发写请求。

`SameSite`、CORS、服务端来源检查和 CSRF Token 分别负责不同边界。

使用 Cookie 认证时，写接口、刷新接口、登出接口和 WebSocket 握手都要检查来源。

下一步限制请求频率，降低登录猜测、短信发送和昂贵接口被大量调用的风险。

## 参考链接

- [NestJS: CSRF Protection](https://docs.nestjs.com/security/csrf)
- [OWASP: CSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
- [MDN: SameSite cookies](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie#samesitesamesite-value)
- [MDN：Sec-Fetch-Site](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Sec-Fetch-Site)
