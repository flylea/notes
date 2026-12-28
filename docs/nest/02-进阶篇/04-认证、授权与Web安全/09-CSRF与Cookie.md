# CSRF 与 Cookie

用户已经登录会议室站点，又在同一个浏览器里打开了另一个恶意页面。
恶意页面可以在用户不知情时提交一个隐藏表单，向会议室 API 的删除或预订接口发 POST。
浏览器会自动把会议室站点的 Cookie 带上，服务端如果只凭 Cookie 判断身份并执行写入，这个请求就会以用户的名义成功。

这种借浏览器自动携带凭证、在用户不知情时发出写请求的问题叫 CSRF，跨站请求伪造。
它利用的是“浏览器会带凭证”，攻击者并不需要读取 Cookie 的值。

![恶意站点借浏览器自动携带的 Cookie，向已登录站点发出用户不知情的写请求](../../assets/0330-1-csrf-attack.svg)

*图 1：攻击者不需要读取 Cookie，只需要让浏览器带着它向目标站点提交请求。*

## CORS 拦不住所有 CSRF

跨站请求能发出和能读取响应是两件事。
普通 HTML 表单提交跨站 POST 时不需要预检，浏览器不会先问 CORS，它会把请求发出去。
服务端执行完删除操作，浏览器再根据 CORS 规则决定是否让恶意页面读到响应。
副作用已经发生，CORS 只能阻止读取，不能撤回请求。

`Content-Type: application/json` 或带 `Authorization` 的请求会触发预检，但攻击者可以构造不需要预检的简单表单。
所以不能把“前端使用 JSON”当成 CSRF 防护。
服务端必须确认浏览器写请求来自可信任来源，或者要求请求里带一个跨站页面拿不到的随机令牌。

好在这类请求不需要跨站读取，很多攻击用普通表单就足够。
如果服务端同时只接受 `application/json`，会提高攻击门槛，让简单的 `application/x-www-form-urlencoded` 表单无法直接提交，但它仍然不是 CSRF 防护。

## Nest 12 的来源校验

NestJS 12 提供 `app.enableCsrfProtection()`。
它根据浏览器发送的 Fetch Metadata 请求头和 `Origin` 判断写请求是否来自可信来源，规则与 Go 的 `CrossOriginProtection` 一致，不要求每个表单携带 hidden token。
这个保护在请求解析体和 Nest 中间件之前执行，因此攻击请求在进入 Controller 前就会被拒绝。

启用前先对照当前项目的凭证方式。
`meeting-api` 默认使用 `Authorization: Bearer`，跨站 HTML 表单不会自动附带这个头，所以当前没有开启来源校验。
一旦把会话或刷新令牌放进 Cookie，写接口、登出入口和刷新接口都需要这层保护，可以在 `main.ts` 的 `app.enableCors()` 后面加入：

```ts
const corsOrigins = config.get<string[]>('corsOrigins') ?? [];

app.enableCsrfProtection({
  trustedOrigins: corsOrigins,
});
```

`trustedOrigins` 是允许发跨源写请求的页面来源，每一项都必须是 `scheme://host[:port]` 形式。
不能写路径、查询字符串、通配符或末尾斜杠，例如 `https://app.example.com` 合法，`https://app.example.com/` 不合法。
这里不会自动读取 CORS 白名单，CORS 允许的来源必须显式写进 `trustedOrigins`，否则预检可以通过，真实写请求仍然返回 403。

处理规则可以概括为几步：

- `GET`、`HEAD`、`OPTIONS` 被视为安全方法，直接放行。
- 浏览器带 `Sec-Fetch-Site: same-origin` 或 `none` 时放行，分别表示同源请求和地址栏导航。
- `Sec-Fetch-Site` 为 `same-site`、`cross-site` 或其他意外值时拒绝，除非命中可信来源或排除路由。
- 没有 `Sec-Fetch-Site` 时，没有 `Origin` 的非浏览器请求放行，有 `Origin` 则比较它的主机和请求的 `Host`。
- `Origin` 的主机不匹配、无法解析或是 `null` 时拒绝，除非命中可信来源或排除路由。

这个规则说明 `meeting-api` 的浏览器前端如果部署在 `http://localhost:5173`，必须把该源放进 `trustedOrigins`。
如果前端和 API 是不同站点，`same-site`、`cross-site` 都会被判定为跨站，不能依赖 SameSite 自动放行。
如果只是不同端口或不同子域，要结合部署拓扑确认哪些来源确实由你控制。

没有 `Sec-Fetch-Site` 也没有 `Origin` 的请求会放行，因为命令行、脚本和服务端调用本来就属于非浏览器客户端。
这个行为不意味着 CSRF 防护可以替代认证：攻击者仍然需要有效凭证才能访问受保护接口。
真正需要防的是“浏览器已经替用户带了凭证”的场景，因此不要给公开写接口错误地附加 Cookie 身份。

## 排除路由和代理边界

第三方支付回调、GitHub Webhook 这类入口必须从站外访问，无法满足“同源写请求”规则。
可以按路由和方法精确排除，让它们绕过来源检查，但必须同时验证签名、时间戳和重放窗口。

```ts
import { RequestMethod } from '@nestjs/common';

app.enableCsrfProtection({
  trustedOrigins: corsOrigins,
  exclude: [
    {
      path: 'webhooks/payment',
      method: RequestMethod.POST,
    },
  ],
});
```

这里的 `path` 不写全局前缀 `/api`。
`meeting-api` 设置了全局前缀，Nest 会在初始化时把前缀加到被排除路由上；写成 `/api/webhooks/payment` 会导致路径匹配不上。
排除匹配是精确且大小写敏感的，末尾多一个斜杠、路径中包含 `..` 或编码斜杠都不会排除。
排除项只在请求本来会被拒绝时生效，它不会让其他方法或其他路径一起绕过保护。
不要排除整个 `/api` 前缀，也不要把一个会修改数据的 GET 接口当成“安全方法”。

代理终止 HTTPS 或改写 Host 时，来源判断会受影响。
`enableCsrfProtection()` 在没有 `Sec-Fetch-Site` 的降级路径上比较 `Origin` 和请求的 `Host`，它不会相信 `X-Forwarded-Host`。
如果 Nginx 把 `Host` 改成了内部地址，又没有拿到现代浏览器的 `Sec-Fetch-Site`，就需要让代理保留原始 `Host`，或者把公开来源加进 `trustedOrigins`。

Nest 的安全响应头钩子会先写响应头，再执行来源检查。
所以被 CSRF 检查拒绝的 403 响应仍然带有 Helmet 设置的安全头，排查时不要只检查业务响应而忽略错误响应。

## CSRF 和 Bearer、SameSite、XSS 的分工

Cookie 由浏览器自动发送，Bearer Token 需要脚本主动放进 `Authorization` 请求头。
普通跨站表单不会自动附加 `Authorization`，所以纯 Bearer API 不需要为新接口逐个加 CSRF 检查。
浏览器如果通过 XSS 拿到了访问令牌，就能主动发请求，这属于 XSS 防护问题。

Cookie 的 `SameSite` 是第一层限制。
`SameSite=Lax` 通常不会随跨站 POST 发送，`SameSite=Strict` 更严格，但 `SameSite=None`、旧浏览器和同站不同子域仍需要服务端检查。
把 Cookie 设成 `HttpOnly` 只阻止脚本读取值，不阻止浏览器自动发送，因此不能靠 `HttpOnly` 解决 CSRF。

![Cookie 会话需要 SameSite、服务端来源校验和业务授权共同保护](../../assets/0330-2-csrf-defense.svg)

*图 2：浏览器属性限制自动携带，服务端校验来源并确认当前用户具有写权限。*

CORS 决定跨源页面能否读取响应，CSRF 防护决定跨源浏览器请求能否执行写操作，两者不能互相替代。
前端如果和 API 不同源，CORS 允许列表与 `trustedOrigins` 都要配置成前端来源。
WebSocket 握手使用单独的 Origin 检查，不能认为 HTTP 的 CSRF 配置已经覆盖了实时通道。

## CSRF 403 怎么排查和恢复

浏览器写请求返回 403，而同一个页面读取接口正常时，先打开 Network 面板看请求的 `Origin`。
确认前端实际访问的源与 `trustedOrigins` 逐字符一致，尤其检查 `http` 和 `https`、端口以及 `localhost` 与 `127.0.0.1` 的差异。
如果请求来自另一个站点，检查部署拓扑是否真的跨站；跨站浏览器请求默认会被拒绝，不能只改 CORS。

本地开发正常、部署后失败时，检查 Nginx 是否改写了 `Host`、是否终止 HTTPS 后把 `X-Forwarded-Proto` 作为唯一协议信息，以及浏览器是否发出了 `Sec-Fetch-Site`。
现代浏览器会发送 Fetch Metadata，但在反向代理后面要确保代理保留请求头，不要把 `Origin` 和 `Sec-Fetch-Site` 清掉。

第三方回调失败时，先确认它的路径和方法是否精确命中 `exclude`，再确认回调签名校验确实存在。
不要为了让它通过，把整个接口改成 GET 或把 `/webhooks` 整组排除；这两种做法都会让写接口失去保护。

如果业务接口使用 GET 查询却会删除或修改数据，改成 POST、PATCH 或 DELETE。
`enableCsrfProtection()` 对安全方法直接放行，任何借 GET 执行副作用的接口都不会被保护，还可能被浏览器预取、爬虫或缓存误触发。
