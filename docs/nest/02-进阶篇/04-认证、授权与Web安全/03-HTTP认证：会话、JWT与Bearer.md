# HTTP 认证：会话、JWT 与 Bearer

浏览器可以用 Cookie 携带会话 ID，移动端和命令行工具更常用请求头证明身份。

如果每个请求都要先查服务端 Session，API 调用方需要携带的信息就落在一个 Cookie 上。

另一种做法是签发一段带签名的访问令牌，让服务端在每次请求中验证它。

这两种方式解决的都是“这个请求代表谁”，后面的权限判断仍然要单独进行。

![登录后签发访问令牌和刷新令牌，之后的请求先验证身份再进入业务处理](../../assets/20-auth-flow.png)

*图 1：登录只发生一次，后续每个请求都要重新验证凭证；认证通过不代表拥有所有权限。*

## Bearer 请求头携带访问令牌

客户端在登录成功后取得一个访问令牌。

访问受保护接口时，把令牌放进 `Authorization` 请求头。

```http
GET /api/bookings HTTP/1.1
Host: localhost:3000
Authorization: Bearer <access-token>
```

`Bearer` 表示持有这段令牌的人就可以代表该用户发请求。

服务端从 `Authorization` 取出令牌，验证签名、过期时间和签发者。

令牌缺失、格式错误或验证失败时返回 401，客户端应重新登录或尝试刷新。

令牌有效但当前用户无权访问某条预订时返回 403，客户端不要把它当成登录过期。

浏览器也可以把访问令牌保存在内存中，再通过 `Authorization` 发送。

与自动携带的 Cookie 不同，普通跨站表单不会自动附带 `Authorization` 请求头。

只要页面出现 XSS，脚本仍可能读取内存中的令牌，所以 XSS 防护不能省略。

## JWT 中保存了哪些信息

JSON Web Token（JWT）由头部、载荷和签名三部分组成，用两个点分隔。

头部说明签名算法，载荷保存声明，签名用于验证前两部分没有被修改。

常见声明有 `sub`、`iss`、`aud`、`iat`、`exp` 和 `jti`。

`sub` 通常是用户 ID，`iss` 是签发者，`aud` 是允许接收该令牌的服务。

`iat` 和 `exp` 分别表示签发时间和过期时间。

JWT 的头部和载荷只做了 Base64URL 编码，任何拿到令牌的人都能解码阅读。

签名证明内容没被篡改，不能阻止别人看到内容。

载荷里不能放密码、刷新令牌、密钥或完整个人身份信息。

服务端验证令牌时，至少检查签名、算法、`iss`、`aud` 和 `exp`。

还要把 `sub` 当成内部用户 ID，检查用户是否仍然存在、是否被禁用。

只验证签名而不查用户状态时，账号被禁用后旧令牌仍能使用到过期。

官方认证包通过 `JwtBearerProvider` 接收验证后的声明。

```ts
@Injectable()
export class JwtAuth extends JwtBearerProvider<AuthUser> {
  constructor(
    private readonly users: UsersService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }

  protected async validate(claims: JwtClaims): Promise<AuthUser | null> {
    if (!claims.sub) return null;

    const user = await this.users.findById(claims.sub);
    if (!user || user.disabled) return null;

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      avatarUrl: user.avatarUrl,
    };
  }
}
```

上面的 `validate()` 把令牌中的用户 ID 换成当前用户信息。

用户被禁用或角色变化后，下一次请求读取到新状态。

代价是每个受保护请求都要查找一次用户。

如果业务要求访问令牌在有效期内完全不查库，就必须接受令牌撤销会有延迟。

## 访问令牌与刷新令牌的分工

访问令牌有效期短，通常只有几分钟到十几分钟。

刷新令牌有效期长，用来在访问令牌过期后换取新的一对令牌。

访问令牌泄露后只能在短窗口内使用，刷新令牌泄露的影响时间更长。

刷新令牌应当是一次性不透明随机值，服务端只保存它的哈希。

每次刷新都会让旧刷新令牌失效，并签发一个新刷新令牌。

同一个旧刷新令牌再次出现时，说明它可能被复制过，服务端应撤销它所属的整个令牌族。

![刷新令牌被使用后立即失效，旧令牌再次出现会触发整个令牌族撤销](../../assets/45-refresh-rotation.png)

*图 2：正常刷新每次换发新令牌；重复使用旧令牌会触发重用检测，让整组登录会话失效。*

浏览器项目通常把刷新令牌放进 `HttpOnly; Secure; SameSite` Cookie，降低页面脚本直接读取的风险。

短时访问令牌可以保存在内存中，页面刷新后再用 Cookie 中的刷新令牌换一次。

如果刷新接口依赖 Cookie，它同样要检查 CSRF。

本教程的 API 示例先以 JSON 返回令牌对，方便用 `curl` 观察协议。

移动端可以把刷新令牌放进系统安全存储，服务端逻辑不需要跟着改变。

## 会话与 JWT 怎样选择

服务端 Session 每次请求查会话存储，注销后立即生效。

它适合浏览器应用和需要即时踢下线的后台系统。

JWT 访问令牌在有效期内只验证签名，适合多个服务验证身份和横向扩展。

它的弱点是没有额外状态时无法立刻撤销，需要短有效期、用户状态查询或黑名单。

本教程在进阶篇用内存 Session 解释状态保存，在正式认证模块中使用短时 JWT 和一次性刷新令牌。

如果业务要求封禁账号后所有设备立刻失去访问权限，可以在 `JwtBearerProvider.validate()` 中查用户状态。

也可以把高风险操作改为每次检查当前会话版本。

没有一种方案同时做到完全不查存储、立即撤销和任意扩展。

选择前先写清泄露后的恢复路径，再决定令牌有效期和存储内容。

## 常见失败与恢复

客户端收到 401 时，先看是否缺少 `Authorization` 头或仍在使用过期令牌。

只有一个请求可以发起刷新，其他并发请求应等待同一个刷新结果。

刷新成功后只重放一次原请求，刷新失败就清理登录态并回到登录页。

禁止在拦截器里收到 401 后无限刷新，否则可能把一个请求变成循环风暴。

刷新接口持续返回 401 时，检查刷新令牌是否已经被使用、令牌族是否被撤销以及服务端时间是否正确。

多次触发重用检测通常说明客户端保存或并发逻辑有误，网络抖动不足以解释。

签名密钥更换后，旧访问令牌都会失效。

密钥轮换要提前设计过渡窗口，不能直接替换所有实例的环境变量后观察线上大面积 401。

## 参考拆解：客户端存储 Token 的取舍

### 客户端存储的 token

session + cookie 的方案是把状态数据保存在服务端，再把 id 保存在 cookie 里来实现的。

既然这样的方案有那么多的问题，那我反其道而行之，不把状态保存在服务端了，直接全部放在请求里，也不放在 cookie 里了，而是放在 header 里，这样是不是就能解决那一堆问题了呢？

token 的方案常用 json 格式来保存，叫做 json web token，简称 JWT。

JWT 是保存在 request header 里的一段字符串（比如用 header 名可以叫 authorization），它分为三部分：

![图 3](../../assets/nest-ref/60fb86bdb7a9.webp)

*图 3：参考教程中与“JWT 是保存在 request header 里的一段字符串（比如用 he…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8fc3b58e61d34f4a9096c55aad5bd8c7~tplv-k3u1fbpfcp-watermark.image?)。*

如图 JWT 是由 header、payload、verify signature 三部分组成的：

header 部分保存当前的加密算法，payload 部分是具体存储的数据，verify signature 部分是把 header 和 payload 还有 salt 做一次加密之后生成的。

（salt，盐，就是一段任意的字符串，增加随机性）

这三部分会分别做 Base64，然后连在一起就是 JWT 的 header，放到某个 header 比如 authorization 中：

    authorization: Bearer xxxxx.xxxxx.xxxx

请求的时候把这个 header 带上，服务端就可以解析出对应的 header、payload、verify signature 这三部分，然后根据 header 里的算法也对 header、payload 加上 salt 做一次加密，如果得出的结果和 verify signature 一样，就接受这个 token。

把状态数据都保存在 payload 部分，这样就实现了有状态的 http:

![图 4](../../assets/nest-ref/7f578622f892.webp)

*图 4：参考教程中与“把状态数据都保存在 payload 部分，这样就实现了有状态的 http:”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8b161071501442dfa83e639dac13a89b~tplv-k3u1fbpfcp-watermark.image?)。*

而且这种方式是没有 session + cookie 那些问题的，不信我们分别来看一下：

**CSRF**：因为不是通过自动带的 cookie 来关联服务端的 session 保存的状态，所以没有 CSRF 问题。

**分布式 session**：因为状态不是保存在服务端，所以无论访问哪台服务器都行，只要能从 token 里解析出状态数据就行。

**跨域**：因为不是 cookie 那一套，自然也没有跨域的限制，只要手动带上 JWT 的 header 就行。

看起来这种方式好像很完美？

其实也不是，JWT 有 JWT 的问题：

**安全性**

因为 JWT 把数据直接 Base64 之后就放在了 header 里，那别人就可以轻易从中拿到状态数据，比如用户名等敏感信息，也能根据这个 JWT 去伪造请求。

所以 JWT 要搭配 https 来用，让别人拿不到 header。

**性能**

JWT 把状态数据都保存在了 header 里，每次请求都会带上，比起只保存个 id 的 cookie 来说，请求的内容变多了，性能也会差一些。

所以 JWT 里也不要保存太多数据。

**没法让 JWT 失效**

session 因为是存在服务端的，那我们就可以随时让它失效，而 JWT 不是，因为是保存在客户端，那我们是没法手动让他失效的。

比如踢人、退出登录、改完密码下线这种功能就没法实现。

但也可以配合 redis 来解决，记录下每个 token 对应的生效状态，每次先去 redis 查下 jwt 是否是可用的，这样就可以让 jwt 失效。

所以说，JWT 的方案虽然解决了很多 session + cookie 的问题，但也不完美。

小结下：

**JWT 的方案是把状态数据保存在 header 里，每次请求需要手动携带，没有 session + cookie 方案的 CSRF、分布式、跨域的问题，但是也有安全性、性能、没法控制等问题。**

## 参考拆解：access_token 与 refresh_token 无感刷新

下面保留参考教程的完整步骤、代码和截图，用来把概念和实际操作对应起来。

代码里出现的 TypeORM、MySQL、class-validator、Passport、@nestjs/jwt、Swagger 或 Express 写法属于参考项目背景；当前项目按 NestJS 12、NodeAdapter、Zod 4 与官方认证包编写，读到旧写法时只对照思路，不直接照抄进新项目。

前面我们实现了基于 JWT 的登录，流程是这样的：

登录认证通过之后，把用户信息放到 jwt 里返回：

![图 5](../../assets/nest-ref/e48918fff178.png)

*图 5：参考教程中与“登录认证通过之后，把用户信息放到 jwt 里返回：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/43cb79b2d63046e6856417489832c81f~tplv-k3u1fbpfcp-watermark.image?)。*

访问接口的时候带上 jwt，在 Guard 里取出来判断是否有效，有效的话才能继续访问：

![图 6](../../assets/nest-ref/6002649e0928.png)

*图 6：参考教程中与“访问接口的时候带上 jwt，在 Guard 里取出来判断是否有效，有效的话才…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2b4ef812d409492d90ab8c9ac72ccefd~tplv-k3u1fbpfcp-watermark.image?)。*

但是这样有个问题：

jwt 是有有效期的，我们设置的是 7 天，实际上为了安全考虑会设置的很短，比如 30 分钟。

这时用户正在访问某个页面，却遇到 token 失效，需要重新登录。

体验是不是就很差？

为了解决这个问题，服务端一般会返回两个 token：access_token 和 refresh_token

access_token 就是用来认证用户身份的，之前我们返回的就是这个 token。

而 refresh_token 是用来刷新 token 的，服务端会返回新的 access_token 和 refresh_token

也就是这样的流程：

登录成功之后，返回两个 token：

![图 7](../../assets/nest-ref/7c07f394c037.png)

*图 7：参考教程中与“登录成功之后，返回两个 token：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/88f3b502a99545b7ac05e74ea2283089~tplv-k3u1fbpfcp-watermark.image?)。*

access_token 用来做登录鉴权：

![图 8](../../assets/nest-ref/47816d0bd0df.png)

*图 8：参考教程中与“access_token 用来做登录鉴权：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dae93c8a46d04169bc1c85fd387cd550~tplv-k3u1fbpfcp-watermark.image?)。*

而 refresh_token 用来刷新，拿到新 token：

![图 9](../../assets/nest-ref/9bfc15decd19.png)

*图 9：参考教程中与“而 refresh_token 用来刷新，拿到新 token：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/de50c9a6f381499182f4ffb49a0cad0c~tplv-k3u1fbpfcp-watermark.image?)。*

access_token 设置 30 分钟过期，而 refresh_token 设置 7 天过期。

这样 7 天内，如果 access_token 过期了，那就可以用 refresh_token 刷新下，拿到新 token。

、

只要不超过 7 天未访问系统，就可以一直是登录状态，可以无限续签，不需要登录。

如果超过 7 天未访问系统，那 refresh_token 也就过期了，这时候就需要重新登录了。

想想你常用的 app，登录过几次？

是不是常用的 app 基本不用重新登录？

如果你超过一段时间没使用这个 app，是不是又会让你重新登录了？

一般 app 里用的就是这种双 token 来做登录鉴权。

下面我们也来实现下这种机制。

创建个 nest 项目：

```bash
nest new access_token_and_refresh_token -p npm
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 10](../../assets/nest-ref/7b11580ace35.png)

*图 10：参考教程中与“创建个 nest 项目：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/657be2eda39b4a429165c5fac2db2d9e~tplv-k3u1fbpfcp-watermark.image?)。*

添加 user 模块：

```bash
nest g resource user --no-spec
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 11](../../assets/nest-ref/15d578b1d084.png)

*图 11：参考教程中与“添加 user 模块：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b7db563e3020443e8c779e181d0b8ada~tplv-k3u1fbpfcp-watermark.image?)。*

安装 typeorm 的依赖：

```bash
npm install --save @nestjs/typeorm typeorm mysql2
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

在 AppModule 引入 TypeOrmModule：

```ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: "mysql",
      host: "localhost",
      port: 3306,
      username: "root",
      password: "guang",
      database: "refresh_token_test",
      synchronize: true,
      logging: true,
      entities: [],
      poolSize: 10,
      connectorPackage: 'mysql2',
      extra: {
          authPlugin: 'sha256_password',
      }
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

在 mysql workbench 里创建用到的 database：

```sql
CREATE DATABASE refresh_token_test DEFAULT CHARACTER SET utf8mb4;
```

这段示例配合前面的步骤使用，可以对照下文说明观察执行结果。

![图 12](../../assets/nest-ref/11604cc4e22b.png)

*图 12：参考教程中与“在 mysql workbench 里创建用到的 database：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cc5755fb1c9a4fa3b5750ad63784aa13~tplv-k3u1fbpfcp-watermark.image?)。*

![图 13](../../assets/nest-ref/cd99878a814c.png)

*图 13：参考教程中与“在 mysql workbench 里创建用到的 database：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6a6e7ff89f304ed9a0264359167d19f1~tplv-k3u1fbpfcp-watermark.image?)。*

然后新建 User 的 entity：

```ts
import { Column, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
export class User {
    @PrimaryGeneratedColumn()
    id: number;

    @Column({
        length: 50
    })
    username: string;

    @Column({
        length: 50
    })
    password: string;
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

在 entities 里添加 User：

![图 14](../../assets/nest-ref/a430c041452d.png)

*图 14：参考教程中与“在 entities 里添加 User：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c56b1e4736f6423f9c589d18e6ea2446~tplv-k3u1fbpfcp-watermark.image?)。*

然后把服务跑起来：

```bash
npm run start:dev
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

会生成建表 sql：

![图 15](../../assets/nest-ref/75ffe75a7a7a.png)

*图 15：参考教程中与“会生成建表 sql：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/02a37f11e95242ac8619cf213f923ca3~tplv-k3u1fbpfcp-watermark.image?)。*

在 mysql workbench 里可以看到 user 表：

![图 16](../../assets/nest-ref/f2ca3ebdd17a.png)

*图 16：参考教程中与“在 mysql workbench 里可以看到 user 表：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9bd36dfe0fef4e11b860a5c972bc0aa5~tplv-k3u1fbpfcp-watermark.image?)。*

然后在 UserController 添加 login 的 post 接口：

```ts
@Post('login')
login(@Body() loginUser: LoginUserDto) {
    console.log(loginUser);
    return 'success';
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

创建 src/user/dto/login-user.dto.ts

```ts
export class LoginUserDto {
    username: string;
    password: string;
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

测试下：

![图 17](../../assets/nest-ref/8dd0d3f549b3.png)

*图 17：参考教程中与“测试下：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7b29e977b52641b5883c945deb124cfb~tplv-k3u1fbpfcp-watermark.image?)。*

![图 18](../../assets/nest-ref/c59f0d722660.png)

*图 18：参考教程中与“测试下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0afdbe417fba42efa44f66b9239d845c~tplv-k3u1fbpfcp-watermark.image?)。*

然后实现下登录逻辑。

在 UserService 里添加 login 方法：

```ts
import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';
import { LoginUserDto } from './dto/login-user.dto';
import { User } from './entity/user.entity';

@Injectable()
export class UserService {

    @InjectEntityManager()
    private entityManager: EntityManager;

    async login(loginUserDto: LoginUserDto) {
        const user = await this.entityManager.findOne(User, {
            where: {
                username: loginUserDto.username
            }
        });

        if(!user) {
            throw new HttpException('用户不存在', HttpStatus.OK);
        }

        if(user.password !== loginUserDto.password) {
            throw new HttpException('密码错误', HttpStatus.OK);
        }

        return user;
    }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

然后登录成功之后要返回两个 token

我们引入下 jwt 的包：

```bash
npm install --save @nestjs/jwt
```

在 AppModule 引入 JwtModule，设置为全局模块，指定默认过期时间和密钥：

```ts
JwtModule.register({
  global: true,
  signOptions: {
    expiresIn: '30m'
  },
  secret: 'guang'
})
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

然后在 UserController 生成两个 token 返回：

```ts
@Inject(JwtService)
private jwtService: JwtService;

@Post('login')
async login(@Body() loginUser: LoginUserDto) {
    const user = await this.userService.login(loginUser);

    const access_token = this.jwtService.sign({
      userId: user.id,
      username: user.username,
    }, {
      expiresIn: '30m'
    });

    const refresh_token = this.jwtService.sign({
      userId: user.id
    }, {
      expiresIn: '7d'
    });

    return {
      access_token,
      refresh_token
    }
}
```

access_token 里存放 userId、username，refresh_token 里只存放 userId 就好了。

过期时间一个 30 分钟，一个 7 天。

访问下试试：

![图 19](../../assets/nest-ref/d829c6bf4d06.png)

*图 19：参考教程中与“访问下试试：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/af1f0c032086496796c03726f6269583~tplv-k3u1fbpfcp-watermark.image?)。*

接下来再实现 LoginGuard 来做登录鉴权：

```bash
nest g guard login --flat --no-spec
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 20](../../assets/nest-ref/402968e097f7.png)

*图 20：参考教程中与“接下来再实现 LoginGuard 来做登录鉴权：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fc482472355e463aa009336770218333~tplv-k3u1fbpfcp-watermark.image?)。*

登录鉴权逻辑和之前一样：

```ts
import { JwtService } from '@nestjs/jwt';
import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';
import { Observable } from 'rxjs';

@Injectable()
export class LoginGuard implements CanActivate {

  @Inject(JwtService)
  private jwtService: JwtService;

  canActivate(
    context: ExecutionContext,
  ): boolean | Promise<boolean> | Observable<boolean> {

    const request: Request = context.switchToHttp().getRequest();

    const authorization = request.headers.authorization;

    if(!authorization) {
      throw new UnauthorizedException('用户未登录');
    }

    try{
      const token = authorization.split(' ')[1];
      const data = this.jwtService.verify(token);

      return true;
    } catch(e) {
      throw new UnauthorizedException('token 失效，请重新登录');
    }
  }
}
```

取出 authorization header 中的 jwt token，这个就是 access_token，对它做校验。

jwt 有效就可以继续访问，否则返回 token 失效，请重新登录。

然后在 AppController 添加个接口加上登录鉴权：

```ts
@Get('aaa')
aaa() {
    return 'aaa';
}

@Get('bbb')
@UseGuards(LoginGuard)
bbb() {
    return 'bbb';
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

aaa 接口可以直接访问，bbb 接口需要登录后才能访问。

在 user 表添加条记录：

```sql
INSERT INTO `refresh_token_test`.`user` (`id`, `username`, `password`)
  VALUES ('1', 'guang', '123456');
```

这段示例配合前面的步骤使用，可以对照下文说明观察执行结果。

![图 21](../../assets/nest-ref/80acbd28d051.png)

*图 21：参考教程中与“在 user 表添加条记录：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/152d619a0f4a475299ab92b3a3af6184~tplv-k3u1fbpfcp-watermark.image?)。*

我们测试一下：

![图 22](../../assets/nest-ref/cfc31f052a5b.png)

*图 22：参考教程中与“我们测试一下：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/34d1f3b5594e42d28c4111553f2e79b6~tplv-k3u1fbpfcp-watermark.image?)。*

![图 23](../../assets/nest-ref/047e17527e00.png)

*图 23：参考教程中与“我们测试一下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4b121aa10e5e4ba882b8f0c7f6d90424~tplv-k3u1fbpfcp-watermark.image?)。*

鉴权逻辑生效了。

然后我们登录下：

![图 24](../../assets/nest-ref/8faf9ecd4d15.png)

*图 24：参考教程中与“然后我们登录下：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3770ea8e3e474424ac8c458b405d6a36~tplv-k3u1fbpfcp-watermark.image?)。*

把 access_token 复制下来，加到 header 里再访问：

![图 25](../../assets/nest-ref/7843371b1770.png)

*图 25：参考教程中与“把 access_token 复制下来，加到 header 里再访问：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3a5889d842654a5d811b4ce7054e76cc~tplv-k3u1fbpfcp-watermark.image?)。*

这样就能访问了。

现在的 access_token 是 30 分钟过期，30 分钟之后就需要重新登录了。

这样显然体验不好，接下来实现用 refresh_token 来刷新的逻辑：

```ts
  @Get('refresh')
  async refresh(@Query('refresh_token') refreshToken: string) {
    try {
      const data = this.jwtService.verify(refreshToken);

      const user = await this.userService.findUserById(data.userId);

      const access_token = this.jwtService.sign({
        userId: user.id,
        username: user.username,
      }, {
        expiresIn: '30m'
      });

      const refresh_token = this.jwtService.sign({
        userId: user.id
      }, {
        expiresIn: '7d'
      });

      return {
        access_token,
        refresh_token
      }
    } catch(e) {
      throw new UnauthorizedException('token 已失效，请重新登录');
    }
  }
```

取出 refresh_token 里的 userId，从数据库中把 user 信息查出来，然后生成新的 access_token 和 refresh_token 返回。

如果 jwt 校验失败，就返回 token 已失效，请重新登录。

在 UserService 实现下这个 findUserById 的方法：

```ts
async findUserById(userId: number) {
    return await this.entityManager.findOne(User, {
        where: {
            id: userId
        }
    });
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

测试下：

带上有效的 refresh_token，能够拿到新的 access_token 和 refresh_token：

![图 26](../../assets/nest-ref/f1bc4a4a4fdf.png)

*图 26：参考教程中与“带上有效的 refresh_token，能够拿到新的 access_toke…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7c724094705c4ed784e2e83271c70ef4~tplv-k3u1fbpfcp-watermark.image?)。*

refresh_token 失效或者错误时，会返回 401 的响应码，提示需要重新登录：

![图 27](../../assets/nest-ref/49df33573b6f.png)

*图 27：参考教程中与“refresh_token 失效或者错误时，会返回 401 的响应码，提示需…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/72bffc1901d649eeb94a85103504c4e3~tplv-k3u1fbpfcp-watermark.image?)。*

这样，我们就实现了双 token 的登录鉴权机制。

只要 7 天内带上 refresh_token 来拿到新的 token，就可以一直保持登录状态。

那前端代码里访问接口的时候怎么用这俩 token 呢？

我们新建个 react 项目试一下：

```bash
npx create-react-app --template=typescript refresh_token_test
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 28](../../assets/nest-ref/c26b2038a20b.png)

*图 28：参考教程中与“我们新建个 react 项目试一下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/02680261eced4af7bea581ead9d8a7c5~tplv-k3u1fbpfcp-watermark.image?)。*

安装 axios：

```bash
npm install --save axios
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

在 App.tsx 里访问下 /aaa、/bbb 接口：

```ts
import axios from 'axios';
import { useEffect, useState } from 'react';

function App() {
  const [aaa, setAaa] = useState();
  const [bbb, setBbb] = useState();

  async function query() {
    const { data: aaaData } = await axios.get('http://localhost:3000/aaa');
    const { data: bbbData } = await axios.get('http://localhost:3000/bbb');

    setAaa(aaaData);
    setBbb(bbbData);
  }
  useEffect(() => {
    query();
  }, [])


  return (
    <div>
      <p>{aaa}</p>
      <p>{bbb}</p>
    </div>
  );
}

export default App;
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

在服务端开启跨域支持：

![图 29](../../assets/nest-ref/2f47b51945f2.png)

*图 29：参考教程中与“在服务端开启跨域支持：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6bfe81dd830f42d4b8c81c8278e0212c~tplv-k3u1fbpfcp-watermark.image?)。*

把开发服务跑起来：

```bash
npm run start
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 30](../../assets/nest-ref/8d37cbb595a2.png)

*图 30：参考教程中与“把开发服务跑起来：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5e96bf4d718b49f5854522fd0d2f0294~tplv-k3u1fbpfcp-watermark.image?)。*

可以看到 /aaa 访问成功，返回了数据，/bbb 返回了 401

![图 31](../../assets/nest-ref/f5234e4b5456.png)

*图 31：参考教程中与“可以看到 /aaa 访问成功，返回了数据，/bbb 返回了 401”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2101b928c63e402ba50b7abfe105122f~tplv-k3u1fbpfcp-watermark.image?)。*

这里请求两次是因为 index.tsx 里面有个 React.StrictMode，把它去掉就好了：

![图 32](../../assets/nest-ref/56b29bfd4022.png)

*图 32：参考教程中与“这里请求两次是因为 index.tsx 里面有个 React.StrictM…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ea0cf38f69ed45ae93839d0854bfd73f~tplv-k3u1fbpfcp-watermark.image?)。*

![图 33](../../assets/nest-ref/5a4b2ab0af1a.png)

*图 33：参考教程中与“这里请求两次是因为 index.tsx 里面有个 React.StrictM…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9e7da697f3544200951a4ba83608027b~tplv-k3u1fbpfcp-watermark.image?)。*

我们先登录一下，拿到 access_token，然后在请求的时候带上：

![图 34](../../assets/nest-ref/9e1056f59dfb.png)

*图 34：参考教程中与“我们先登录一下，拿到 access_token，然后在请求的时候带上：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/71609c4adff2484081cfa301dbc952ba~tplv-k3u1fbpfcp-watermark.image?)。*

```ts
import axios from 'axios';
import { useEffect, useState } from 'react';

function App() {
  const [aaa, setAaa] = useState();
  const [bbb, setBbb] = useState();

  async function login() {
    const res = await axios.post('http://localhost:3000/user/login', {
        username: 'guang',
        password: '123456'
    });
    localStorage.setItem('access_token', res.data.access_token);
    localStorage.setItem('refresh_token', res.data.refresh_token);
  }

  async function query() {
    await login();

    const { data: aaaData } = await axios.get('http://localhost:3000/aaa');
    const { data: bbbData } = await axios.get('http://localhost:3000/bbb', {
      headers: {
        Authorization: 'Bearer ' + localStorage.getItem('access_token')
      }
    });

    setAaa(aaaData);
    setBbb(bbbData);
  }
  useEffect(() => {
    query();
  }, [])


  return (
    <div>
      <p>{aaa}</p>
      <p>{bbb}</p>
    </div>
  );
}

export default App;
```

刷新下，可以看到现在请求了 3 个接口，bbb 也正确拿到了数据：

![图 35](../../assets/nest-ref/96fba70491a2.png)

*图 35：参考教程中与“刷新下，可以看到现在请求了 3 个接口，bbb 也正确拿到了数据：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cdd8e596ac5e49a4a039f71b62553506~tplv-k3u1fbpfcp-watermark.image?)。*

![图 36](../../assets/nest-ref/90bb8527e660.png)

*图 36：参考教程中与“刷新下，可以看到现在请求了 3 个接口，bbb 也正确拿到了数据：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/311dd7a87c604aa48d4754cf6cad7853~tplv-k3u1fbpfcp-watermark.image?)。*

![图 37](../../assets/nest-ref/dfa1a3da4466.png)

*图 37：参考教程中与“刷新下，可以看到现在请求了 3 个接口，bbb 也正确拿到了数据：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a6d8c93ed61e420bafaeefda287d8f03~tplv-k3u1fbpfcp-watermark.image?)。*

如果很多接口都要添加这个 header，可以把它放在 interceptors 里做：

![图 38](../../assets/nest-ref/00b15619e44c.png)

*图 38：参考教程中与“如果很多接口都要添加这个 header，可以把它放在 interceptor…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/338068bb91c14b859f58a80394aac14a~tplv-k3u1fbpfcp-watermark.image?)。*

```js
axios.interceptors.request.use(function (config) {
  const accessToken = localStorage.getItem('access_token');

  if(accessToken) {
    config.headers.authorization = 'Bearer ' + accessToken;
  }
  return config;
})
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

测试下：

![图 39](../../assets/nest-ref/0f073653a0ea.png)

*图 39：参考教程中与“测试下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1cd270d2f6c74078a4cc9dddfa96dfed~tplv-k3u1fbpfcp-watermark.image?)。*

效果是一样的。

再就是当 token 失效的时候，要自动刷新，这个也可以在 interceptors 里做：

```ts

async function refreshToken() {
  const res = await axios.get('http://localhost:3000/user/refresh', {
      params: {
        refresh_token: localStorage.getItem('refresh_token')
      }
  });
  localStorage.setItem('access_token', res.data.access_token || '');
  localStorage.setItem('refresh_token', res.data.refresh_token || '');
  return res;
}

axios.interceptors.response.use(
  (response) => {
    return response;
  },
  async (error) => {
    let { data, config } = error.response;

    if (data.statusCode === 401 && !config.url.includes('/user/refresh')) {

      const res = await refreshToken();

      if(res.status === 200) {
        return axios(config);
      } else {
        alert('登录过期，请重新登录');
        return Promise.reject(res.data)
      }

    } else {
      return error.response;
    }
  }
)
```

如果返回的错误是 401 就刷新 token，这里要排除掉刷新的 url，刷新失败不继续刷新。

如果刷新接口返回的是 200，就用新 token 调用之前的接口

如果返回的是 401，那就返回这个错误。

判断下如果没有 access_token 才登录：

![图 40](../../assets/nest-ref/f514a1b0fb5d.png)

*图 40：参考教程中与“判断下如果没有 access_token 才登录：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a9641ed559ce47989158165b286f0af1~tplv-k3u1fbpfcp-watermark.image?)。*

```js
if(!localStorage.getItem('access_token')) {
  await login();
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

然后手动改下 access_token 的值，让它失效：

![图 41](../../assets/nest-ref/58bb953863ae.png)

*图 41：参考教程中与“然后手动改下 access_token 的值，让它失效：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/21d410307aa44e029a3d394ea2b3787b~tplv-k3u1fbpfcp-watermark.image?)。*

刷新下页面：

![图 42](../../assets/nest-ref/3355bb6ca5c6.png)

*图 42：参考教程中与“刷新下页面：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cc5526d926334de794c7582fa6943626~tplv-k3u1fbpfcp-watermark.image?)。*

访问了 aaa、bbb 接口，bbb 接口 401 了，于是 refresh token，之后再次访问 bbb。

这样，我们就实现了 access_token 的无感刷新。

但这样还不完美，比如当并发多个请求的时候，如果都失效了，是不是要刷新多次？

我们加个并发请求试一下：

![图 43](../../assets/nest-ref/0935bff14af3.png)

*图 43：参考教程中与“我们加个并发请求试一下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8b94dc9b07fb494eb82701e5d7b5876c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1110&h=512&e=png&b=1f1f1f)。*

```ts
await [
  axios.get('http://localhost:3000/bbb'),
  axios.get('http://localhost:3000/bbb'),
  axios.get('http://localhost:3000/bbb')
];
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

手动让 access_token 失效，然后刷新页面：

![图 44](../../assets/nest-ref/30cddf019189.png)

*图 44：参考教程中与“手动让 access_token 失效，然后刷新页面：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/24de1e46d7c3485f85182b2567c52827~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1526&h=508&e=png&b=fefefe)。*

确实刷新了多次，并发的 3 次，还有后面又访问了一次：

![图 45](../../assets/nest-ref/a5300033d975.png)

*图 45：参考教程中与“确实刷新了多次，并发的 3 次，还有后面又访问了一次：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d4c9027ab51541a4be0eaff34d7fd718~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=716&h=558&e=png&b=fafafa)。*

其实这样不处理也行，多刷几次也不影响功能。

但做的完美点还是要处理下：

![图 46](../../assets/nest-ref/ad4905b7a0e4.png)

*图 46：参考教程中与“但做的完美点还是要处理下：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d14993808b8847448745dcaf022c3eeb~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=862&h=834&e=png&b=1f1f1f)。*

![图 47](../../assets/nest-ref/afaccb3bb622.png)

*图 47：参考教程中与“但做的完美点还是要处理下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/45c681fff3ab42d8abac906e87272459~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1162&h=826&e=png&b=1f1f1f)。*

加一个 refreshing 的标记，如果在刷新，那就返回一个 promise，并且把它的 resolve 方法还有 config 加到队列里。

当 refresh 成功之后，修改 refreshing 的值，重新发送队列中的请求，并且把结果通过 resolve 返回。

```ts
interface PendingTask {
  config: AxiosRequestConfig
  resolve: Function
}
let refreshing = false;
const queue: PendingTask[] = [];

axios.interceptors.response.use(
  (response) => {
    return response;
  },
  async (error) => {
    let { data, config } = error.response;

    if(refreshing) {
      return new Promise((resolve) => {
          queue.push({
              config,
              resolve
          });
      });
    }

    if (data.statusCode === 401 && !config.url.includes('/user/refresh')) {
        refreshing = true;

        const res = await refreshToken();

        refreshing = false;

        if(res.status === 200) {

          queue.forEach(({config, resolve}) => {
              resolve(axios(config))
          })

          return axios(config);
        } else {
          alert('登录过期，请重新登录');
          return Promise.reject(res.data);
        }

    } else {
      return error.response;
    }
  }
)
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

测试下：

手动让 access_token 失效然后刷新：

![图 48](../../assets/nest-ref/917a44eede6c.png)

*图 48：参考教程中与“手动让 access_token 失效然后刷新：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/454182ffa7324b21aba649cf5677065b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1376&h=424&e=png&b=fefefe)。*

现在就只刷新一次 token 了：

![图 49](../../assets/nest-ref/81119a6fe566.png)

*图 49：参考教程中与“现在就只刷新一次 token 了：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/27ee2f8d316f46d9994e0cfd0d687233~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=788&h=422&e=png&b=fafafa)。*

最后，为什么说双 token 会更安全呢？

![图 50](../../assets/nest-ref/e4d09b8a6991.png)

*图 50：参考教程中与“最后，为什么说双 token 会更安全呢？”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f4ca1505657c4907aca4d75751d57388~tplv-k3u1fbpfcp-watermark.image?)。*

案例代码在小册仓库：

[后端代码](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/access_token_and_refresh_token)

[前端代码](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/refresh_token_test)

## 本章小结

Bearer Token 通过 `Authorization` 请求头证明调用方身份。

JWT 把声明写在可读载荷里，通过签名防止篡改，验证时还要检查签发者、受众、过期时间和用户状态。

访问令牌短时有效，刷新令牌一次性轮换并保存哈希，重复使用会撤销整个令牌族。

Session 便于即时撤销，JWT 便于无状态验证，选择取决于撤销、扩展和性能要求。

下一篇处理账号建立和恢复流程，讲清邮箱验证、重置密码后怎样让旧会话一起失效。

## 参考链接

- [RFC 7519: JSON Web Token](https://www.rfc-editor.org/rfc/rfc7519)
- [OWASP: JSON Web Token Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_for_Java_Cheat_Sheet.html)
- [NestJS：Authentication](https://docs.nestjs.com/security/authentication)
