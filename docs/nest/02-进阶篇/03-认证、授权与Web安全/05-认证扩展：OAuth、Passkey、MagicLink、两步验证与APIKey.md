# 认证扩展：OAuth、Passkey、Magic Link、两步验证与 API Key

邮箱加密码可以登录会议室 API，但不是所有用户都愿意或能够使用密码。

用户可能想用第三方账号登录，也可能希望用设备指纹创建 Passkey。

企业脚本需要 API Key，高风险操作还需要第二个验证因素。

这些方法改变的是“用户拿什么证明身份”，登录成功后的会话、权限和审计仍然沿用同一套规则。

![不同凭证先由各自的提供者验证，再转换成统一登录结果](../../assets/0325-1-credential-providers.svg)

*图 1：认证方式可以增加，后续 Controller、Guard 和审计只需要拿到可信的当前用户。*

## OAuth 与 OpenID Connect

OAuth 让应用在用户授权后访问第三方资源。

OpenID Connect 在 OAuth 之上返回身份信息，常用来实现“用 Google 登录”。

登录流程通常分成跳转和回调两步。

应用先带 `state` 和 PKCE 参数跳到身份提供方。

用户同意后，身份提供方带上授权码回到固定回调地址。

服务端先核对 `state`，再用授权码换取身份令牌和用户资料。

`redirect_uri` 必须与服务商控制台登记的值完全一致。

不能接受请求参数临时改变回调地址，否则授权码可能被发到攻击者站点。

第三方返回的邮箱即使与本站已有账号相同，也不能直接自动合并。

攻击者可能先在第三方注册一个使用受害者邮箱的账号。

合并账号时应要求用户先登录原账号，再完成一次明确绑定。

```ts
@Controller('auth/oidc')
export class OidcController {
  constructor(
    private readonly oidc: OidcClient,
    private readonly accounts: AccountService,
  ) {}

  @Public()
  @Get('callback')
  async callback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Req() request: NodeRequest,
    @Res({ passthrough: true }) response: NodeResponse,
  ) {
    const expectedState = readCookie(request.headers.cookie, 'oidc_state');
    if (!state || state !== expectedState) {
      throw new BadRequestException('登录请求已失效');
    }

    const profile = await this.oidc.exchangeCode(code);
    const user = await this.accounts.findOrLinkOidc(profile);
    return this.sessionService.start(user, response);
  }
}
```

这段回调接口从 Cookie 读取本次登录生成的 `state`，再与查询参数比较是否一致。

`exchangeCode()` 只在服务端执行，客户端看不到身份提供方密钥。

`findOrLinkOidc()` 根据提供方和用户标识查找绑定关系，不按邮箱静默合并。

登录结束后还要删除 `oidc_state` Cookie，避免被下一次回调重复使用。

![OAuth 登录从发起跳转到回调校验，state 与固定回调地址共同防止授权码被替换](../../assets/0325-2-oauth-state-callback.svg)

*图 2：授权码只在服务端交换，state 在一次登录中生成并消费，账号关联必须明确记录提供方标识。*

## Passkey 与 Magic Link

Passkey 基于 WebAuthn。

浏览器在用户设备上生成密钥对，私钥留在设备中，服务端只保存公钥。

注册或登录前，服务端先下发一个一次性挑战。

浏览器用私钥对挑战签名，服务端用保存的公钥验证签名和挑战是否匹配。

挑战必须短时有效并只能成功使用一次。

用户丢失设备时，需要提供另一台已登记设备或账号恢复码。

只有 Passkey 而没有备用登录方式，一旦设备丢失就会失去账号。

Magic Link 则把一次性登录链接发到邮箱。

它和邮箱验证使用相似的随机令牌，但用途不同。

点击链接成功后立即消费令牌并建立登录状态，刷新页面不能再次产生新会话。

Magic Link 适合低风险场景，高风险操作仍应要求密码、Passkey 或第二因素。

## 两步验证与 API Key

两步验证要求用户同时提供两个不同类型的凭证。

密码是“知道的内容”，TOTP 验证码或硬件密钥是第二因素。

TOTP 的密钥在用户绑定设备时生成，服务端保存密钥并校验时间窗口内的验证码。

验证码使用后要记录下来，防止同一组数字在有效窗口内被重复提交。

连续错误需要限流，恢复码只能使用一次并且也保存哈希。

API Key 适合服务到服务调用，不适合作为浏览器用户的长期登录态。

生成时只向用户展示一次完整 Key，服务端保存前缀和哈希。

每次请求先用前缀找到记录，再比较哈希、检查过期时间、权限范围和撤销状态。

```ts
async verifyApiKey(rawKey: string): Promise<ApiPrincipal | null> {
  const prefix = rawKey.slice(0, 12);
  const record = await this.apiKeys.findByPrefix(prefix);
  if (!record || record.revokedAt !== null) return null;
  if (record.expiresAt <= new Date()) return null;

  const received = Buffer.from(
    createHash('sha256').update(rawKey).digest('hex'),
  );
  const expected = Buffer.from(record.keyHash);
  if (received.length !== expected.length) return null;
  if (!timingSafeEqual(received, expected)) return null;

  return {
    apiKeyId: record.id,
    userId: record.userId,
    scopes: record.scopes,
  };
}
```

上面的 `prefix` 只是数据库索引，不是可以单独用来登录的凭证。

真正的校验仍然是比较完整哈希，并用恒定时间函数避免泄露比较过程。

`revokedAt` 让单个 Key 可以独立撤销，不必停用整个用户。

轮换 Key 时允许新旧 Key 短时间并存，并记录最后使用时间，方便排查旧 Key 是否还在被调用。

## 怎样选择与恢复

OAuth 适合借助已有身份提供方，代价是回调、状态校验和账号绑定更复杂。

Passkey 抗钓鱼能力更强，代价是设备依赖和恢复流程。

Magic Link 操作少，但安全性依赖邮箱安全和链接一次性。

两步验证提高账号安全，不替代密码哈希和会话撤销。

API Key 只代表调用程序，需要最小权限、过期时间和单独撤销入口。

所有登录方式都要记录失败次数，并对发送邮件、验证码和密钥尝试限流。

不要为暂时用不到的方式增加无人维护的登录入口。

只要一种方式停止使用，就应清除对应密钥、用户绑定和回调地址。

## 本章小结

认证扩展增加的是凭证类型，登录后的会话、授权和审计仍应统一。

OAuth 要检查 `state`、固定回调和明确的账号绑定。

Passkey、Magic Link、两步验证和 API Key 都有一次性挑战、过期、限流和恢复要求。

下一篇把这些规则落到会议室 API，完成内存版注册、登录、令牌刷新和受保护接口。

## 参考链接

- [OpenID Connect Core 1.0](https://openid.net/specs/openid-connect-core-1_0.html)
- [W3C: Web Authentication](https://www.w3.org/TR/webauthn-2/)
- [RFC 6238: TOTP](https://www.rfc-editor.org/rfc/rfc6238)
- [OWASP: Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)
