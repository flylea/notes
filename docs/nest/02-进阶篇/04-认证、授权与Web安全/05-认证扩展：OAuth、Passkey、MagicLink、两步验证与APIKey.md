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

实际校验仍然比较完整哈希，并用恒定时间函数避免泄露比较过程。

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

## 参考拆解：GitHub 三方账号登录

下面保留参考教程的完整步骤、代码和截图，用来把概念和实际操作对应起来。

代码里出现的 TypeORM、MySQL、class-validator、Passport、@nestjs/jwt、Swagger 或 Express 写法属于参考项目背景；当前项目按 NestJS 12、NodeAdapter、Zod 4 与官方认证包编写，读到旧写法时只对照思路，不直接照抄进新项目。

我们每天都会登录各种网站，这些网站除了用户名、密码登录外，一般也都支持三方登录。

比如 google 登录、github 登录：

![图 3](../../assets/nest-ref/bce959d8646b.webp)

*图 3：参考教程中与“比如 google 登录、github 登录：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/725ac02344fb4a939ef66777c077c941~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=564&h=808&s=126271&e=png&b=faf9f9)。*

这样免去了输入用户名密码的麻烦，直接用别的账号来登录当前网站。

那这种三方登录是怎么实现的呢？

今天我们做一下基于 github 的登录来体验下。

我们还是用 passport 这个包。

它提供了非常多的[策略](https://www.passportjs.org/packages/)。

![图 4](../../assets/nest-ref/e6cbd50f215b.webp)

*图 4：参考教程中与“它提供了非常多的策略。”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/23d094ef71dd4c9ca46f4aa4e1105247~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2270&h=1788&s=453315&e=png&b=131313)。*

上节我们用的 passport-local（用户名密码认证）、passport-jwt（jwt 认证）只是最基础的。

这节用 [passport-github2](https://www.passportjs.org/packages/passport-github2/) 来实现基于 github 的三方登录。

这个的关键是要拿到 client id 和 secret。

我们来生成一下：

![图 5](../../assets/nest-ref/896a1cd97449.webp)

*图 5：参考教程中与“我们来生成一下：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f812ffa5df8d49169fff7aaf6522cff3~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1102&h=1174&s=281398&e=png&b=ffffff)。*

![图 6](../../assets/nest-ref/b027b50fa529.webp)

*图 6：参考教程中与“我们来生成一下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9ac307ba0aa8408ab2d07dbc1e581894~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=980&h=776&s=89173&e=png&b=ffffff)。*

![图 7](../../assets/nest-ref/d480560a1760.webp)

*图 7：参考教程中与“我们来生成一下：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/37b7ae17dc65469690c47e40ba586fc7~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2474&h=700&s=114679&e=png&b=ffffff)。*

点击 settings > developer settings > new OAuth App

填入信息后，点击 register application：

![图 8](../../assets/nest-ref/655ca2d35bb4.webp)

*图 8：参考教程中与“填入信息后，点击 register application：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2f3a349ae7674fae9e44376a6b145c55~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2056&h=1520&s=237169&e=png&b=ffffff)。*

现在 client id 有了，点击生成 secret

![图 9](../../assets/nest-ref/4186467b1772.webp)

*图 9：参考教程中与“现在 client id 有了，点击生成 secret”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bc140c8e15bb4786bf12577c06934834~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2204&h=1118&s=193621&e=png&b=ffffff)。*

提示你了，这里的 secret 只能看见这一次，复制保存下来（当然，丢了也没啥，可以再次生成）：

![图 10](../../assets/nest-ref/5b7e0151b187.webp)

*图 10：参考教程中与“提示你了，这里的 secret 只能看见这一次，复制保存下来（当然，丢了也没…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4f382063da4e46d99e9e44272475ef7f~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1592&h=734&s=116886&e=png&b=ffffff)。*

有了 client id 和 secret 之后，就能实现 github 登录了。

我们新建个 nest 项目：

```bash
nest new github-login
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 11](../../assets/nest-ref/803ebb10252b.webp)

*图 11：参考教程中与“我们新建个 nest 项目：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/085f9becea2f4f01a0097bf238e5588d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=890&h=584&s=354080&e=png&b=fefdfd)。*

进入项目，安装 passport 的包：

```bash
npm install --save passport @nestjs/passport
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

然后安装 passport-github2 的策略：

```bash
npm install --save passport-github2
npm install --save-dev @types/passport-github2
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

生成一个 auth 模块：

```bash
nest g module auth
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 12](../../assets/nest-ref/8f1985cd1318.webp)

*图 12：参考教程中与“生成一个 auth 模块：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/663ea234321b4b4d823e2ae9eb187d42~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=746&h=146&s=38226&e=png&b=191919)。*

然后添加 auth/auth.strategy.ts

```ts
import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Profile, Strategy } from 'passport-github2';

@Injectable()
export class GithubStrategy extends PassportStrategy(Strategy, 'github') {
  constructor() {
    super({
      clientID: 'Ov23liPsg7pxupYsMXah',
      clientSecret: 'ad3604a0147924406fcd2f597fb234a188cae1f9',
      callbackURL: 'http://localhost:3000/callback',
      scope: ['public_profile'],
    });
  }

  async validate(accessToken: string, refreshToken: string, profile: Profile) {
    return profile;
  }
}
```

这里的 clientID 和 clientSecret 要换成你自己的。

callbackURL 是登录成功后回调的 url。

scope 是请求的数据的范围。

在 AuthModule 引入下这个 GithubStategy：

```ts
import { Module } from '@nestjs/common';
import { GithubStrategy } from './auth.strategy';

@Module({
    providers: [GithubStrategy]
})
export class AuthModule {}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

然后在 AppController 添加两个路由：

```ts

import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Controller('')
export class AppController {
  constructor(private appService: AppService) {}

  @Get('login')
  @UseGuards(AuthGuard('github'))
  async login() {
  }

  @Get('callback')
  @UseGuards(AuthGuard('github'))
  async authCallback(@Req() req) {
    return req.user;
  }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

login 是触发 github 登录的，然后 callback 是回调的 url。

前面讲过 passport 的策略会在验证过后把 validate 的返回值放在 request.user 上。

所以这里可以从 req.user 取到返回的用户信息。

跑一下：

当你访问 http://localhost:3000/login，会跳转 github 登录授权页面：

![图 13](../../assets/nest-ref/8cf10b205b5a.webp)

*图 13：参考教程中与“当你访问 http://localhost:3000/login，会跳转 …”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5329de71f7684e00a4f394a4ddb5a1c2~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1394&h=1402&s=213381&e=png&b=f5f7f9)。*

然后点击 authorize，会回调 callback 接口：

![图 14](../../assets/nest-ref/eda173ae7f2d.webp)

*图 14：参考教程中与“然后点击 authorize，会回调 callback 接口：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7729404b0da247a082c70e9c12e9f3cf~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2130&h=1840&s=584010&e=png&b=fefefe)。*

这样我们拿到 id 就可以唯一标识这个用户。

可以在用户表里添加一个 githubId 的字段，第一次用 github 登录的时候，记录返回的 id、username、avater 等信息，然后打开一个页面让用户完善其他信息，比如 email、password 等，。

然后后续用 github 登录的时候，直接根据 githubId 来查询用户即可。

我们改下 AppService：

```ts
import { Injectable } from '@nestjs/common';

const users = [
  {
    username: 'guangguang',
    githubId: '80755847',
    email: 'yyy@163.com',
    hobbies: ['sleep', 'writting']
  },
  {
    username: 'dongdong',
    email: 'xxx@xx.com',
    hobbies: ['swimming']
  }
]

@Injectable()
export class AppService {

  findUserByGithubId(githubId: string){
    return users.find(item => item.githubId === githubId);
  }

  getHello(): string {
    return 'Hello World!';
  }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

guanggaung 用户用 github 登录过，记录了他的 githubId。

然后在 AppController 里取出 github 返回的 id 来，查询用户信息，即可登录。

```ts
@Get('callback')
@UseGuards(AuthGuard('github'))
async authCallback(@Req() req) {
    return this.appService.findUserByGithubId(req.user.id);
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

![图 15](../../assets/nest-ref/7cbb67f3bb50.gif)

*图 15：参考教程中与“然后在 AppController 里取出 github 返回的 id 来，…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f3c93e536a2749f183022b2aa96f8d14~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2570&h=1502&s=280659&e=gif&f=39&b=fdfdfd)。*

可以看到，现在访问 http://localhost:3000/login 会跳转 github 登录，然后授权后访问 callback，我们根据 id 查询出了用户信息返回。

这样就实现了 github 的登录。

这里改为签发 JWT，后续请求携带它完成认证。

案例代码上传了[小册仓库](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/github-login)

## 参考拆解：Google 三方账号登录

上节我们实现了 Github 登录，这节继续来实现下 Google 登录。

创建个 nest 项目：

```bash
nest new google-login
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 16](../../assets/nest-ref/04f7de4c3c2f.webp)

*图 16：参考教程中与“创建个 nest 项目：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f67384306a1148a89212ba8e5b0a984a~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=858&h=568&s=353032&e=png&b=fefdfd)。*

进入项目，安装 passport 的包：

```bash
npm install --save passport @nestjs/passport
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

然后安装 google 的策略包。

这个可以去 [passport 的网站](https://www.passportjs.org/packages/)搜索：

![图 17](../../assets/nest-ref/c5385f9be7b3.webp)

*图 17：参考教程中与“这个可以去 passport 的网站搜索：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2912fbdf8bf645579f2b51fdfab70107~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2376&h=1446&s=283080&e=png&b=131313)。*

找下载量最多的那个。

然后安装下：

```bash
npm install --save passport-google-oauth20
npm install --save-dev @types/passport-google-oauth20
```

我们先做 google 登录，很明显，最关键的也是要获取 client id 和 client secret。

打开 google cloud 的控制台页面 https://console.cloud.google.com/welcome

点击左上角的按钮，然后点击 new project：

![图 18](../../assets/nest-ref/2ac528941686.gif)

*图 18：参考教程中与“点击左上角的按钮，然后点击 new project：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/210641057bd44f828df63751785986ec~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2506&h=1700&s=800910&e=gif&f=23&b=fdfdfd)。*

填入项目名后点击 create：

![图 19](../../assets/nest-ref/c213d05fa03c.webp)

*图 19：参考教程中与“填入项目名后点击 create：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2bf674dbee8948ac8716cb01e442d6dc~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1546&h=930&s=115955&e=png&b=fdfdfd)。*

点击左上角的按钮切换到你刚刚创建的 project：

![图 20](../../assets/nest-ref/5aca2d3e0d30.webp)

*图 20：参考教程中与“点击左上角的按钮切换到你刚刚创建的 project：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e6225765a7e94a448d9e3dc8a8510818~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2114&h=1120&s=175954&e=png&b=e0e0e0)。*

进入 api & service 页面：

![图 21](../../assets/nest-ref/6a01eeb7506f.webp)

*图 21：参考教程中与“进入 api & service 页面：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3865c448e8fe4ffbb2a90118a2b56cbd~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1982&h=1436&s=172304&e=png&b=fefefe)。*

点击 OAuth consent screen，然后勾选 external，点击 create：

![图 22](../../assets/nest-ref/fa59c1bc7ba5.webp)

*图 22：参考教程中与“点击 OAuth consent screen，然后勾选 external，…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dd675dd9c1094ceda5d93e1de9ec4051~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1634&h=1124&s=216029&e=png&b=fefefe)。*

输入三个必填信息：

![图 23](../../assets/nest-ref/c0c2e46c19d0.webp)

*图 23：参考教程中与“输入三个必填信息：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5c3e26198f0f43f983e5d4a4180dda21~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1526&h=888&s=203343&e=png&b=fefefe)。*

![图 24](../../assets/nest-ref/698ee4b2d154.webp)

*图 24：参考教程中与“输入三个必填信息：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c8e0c32cadf4440285a984586a3a35a6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1444&h=1366&s=286594&e=png&b=fefefe)。*

点击 save and continue。

然后点击 Credentials 创建凭证：

![图 25](../../assets/nest-ref/9690b3db323f.webp)

*图 25：参考教程中与“然后点击 Credentials 创建凭证：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7172b64f410347c0a24ebf61a1e7ea1f~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1982&h=950&s=200182&e=png&b=fdfdfd)。*

输入应用类型、name、填入授权的域名、回调的 url，点击 create：

![图 26](../../assets/nest-ref/f6c6cc6d74a9.webp)

*图 26：参考教程中与“输入应用类型、name、填入授权的域名、回调的 url，点击 create：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fd52dfd2e7224fba92e6b5da86d03a54~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1338&h=1626&s=206530&e=png&b=fefefe)。*

这样 client id 和 client secret 就生成好了：

![图 27](../../assets/nest-ref/3137b9fe52a8.webp)

*图 27：参考教程中与“这样 client id 和 client secret 就生成好了：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d957e6036feb401f9cc180572dd53517~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1388&h=1216&s=156829&e=png&b=f0f0f0)。*

接下来写代码：

```bash
nest g module auth
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 28](../../assets/nest-ref/3d518ffe8d3f.webp)

*图 28：参考教程中与“接下来写代码：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4742b06a2dd743c192a61779f4987319~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=810&h=124&s=35816&e=png&b=191919)。*

生成 auth 模块，然后创建 auth/google.strategy.ts

```ts
import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-google-oauth20';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor() {
    super({
      clientID: '122695705559-9nr9alq0s53e2pr3vkiv2h7vau917ic4.apps.googleusercontent.com',
      clientSecret: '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',
      callbackURL: 'http://localhost:3000/callback/google',
      scope: ['email', 'profile'],
    });
  }

  validate (accessToken: string, refreshToken: string, profile: any) {
    const { name, emails, photos } = profile
    const user = {
      email: emails[0].value,
      firstName: name.givenName,
      lastName: name.familyName,
      picture: photos[0].value,
      accessToken
    }
    return user;
  }
}
```

这里填入刚刚的 clientID、clientSecret、callbackURL。

然后在 AuthModule 引入：

```ts
import { Module } from '@nestjs/common';
import { GoogleStrategy } from './google.strategy';

@Module({
    providers: [GoogleStrategy]
})
export class AuthModule {}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

之后在 AppController 添加两个路由：

![图 29](../../assets/nest-ref/0fc0bd6f7bfa.webp)

*图 29：参考教程中与“之后在 AppController 添加两个路由：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6ac9d39f3bd34ba39572bf8a976afb7b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1080&h=1002&s=176135&e=png&b=1f1f1f)。*

```ts
import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { AppService } from './app.service';
import { AuthGuard } from '@nestjs/passport';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('google')
  @UseGuards(AuthGuard('google'))
  async googleAuth() {}

  @Get('callback/google')
  @UseGuards(AuthGuard('google'))
  googleAuthRedirect(@Req() req) {
    if (!req.user) {
      return 'No user from google'
    }

    return {
      message: 'User information from google',
      user: req.user
    }
  }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

一个是登录的，一个是回调的。

把服务跑起来：

```bash
npm run start:dev
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 30](../../assets/nest-ref/d4f234d39080.webp)

*图 30：参考教程中与“把服务跑起来：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0fb757f301124cb5bb86eae1a3007d78~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1596&h=450&s=180282&e=png&b=181818)。*

测试下：
![图 31](../../assets/nest-ref/7f93a06ebc92.gif)

*图 31：参考教程中与“测试下：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/54e890bfdbdb434599c742ffa459fa4c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2612&h=1736&s=814485&e=gif&f=34&b=fefefe)。*

可以看到，google 的用户信息拿到了：

![图 32](../../assets/nest-ref/23415ab863dc.webp)

*图 32：参考教程中与“可以看到，google 的用户信息拿到了：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3da71bfe66da4eed8dcefa62abe087ea~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1288&h=492&s=111102&e=png&b=fdfdfd)。*

这里没有 github 返回的那种有 id，但这里返回了 email，同样可以唯一标识用户。

你可以试下 [medium.com](https://medium.com/) 的三方登录：

![图 33](../../assets/nest-ref/d826489e3346.gif)

*图 33：参考教程中与“你可以试下 medium.com 的三方登录：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/452f486d7935427c9a5ce7e25def8445~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2552&h=1482&s=806348&e=gif&f=38&b=f3bd3e)。*

用 google 账号登录之后，会让你完善一些信息，然后 create count。

也就是基于你 google 账号里的东西，再让你填一些东西之后，完成账号注册。

之后你 google 登录，就会查到这个账号，从而直接登录，不用输密码。

或者 [hub.docker.com](https://hub.docker.com/signup) 的三方登录：

![图 34](../../assets/nest-ref/501186b39b5c.gif)

*图 34：参考教程中与“或者 hub.docker.com 的三方登录：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a6ce241a87494a328cf2444abde81781~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1672&h=1468&s=168105&e=gif&f=19&b=fcfefe)。*

也是在 github 账号登录后，让你填一些其余信息，完成注册。

之后三方账号授权后，直接登录。

我们也来实现下：

引入下 TypeORM 来操作数据库：

```bash
npm install --save @nestjs/typeorm typeorm mysql2
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

AppModule 里引入 TypeOrmModule：

![图 35](../../assets/nest-ref/76bd3813694d.webp)

*图 35：参考教程中与“AppModule 里引入 TypeOrmModule：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0f7db7c2005342e8b013ab9d9e5e6f64~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=968&h=1036&s=198273&e=png&b=1f1f1f)。*

```ts
import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { TypeOrmModule } from '@nestjs/typeorm';

@Module({
  imports: [
    AuthModule,
    TypeOrmModule.forRoot({
      type: "mysql",
      host: "localhost",
      port: 3306,
      username: "root",
      password: "guang",
      database: "google-login",
      synchronize: true,
      logging: true,
      entities: [],
      poolSize: 10,
      connectorPackage: 'mysql2',
      extra: {
          authPlugin: 'sha256_password',
      }
    })
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}

```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

在 mysql workbench 创建这个 database：

![图 36](../../assets/nest-ref/d128498bdede.webp)

*图 36：参考教程中与“在 mysql workbench 创建这个 database：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1f1bcfa1fc19426f84405c150745cf05~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1856&h=1300&s=337021&e=png&b=e7e7e7)。*

![图 37](../../assets/nest-ref/4abcacc9a8d2.webp)

*图 37：参考教程中与“在 mysql workbench 创建这个 database：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/41d287ad8618459d97dac43ca796bc2d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=394&h=252&s=50757&e=png&b=cecdcc)。*

添加 src/user.entity.ts

```ts
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

export enum RegisterType {
    normal = 1,
    google = 2
}
@Entity()
export class User {

    @PrimaryGeneratedColumn()
    id: number;

    @Column({
        length: 50
    })
    email: string;

    @Column({
        length: 20
    })
    password: string;

    @Column({
        comment: '昵称',
        length: 50
    })
    nickName: string;

    @Column({
        comment: '头像 url',
        length: 200
    })
    avater: string;

    @Column({
        comment: '注册类型：1.用户名密码注册 2. google 自动注册',
        default: 1
    })
    registerType: RegisterType;

    @CreateDateColumn()
    createTime: Date;

    @UpdateDateColumn()
    updateTime: Date;
}
```

有 id、email、nickName、avater、registerType、createTime、updateTime 7 个字段。

registerType 用来标识哪种注册方式，正常注册是 1，google 账号自动注册是 2。

这里要区分是因为 google 方式注册就不用 password 了，验证逻辑不一样。

在 entities 里引入：

![图 38](../../assets/nest-ref/2a1e6306da10.webp)

*图 38：参考教程中与“在 entities 里引入：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3341f7af04044e82b2fddf378dae3764~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=898&h=882&s=167229&e=png&b=1f1f1f)。*

跑一下试试：

```bash
npm run start:dev
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 39](../../assets/nest-ref/79c4a1bbfefc.webp)

*图 39：参考教程中与“跑一下试试：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/17e9cf1c9bb64b24a284e31aae3ad137~tplv-k3u1fbpfcp-watermark.image?)。*

这部分和我们单独跑 typeorm 没啥区别：

![图 40](../../assets/nest-ref/19c1fec5c80f.webp)

*图 40：参考教程中与“这部分和我们单独跑 typeorm 没啥区别：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/96316f78b76c4e52b7866e61f26ebea4~tplv-k3u1fbpfcp-watermark.image?)。*

然后是增删改查，我们可以注入 EntityManager：

![图 41](../../assets/nest-ref/f63d1688a6b3.webp)

*图 41：参考教程中与“然后是增删改查，我们可以注入 EntityManager：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d13629e0c2d24afbae695fb75e8580f8~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2206&h=824&s=339649&e=png&b=181818)。*

自动创建了对应的表。

在 mysql workbench 里也可以看到：

![图 42](../../assets/nest-ref/a8d3ca9a48c3.webp)

*图 42：参考教程中与“在 mysql workbench 里也可以看到：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3004cda60b1949bd9e46c85f8e585867~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1138&h=690&s=266076&e=png&b=e8e7e7)。*

然后在 AppService 里注入 EntityManager 来操作 user 表：

```ts
import { Injectable } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';
import { User } from './user.entity';

export interface GoogleInfo {
  email: string;
  firstName: string;
  lastName: string;
  picture: string;
}

@Injectable()
export class AppService {

  @InjectEntityManager()
  entityManager: EntityManager;

  getHello(): string {
    return 'Hello World!';
  }

  async registerByGoogleInfo(info: GoogleInfo) {
    const user = new User();

    user.nickName = `${info.firstName}_${info.lastName}`;
    user.avater = info.picture;
    user.email = info.email;
    user.password = '';
    user.registerType = 2;

    return this.entityManager.save(User, user);
  }

  async findGoogleUserByEmail(email: string) {
    return this.entityManager.findOneBy(User, {
      registerType: 2,
      email
    });
  }
}
```

实现了 findGoogleUserByEmail 方法，可以根据 email 查询 google 注册的账号。

实现了 registerByGoogleInfo 方法，根据 google 返回的信息自动注册账号。

然后在 AppController 里改下 callback 的逻辑：

```ts
@Get('callback/google')
@UseGuards(AuthGuard('google'))
async googleAuthRedirect(@Req() req) {
    const user = await this.appService.findGoogleUserByEmail(req.user.email);

    if(!user) {
      const newUser = this.appService.registerByGoogleInfo(req.user);
      return newUser;
    } else {
      return user;
    }
}
```

首先根据 email 查询 google 方式登录的 user，如果有，就自动登录。

否则自动注册然后登录。

这里因为 google 返回的信息是全的，就直接自动注册了。

如果不全，需要再跳转一个页面填写其余信息之后再自动注册。

测试下：

![图 43](../../assets/nest-ref/f3d4f8036523.gif)

*图 43：参考教程中与“测试下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/77f9e162fadf4c94b5e3d517be92b7f6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2330&h=1398&s=144441&e=gif&f=30&b=fefefe)。*

因为前面登录过 google 账号并授权了，短时间内不需要再次授权，所以这里直接触发了注册并登录了。

![图 44](../../assets/nest-ref/1683e83e95dd.webp)

*图 44：参考教程中与“因为前面登录过 google 账号并授权了，短时间内不需要再次授权，所以这里…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e01546f398984de5b36439419e12c811~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1692&h=512&s=183485&e=png&b=191919)。*

![图 45](../../assets/nest-ref/2c191b0ad6cb.webp)

*图 45：参考教程中与“因为前面登录过 google 账号并授权了，短时间内不需要再次授权，所以这里…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9ef4739eec79426fa3c0296ca4d16da9~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1486&h=692&s=327631&e=png&b=f1f0f0)。*

当你用这个 google 账号登录，就会直接登录，不需要再注册了。

当然，网站登录后一般都会重定向到首页，那这时候怎么返回 jwt 的 token 呢？

![图 46](../../assets/nest-ref/222c35eebfc6.gif)

*图 46：参考教程中与“当然，网站登录后一般都会重定向到首页，那这时候怎么返回 jwt 的 token…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5bbff9cd49fd437f8a53da4e9878d990~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2470&h=1668&s=346352&e=gif&f=37&b=fafafa)。*

看下 https://hub.docker.com 怎么做的：

![图 47](../../assets/nest-ref/d523a8a0a209.webp)

*图 47：参考教程中与“看下 https://hub.docker.com 怎么做的：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b6366bb960bc415898b20c07c252dd87~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2034&h=1034&s=328113&e=png&b=faf8fd)。*

可以看到，它并不是直接返回 jwt 的 token，而是重定向回首页，在 cookie 里携带 token。

这样前端只要判断下如果 cookie 里有这些 token 就自动登录就好了。

这就是三方账号登录的实现原理。

案例代码上传了[小册仓库](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/google-login)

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
