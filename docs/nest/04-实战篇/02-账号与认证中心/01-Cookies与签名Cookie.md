# 账号中心落地：Cookie 签名与安全属性

账号中心把浏览器会话保存在 Cookie 中，服务端每次收到请求都要确认 Cookie 没被修改。

Cookie 的组成、签名和读取方法在 [Cookies 与签名 Cookie](../../02-进阶篇/04-认证、授权与Web安全/01-Cookies与签名Cookie.md) 已经讲过。

这一章检查账号中心如何处理 Cookie 的创建、轮换、退出和浏览器限制。

![浏览器发送 Cookie，服务端验证签名后返回业务响应](../../assets/0321-1-cookie-roundtrip.svg)

*图 1：Cookie 在浏览器和服务端之间往返，签名用于发现篡改。*

*来源：进阶篇“Cookies 与签名 Cookie”。*

![Cookie 的作用域、路径、有效期和安全属性](../../assets/0321-2-cookie-attributes.svg)

*图 2：Domain、Path、Max-Age、SameSite 和 Secure 共同决定浏览器何时发送 Cookie。*

*来源：进阶篇“Cookies 与签名 Cookie”。*

## 账号中心需要哪些 Cookie

浏览器保存的会话 Cookie 只携带会话标识，不放密码、角色列表或邮箱验证码。

生产环境设置 `HttpOnly`、`Secure`、`SameSite=Lax` 和明确的 `Path`。

`HttpOnly` 阻止页面脚本读取 Cookie，降低跨站脚本直接窃取会话的风险。

`Secure` 让浏览器只在 HTTPS 请求中发送 Cookie，本地 HTTP 调试要使用独立配置。

`SameSite=Lax` 适合普通登录跳转，跨站表单或嵌入式场景需要逐项验证。

签名密钥从环境变量读取，不能写进前端构建产物或版本库。

## 轮换、退出和失败恢复

用户登录成功后生成新的会话标识，防止旧 Cookie 被重复使用。

用户退出时服务端删除会话记录，再返回一个过期 Cookie，让浏览器删除本地副本。

如果刷新页面后反复跳到登录页，先检查浏览器 Network 面板里的 Cookie 域名和路径。

域名不一致、把 `Secure` 用在纯 HTTP 地址或代理没有转发协议时，浏览器都会拒绝发送 Cookie。

修改部署配置后要用全新浏览器会话重新登录，不能只刷新旧标签页。

## 从响应头核对 Cookie 属性

登录成功后先看一次完整响应头。

下面的响应头只展示与会话有关的字段：

```http
HTTP/1.1 200 OK
Set-Cookie: account_session=dzJ4...; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=28800
```

`account_session` 是浏览器保存的 Cookie 名称。

`Path=/` 表示同源下的页面和接口都会携带它。

`HttpOnly` 禁止 JavaScript 读取，`Secure` 要求 HTTPS，`SameSite=Lax` 限制跨站请求携带。

`Max-Age=28800` 表示浏览器最多保存 8 小时，服务端仍要维护自己的会话过期时间。

退出登录时返回同名 Cookie，并把 `Max-Age` 设为 0。

浏览器收到它后删除本地副本，服务端同时吊销对应会话。

## 代理和子域名的检查顺序

账号中心部署在反向代理后面时，浏览器看到的是站点域名，Node.js 进程看到的是代理地址。

代理必须传递 `X-Forwarded-Proto` 和 `Host`，应用才能生成正确的 Cookie 地址和安全属性。

浏览器开发者工具里，先看 Response 的 `Set-Cookie`，再看后续请求的 Request Headers。

如果响应里有 Cookie 而请求里没有，依次检查域名、路径、过期时间、Secure 和 SameSite。

如果用户登录后切换了子域名，旧 Cookie 不会自动跨子域发送，需要重新设计作用域或使用统一登录域。

调试时不要通过关闭 `HttpOnly` 或 `Secure` 绕过问题，修好协议和域名配置后再检查。

## 本章小结

账号中心把会话标识放进经过签名和保护属性约束的 Cookie。

登录、退出和部署切换都要检查浏览器是否收到并发送了正确的 Cookie。

## 参考链接

- [MDN HTTP Cookies](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Cookies)
- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)

