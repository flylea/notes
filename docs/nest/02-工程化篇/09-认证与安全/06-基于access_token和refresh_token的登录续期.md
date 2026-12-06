# 09.06 基于 access token 与 refresh token 的登录续期

access token 只有 15 分钟，用户不可能每 15 分钟手动登录一次。补上这个缺口的是 refresh token。

最省事的 refresh 是签一个 7 天有效、内容固定的令牌，过期前一直用它换 access。问题是 refresh 一旦泄漏，攻击者可以安静地续命 7 天。服务端只有一条 refresh，不记录它有没有被用过，每次使用都“看起来正常”。

轮换（rotation）解决这个问题：refresh 一次性使用，每次刷新都作废旧令牌、签发新令牌。服务端记录每条 refresh 属于哪个家族，旧令牌再次出现时，就能判断是并发重试还是被盗重放。

这一节把轮换、重放检测和并发控制写完整。它是 09.01 那张对比表里“撤销”一行的落地。

## 一条 refresh 被偷之后

一次登录产生一个 `familyId`。登录后的每一次刷新都继承同一个 family，直到用户重新登录才换新家族。

设备 A 和设备 B 各自有 family。设备 A 的 refresh 泄漏，只作废 A 的家族，不影响 B。

![refresh token 重放检测](../../assets/0906-1-refresh-reuse-detection.png)

> **图 09.06-1** 旧 refresh 第二次出现时，服务端判定泄漏，连同刚签发的新 refresh 一起作废。这张图是严格检测的流程；本节额外加了 10 秒墓碑宽限，只用来兜住并发重试，窗口一过就按图里的方式处理。来源：[Auth0](https://auth0.com/docs/secure/tokens/refresh-tokens/refresh-token-rotation)

```mermaid
sequenceDiagram
  participant C as 客户端
  participant A as AuthService
  participant R as Redis

  C->>A: POST /auth/refresh
  A->>A: 验签，检查 type=refresh
  A->>R: GETDEL rt:{jti}
  alt 记录存在
    R-->>A: { familyId, userId, createdAt }
    A->>A: 检查用户和家族绝对寿命
    A->>R: 写新 rt:{newJti}
    A->>R: 写 rt:used:{oldJti}，TTL 10 秒
    A-->>C: 新 access + 新 refresh
  else 记录不存在
    A->>R: GET rt:used:{jti}
    alt 10 秒内重放
      A-->>C: 宽限重签一次
    else 超过 10 秒
      A->>R: 删除整个 family
      A-->>C: 401 重新登录
    end
  end
```

上面这张图里，`GETDEL` 把“读取并删除”合成一次原子操作。两个并发请求只有一个能拿到记录，另一个会落到 `rt:used` 分支。

真正的重放检测看宽限窗口：旧 token 在窗口外再次出现，就作废整个家族；只看到旧 token 就拒绝会误伤正常重试。宽限窗口是为了网络重试和多标签页并发，窗口一过，旧票再次出现就按泄漏处理。

## Redis 里存两张表

refresh 的生命周期是“7 天内、随时可撤销”，适合放 Redis。这里需要两类数据：

- `rt:{jti}`：这条 refresh 的 `familyId`、`userId`、`createdAt`，TTL 与 refresh 一致。
- `rtfamily:{familyId}`：这个家族签发过的所有 jti 集合，用于整族撤销。

refresh 是安全状态，不能走“Redis 挂了就静默降级”的缓存封装。示例工程的 `RedisService` 面向缓存，失败时返回 `null` 或直接返回。这里直接注入 `REDIS_CLIENT`，Redis 不可用就返回 503，不能当成“没有记录”。

先把 token 从 `RedisModule` 导出：

```ts
// src/redis/redis.module.ts
@Module({
  providers: [redisClientProvider, RedisService],
  exports: [RedisService, REDIS_CLIENT],
})
export class RedisModule {}
```

上面这段让 `RefreshStoreService` 能注入原始客户端。`REDIS_CLIENT` 在没配 `REDIS_URL` 时是 `null`，下面的 `client` getter 会把它转成 503。

存储服务负责登记新 refresh、原子消费旧 refresh、记录宽限墓碑、发放一次宽限、撤销整个家族。

```ts
// src/modules/auth/refresh-store.service.ts
import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS_CLIENT } from '../../redis/redis.constants.js';

export interface RefreshRecord {
  familyId: string;
  userId: string;
  createdAt: number;
}

export interface UsedRecord {
  familyId: string;
  familyCreatedAt: number;
}

@Injectable()
export class RefreshStoreService {
  private static readonly RT = 'rt:';
  private static readonly FAMILY = 'rtfamily:';
  private static readonly USED = 'rt:used:';
  private static readonly GRACE = 'rt:grace:';
  private static readonly REUSE = 'auth:reused:';
  private static readonly REUSE_TTL = 24 * 60 * 60;
  private static readonly USED_TTL = 10;

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis | null) {}

  private get client(): Redis {
    if (!this.redis || this.redis.status !== 'ready') {
      throw new ServiceUnavailableException('会话服务暂不可用');
    }
    return this.redis;
  }

  async register(
    jti: string,
    record: RefreshRecord,
    ttlSeconds: number,
  ): Promise<void> {
    const rtKey = `${RefreshStoreService.RT}${jti}`;
    const familyKey = `${RefreshStoreService.FAMILY}${record.familyId}`;

    await this.client.set(rtKey, JSON.stringify(record), 'EX', ttlSeconds);
    await this.client.sadd(familyKey, jti);
    await this.client.expire(familyKey, ttlSeconds);
  }

  async consume(jti: string): Promise<RefreshRecord | null> {
    const raw = await this.client.getdel(`${RefreshStoreService.RT}${jti}`);
    return raw ? (JSON.parse(raw) as RefreshRecord) : null;
  }

  async markUsed(jti: string, record: RefreshRecord): Promise<void> {
    await this.client.set(
      `${RefreshStoreService.USED}${jti}`,
      JSON.stringify({
        familyId: record.familyId,
        familyCreatedAt: record.createdAt,
      }),
      'EX',
      RefreshStoreService.USED_TTL,
    );
  }

  async used(jti: string): Promise<UsedRecord | null> {
    const raw = await this.client.get(`${RefreshStoreService.USED}${jti}`);
    return raw ? (JSON.parse(raw) as UsedRecord) : null;
  }

  async claimGrace(jti: string): Promise<boolean> {
    const result = await this.client.set(
      `${RefreshStoreService.GRACE}${jti}`,
      '1',
      'EX',
      RefreshStoreService.USED_TTL,
      'NX',
    );
    return result === 'OK';
  }

  async markReuse(jti: string): Promise<void> {
    await this.client.set(
      `${RefreshStoreService.REUSE}${jti}`,
      Date.now().toString(),
      'EX',
      RefreshStoreService.REUSE_TTL,
    );
  }

  async revokeFamily(familyId: string): Promise<void> {
    const familyKey = `${RefreshStoreService.FAMILY}${familyId}`;
    const members = await this.client.smembers(familyKey);

    const keys = members.flatMap((jti) => [
      `${RefreshStoreService.RT}${jti}`,
      `${RefreshStoreService.USED}${jti}`,
      `${RefreshStoreService.GRACE}${jti}`,
    ]);

    if (keys.length > 0) {
      await this.client.del(...keys);
    }
    await this.client.del(familyKey);
  }
}
```

上面这段里，`register` 依次写三类 key。如果 `sadd` 或 `expire` 失败，方法会抛错，登录或刷新请求返回 503，不会返回一个“看似成功、实际无法撤销”的 refresh。

`consume` 用 Redis 6.2 及以上提供的 `GETDEL`。它把读取和删除合成一次操作，避免两个并发请求同时读到同一条 refresh。

`markUsed` 写入 10 秒墓碑。墓碑只存家族和时间，不存新 token，避免 Redis 里多一份可直接使用的长期凭证。

`claimGrace` 用 `SET NX` 抢一次宽限资格。同一个旧 jti 在 10 秒内只能有一个请求拿到 `OK`，其余请求按重放处理。

`revokeFamily` 同时删 `rt:`、`rt:used:`、`rt:grace:` 和家族集合。旧 jti 的墓碑和宽限标记也要删掉，否则刚撤销的家族还能靠宽限窗口再换一次。

## 刷新、重放和家族作废

刷新接口先验签，再检查类型和字段，最后消费旧 refresh。

09.02 的 `JwtPayload` 已经预留了 `jti` 和 `familyId`，这里直接按 refresh 的语义使用：

```ts
// src/common/types/auth-user.ts（refresh 相关字段）
export interface JwtPayload {
  sub: string;
  email: string;
  type: 'access' | 'refresh';
  jti?: string;
  familyId?: string;
  iat?: number;
  exp?: number;
}
```

这两个字段在 access token 上是 `undefined`，所以下面的检查同时挡住“类型不对”和“缺少 refresh 字段”两种情况。

```ts
// src/modules/auth/auth.service.ts（节选：refresh）
const MAX_FAMILY_AGE = 30 * 24 * 60 * 60 * 1000;

async refresh(dto: RefreshTokenInput): Promise<AuthResponseDto> {
  let payload: JwtPayload;
  try {
    payload = await this.jwt.verifyAsync<JwtPayload>(dto.refreshToken, {
      secret: this.refreshSecret,
      algorithms: ['HS256'],
    });
  } catch {
    throw new UnauthorizedException('refresh token 无效或已过期');
  }

  if (payload.type !== 'refresh' || !payload.jti || !payload.familyId) {
    throw new UnauthorizedException('refresh token 类型不正确');
  }

  const record = await this.refreshStore.consume(payload.jti);

  if (!record) {
    const used = await this.refreshStore.used(payload.jti);

    if (used && used.familyId === payload.familyId) {
      if (Date.now() - used.familyCreatedAt > MAX_FAMILY_AGE) {
        await this.refreshStore.revokeFamily(payload.familyId);
        throw new UnauthorizedException('登录状态已超过最长有效期');
      }

      const user = await this.users.findById(payload.sub);
      if (!user) {
        await this.refreshStore.revokeFamily(payload.familyId);
        throw new UnauthorizedException('用户不存在或已被删除');
      }

      const grace = await this.refreshStore.claimGrace(payload.jti);
      if (!grace) {
        await this.refreshStore.markReuse(payload.jti);
        await this.refreshStore.revokeFamily(payload.familyId);
        throw new UnauthorizedException('refresh token 已被使用，请重新登录');
      }

      return this.issueTokens(user, used.familyId, used.familyCreatedAt);
    }

    await this.refreshStore.markReuse(payload.jti);
    await this.refreshStore.revokeFamily(payload.familyId);
    throw new UnauthorizedException('refresh token 已被使用，请重新登录');
  }

  if (
    record.userId !== payload.sub ||
    record.familyId !== payload.familyId
  ) {
    await this.refreshStore.revokeFamily(payload.familyId);
    throw new UnauthorizedException('refresh token 与记录不匹配');
  }

  await this.refreshStore.markUsed(payload.jti, record);

  if (Date.now() - record.createdAt > MAX_FAMILY_AGE) {
    await this.refreshStore.revokeFamily(record.familyId);
    throw new UnauthorizedException('登录状态已超过最长有效期');
  }

  const user = await this.users.findById(payload.sub);
  if (!user) {
    await this.refreshStore.revokeFamily(record.familyId);
    throw new UnauthorizedException('用户不存在或已被删除');
  }

  return this.issueTokens(user, record.familyId, record.createdAt);
}
```

上面这段先消费旧票，再检查用户和家族年龄。消费成功就写墓碑，后面任何一步失败都能让整族撤销。

`record.userId !== payload.sub` 是防止 token 和记录被拼接。签名通过只说明 token 来自本服务，不说明这条记录属于这个用户。

重放留痕用 `auth:reused:{jti}`，保留 24 小时。它不参与判定，只给监控看：短时间内大量重放，通常意味着客户端在错误重试，或者令牌真的被盗用了。

令牌时长都从配置读，`refreshTtlSeconds` 和 refresh 的 JWT 过期时间必须成对出现：

```ts
// src/modules/auth/auth.service.ts（构造与配置）
private readonly accessSecret: string;
private readonly accessExpiresIn: string;
private readonly refreshSecret: string;
private readonly refreshExpiresIn: string;
private readonly refreshTtlSeconds: number;

constructor(
  private readonly jwt: JwtService,
  private readonly users: UsersService,
  private readonly refreshStore: RefreshStoreService,
  config: ConfigService,
) {
  this.accessSecret = config.getOrThrow<string>('jwt.accessSecret');
  this.accessExpiresIn = config.getOrThrow<string>('jwt.accessExpiresIn');
  this.refreshSecret = config.getOrThrow<string>('jwt.refreshSecret');
  this.refreshExpiresIn = config.getOrThrow<string>('jwt.refreshExpiresIn');
  this.refreshTtlSeconds = config.getOrThrow<number>('jwt.refreshTtlSeconds');
}
```

签发函数要把 `familyId` 和 `createdAt` 一起传下去。否则每次刷新都会生成新家族，整族撤销就失效了：

```ts
// src/modules/auth/auth.service.ts（节选：签发）
private async issueTokens(
  user: TokenUser,
  familyId: string = randomUUID(),
  familyCreatedAt: number = Date.now(),
): Promise<AuthResponseDto> {
  const base = { sub: user.id, email: user.email };
  const jti = randomUUID();

  const accessToken = await this.jwt.signAsync(
    { ...base, type: 'access' },
    {
      secret: this.accessSecret,
      expiresIn: this.accessExpiresIn as JwtSignOptions['expiresIn'],
      algorithm: 'HS256',
    },
  );

  const refreshToken = await this.jwt.signAsync(
    { ...base, type: 'refresh', jti, familyId },
    {
      secret: this.refreshSecret,
      expiresIn: this.refreshExpiresIn as JwtSignOptions['expiresIn'],
      algorithm: 'HS256',
    },
  );

  await this.refreshStore.register(
    jti,
    { familyId, userId: user.id, createdAt: familyCreatedAt },
    this.refreshTtlSeconds,
  );

  return {
    accessToken,
    refreshToken,
    tokenType: 'Bearer',
    expiresIn: this.accessExpiresIn,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatarUrl: user.avatarUrl ?? null,
    },
  };
}
```

上面这段让登录和刷新共用同一个签发函数。登录调用 `issueTokens(user)`，刷新传入原来的 `familyId` 和 `createdAt`。

`jwt.refreshExpiresIn` 是 `7d`，`jwt.refreshTtlSeconds` 是 `604800`。两个值要一起改，否则 JWT 还没过期，Redis 记录已经消失，用户会被误判成重放。

## 并发、多标签页和检查点

页面同时发 6 个请求，access 刚好过期，6 个 401 一起回来。如果前端写 6 个独立的刷新逻辑，就会有 6 次刷新请求。

服务端的宽限窗口能兜住偶发并发，但客户端仍应把刷新串行化。第一个 401 创建 promise，其余请求等同一个结果：

```ts
// web/src/lib/http.ts（节选）
let refreshing: Promise<string> | null = null;

async function request(
  input: RequestInfo,
  init: RequestInit = {},
): Promise<Response> {
  const send = () =>
    fetch(input, {
      ...init,
      credentials: 'include',
      headers: {
        ...init.headers,
        Authorization: `Bearer ${getAccessToken()}`,
      },
    });

  let response = await send();
  if (response.status !== 401 || isAuthPath(input)) {
    return response;
  }

  refreshing ??= refreshAccessToken().finally(() => {
    refreshing = null;
  });

  try {
    await refreshing;
  } catch {
    redirectToLogin();
    throw new Error('登录已过期');
  }

  return send();
}
```

上面这段用 `refreshing ??= ...` 合并并发刷新。第一个请求创建 promise，其余请求拿到同一个 promise，刷新次数永远是 1。

重放只做一次，不递归。refresh 接口本身返回 401 时必须直接跳登录，否则会死循环。

多个标签页共享 cookie，但共享不了内存里的 promise。每个标签页仍然可能各刷一次，用 Web Locks 把刷新动作串起来：

```ts
// web/src/lib/refresh-lock.ts
export async function withRefreshLock<T>(
  fn: () => Promise<T>,
): Promise<T> {
  if (!('locks' in navigator)) return fn();
  return navigator.locks.request('token-refresh', fn);
}
```

上面这段在不支持 Web Locks 时直接执行，支持时同一时刻只有一个标签页能刷新。另一个标签页拿到锁后，先检查内存里是否已经有新 access，再决定要不要请求。

检查点要覆盖三种情况：首次刷新成功、10 秒内重放走宽限、超过宽限后整族作废。

```bash
# 1) 登录拿一对 token
PAIR=$(curl -s -X POST http://127.0.0.1:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@example.com","password":"Passw0rd!""}')
OLD_RT=$(echo "$PAIR" | jq -r '.data.refreshToken')

# 2) 第一次刷新，成功
NEW=$(curl -s -X POST http://127.0.0.1:3000/api/auth/refresh \
  -H 'Content-Type: application/json' \
  -d "{\"refreshToken\":\"$OLD_RT\"}")
echo "$NEW" | jq -r '.data.accessToken | length > 20'
# 预期：true

# 3) 10 秒内重放旧 refresh，走宽限
curl -s -o /dev/null -w '%{http_code}\n' -X POST \
  http://127.0.0.1:3000/api/auth/refresh \
  -H 'Content-Type: application/json' \
  -d "{\"refreshToken\":\"$OLD_RT\"}"
# 预期：200

# 4) 等过宽限窗口，再重放旧 refresh
sleep 11
curl -s -o /dev/null -w '%{http_code}\n' -X POST \
  http://127.0.0.1:3000/api/auth/refresh \
  -H 'Content-Type: application/json' \
  -d "{\"refreshToken\":\"$OLD_RT\"}"
# 预期：401，并触发整族作废

# 5) 第 3 步拿到的新 refresh 也不能再用
NEW_RT=$(echo "$NEW" | jq -r '.data.refreshToken')
curl -s -o /dev/null -w '%{http_code}\n' -X POST \
  http://127.0.0.1:3000/api/auth/refresh \
  -H 'Content-Type: application/json' \
  -d "{\"refreshToken\":\"$NEW_RT\"}"
# 预期：401
```

以上命令依赖示例工程和测试账号。第 3 步返回 200，说明宽限窗口工作；第 4 步返回 401，说明宽限过期后按重放处理；第 5 步返回 401，说明整族已经撤销。

如果第 3 步就返回 401，先查 `rt:used:{jti}` 是否写入成功，再查 `GETDEL` 用的 Redis 版本是否支持。如果第 5 步仍然 200，说明 `revokeFamily` 没有删到新 refresh，检查家族集合里有没有新 jti。

refresh 放在 `HttpOnly` cookie 时，还要处理 CSRF。写操作校验 `Origin`，或者给 refresh 接口单独加 CSRF token。`SameSite=Lax` 能拦跨站 POST，但拦不住同站 XSS 发起的请求。

<!-- chapter-nav:start -->
---

← [09.05 基于 RBAC 实现权限控制](05-基于RBAC实现权限控制.md) · [返回教程目录](../../README.md)
<!-- chapter-nav:end -->
