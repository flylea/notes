# 09.04 基于 ACL 实现权限控制

权限需求一旦细到“哪个动作、哪类资源”，角色枚举就不够用了。部门管理员要审批本部门的预订，客服要读任意预订但不能审批，审计只能看不能改，实习生只能看自己的。

四类人，三种组合。`ADMIN` 和 `USER` 两个值表达不了这些差异。ACL（Access Control List，访问控制列表）把判断拆成三个输入：主体、资源、动作。

这一节先把动作从代码里命名出来，再加一张 ACL 表。重点是分清路由级许可和对象级归属，表怎么建是第二步。后者漏掉，换个 UUID 就能读到别人的数据。

## 角色回答不了“能做什么”

先看现有的角色守卫：

```ts
// src/common/guards/roles.guard.ts（节选）
const requiredRoles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
  context.getHandler(),
  context.getClass(),
]);

if (!requiredRoles || requiredRoles.length === 0) {
  return true;
}

const user = context.switchToHttp().getRequest<{ user?: AuthUser }>().user;
if (!user) {
  throw new UnauthorizedException('请先登录');
}

if (!requiredRoles.includes(user.role)) {
  throw new ForbiddenException('权限不足');
}
```

核心是 `requiredRoles.includes(user.role)`。它假设同一个角色里的所有人，能做的事完全一样。

只有管理员和普通用户时，这个假设成立。出现客服后就不成立：客服需要读任意预订，但不该有审批权。再加一个“只能看本部门”的部门管理员，角色会继续膨胀。

每出现一种组合就多一个角色，最后没人说得清 `AUDITOR` 和 `READONLY_ADMIN` 差在哪个动作上。

授权本来是一次三输入判断：

```text
f(主体，资源，动作) → allow / deny
```

`Role` 只提供了主体上的一个标签，资源和动作被丢掉了。ACL 把这三个输入显式写出来：某个用户对某个资源的某个动作有许可。

## 先把动作命名，再加两道闸

现在示例工程里，动作判断和归属校验混在 service 里，同一个意思写了三遍：

```ts
// src/modules/bookings/bookings.service.ts（现状）
user.role === Role.ADMIN ? all() : row.userId.eq(user.id)

if (user.role !== Role.ADMIN && booking.userId !== user.id) {
  throw new ForbiddenException('无权查看他人的预订');
}

if (user.role !== Role.ADMIN && booking.userId !== user.id) {
  throw new ForbiddenException('无权取消他人的预订');
}
```

能跑，但只要出现客服就乱了。客服既不是管理员，也不该只能看自己。每加一种人，这几处都要改，漏一处就是越权入口。

第一步先给受保护动作起名字，加表放在后面。权限码用 `资源:动作`，超出默认范围的许可加 `:any`：

| 权限码 | 含义 | 默认范围 |
| --- | --- | --- |
| `booking:read:any` | 读任意预订 | 只能读自己的 |
| `booking:cancel:any` | 取消任意预订 | 只能取消自己的 |
| `booking:approve` | 审批预订 | 无，必须显式授予 |
| `room:write` | 新建、修改、删除会议室 | 无 |
| `stats:read` | 查看全局统计 | 无 |
| `user:read:any` | 查看用户列表 | 无 |

`self` 不单独做成权限码。它不写成权限码：每个登录用户都默认拥有自己的范围。这个约定决定了对象级校验不能省。

![图 09.04-1 ACL 管理界面里的规则由资源、用户/组和权限组成](../../assets/0904-1-acl-rules.jpg)

> **图 09.04-1** 每条 ACL 规则回答“谁对哪个资源能做什么”；代码里的权限表就是这张表的数据库版本。图源：[Wikimedia Commons, “Access Control List of Dokuwiki”](https://commons.wikimedia.org/wiki/File:Access_Control_List_of_Dokuwiki.jpg)

一次请求要过两道闸：

```mermaid
flowchart TB
  R["HTTP 请求"] --> J["JwtAuthGuard<br/>你是谁"]
  J --> P{"PermissionGuard<br/>有这类动作的许可吗"}
  P -->|否| D1["403 缺少权限码"]
  P -->|是| H["Controller"]
  H --> S{"Service 对象级校验<br/>这条数据归你吗"}
  S -->|否| D2["404 不暴露存在性"]
  S -->|是| OK["200 + 数据"]
```

上面这张图里，守卫只看路由元数据和 `request.user`，看不到数据库里的那一行。它回答“这类动作你能不能做”，不回答“这一条数据是不是你的”。

对象级校验放在 service。它已经拿到记录，顺手判断 `booking.userId` 是否等于当前用户，不需要额外查一次库。

有人会在守卫里读 `params.id`，再查一次数据库，把归属也判了。技术上能做，但守卫要认识每张业务表，还要处理“不存在”和“没权限”的差异。职责会迅速失控。

## 建表、守卫和缓存

先给示例工程加两张表。`users`、`rooms`、`bookings` 和 `Role` 枚举保持原样，只给 `User` 加一条反向关系。

```prisma
model Permission {
  id          Uuid   @id @onCreate(uuid())
  resource    String
  action      String
  description String?
  createdAt   TimestamptzString @default(now()) @map("created_at")

  userPermissions UserPermission[]

  @@unique([resource, action], map: "uq_permissions_resource_action")
  @@map("permissions")
}

model UserPermission {
  id           Uuid  @id @onCreate(uuid())
  userId       Uuid  @map("user_id")
  permissionId Uuid  @map("permission_id")
  grantedBy    Uuid? @map("granted_by")
  createdAt    TimestamptzString @default(now()) @map("created_at")

  user       User       @relation(fields: [userId], references: [id], onDelete: Cascade)
  permission Permission @relation(fields: [permissionId], references: [id], onDelete: Cascade)

  @@unique([userId, permissionId], map: "uq_user_permissions_user_permission")
  @@index([permissionId], map: "idx_user_permissions_permission")
  @@map("user_permissions")
}
```

上面这段契约把权限码拆成 `resource` 和 `action` 两列，再通过唯一约束保证同一个组合只出现一次。外键保证 `permissionId` 一定指向真实权限。

不直接存字符串 `"booking:read:any"`，是因为拼错不会报错。写成 `booking:reed:any`，接口只会一直 403。拆成两列后，管理后台可以用下拉框选择资源和动作，审计也能按资源统计授权数量。

改完契约后执行：

```bash
pnpm db:emit
pnpm db:plan --name add_acl_permission_tables
pnpm db:migrate
```

这段命令的顺序和 09.03 一样。`emit` 更新类型，`plan` 生成迁移，`migrate` 改数据库。迁移计划里应出现两张新表和两个唯一索引。

装饰器只负责把权限码挂到路由上：

```ts
// src/common/decorators/require-permission.decorator.ts
import { SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY = 'permissions';

export const RequirePermission = (...codes: string[]) =>
  SetMetadata(PERMISSIONS_KEY, codes);
```

这段用 `SetMetadata` 保存权限码数组。守卫通过 `Reflector` 读取它，controller 不需要知道权限是从哪里来的。

守卫只做三件事：没挂权限码就放行，没登录返回 401，缺权限返回 403。

```ts
// src/common/guards/permission.guard.ts
import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { NodeRequest } from '@nestjs/platform-node';

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissions: PermissionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!required || required.length === 0) {
      return true;
    }

    const user = context
      .switchToHttp()
      .getRequest<NodeRequest & { user?: AuthUser }>().user;

    if (!user) {
      throw new UnauthorizedException('请先登录');
    }

    const granted = await this.permissions.codesOf(user.id);
    const missing = required.filter((code) => !granted.has(code));

    if (missing.length > 0) {
      throw new ForbiddenException(`缺少权限：${missing.join(', ')}`);
    }

    return true;
  }
}
```

上面这段把多个权限码当成“且”的关系。`@RequirePermission('booking:approve', 'room:write')` 要求两个都有。

401 和 403 要分开。没登录是 401，前端应该去登录；登录了但没权限是 403，前端应该提示无权限。混用会让前端不知道该跳登录页还是弹错误。

权限集合每次都查三张表会很重。用 Redis 缓存 60 秒，Redis 不可用时回源数据库：

```ts
// src/modules/permissions/permission.service.ts
import { Inject, Injectable } from '@nestjs/common';
import { PRISMA } from '../../database/database.constants.js';
import type { Database } from '../../database/prisma.js';
import { RedisService } from '../../redis/redis.service.js';

const CACHE_TTL_SECONDS = 60;

@Injectable()
export class PermissionService {
  constructor(
    @Inject(PRISMA) private readonly db: Database,
    private readonly redis: RedisService,
  ) {}

  async codesOf(userId: string): Promise<Set<string>> {
    const key = `acl:user_perms:${userId}`;
    const cached = await this.redis.getJson<string[]>(key);

    if (cached !== null) {
      return new Set(cached);
    }

    const rows = await this.db.orm.public.UserPermission.where({ userId })
      .include('permission')
      .all();

    const codes = rows.map(
      (row) => `${row.permission.resource}:${row.permission.action}`,
    );

    await this.redis.setJson(key, codes, CACHE_TTL_SECONDS);
    return new Set(codes);
  }

  async hasCode(userId: string, code: string): Promise<boolean> {
    return (await this.codesOf(userId)).has(code);
  }
}
```

上面这段先读 Redis，再回源数据库。`RedisService` 在 Redis 断开时返回 `null`，代码会继续查库。

这里必须 fail-closed 到数据库，不能把“缓存没命中”解释成“没有权限”，也不能把“Redis 挂了”解释成“放行”。前一种会让用户无故 403，后一种会让全站越权。

注册守卫时，认证要排在授权前面：

```ts
// src/app.module.ts（节选）
providers: [
  { provide: APP_GUARD, useClass: ThrottlerGuard },
  { provide: APP_GUARD, useClass: JwtAuthGuard },
  { provide: APP_GUARD, useClass: PermissionGuard },
]
```

上面这段靠 `APP_GUARD` 的注册顺序决定执行顺序。`PermissionGuard` 依赖 `request.user`，所以 `JwtAuthGuard` 必须先执行。

`RolesGuard` 可以和 `PermissionGuard` 暂时并存。老路由继续用 `@Roles()`，新路由逐步换成 `@RequirePermission()`，全部迁完再删旧守卫。

## 越权入口：换个 UUID

最容易犯的错，是有了 `PermissionGuard` 就删掉 service 里的归属校验。理由是“守卫已经拦过了”。这个判断把许可的上界当成了结论。

被改坏的 `findOne` 长这样：

```ts
// src/modules/bookings/bookings.service.ts（错误版本）
async findOne(id: string, user: AuthUser): Promise<BookingDetailRow> {
  const booking = await this.db.orm.public.Booking.where({ id })
    .include('room')
    .include('user', (relation) => relation.select(...BOOKING_USER_FIELDS))
    .first();

  if (!booking) {
    throw new NotFoundException('预订不存在');
  }

  return booking;
}
```

上面这段只检查记录是否存在，没有检查 `booking.userId`。只要知道别人的预订 id，就能读到详情。

用两个账号验证：

```bash
# 1) 注册 Alice 和 Bob
curl -s -X POST http://127.0.0.1:3000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"Alice","email":"alice@example.com","password":"Passw0rd!""}' \
  > /dev/null

curl -s -X POST http://127.0.0.1:3000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"Bob","email":"bob@example.com","password":"Passw0rd!""}' \
  > /dev/null

# 2) 登录拿 token
ALICE=$(curl -s -X POST http://127.0.0.1:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"alice@example.com","password":"Passw0rd!""}' \
  | jq -r '.data.accessToken')

BOB=$(curl -s -X POST http://127.0.0.1:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"bob@example.com","password":"Passw0rd!""}' \
  | jq -r '.data.accessToken')

# 3) Alice 创建一条预订
ROOM_ID=$(curl -s http://127.0.0.1:3000/api/rooms | jq -r '.data[0].id')

BOOKING=$(curl -s -X POST http://127.0.0.1:3000/api/bookings \
  -H "Authorization: Bearer $ALICE" \
  -H 'Content-Type: application/json' \
  -d '{"roomId":"'"$ROOM_ID"'","startTime":"2026-12-10T10:00:00+08:00","endTime":"2026-12-10T11:00:00+08:00","remark":"预算评审"}' \
  | jq -r '.data.id')

# 4) Bob 用自己的 token 读 Alice 的预订
curl -s -H "Authorization: Bearer $BOB" \
  http://127.0.0.1:3000/api/bookings/$BOOKING | jq
```

以上命令依赖示例工程和可预订的会议室。错误版本会返回 200，响应里能看到 Alice 的 `userId`、邮箱和备注。

这就是 OWASP API 安全 Top 10 里的 BOLA（Broken Object Level Authorization，失效的对象级授权），也叫 IDOR。每个 `GET /xxx/:id` 都是候选入口。

修复要把归属判断加回 service，并用权限码表达“能不能读任意记录”：

```ts
// src/modules/bookings/bookings.service.ts（修复后）
async findOne(id: string, user: AuthUser): Promise<BookingDetailRow> {
  const booking = await this.db.orm.public.Booking.where({ id })
    .include('room')
    .include('user', (relation) => relation.select(...BOOKING_USER_FIELDS))
    .first();

  if (!booking) {
    throw new NotFoundException('预订不存在');
  }

  const canReadAny = await this.permissions.hasCode(
    user.id,
    'booking:read:any',
  );

  if (booking.userId !== user.id && !canReadAny) {
    throw new NotFoundException('预订不存在');
  }

  return booking;
}
```

上面这段先判记录是否存在，再判“本人或拥有 `booking:read:any`”。两个条件都不满足时返回 404。

404 比 403 少泄漏一条信息。403 等于告诉对方“这个 id 存在，只是你没权限”，攻击者可以用它枚举有效 id。预订里可能带邮箱和备注，统一按“不存在”处理。

列表接口也要把范围写进查询条件，不能先查全量再在内存里过滤：

```ts
const canReadAny = await this.permissions.hasCode(user.id, 'booking:read:any');

const filtered = this.db.orm.public.Booking.where((row, { fns }) =>
  fns.and(
    canReadAny ? all() : row.userId.eq(user.id),
    query.status ? row.status.eq(query.status) : all(),
  ),
);
```

上面这段把权限范围放进 `where`，分页的 `total` 也只会统计当前用户能看的行。先查全量再过滤，总数会泄漏，后续改动也容易忘记过滤。

ACL 能解决“某人对某个动作有许可”，但它有三条边界。

条目会爆炸。20 个部门管理员，每人 30 个权限码，就是 600 行。给这批人新增一个权限，要插 20 行；有人转岗，要记得删 30 行。

它没有继承。“管理员天然拥有普通用户的全部权限”只能靠复制行表达。普通用户新增权限时，管理员那份不会自动跟上。

它表达不了条件授权。“只能审批本部门”“金额超过 5000 要二次审批”，判断的是记录属性，不是资源和动作。

所以 ACL 适合做路由级的粗粒度开关，再配 service 的对象级校验。需要批量授权和继承时，下一节的 RBAC 更合适。

<!-- chapter-nav:start -->
---

← [09.03 PostgreSQL、Prisma 8 与 JWT 实现登录注册](03-PostgreSQL+Prisma8+JWT实现登录注册.md) · [返回教程目录](../../README.md) · [09.05 基于 RBAC 实现权限控制](05-基于RBAC实现权限控制.md) →
<!-- chapter-nav:end -->
