# Session 与会话存储

会议室页面登录以后，浏览器每次请求只带回一个 Cookie。
服务器需要凭这个 Cookie 找到用户、判断登录有没有过期，还能在用户点击“退出所有设备”时立刻让旧会话失效。

这种把登录状态保存在服务端、浏览器只保存随机会话 ID 的方式叫 Session。
会话 ID 本身没有用户信息，猜不到也不代表能冒充，真正的身份记录保存在服务端。

![浏览器只保存 sid，服务端会话存储保存用户、过期时间和撤销状态](../../assets/0322-1-session-store.svg)

*图 1：Session 把用户状态留在服务端，Cookie 只放随机会话 ID；注销和过期都由服务端判定。*

## 登录后浏览器拿到什么

用户提交邮箱和密码，服务端验证成功后创建一条会话记录，再把随机会话 ID 写进 `HttpOnly` Cookie。

会话记录通常包含这些字段：

```ts
interface SessionRecord {
  id: string;
  userId: string;
  createdAt: Date;
  expiresAt: Date;
  lastActiveAt: Date;
  metadata?: Record<string, unknown>;
}
```

`id` 保存的是会话令牌的 SHA-256 哈希，原始 Cookie 值不会写进会话记录。
数据库泄露时，攻击者拿到的哈希不能直接当 Cookie 使用，这一点和密码只保存哈希是同一个思路。
`expiresAt` 是绝对过期时间，到了这个时间，无论用户多活跃都必须重新登录。
`lastActiveAt` 用来计算空闲过期时间，长时间没有操作的会话会被清理。
`metadata` 可以保存设备名、浏览器、IP 等供“登录设备”页面展示，但不要在这里存密码或完整令牌。

浏览器看到的 Cookie 可能长这样：

```http
Set-Cookie: __Host-sid=<random-token>; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800
```

Cookie 里没有 `userId`，也没有角色。
服务端拿到 `<random-token>` 后计算哈希，再用哈希查询会话记录，最后根据 `userId` 读取当前用户。
这样用户修改昵称、角色或状态时，不需要改动 Cookie，下一次请求就能读到新数据。

## 官方 SessionService 负责什么

`@nestjs/authentication` 已经把会话创建、校验、轮换和撤销封装成 `SessionService`。
在 `meeting-api` 开启浏览器会话时，可以在 `AuthenticationModule.forRootAsync()` 里增加 `session` 配置。

```ts
AuthenticationModule.forRootAsync({
  inject: [ConfigService],
  useFactory: (config: ConfigService) => ({
    session: {
      absoluteTtl: '7d',
      idleTtl: '1d',
      touchInterval: '1m',
      cookie: {
        secure: true,
        sameSite: 'lax',
      },
      trustedOrigins: config.get<string[]>('corsOrigins') ?? [],
      metadata: (request) => ({
        userAgent: request.headers['user-agent'] ?? 'unknown',
        ip: request.ip ?? 'unknown',
      }),
    },
  }),
})
```

`absoluteTtl` 限制会话最长寿命，`idleTtl` 限制连续不活动时间。
`touchInterval` 控制多久更新一次活跃时间，默认一分钟，避免每个请求都写一次存储。
浏览器每次请求仍会读取会话验证身份，活跃时间则按这个间隔合并写入。
`trustedOrigins` 要和 CORS 允许的前端来源保持一致，否则跨源登录或写请求可能被拒绝。

认证模块只在会话里保存 `userId`，应用还要提供从 `userId` 读出用户的路径。
继承 `SessionCookieProvider`，在 `validate()` 中读取用户，并在构造函数里注册到 `AuthenticationRegistry`。

```ts
import {
  AuthenticationRegistry,
  SessionCookieProvider,
  type SessionRecord,
} from '@nestjs/authentication';
import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../../common/types/auth-user.js';
import { UsersService } from '../users/users.service.js';

@Injectable()
export class SessionAuth extends SessionCookieProvider<AuthUser> {
  constructor(
    private readonly users: UsersService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this, { order: 1 });
  }

  protected async validate(session: SessionRecord): Promise<AuthUser | null> {
    const user = await this.users.findById(session.userId);
    if (!user) {
      return null;
    }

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

`SessionCookieProvider` 自己负责读取 Cookie、校验哈希、检查过期时间和调用 `validate()`，不需要在控制器里再手动解析 COOKIE 请求头。
返回 `null` 表示这个用户已经不存在或被禁用，认证包会同时销毁这条会话，避免一个无效 `userId` 反复通过存储查询。
`order` 决定多个认证提供者的尝试顺序；接入 Session 和 Bearer 后，两个都返回用户时以先注册的为准。

登录接口改用 `SignInService.signIn()`，它会在当前 HTTP 响应上写入会话 Cookie。

```ts
@Public()
@HttpCode(200)
@Post('login')
async login(@Body({ schema: loginSchema }) input: LoginInput) {
  const user = await this.authService.verifyCredentials(input);
  await this.signIn.signIn(user.id, {
    method: 'password',
    metadata: { device: 'web' },
  });
  return { user };
}
```

`signIn()` 会自动删除浏览器原来带的那条会话，再创建新会话，避免会话固定攻击。
返回体里不要再把原始会话 Cookie 或 `token` 发给前端。
Cookie 已经通过响应头设置，前端不需要、也不应该用 JavaScript 读取它。

## 会话过期、注销与多设备

会话有两种过期时间。
绝对过期从创建时开始计算，永远不因用户操作延长；空闲过期从最后一次有意义的操作开始计算，`touchInterval` 到了才更新存储。
只设置空闲过期会让一个长期开着的页面永远保持登录，只设置绝对过期又会让活跃用户突然被踢下线，两者一起用更符合真实产品。

用户退出当前设备时调用 `SignInService.signOut()`。
它删除服务端会话并给浏览器发清除 Cookie 的响应头，旧 Cookie 再从其他设备发回来也会查不到记录。
只清 Cookie、不删服务端会话，会留下一个可用的已泄露凭证。

用户点击“退出所有设备”时调用 `SignInService.signOutEverywhere(userId)`。
它撤销该用户的所有会话和刷新令牌族；如果你同时管理 API Key，API Key 存在自己的表里，需要在该用户的撤销流程中另外处理。
“查看登录设备”页面用 `SessionService.list(userId)` 读取会话列表，逐个注销时调用 `SessionService.revoke(sessionId, { userId })`，不要相信前端传来的 `userId`。

修改密码或提升角色后，当前浏览器可以调用 `SignInService.rotateSession()` 换一个新的会话 ID。
轮换保留原用户和过期时间，但让已经泄露的旧会话 ID 不再代表当前会话，适合权限发生变化时使用。
修改密码后则更应该撤销其他设备的全部会话，再让当前设备重新登录或仅保留当前会话。

会话记录可以作为审计和排错材料，但要限制内容。
`metadata` 里只记录排查需要的最小信息，不要写入完整令牌、密码或请求体中的敏感字段。
给用户展示设备列表时，IP 和 User-Agent 只作为辅助信息，不要把它们当作身份验证依据。

## 多实例为什么必须共享会话

![多个 API 实例共享同一个会话存储，注销或过期状态对所有实例生效](../../assets/0322-2-shared-session-store.svg)

*图 2：单机内存会话只在当前进程有效；共享存储让多个实例读取同一份登录状态。*

`InMemorySessionStore` 适合本地演示和单进程运行。
应用重启后内存清空，用户会全部掉线；启动两个实例时，第一个实例创建的会话第二个实例看不到，用户会看到“刷新后偶尔自动退出”。
`@nestjs/authentication` 在配置了需要会话的功能时，生产环境默认拒绝无存储启动，除非显式允许 `allowInMemoryStorage`。
这项检查能让配置遗漏在启动阶段暴露，而不是等到流量上来后才发现。

生产环境要实现 `SessionStore`，把记录放进 Redis 或数据库，再在 Provider 构造函数中注册：

```ts
@Injectable()
export class RedisSessionStore implements SessionStore {
  constructor(
    private readonly redis: RedisService,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ sessions: this });
  }

  // 实现 getSession、createSession、touchSession、deleteSession、
  // listUserSessions、deleteUserSessions。
}
```

接口方法看似简单，真正容易出错的是并发写入。
`touchSession()` 必须只更新仍然存在且活跃时间更早的会话，不能先读再写，否则一个已经被注销的会话会被并发请求写回来。
`deleteSession()` 要返回是否真的删除成功，服务端才能知道轮换和注销谁先完成。
`deleteUserSessions()` 删除后再用 `listUserSessions()` 核对一遍，防止删除过程中另一个请求刚创建了新会话。
`listUserSessions()` 要读主库或主节点，不能读延迟复制的从库，否则“退出所有设备”可能在复制完成前被绕过。

共享存储不需要保存密码，也不应该缓存用户的最新角色。
会话只保存 `userId` 和会话自身状态，角色在每次认证校验时从用户表读取。
这样管理员降级一个用户后，下一次请求就能立即失效，不必等会话过期。
代价是每个已登录请求都要查一次用户，如果用户量很大，可以加短 TTL 缓存，但要接受角色变更的延迟。

## 会话常见故障与恢复

用户登录后马上又收到 401，先看响应的 `Set-Cookie` 有没有发出去。
检查 `secure: true` 是否被用于普通 HTTP 地址，检查前端请求有没有带 `credentials: 'include'`，也检查反向代理有没有把 `Set-Cookie` 头过滤掉。
本地开发如果确实需要非 `localhost` 的 HTTP 地址，可以只为开发环境关闭 `secure`，生产环境保持开启。

同一个浏览器在两个标签页里频繁刷新，偶尔提示会话失效，检查会话存储的轮换逻辑。
并发请求同时读到同一个会话时，只有一个请求应该完成轮换，其余请求重新读取或接受旧会话，不要把每一次读取都当成轮换。
如果会话 ID 只在登录时生成，普通页面刷新不应改变 Cookie。

用户注销后仍然能访问，优先检查接口是否真的查询了服务端会话。
只验证 Cookie 签名、把 `userId` 直接放进请求上下文，属于签名 Cookie 方案，不是 Session。
另外检查多实例是否共用了同一个存储和同一套过期时间，实例时钟偏差过大也会让会话提前或延后过期。

存储服务暂时不可用时，不要把“查不到会话”当成“未登录”并允许继续请求。
认证失败应当返回 401，存储不可用属于基础设施错误，应该交给异常过滤器返回 5xx 并记录告警。
如果系统允许降级放行，要明确它只适用于只读、低风险接口，不能把管理员接口一起放开。
