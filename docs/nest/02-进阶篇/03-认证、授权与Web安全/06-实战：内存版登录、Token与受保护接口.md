# 实战：内存版登录、Token 与受保护接口

前面几篇解释了 Cookie、Session、JWT 和刷新令牌的区别。

现在继续使用 `meeting-api`，让读者能够注册、登录、刷新令牌，并访问受保护的会议室接口。

这一章把用户和刷新令牌先放在内存里，目的是观察认证流程。

重启进程后数据会消失，持久化版本留到实战篇。

![注册、登录、刷新令牌和访问受保护接口的完整顺序](../../assets/20-auth-flow.png)

*图 1：用户和令牌先由认证模块管理，Controller 只在登录成功后接收当前用户。*

## 准备内存用户与认证模块

会议室项目先有一个 `UsersService`，内部用 `Map` 保存用户。

```ts
import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Role } from '../../common/enums.js';

export interface UserRow {
  id: string;
  email: string;
  name: string;
  role: Role;
  avatarUrl: string | null;
  passwordHash: string;
}

@Injectable()
export class UsersService {
  private readonly users = new Map<string, UserRow>();

  findById(id: string): UserRow | undefined {
    return this.users.get(id);
  }

  findByEmail(email: string): UserRow | undefined {
    return [...this.users.values()].find((user) => user.email === email);
  }

  create(input: Omit<UserRow, 'id' | 'role' | 'avatarUrl'>): UserRow {
    const user: UserRow = {
      id: randomUUID(),
      role: Role.USER,
      avatarUrl: null,
      ...input,
    };
    this.users.set(user.id, user);
    return user;
  }

  updatePasswordHash(id: string, passwordHash: string): void {
    const user = this.users.get(id);
    if (user) user.passwordHash = passwordHash;
  }
}
```

`UsersService` 保存了 `passwordHash`，所以控制器不能直接返回整个 `UserRow`。

登录成功后只返回 `id`、`name`、`email`、`role` 和 `avatarUrl`。

安装官方认证包，并让认证模块读取配置。

```bash
pnpm add @nestjs/authentication@1.1.0
```

安装完成后，把认证模块加入根模块并读取令牌配置。

```ts
import { AuthenticationModule, type Duration } from '@nestjs/authentication';

AuthenticationModule.forRootAsync({
  inject: [ConfigService],
  useFactory: (config: ConfigService) => ({
    accessToken: {
      key: config.getOrThrow<string>('jwt.secret'),
      issuer: config.getOrThrow<string>('jwt.issuer'),
      audience: config.getOrThrow<string>('jwt.audience'),
      ttl: config.getOrThrow<string>('jwt.accessTtl') as Duration,
    },
    refreshToken: {
      ttl: config.getOrThrow<string>('jwt.refreshTtl') as Duration,
      absoluteTtl: config.getOrThrow<string>('jwt.refreshAbsoluteTtl') as Duration,
    },
    allowInMemoryStorage: true,
  }),
})
```

上面的 `accessToken.ttl` 控制访问令牌多久过期，例如 `15m`。

`refreshToken.ttl` 控制单次刷新令牌寿命，`absoluteTtl` 控制整个登录会话最长能持续多久。

`allowInMemoryStorage` 只用于这一章的教学演示。

生产环境要换成数据库或 Redis 中的刷新令牌存储，否则重启和多实例会导致登录状态丢失。

## 注册、登录与令牌刷新

`AuthService` 负责密码哈希和令牌签发，控制器只接收请求体。

```ts
@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokenService: TokenService,
  ) {}

  async register(input: RegisterInput) {
    if (this.users.findByEmail(input.email)) {
      throw new ConflictException('该邮箱已注册');
    }

    const user = this.users.create({
      name: input.name,
      email: input.email,
      passwordHash: await this.passwordHasher.hash(input.password),
    });
    return this.issueResponse(user);
  }

  async login(input: LoginInput) {
    const user = this.users.findByEmail(input.email);
    const passwordOk = await this.passwordHasher.verify(
      input.password,
      user?.passwordHash,
    );

    if (!user || !passwordOk) {
      throw new UnauthorizedException('邮箱或密码错误');
    }

    if (this.passwordHasher.needsRehash(user.passwordHash)) {
      const passwordHash = await this.passwordHasher.hash(input.password);
      this.users.updatePasswordHash(user.id, passwordHash);
    }
    return this.issueResponse(user);
  }

  async refresh(refreshToken: string) {
    const tokens = await this.tokenService.refresh(refreshToken);
    return { ...tokens, tokenType: 'Bearer' };
  }

  private async issueResponse(user: UserRow) {
    const tokens = await this.tokenService.issue(user.id, {
      method: 'password',
    });
    return {
      ...tokens,
      tokenType: 'Bearer',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatarUrl: user.avatarUrl,
      },
    };
  }
}
```

上面的 `register()` 先检查邮箱冲突，再用 `PasswordHasher` 保存哈希密码。

`login()` 在用户不存在和密码错误时返回同一个 401，避免泄露邮箱是否已注册。

`needsRehash()` 用来在登录成功后升级旧的哈希参数。

`issue()` 返回短时访问令牌和一次性刷新令牌，响应体里的 `tokenType` 告诉客户端使用 Bearer 方式。

控制器用 `@Public()` 开放注册、登录和刷新，受保护接口不加这个装饰器。

```ts
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  register(@Body({ schema: registerSchema }) input: RegisterInput) {
    return this.authService.register(input);
  }

  @Public()
  @HttpCode(200)
  @Post('login')
  login(@Body({ schema: loginSchema }) input: LoginInput) {
    return this.authService.login(input);
  }

  @Public()
  @HttpCode(200)
  @Post('refresh')
  refresh(@Body({ schema: refreshSchema }) input: RefreshInput) {
    return this.authService.refresh(input.refreshToken);
  }

  @HttpCode(200)
  @Post('logout')
  logout(@Body({ schema: logoutSchema }) input: LogoutInput) {
    return this.authService.logout(input.refreshToken);
  }
}
```

`@Public()` 只跳过身份验证，这段控制器仍会执行请求体校验并返回统一响应格式。

`refresh` 接口接收刷新令牌并返回新的令牌对，旧的刷新令牌在这一步被标记为已使用。

`logout` 不需要公开，因为服务端要先确认当前用户已经通过认证，再撤销其刷新令牌。

实现 `logout()` 时调用 `tokenService.revoke(input.refreshToken)`，不要只让客户端删除本地令牌。

## 把当前用户送进受保护接口

认证模块默认注册全局守卫，没有 `@Public()` 的路由都要携带有效访问令牌。

`JwtBearerProvider` 验证令牌后调用 `validate(claims)`。

下面的实现把 `claims.sub` 换成当前用户，而不是把令牌里的所有字段直接当成可信用户。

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
    const user = this.users.findById(claims.sub);
    if (!user) return null;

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

上面的 `validate()` 会在每次受保护请求中查询当前用户，而不是直接相信令牌载荷。

用户被删除或禁用时，即使旧访问令牌还没有过期，也会被拒绝。

控制器用 `@CurrentUser()` 拿到已经验证的用户对象。

```ts
@Controller('rooms')
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

  @Public()
  @Get()
  findAll() {
    return this.rooms.findAll();
  }

  @Post()
  create(
    @Body({ schema: createRoomSchema }) input: CreateRoomInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.rooms.create(input, user.id);
  }
}
```

这段控制器中 `findAll()` 公开，只返回会议室列表。

`create()` 没有 `@Public()`，认证守卫会拒绝缺少令牌的请求。

创建者 ID 从 `@CurrentUser()` 来，不能相信请求体里传来的 `ownerId`。

![内存版认证的对象关系：用户服务、认证模块和全局守卫共用同一份当前用户](../../assets/0326-1-memory-auth-wiring.svg)

*图 2：认证模块在启动时注册 Provider，请求进来后先验证令牌，再把 `AuthUser` 交给控制器。*

## 请求失败与恢复

注册时返回 409，说明邮箱已经存在，客户端应引导登录或重置密码。

登录返回 401，说明邮箱、密码或请求体形状不符合要求。

访问受保护接口返回 401 时，先确认是否发送了 `Authorization: Bearer <token>`。

访问令牌过期后，用刷新令牌调用 `/auth/refresh`，只重试原请求一次。

刷新返回 401 时清理本地登录态，再让用户重新登录。

应用重启后所有内存用户和刷新令牌消失，之前的登录态全部失效。

这是教学实现的范围，不是可以部署到生产的方案。

`jwt.secret` 变化也会让旧访问令牌验签失败。

生产部署要让所有实例读取同一个密钥，并为轮换保留可验证的过渡期。

## 本章小结

内存版认证已经把注册、登录、访问令牌、刷新令牌和受保护路由连成一条路径。

全局认证守卫负责确认身份，`@CurrentUser()` 把可信用户交给业务代码。

刷新令牌和用户数据仍在进程内存中，重启和多实例都会丢失。

下一步还要回答另一个问题：用户已经登录后，能不能查看或取消不属于自己的预订。

## 参考链接

- [@nestjs/authentication](https://github.com/nestjs/authentication)
- [NestJS：Authentication](https://docs.nestjs.com/security/authentication)
- [OWASP: Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
