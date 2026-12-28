# Cookies 与签名 Cookie

用户登录会议室 API 后，再打开“我的预订”，服务器需要从新请求里认出这个用户。

HTTP 本身不会记住上一次请求是谁。

服务器可以在登录响应里写一个 `Set-Cookie` 响应头，让浏览器保存一小段数据。

浏览器再次访问同一站点时，会把这段数据放进 `Cookie` 请求头自动带回。

这段由服务器设置、由浏览器自动携带的键值数据就是 Cookie。

![登录响应设置 Cookie，浏览器随后在同一站点请求中自动携带](../../assets/0321-1-cookie-roundtrip.svg)

*图 1：Cookie 是浏览器保存并在后续请求中自动送回的数据，服务端每次都重新读取它。*

## 先让浏览器保存显示偏好

会议室页面可以记住用户选择深色还是浅色主题。

主题只影响页面显示，不涉及权限，适合先用它观察 Cookie 的往返过程。

在控制器返回响应时，用 `Set-Cookie` 写一个 `theme=dark` 的值。

```ts
import { Controller, Get, Req, Res } from '@nestjs/common';
import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';

@Controller('preferences')
export class PreferencesController {
  @Get('theme')
  readTheme(
    @Req() request: NodeRequest,
    @Res({ passthrough: true }) response: NodeResponse,
  ) {
    const cookieHeader = request.headers.cookie ?? '';
    const theme = cookieHeader
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith('theme='))
      ?.slice('theme='.length);

    response.setHeader(
      'Set-Cookie',
      `theme=${theme ?? 'light'}; Path=/; HttpOnly; SameSite=Lax`,
    );
    return { theme: theme ?? 'light' };
  }
}
```

第一次请求没有 `Cookie` 请求头，接口返回 `light`，并在响应里写入 `theme=light`。

浏览器保存这个值，下一次请求会自动发送 `Cookie: theme=light`。

`Path=/` 表示整个站点都能携带它。

`HttpOnly` 表示页面脚本不能通过 `document.cookie` 读取它。

`SameSite=Lax` 表示跨站请求只在顶层导航等有限场景携带它。

这些属性控制浏览器怎样保存和发送 Cookie，服务端仍然要检查 Cookie 中的内容是否可信。

## 普通 Cookie 不能证明用户身份

如果把 `userId=42` 直接写进普通 Cookie，客户端可以把它改成 `userId=7`。

服务器收到 `Cookie: userId=7` 时，无法区分它来自原用户还是被手工修改过。

签名 Cookie 在值后面附上一段用服务端密钥计算的签名。

服务端读取时重新计算签名，再和 Cookie 里的签名比较。

签名不一致就丢弃这个值，攻击者无法在不掌握密钥时修改内容。

Node.js 的 `createHmac` 和 `timingSafeEqual` 可以完成最小演示。

```ts
import { createHmac, timingSafeEqual } from 'node:crypto';

const cookieSecret = '至少 32 字节的随机密钥';

function sign(value: string): string {
  const signature = createHmac('sha256', cookieSecret)
    .update(value)
    .digest('base64url');
  return `${value}.${signature}`;
}

function verify(signedValue: string): string | null {
  const splitAt = signedValue.lastIndexOf('.');
  if (splitAt < 1) return null;

  const value = signedValue.slice(0, splitAt);
  const received = Buffer.from(signedValue.slice(splitAt + 1));
  const expected = Buffer.from(
    createHmac('sha256', cookieSecret).update(value).digest('base64url'),
  );

  if (received.length !== expected.length) return null;
  return timingSafeEqual(received, expected) ? value : null;
}
```

`sign()` 把原值和 HMAC 签名拼在一起，`verify()` 重新计算签名后再用恒定时间比较判断是否匹配。

`timingSafeEqual` 避免逐字节比较时泄露签名前缀已经匹配了多少位。

签名只能发现篡改，不能加密内容。

拿到 Cookie 的人仍然可以解码看到原值，所以不要在里面放密码、邮箱验证码或密钥。

签名也不能撤销已经发出的身份值。

如果 Cookie 里直接写 `userId`，用户在签名有效期内仍然一直拥有这个身份。

真实会话应保存随机会话 ID 或带过期时间的令牌，由服务端决定它是否仍然有效。

## 属性决定浏览器何时保存和发送

![HttpOnly、Secure、SameSite 与 Max-Age 分别控制 Cookie 的访问、传输、携带和寿命](../../assets/0321-2-cookie-attributes.svg)

*图 2：浏览器先按属性过滤 Cookie，服务端随后验证签名、过期时间和会话状态。*

`HttpOnly` 降低页面脚本直接读取 Cookie 的风险，但不能阻止已经控制页面的攻击者代替用户发请求。

`Secure` 要求浏览器只通过 HTTPS 发送 Cookie。

本地 `http://localhost` 调试时可以暂时不写 `Secure`，部署到 HTTPS 后必须补上。

`SameSite=Strict` 很少跨站携带，`SameSite=Lax` 允许顶层导航，`SameSite=None` 必须配合 `Secure`。

需要嵌入其他站点或跨站调用时，先确认业务是否真的需要 `SameSite=None`。

`Max-Age` 和 `Expires` 只控制浏览器何时删除 Cookie。

服务端仍要独立检查会话或令牌是否过期，不能因为浏览器还没删除就继续信任它。

注销时要同时做两件事：删除服务端会话记录，并让浏览器删除同名 Cookie。

```http
Set-Cookie: sid=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax
```

`Max-Age=0` 表示让浏览器立即删除 `sid`，下一次请求不会再自动带上这个 Cookie。

只执行这一行不足以撤销登录，因为攻击者可能早已复制了 Cookie。

服务端删除对应会话后，旧 Cookie 即使再次出现也会被判为无效。

## 失败时先检查哪一层

浏览器没有发送预期 Cookie 时，先看响应里有没有 `Set-Cookie`。

再检查 `Path`、`Domain`、`Secure` 和当前页面地址是否匹配。

签名验证失败时，检查写入和读取是否使用同一个密钥。

如果服务重启后随机生成新密钥，之前发出的签名都会失效。

密钥应从环境变量或密钥管理服务读取，并在多个实例之间保持一致。

注销后仍能访问受保护接口时，先确认服务端会话是否真的删除。

只清浏览器 Cookie 无法让已经泄露的会话失效。

`SameSite` 设置正确时跨站写请求仍然成功，说明服务端还需要检查 `Origin`、CSRF Token 或业务权限。

Cookie 只是凭证的运输方式，身份验证和撤销规则仍由服务端负责。

## 参考拆解：服务端 Session 与 Cookie 的配合

基本所有网站都有登录功能，登录之后再次请求依然是登录状态。

但 http 是无状态的，也就是说上一次请求和下一次请求之间没有任何关联。

那如何实现的这种登录状态的保存呢？

这个问题的解决有两种方案：

*   服务端存储的 session + cookie 的方案
*   客户端存储的 jwt token 的方案

但这两种方式也都有各自的缺点。

### 服务端存储的 session + cookie

给 http 添加状态，那就给每个请求打上个标记，然后在服务端存储这个标记对应的数据。

这样每个被标记的请求都可以找到对应的数据，自然可以做到登录、权限等状态的存储。

这个标记应该是自动带上的，所以 http 设计了 cookie 的机制，在里面存储的数据是每次请求都会带上的。

然后根据 cookie 里的标记去查找的服务端对应的数据叫做 session，这个标记就是 session 的 id。

![图 3](../../assets/nest-ref/5c73e21e03e9.webp)

*图 3：参考教程中与“然后根据 cookie 里的标记去查找的服务端对应的数据叫做 session…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7a447e0090f047c5ba6d5ed4df8d3207~tplv-k3u1fbpfcp-watermark.image?)。*

如图，因为请求自动带上 cookie，那两次请求就都可以找到 id 为 1 对应的 session，自然就知道当前登录的用户是谁，也可以存储其他的状态数据。

这就是 session + cookie 的给 http 添加状态的方案。

大家觉得这种方案有问题么？

有问题，而且问题还挺多的。

最大的一个问题就是臭名昭著的 CSRF（跨站请求伪造）：

## 本章小结

Cookie 让浏览器在后续请求中自动带回服务器写入的数据。

普通 Cookie 可以被客户端修改，签名 Cookie 能发现篡改但不能加密内容。

`HttpOnly`、`Secure`、`SameSite` 和过期时间控制浏览器行为，服务端必须自己检查会话状态。

下一篇把随机会话 ID 保存到服务端，解释注销、过期和多实例共享为什么会涉及会话存储。

## 参考链接

- [MDN: HTTP Cookies](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Cookies)
- [MDN：Set-Cookie](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie)
- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
