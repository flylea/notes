# Cookies 与签名 Cookie

用户在会议室页面登录后刷新一次页面，服务器就要重新确认“这还是刚才那个人”，但 HTTP 每次请求彼此独立，不会自动记住上一次是谁。
浏览器提供了一种补状态的办法：服务器在响应里写 `Set-Cookie`，浏览器保存下来，之后访问同一站点时自动放进 `Cookie` 请求头。
这条“响应写入、请求带回”的规则就是 Cookie 的工作方式。

`meeting-api` 目前主要用 Bearer Token 认证，Cookie 只在浏览器会话、刷新令牌或页面偏好这类场景出现。
理解 Cookie 的边界很重要，因为把它当成登录凭证时，浏览器会自动帮攻击者带上它。

![登录响应设置 Cookie，浏览器随后在同一站点请求中自动携带](../../assets/0321-1-cookie-roundtrip.svg)

*图 1：Cookie 由浏览器保存，并在后续同站请求中自动送回；每次请求仍然要由服务端重新判断身份。*

## 一次请求怎样写入并带回 Cookie

先在会议室 API 里放一个与权限无关的小接口，只记录页面主题。
这个接口只用于观察 Cookie 的往返过程，不需要建表，也不影响后面的预订业务。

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

第一次请求没有 `Cookie` 请求头，接口返回 `light`，同时让浏览器保存 `theme=light`。
浏览器下一次访问同一站点时，会在请求头里带上 `Cookie: theme=light`，服务端从这段文本里取出值。
`Path=/` 表示站点下所有路径都能携带它，`HttpOnly` 表示页面脚本不能通过 `document.cookie` 读取它。

响应头和响应体是两条独立的数据通道。
`Set-Cookie` 属于响应头，由浏览器保存，不会出现在 JSON 响应体里；服务端想改 Cookie，只能在响应头发送之前设置。
用 `@Res({ passthrough: true })` 可以保留 Nest 自动序列化返回值的流程，同时允许控制器操作响应头。

如果前端调用的是 `http://localhost:3000/api/preferences/theme`，浏览器开发者工具的 Network 面板里应该能看到响应头 `Set-Cookie`。
下一次请求的 Request Headers 里才会出现对应的 `Cookie`，两者不是同一次请求里同时出现的。

## 签名能发现篡改，不能替你保存登录状态

主题值被改成 `dark` 只影响显示。
如果 Cookie 里直接存 `userId=42`，任何人都可以在浏览器控制台把它改成 `userId=7`，然后带着这个值请求接口。
服务器收到的只是一段普通文本，没有额外校验就无法知道它被改过。

签名 Cookie 在原始值后面附上一段由服务端密钥计算出的签名。
服务端读取时重新计算，再与附带签名比较，不一致就丢弃这个值。

```ts
import { createHmac, timingSafeEqual } from 'node:crypto';

const cookieSecret = process.env.COOKIE_SECRET;

if (!cookieSecret || Buffer.byteLength(cookieSecret) < 32) {
  throw new Error('COOKIE_SECRET 至少需要 32 字节');
}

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
  const received = Buffer.from(signedValue.slice(splitAt + 1), 'base64url');
  const expected = createHmac('sha256', cookieSecret).update(value).digest();

  if (received.length !== expected.length) return null;
  return timingSafeEqual(received, expected) ? value : null;
}
```

`sign()` 把原值和 HMAC-SHA256 签名拼在一起，`verify()` 先按最后一个点拆开，再重新计算签名。
`timingSafeEqual` 用恒定时间比较两个缓冲区，避免逐字节比较时泄露已经匹配了多少位。
密钥必须从环境变量或密钥管理服务读取，长度至少 32 字节，不能在代码里写死。

签名只能证明内容没被改过，不能加密内容，也不能让已经发出的 Cookie 失效。
拿到 Cookie 的人仍然能解码看到原值，因此不要在里面放密码、邮箱验证码、完整个人身份信息或刷新令牌明文。
更关键的是，签名 Cookie 没有服务端撤销记录；一旦用户退出或改密码，旧 Cookie 仍能通过签名校验直到过期。

这就是为什么登录态不能只靠“签名的 userId”。
身份 Cookie 里应该放随机会话 ID，或者放带过期时间、可验证撤销状态的令牌，再由服务端决定它还代表谁。

## 浏览器按属性决定何时保存和发送

![HttpOnly、Secure、SameSite 与 Max-Age 分别控制 Cookie 的访问、传输、携带和寿命](../../assets/0321-2-cookie-attributes.svg)

*图 2：浏览器先按 Cookie 属性过滤，服务端再验证签名、过期时间和会话记录；两层都不能省略。*

`HttpOnly` 降低页面脚本直接读取 Cookie 的风险，不能阻止已经控制页面的攻击者代替用户发请求。
`Secure` 要求浏览器只通过 HTTPS 发送 Cookie，本地 `http://localhost` 通常可以使用，普通 HTTP 域名则会被浏览器丢弃。
`SameSite` 决定跨站请求能否携带 Cookie，`Strict` 最严格，`Lax` 允许顶层导航，`None` 必须配合 `Secure`。

`SameSite=Lax` 是多数会话 Cookie 的实用默认值，用户从外部链接跳回站点时仍能保持登录。
`SameSite=Strict` 适合后台管理这类不需要从站外直接打开的页面，攻击面更小，但用户体验会受影响。
`SameSite` 只能减少跨站请求，防护范围不包括同站不同子域，也不能替代服务端的 CSRF 检查。

`Path`、`Domain` 限制 Cookie 能发往哪些路径和域名，`Max-Age` 与 `Expires` 控制浏览器何时删除它。
这些属性都只是浏览器侧规则，客户端可以无视，服务端不能因为 Cookie 还在就信任它。
服务端仍要自己检查会话是否过期、是否被撤销、用户是否被禁用。

退出登录时要同时做两件事。
服务器删除会话记录或撤销令牌，浏览器收到一个过期指令删除同名 Cookie。

```http
Set-Cookie: sid=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax
```

`Max-Age=0` 让浏览器立即删除 `sid`。
这只清理当前浏览器，不能撤销已经被复制走的 Cookie；真正让旧凭证失效的是服务端删除会话记录。
如果只清浏览器 Cookie 而保留服务端会话，攻击者手里那份 Cookie 仍然有效。

## Cookie 不生效时先检查哪一层

浏览器没有在后续请求里带回 Cookie 时，先看登录响应有没有 `Set-Cookie`。
确认响应没有被 401、CORS 预检或代理错误改写，再检查 `Path`、`Domain`、`Secure` 和当前页面地址是否匹配。
在 `http://192.168.1.10:3000` 上调试时，带 `Secure` 的 Cookie 往往不会被保存，`localhost` 才有特殊豁免。

Cookie 发出但服务端验签失败时，检查写入和读取是否使用同一个密钥。
应用部署成两个实例，每个实例启动时各自 `randomBytes()` 生成密钥，就会出现请求 A 成功、刷新后落到实例 B 立刻失效的现象。
签名密钥要在所有实例间共享，并通过部署配置统一更新；直接替换密钥会让所有旧 Cookie 同时失效。

退出后仍能访问受保护接口，按这个顺序排查：

1. 浏览器是否还保存着旧 Cookie。
2. 服务端是否真的删除了对应会话记录。
3. 接口是否读到了别的 Cookie 名，或者沿用了旧的签名校验逻辑。
4. 响应头是否被代理或 CDN 改写、缓存。

如果浏览器控制台提示 `SameSite=None` 但 Cookie 没有 `Secure`，说明浏览器会直接拒绝保存它。
如果站点使用了 `__Host-` 前缀，还必须满足 `Secure`、`Path=/` 且没有 `Domain`，否则浏览器同样不会接受。
把属性改正确后重新登录一次，旧 Cookie 不会自动变成合法凭证。

当登录 Cookie 被页面脚本偷走或用户设备丢失时，清理服务端会话才是恢复动作。
重新发一个新 Cookie 不够，因为旧会话 ID 仍然能通过验证。
下一章把随机会话 ID 和服务端记录放在一起，解释会话过期、注销和多实例共享到底发生了什么。
