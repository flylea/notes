# 认证扩展：OAuth、Passkey、Magic Link、两步验证与 API Key

邮箱加密码可以登录会议室 API，但用户可能使用 Google 账号，也可能希望用设备的指纹或面容创建 Passkey。
后台脚本不适合保存某位用户的密码，高风险操作还需要额外的第二因素。
这些方式改变的是“用户拿什么证明身份”，登录成功后的当前用户、权限判断和审计记录仍然复用同一套规则。

`@nestjs/authentication` 把这些方式拆成两类组件。
凭证提供者（`AuthenticationProvider`）负责从请求里识别身份，功能处理器（Handler）负责发送邮件、查用户和完成外部协议。
理解这条分界线，接入新登录方式时就不用重写 Guard 和 Controller。

![不同凭证先由各自的提供者验证，再转换成统一登录结果](../../assets/0325-1-credential-providers.svg)

*图 1：JWT、Session、Passkey、OIDC 和 API Key 最终都转换成同一个当前用户，后续授权只面对统一身份。*

## 统一入口：提供者和功能处理器

`JwtBearerProvider`、`SessionCookieProvider` 和 `ApiKeyProvider` 都是凭证提供者。
它们实现同一个 `authenticate()` 规则：从当前请求读取凭证，返回 `{ user, session }`，或者返回 `null`。
`AuthenticationGuard` 按注册顺序运行这些提供者，拿到第一个有效用户后停止。

OIDC、Magic Link、Passkey 和邮箱验证属于多步流程。
它们需要保存临时状态、处理回调、调用邮件服务，所以除了 `AuthenticationProvider`，还有一个对应的 Handler。
应用在 Handler 的构造函数中调用 `registry.registerHandler()`，认证模块启动时会检查“功能选项”和“Handler”是否成对出现。

所有登录方式都可以汇入两个出口。
浏览器登录调用 `SignInService.signIn()` 创建 Cookie 会话；移动端或命令行调用 `TokenService.issue()` 签发访问令牌和刷新令牌。
不要在 OIDC 回调、Magic Link 接口里自己拼 Token，也不要复制一份登录成功后的响应逻辑。

需要限制某个接口只接受特定认证方式时，用 `@Authenticate({ providers: [ApiKeyAuth] })`。
需要要求已验证邮箱时用 `@Authenticate({ verifiedEmail: true })`，需要第二因素时用 `@Authenticate({ mfa: true })`。
这些选项都挂在路由或控制器上，认证提供者本身不需要知道某个接口的业务权限。

## OIDC 登录：跳转与回调

OpenID Connect 在 OAuth 2.0 上增加身份层，Google、Microsoft 等身份提供方都支持。
登录过程分为两步：应用把浏览器跳到身份提供方，用户同意后，身份提供方带着授权码回到固定回调地址。
服务端用授权码换身份令牌和用户资料，再把外部身份映射到本地用户。

在 `AuthenticationModule.forRootAsync()` 中配置提供方和回调地址。

```ts
import { github, google } from '@nestjs/authentication';

oidc: {
  callbackUrl: config.getOrThrow<string>('auth.oidcCallbackUrl'),
  redirectAfterLogin: '/',
  providers: {
    google: google({
      clientId: config.getOrThrow<string>('oauth.googleClientId'),
      clientSecret: config.getOrThrow<string>('oauth.googleClientSecret'),
    }),
    github: github({
      clientId: config.getOrThrow<string>('oauth.githubClientId'),
      clientSecret: config.getOrThrow<string>('oauth.githubClientSecret'),
    }),
  },
},
```

`callbackUrl` 必须与提供方控制台登记的地址完全一致，生产环境使用 HTTPS。
`google()` 返回 OIDC 配置，`github()` 返回 OAuth 2.0 配置，后者没有 ID Token，用户资料从 GitHub API 读取。
回调路由写死在服务端，不要让查询参数临时改变回调地址，否则授权码可能被发到攻击者控制的站点。

处理跳转和回调的控制器只需要两个方法。

```ts
@Public()
@Controller('auth/oidc')
export class OidcController {
  constructor(private readonly oidc: OidcService) {}

  @Get(':provider/login')
  @Redirect()
  login(
    @Param('provider') provider: string,
    @Query('redirectTo') redirectTo?: string,
    @Query('link') link?: string,
  ) {
    return this.oidc.start(provider, { redirectTo, link: link === 'true' });
  }

  @Get(':provider/callback')
  @Redirect()
  async callback(
    @Param('provider') provider: string,
    @Query() query: Record<string, unknown>,
  ) {
    const redirect = await this.oidc.finish(provider, query);
    if (redirect.mfaRequired) {
      return { url: '/login/mfa', statusCode: 302 };
    }
    return redirect;
  }
}
```

`start()` 会生成一次性的 `state`、PKCE 校验值和 nonce，把中间状态保存在服务端，并用 HttpOnly Cookie 把这次登录绑定到当前浏览器。

`finish()` 会核对 `state`、交换授权码、验证 ID Token 的签名和声明，再调用 `SignInService` 设置会话 Cookie。
`finish()` 返回的 `mfaRequired: true` 表示新会话还需要完成第二因素。
`@Redirect()` 只读取返回对象里的 `url` 和可选 `statusCode`，不会自动处理 `mfaRequired`，所以示例在回调里显式跳到 MFA 页面。
这里假设前后端同源并使用 `/login/mfa`；前后端分开部署时，把该地址换成前端真实的 MFA 页面地址。

外部身份到本地用户的转换由 `OidcAccountResolver` 负责。

```ts
@Injectable()
export class AccountOidcResolver extends OidcAccountResolver {
  constructor(
    private readonly accounts: AccountsService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerHandler('oidc', this);
  }

  async resolveUser(
    profile: OidcProfile,
    _tokens: OAuthTokens,
    context: OidcResolveContext,
  ) {
    if (context.linkTo) {
      return this.accounts.linkOidc(context.linkTo.id, profile);
    }

    const linked = await this.accounts.findByOidc(profile.provider, profile.subject);
    if (linked) {
      return { id: linked.id };
    }

    if (profile.email && profile.emailVerified) {
      return this.accounts.createOrLinkVerifiedEmail(profile);
    }

    return null;
  }
}
```

账号绑定必须按 `provider + subject` 查询，不能只看邮箱。
邮箱相同也不等于同一个人，攻击者可以先在某提供方注册受害者的邮箱再尝试登录。
只有本地邮箱也已经验证，并且提供方明确返回 `emailVerified: true` 时，才允许按邮箱自动关联；否则拒绝，让用户登录原账号后再用 `link: true` 完成绑定。

![OAuth 登录从发起跳转到回调校验，state 与固定回调地址共同防止授权码被替换](../../assets/0325-2-oauth-state-callback.svg)

*图 2：授权码只在服务端交换，state 与 PKCE 把回调绑定到发起登录的浏览器，账号绑定记录在本地。*

回调地址、客户端密钥和 OIDC 提供方配置都属于服务端配置。
不要在前端脚本里保存 `clientSecret`，也不要把 `id_token` 直接当成系统自己的访问令牌。
身份提供方的令牌只用于证明外部身份，系统仍通过自己的 `SignInService` 或 `TokenService` 发本地会话。

## Passkey：私钥留在设备，服务器只保存公钥

Passkey 基于 WebAuthn。
浏览器在用户设备上生成一对密钥，私钥留在设备或系统密码管理器，服务端只保存公钥和凭证 ID。
登录时服务端下发一次性挑战，设备用私钥对挑战签名，服务端用保存的公钥验证签名。

Passkey 的配置需要指定依赖方 ID、显示名称和允许的来源。

```ts
passkey: {
  rpId: 'example.com',
  rpName: '会议室预订系统',
  origins: ['https://app.example.com'],
  userVerification: 'required',
},
```

`rpId` 是站点域名，Passkey 只能用于这个域名及其子域，不能跨到完全不同的域名。
`origins` 必须与前端实际来源一致，HTTPS 域名不能写成 `http://` 或带路径的地址。
`userVerification: 'required'` 要求设备验证用户，例如指纹、面容或 PIN；设为 `preferred` 会放宽要求，重要操作仍应检查验证结果。

注册 Passkey 必须要求用户已经登录。
先调用 `PasskeyService.registrationOptions(user)` 生成浏览器参数，用户完成设备确认后，把浏览器返回的凭据交给 `verifyRegistration(user.id, response)`。

```ts
@Post('passkeys/register/options')
async passkeyOptions(@CurrentUser() user: AuthUser) {
  return this.passkeys.registrationOptions({
    id: user.id,
    name: user.email,
    displayName: user.name,
  });
}

@Post('passkeys/register/verify')
async verifyPasskey(
  @CurrentUser() user: AuthUser,
  @Body() response: PasskeyRegistrationResponse,
) {
  const record = await this.passkeys.verifyRegistration(user.id, response);
  return { id: record.id };
}
```

`registrationOptions()` 返回的挑战、用户 ID 和凭证 ID 使用 Base64URL 编码，前端需要用 `navigator.credentials.create()` 要求的 `ArrayBuffer` 形式解码，不能把字符串直接传进去。
`verifyRegistration()` 会检查浏览器来源、挑战是否过期、挑战有没有被使用、RP ID 和签名，通过后才写入 `PasskeyStore`。
不要把整个浏览器响应原样写入数据库，也不要信任前端传来的 `userId`，注册时的用户必须来自 `@CurrentUser()`。

登录分成两步。

```ts
@Public()
@Post('passkeys/login/options')
async loginOptions() {
  return this.passkeys.authenticationOptions();
}

@Public()
@Post('passkeys/login/verify')
async verifyLogin(
  @Body() response: PasskeyAuthenticationResponse,
) {
  const session = await this.passkeys.authenticate(response);
  if (!session) {
    throw new UnauthorizedException('Passkey 验证失败');
  }
  return { success: true };
}
```

`authenticationOptions()` 默认生成可发现凭证的登录挑战，浏览器会列出当前站点可用的 Passkey。
`authenticate()` 验证成功后通过 `SignInService` 设置会话 Cookie，失败统一返回 `null`，不要告诉攻击者是凭证不存在还是签名错误。
用户已有第二因素时，Passkey 登录会进入待验证 MFA 的会话，仍然需要完成第二因素。

Passkey 丢失设备时，必须提前准备恢复方式。
允许同一账号注册多个 Passkey，并在安全设置里提供删除设备、重新登录和备用邮箱恢复。
同步 Passkey（iCloud Keychain、Google Password Manager）的计数器可能永远返回 0，认证包接受这种情况，不能把计数器不变直接判定为克隆。

如果需要禁止已禁用用户用 Passkey 登录，实现可选的 `PasskeyHandler`。
它的 `resolveUser(userId)` 返回 `{ id }` 才能放行，返回 `null` 或不同的 ID 都会被拒绝。
用户注册新设备时仍然要处于已验证登录状态，避免攻击者拿到一个已登录浏览器就能悄悄添加自己的 Passkey。

## Magic Link：把一次性链接发到邮箱

Magic Link 用一封邮件完成登录。
它和邮箱验证、重置密码都使用随机令牌，但用途、有效期和成功后的动作不同，必须由不同的存储和 Handler 管理。
这些功能在认证包里可以独立开关，不要把验证邮箱的令牌拿去当登录令牌使用。

先实现 `MagicLinkHandler`。
它负责发送邮件和根据邮箱找到（或创建）账号。

```ts
@Injectable()
export class AccountMagicLinkHandler extends MagicLinkHandler {
  constructor(
    private readonly users: UsersService,
    private readonly mail: MailService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerHandler('magicLink', this);
  }

  async send(link: MagicLink): Promise<void> {
    await this.mail.send({
      to: link.email,
      subject: '登录会议室账号',
      text: `请在 ${link.expiresAt.toISOString()} 前打开：${link.url}`,
    });
  }

  async resolveUser(email: string): Promise<MagicLinkAccount | null> {
    const user = await this.users.findByEmail(email);
    if (!user || !user.emailVerified) {
      return null;
    }
    return { id: user.id, email: user.email };
  }
}
```

这里只允许已有且已验证邮箱的用户通过 Magic Link 登录。
如果产品需要免密码注册，可以在 `resolveUser()` 中创建新用户，但要先确认令牌有效，并处理并发重复创建；否则别人可以先用你的邮箱注册一个账号。

Magic Link 的配置和邮箱验证类似，重点在 `bindToBrowser`。

```ts
magicLink: {
  url: config.getOrThrow<string>('auth.magicLinkUrl'),
  ttl: '15m',
  bindToBrowser: true,
},
```

`create(email)` 在当前 HTTP 响应上设置一个短时事务 Cookie，把链接绑定到发起登录的浏览器。
`consume(token)` 只有在同一浏览器带着这个 Cookie 时才会登录，防止攻击者在自己的浏览器申请一个指向受害者邮箱的链接，再诱导受害者打开，从而登录攻击者的账号。
用户如果习惯在电脑申请、手机打开，可以开启邮件中的短码并用 `consumeCode(email, code)`，或者在明确接受风险的情况下关闭绑定。
关闭绑定会降低设备切换失败率，也会重新引入登录 CSRF 风险。

请求链接和消费链接应该分成两个 POST 接口。

```ts
@Public()
@Post('magic-link/request')
@HttpCode(202)
async requestMagicLink(
  @Body({ schema: emailSchema }) input: EmailInput,
): Promise<{ accepted: true }> {
  await this.magicLinks.create(input.email);
  return { accepted: true };
}

@Public()
@Post('magic-link/consume')
@HttpCode(200)
async consumeMagicLink(
  @Body({ schema: tokenSchema }) input: TokenInput,
) {
  const session = await this.magicLinks.consume(input.token);
  if (!session) {
    throw new UnauthorizedException('登录链接无效或已过期');
  }
  return { success: true };
}
```

`create()` 返回 `{ expiresAt, cookie? }`，在 HTTP Handler 中已经替你写过响应头，控制器不要再把 `cookie` 返回给前端。
`consume()` 成功后会通过 `SignInService` 设置会话 Cookie，返回值里只给用户一个成功标记即可。
对申请接口限流，按邮箱和 IP 控制发送频率；失败原因统一，不要在响应里区分“邮箱没注册”“令牌过期”“令牌已使用”。

## 两步验证：密码正确之后还要证明

两步验证要求用户同时提供第一凭证和第二因素。
密码、Magic Link、OIDC 属于第一因素；TOTP 验证码、恢复码或硬件安全密钥属于第二因素。
TOTP 使用时间窗口生成六位数字，服务端保存的是加密后的种子，不是每次变化的验证码。

配置 MFA 时必须提供加密密钥。

```ts
mfa: {
  issuer: '会议室预订系统',
  encryption: {
    keys: [config.getOrThrow<string>('auth.mfaEncryptionKey')],
  },
  maxAttempts: 5,
  lockoutWindow: '15m',
},
```

`keys` 可以传至少 32 个字符的随机字符串或 32 字节的 `Buffer`，生产环境从密钥管理服务读取。
`encryption` 不能为了方便设为 `false`，明文保存 TOTP 种子会让数据库泄露直接变成二因素失效。
密钥列表第一项用于新加密，其他项用于解密旧种子，轮换密钥时把新密钥放在前面并保留旧密钥一段时间。

用户登录后先申请绑定。

```ts
@Post('mfa/enroll')
async enrollMfa(@CurrentUser() user: AuthUser) {
  const result = await this.mfa.enroll(user.id, user.email);
  return { uri: result.uri, secret: result.secret };
}
```

`enroll()` 会返回 `otpauth://` URI 和种子，前端把它们显示成二维码或手动输入码。
这时验证器还没有确认，用户输入第一个验证码后才真正启用。
确认时使用 `SignInService.confirmMfa()`，如果当前浏览器有该用户的会话，它还会把会话轮换为已通过 MFA 的状态。

```ts
@Post('mfa/confirm')
async confirmMfa(
  @CurrentUser() user: AuthUser,
  @Body({ schema: codeSchema }) input: CodeInput,
) {
  const confirmed = await this.signIn.confirmMfa(user.id, input.code);
  if (!confirmed) {
    throw new BadRequestException('验证码错误');
  }

  const recoveryCodes = await this.mfa.generateRecoveryCodes(user.id);
  return { recoveryCodes };
}
```

确认失败时不要提前生成恢复码，也不要改变原验证器。
`confirm()` 失败次数会按 `maxAttempts` 统计，连续错误后进入 `lockoutWindow` 锁定，这是防止六位数字被暴力猜测的必要措施。
恢复码只在确认成功后展示一次，服务端存的是慢哈希，用户离开页面后无法再次看到同一批恢复码。

已经有 TOTP 的用户再次登录时，`SignInService.signIn()` 会创建 `mfa: 'pending'` 的会话，此时 `@CurrentUser()` 仍为空，不能访问受保护接口。
用户提交验证码后调用 `SignInService.completeMfa({ code })`，成功后会话才转为已验证。

```ts
@Public()
@Post('mfa/complete')
@HttpCode(200)
async completeMfa(
  @Body({ schema: codeSchema }) input: CodeInput,
): Promise<{ success: true }> {
  const issued = await this.signIn.completeMfa({ code: input.code });
  if (!issued) {
    throw new UnauthorizedException('验证码错误或会话已过期');
  }
  return { success: true };
}
```

使用 Bearer Token 的客户端把第二因素放进 `TokenService.issue()` 的 `secondFactor` 参数。
没有提供第二因素时，认证包会返回带 `mfa_required` 的 401，客户端据此打开验证码输入页；错误验证码不会消耗刷新令牌族，用户可以在锁定窗口内继续尝试。
敏感接口加 `@Authenticate({ mfa: true })`，例如生成 API Key、关闭验证器、修改安全邮箱，攻击者只拿到密码也无法直接完成这些操作。

## API Key：给程序发凭证，不给用户发密码

API Key 适合后台脚本、合作伙伴系统或 CLI，不适合作为浏览器用户的长期登录态。
它解决了“程序没有交互界面，不能输验证码”的问题，也把机器凭证和用户密码分开管理。

`@nestjs/authentication` 的 `ApiKeyProvider` 使用 `Authorization: Bearer <prefix>_<id>_<secret>` 格式。
扩展它，告诉认证包怎样根据公开 ID 查数据库记录。

```ts
@Injectable()
export class ApiKeyAuth extends ApiKeyProvider<AuthUser> {
  constructor(
    private readonly apiKeys: ApiKeysService,
    registry: AuthenticationRegistry,
  ) {
    super({ prefix: 'meet' });
    registry.registerProvider(this, { order: 2 });
  }

  protected async findKey(id: string) {
    return this.apiKeys.findAuthRecord(id);
  }
}
```

`findAuthRecord()` 要从数据库查出 `{ hash, user, expiresAt }`，找不到、已撤销或用户已禁用时返回 `null`。
密钥的 `hash` 是完整 API Key 的 SHA-256，不是原始密钥；数据库只保存 `id` 和 `hash`。
API Key 有 256 位随机强度，所以用快哈希做恒定时间比较就够了，不需要对随机密钥做慢速密码哈希。

生成密钥时调用 `generate()`，只在这一次把完整 `key` 返回给用户。

```ts
@Post('api-keys')
@Authenticate({ mfa: true })
@HttpCode(201)
async createApiKey(
  @CurrentUser() user: AuthUser,
  @Body({ schema: createApiKeySchema }) input: CreateApiKeyInput,
) {
  const generated = this.apiKeyAuth.generate();
  await this.apiKeys.create({
    id: generated.id,
    hash: generated.hash,
    userId: user.id,
    name: input.name,
    expiresAt: input.expiresAt ?? null,
  });

  return {
    id: generated.id,
    name: input.name,
    key: generated.key,
    expiresAt: input.expiresAt ?? null,
  };
}
```

`generate()` 返回 `key`、`id`、`hash` 三个值。
`key` 只给用户看一次，`id` 用于列表、吊销和策略判断，`hash` 进数据库。
不要为了“以后能再看一眼”把原始 Key 存在服务器，也不要把 Key 写进日志、错误信息和前端本地存储。
`@Authenticate({ mfa: true })` 让窃取密码的攻击者不能直接创建长期 API Key；被禁用用户的 API Key 会在 `findAuthRecord()` 返回 `null` 时失效。

需要某个接口只允许 API Key 调用时，写 `@Authenticate({ providers: [ApiKeyAuth] })`。
API Key 认证成功后，`@CurrentSession()` 会返回 `{ method: 'api-key', keyId }`，授权策略可以用 `keyId` 实现按 Key 分配权限。
API Key 永远不会被当成第二因素，所以它无法访问 `@Authenticate({ mfa: true })` 的接口。

吊销单个 Key 时把对应记录标记为撤销，或删除记录。
不要让用户用“修改密码”来代替 API Key 吊销，重置密码只会撤销会话和刷新令牌，API Key 必须单独处理。
密钥泄露后先撤销旧 Key，再发新 Key，并检查该 Key 最近的请求日志确认有没有异常调用。

## 选择、存储与故障恢复

几种登录方式解决的问题不同。
OIDC 适合接入已有身份提供方；Passkey 抗钓鱼能力强，但依赖设备和恢复方案；Magic Link 操作步骤少，安全边界落邮箱；MFA 提高密码泄露后的门槛；API Key 只适合程序间调用。
不要把暂时用不到的方式一起打开，每增加一种入口，就多一套回调、限流、存储和客服流程。

所有这些功能都依赖持久化存储。
`AuthenticationStorage` 需要注册 `oidcStates`、`magicLinks`、`passkeys`、`mfa`、`emailTokens` 等存储契约，生产环境没有注册时默认会阻止启动。
可以在一个数据库 Provider 中实现多个契约，也可以在 Redis 保存短时状态、在 SQL 保存 Passkey 和 MFA 记录，但要保证同一个令牌的消费和删除是原子操作。

常见失败可以按流程定位：

- OIDC 回调 400，先检查 `callbackUrl`、提供方控制台的 redirect URI、浏览器域名和系统时间。
- Passkey 提示域名不匹配，检查 `rpId` 是否覆盖当前域名，`origins` 是否包含完整协议和端口。
- Magic Link 在手机上打不开，检查是否开启了 `bindToBrowser`，或者提供邮件验证码。
- MFA 一直提示 `mfa_required`，检查客户端有没有在登录后完成 `completeMfa` 或传 `secondFactor`。
- API Key 返回 401，检查 prefix、认证头格式、过期时间，以及用户是否被禁用。

不要在失败响应里说出“这个 API Key 属于哪个用户”“这个 Passkey 是哪台设备”。
统一返回认证失败，把具体原因写进服务端事件日志，既能帮助排查，也避免泄露账号和凭证状态。
