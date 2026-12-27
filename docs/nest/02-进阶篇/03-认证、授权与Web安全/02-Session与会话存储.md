# Session 与会话存储

登录成功后，浏览器只带回一个 Cookie，服务器怎样知道它属于哪个用户。

常见做法是让浏览器保存随机会话 ID，把真正的用户和过期时间保存在服务端。

这种服务端保存的登录状态就是 Session，浏览器携带的随机会话 ID 常叫 `sid`。

![浏览器只保存 sid，服务端会话存储保存用户、过期时间和撤销状态](../../assets/0322-1-session-store.svg)

*图 1：Session 把用户状态留在服务端，Cookie 中只放无法猜测的会话 ID。*

## 把登录状态保存在服务端

先用内存 `Map` 写一个教学版 `SessionStore`。

真实项目会把同一份结构放进 Redis 或数据库，方法职责保持不变。

```ts
import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';

interface SessionRecord {
  userId: string;
  expiresAt: number;
}

@Injectable()
export class SessionStore {
  private readonly sessions = new Map<string, SessionRecord>();

  create(userId: string, ttlMs = 7 * 24 * 60 * 60 * 1000): string {
    const sessionId = randomBytes(32).toString('base64url');
    this.sessions.set(sessionId, {
      userId,
      expiresAt: Date.now() + ttlMs,
    });
    return sessionId;
  }

  read(sessionId: string): SessionRecord | undefined {
    const record = this.sessions.get(sessionId);
    if (!record) return undefined;

    if (record.expiresAt <= Date.now()) {
      this.sessions.delete(sessionId);
      return undefined;
    }
    return record;
  }

  destroy(sessionId: string): void {
    this.sessions.delete(sessionId);
  }
}
```

`create()` 生成 32 字节随机值，并用独立过期时间记录这次登录，攻击者无法通过递增数字猜到其他会话。

`read()` 在每次读取时检查过期时间，过期记录会从存储中删除。

`destroy()` 删除服务端记录，注销是否生效由这里决定。

登录接口创建会话后，把 `sid` 写入 `HttpOnly` Cookie。

```ts
@Post('login')
async login(
  @Body({ schema: loginSchema }) input: LoginInput,
  @Res({ passthrough: true }) response: NodeResponse,
) {
  const user = await this.authService.verifyCredentials(input);
  const sessionId = this.sessions.create(user.id);

  response.setHeader(
    'Set-Cookie',
    `sid=${sessionId}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800`,
  );
  return { user };
}
```

上面的登录接口把用户 ID 交给 `SessionStore`，响应只把随机会话 ID 交给浏览器。

密码验证成功后不保留旧会话 ID，可以降低会话固定攻击的机会。

用户本来已经有匿名 Cookie 时，登录成功也应生成新的 `sid` 并让旧值失效。

保护接口的 Guard 读取 Cookie，再用会话 ID 查询服务端记录。

```ts
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly sessions: SessionStore) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<NodeRequest>();
    const sid = readCookie(request.headers.cookie, 'sid');
    const session = sid ? this.sessions.read(sid) : undefined;

    if (!session) {
      throw new UnauthorizedException('请先登录');
    }

    Object.assign(request, { userId: session.userId });
    return true;
  }
}
```

这段 `SessionGuard` 不信任 Cookie 里的用户编号，只把随机会话 ID 当成服务端查询键。

会话 ID 不存在、已经过期或已经注销时，接口统一返回 401。

控制器可以从 `request.userId` 读取用户 ID，不需要客户端再提交一次。

## 注销、过期与共享存储

注销接口先从服务端删除会话，再返回过期 Cookie。

```ts
@Post('logout')
@HttpCode(204)
logout(
  @Req() request: NodeRequest,
  @Res({ passthrough: true }) response: NodeResponse,
) {
  const sid = readCookie(request.headers.cookie, 'sid');
  if (sid) this.sessions.destroy(sid);

  response.setHeader(
    'Set-Cookie',
    'sid=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
  );
}
```

这段代码先删除服务端记录，再让浏览器删除 `sid`。

即使有人保留了旧 Cookie，再次请求也查不到会话。

修改密码、禁用账号和发现异常登录时，应删除该用户的全部会话。

`SessionStore` 还需要按 `userId` 保存索引，才能一次撤销该用户的所有登录设备。

![多个 API 实例共享同一个会话存储，注销或过期状态对所有实例生效](../../assets/0322-2-shared-session-store.svg)

*图 2：单机内存会话在重启或多实例后互相不可见，共享存储让所有实例读取同一份登录状态。*

内存 `Map` 只在当前进程有效。

应用重启后所有会话消失，用户会被要求重新登录。

部署两个 API 实例时，请求落到不同实例会看到不同的 `Map`，表现为“偶尔自动退出”。

这类问题需要把会话记录移到 Redis 或数据库，并给过期时间设置存储层 TTL。

共享存储只保存随机会话 ID 和用户关系，不保存密码。

把会话 ID 放进日志、错误上报或前端可读 Cookie 都会扩大泄露面。

## 常见失败与恢复

所有受保护请求都返回 401 时，先检查浏览器是否发送了 `sid`。

再检查 `Secure` 是否让本地 HTTP 调试无法带回 Cookie。

本地开发可以只在 `NODE_ENV=development` 时关闭 `Secure`，生产环境保持开启。

登录后偶发 401 时，检查是否配置了多个实例却仍使用进程内存。

注销后旧请求仍然成功时，检查 Guard 是否只验证 Cookie 签名而没有查询服务端会话。

会话记录泄露时，删除受影响用户的全部会话并要求重新登录。

服务端还需要限制登录尝试次数，避免攻击者通过大量密码猜测建立会话。

Session 解决了服务端撤销问题，但跨域 API 和移动端更习惯在请求头中携带 Bearer Token。

下一篇比较会话 ID、JWT、访问令牌和刷新令牌各自保存了什么。

## 本章小结

Session 把用户状态保存在服务端，浏览器只保存随机 `sid`。

注销和强制下线依赖服务端删除会话，不能只删除浏览器 Cookie。

内存会话适合单进程练习，多实例部署需要共享存储和统一过期策略。

下一篇会解释 Bearer Token 的请求格式、JWT 的签名与声明，以及刷新令牌为什么通常单独保存。

## 参考链接

- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [MDN: HTTP Cookies](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Cookies)
- [NestJS：Authentication](https://docs.nestjs.com/security/authentication)
