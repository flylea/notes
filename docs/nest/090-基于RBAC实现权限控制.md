# 09.05 基于 RBAC 实现权限控制

上一节做了 ACL。

ACL 直接给用户分配权限：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/782aa95188114311bf09706428c92270~tplv-k3u1fbpfcp-watermark.image)

用起来很直接，但用户一多就麻烦。

管理员有 aaa、bbb、ccc 三个权限。

张三、李四、王五都是管理员。

某天要给管理员加一个 ddd 权限。

ACL 要给张三、李四、王五分别加一次。

RBAC 换一种方式：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6df45dc5d1ef4ba881a9974bf635f828~tplv-k3u1fbpfcp-watermark.image)

给用户分配角色，再给角色分配权限。

给管理员加权限，只改角色和权限的关系。

所有拥有这个角色的人，自动拿到新权限。

RBAC 是 Role-Based Access Control，基于角色的访问控制。

它把授权拆成三层：

- 用户。
- 角色。
- 权限。

这节用 Nest、Prisma 8 和 Redis 实现一个 RBAC0 版本。

RBAC0 只有用户、角色、权限，不做角色继承。

## 建三张关系表

继续用上一节的项目。

先加角色表：

```prisma
// prisma/contract.prisma
model RbacRole {
  id          Uuid   @id @onCreate(uuid())
  code        String @unique
  name        String
  description String?
  createdAt   TimestamptzString @default(now()) @map("created_at")

  userRoles       UserRole[]
  rolePermissions RolePermission[]

  @@map("roles")
}
```

这段契约先加角色表。再建用户角色和角色权限的中间表：

```prisma
model UserRole {
  id        Uuid @id @onCreate(uuid())
  userId    Uuid @map("user_id")
  roleId    Uuid @map("role_id")
  createdAt TimestamptzString @default(now()) @map("created_at")

  user User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  role RbacRole @relation(fields: [roleId], references: [id], onDelete: Cascade)

  @@unique([userId, roleId], map: "uq_user_roles_user_role")
  @@map("user_roles")
}

model RolePermission {
  id           Uuid @id @onCreate(uuid())
  roleId       Uuid @map("role_id")
  permissionId Uuid @map("permission_id")
  createdAt    TimestamptzString @default(now()) @map("created_at")

  role       RbacRole   @relation(fields: [roleId], references: [id], onDelete: Cascade)
  permission Permission @relation(fields: [permissionId], references: [id], onDelete: Cascade)

  @@unique([roleId, permissionId], map: "uq_role_permissions_role_permission")
  @@map("role_permissions")
}
```

这两张表都是多对多中间表。给 `User` 和 `Permission` 加反向关系：

```prisma
model User {
  // 其他字段保持不变
  roles UserRole[]
}

model Permission {
  // 其他字段保持不变
  rolePermissions RolePermission[]
}
```

反向关系让 Prisma 能从用户查到角色。执行迁移：

```bash
pnpm prisma contract emit
pnpm prisma migration plan --name add-rbac-tables
pnpm prisma db migrate
```

【预期输出】数据库里出现 `roles`、`user_roles` 和 `role_permissions`。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/35066d285daa4fd18ee672d6636db0ce~tplv-k3u1fbpfcp-watermark.image)

角色和权限也是多对多。

用户和角色也是多对多。

中间表把两边连起来。

## 准备数据

seed 脚本：

```ts
// prisma/seed-rbac.ts
import bcrypt from 'bcryptjs';
import { db } from '../src/database/prisma.js';

async function main() {
  const permissions = await db.orm.public.Permission.createAll([
    { name: 'query_aaa', description: '查询 aaa' },
    { name: 'create_aaa', description: '新增 aaa' },
    { name: 'update_aaa', description: '修改 aaa' },
    { name: 'remove_aaa', description: '删除 aaa' },
    { name: 'query_bbb', description: '查询 bbb' },
    { name: 'create_bbb', description: '新增 bbb' },
    { name: 'update_bbb', description: '修改 bbb' },
    { name: 'remove_bbb', description: '删除 bbb' },
  ]);

  const [adminRole, memberRole] = await db.orm.public.RbacRole.createAll([
    { code: 'ADMIN', name: '管理员' },
    { code: 'MEMBER', name: '普通用户' },
  ]);

  await db.orm.public.RolePermission.createAll([
    ...permissions.map((permission) => ({
      roleId: adminRole.id,
      permissionId: permission.id,
    })),
    ...permissions.slice(0, 4).map((permission) => ({
      roleId: memberRole.id,
      permissionId: permission.id,
    })),
  ]);

  const [zhangsan, lisi] = await db.orm.public.User.createAll([
    {
      name: '张三',
      email: 'zhangsan@example.com',
      passwordHash: await bcrypt.hash('12345678', 10),
    },
    {
      name: '李四',
      email: 'lisi@example.com',
      passwordHash: await bcrypt.hash('12345678', 10),
    },
  ]);

  await db.orm.public.UserRole.createAll([
    { userId: zhangsan.id, roleId: adminRole.id },
    { userId: lisi.id, roleId: memberRole.id },
  ]);
}

await main();
```

上面的 seed 建角色、权限和用户角色关系。执行：

```bash
pnpm tsx prisma/seed-rbac.ts
```

【预期输出】没有报错。

张三拿到管理员角色，拥有全部 8 个权限。

李四拿到普通用户角色，只有 aaa 的 4 个权限。

## 角色和权限怎么查

登录后，用户信息里不直接放权限。

权限在守卫里查，查到后缓存到 Redis。

这里的 `RedisService` 沿用 08.02 的封装，`del` 也在那里定义。

```ts
// src/modules/rbac/rbac.service.ts
import { Inject, Injectable } from '@nestjs/common';
import { PRISMA } from '../../database/database.constants.js';
import type { Database } from '../../database/database.js';
import { RedisService } from '../../redis/redis.service.js';

@Injectable()
export class RbacService {
  constructor(
    @Inject(PRISMA) private readonly db: Database,
    private readonly redis: RedisService,
  ) {}

  async codesOf(userId: string): Promise<Set<string>> {
    const key = `rbac:user_perms:${userId}`;
    const cached = await this.redis.getJson<string[]>(key);

    if (cached !== null) {
      return new Set(cached);
    }

    const userRoles = await this.db.orm.public.UserRole
      .where({ userId })
      .all();

    const codes = new Set<string>();

    for (const userRole of userRoles) {
      const rolePermissions = await this.db.orm.public.RolePermission
        .where({ roleId: userRole.roleId })
        .include('permission')
        .all();

      for (const rolePermission of rolePermissions) {
        codes.add(rolePermission.permission.name);
      }
    }

    await this.redis.setJson(key, [...codes], 10 * 60);
    return codes;
  }

  async clearUserCache(userId: string): Promise<void> {
    await this.redis.del(`rbac:user_perms:${userId}`);
  }
}
```

这段 service 先查用户有哪些角色。

再按角色查权限。

最后把权限码合并成一个集合。

缓存 10 分钟。

`clearUserCache` 在改角色、删角色时调用。

角色权限变更时，还要清掉所有拥有这个角色的用户缓存。否则旧权限会留到 TTL 到期。

## 守卫

```ts
// src/common/guards/rbac.guard.ts
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../decorators/require-permission.decorator.js';
import type { AuthenticatedRequest } from './login.guard.js';
import { RbacService } from '../../modules/rbac/rbac.service.js';

@Injectable()
export class RbacGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly rbac: RbacService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<string[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!required || required.length === 0) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>();

    if (!request.user) {
      throw new UnauthorizedException('请先登录');
    }

    const granted = await this.rbac.codesOf(request.user.sub);
    const missing = required.filter((code) => !granted.has(code));

    if (missing.length > 0) {
      throw new ForbiddenException(`缺少权限：${missing.join(', ')}`);
    }

    return true;
  }
}
```

这个守卫拿 `request.user` 去查权限。这一节把上一节的 `PermissionGuard` 换成 `RbacGuard`。

权限码还是同一套，只是来源从“用户直接挂权限”变成“用户角色对应的权限”。

注册到 `AppModule`：

```ts
// src/app.module.ts
import { APP_GUARD } from '@nestjs/core';
import { LoginGuard } from './common/guards/login.guard.js';
import { RbacGuard } from './common/guards/rbac.guard.js';
import { RbacService } from './modules/rbac/rbac.service.js';

@Module({
  providers: [
    RbacService,
    {
      provide: APP_GUARD,
      useClass: LoginGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RbacGuard,
    },
  ],
})
export class AppModule {}
```

这里的注册顺序还是不能反。

登录守卫先执行，把用户挂到 `request.user`。

RBAC 守卫后执行，拿用户 id 去查权限。

## 给接口标权限

```ts
// src/modules/bbb/bbb.controller.ts
import { Controller, Get } from '@nestjs/common';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';

@Controller('bbb')
export class BbbController {
  @Get()
  @RequirePermission('query_bbb')
  query() {
    return 'bbb';
  }
}
```

这里的 `@RequirePermission` 写法和 ACL 一样。

变化只在权限的来源。

## 验证

登录张三：

```bash
ADMIN=$(curl -s -X POST http://localhost:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"zhangsan@example.com","password":"12345678"}' \
  | jq -r '.accessToken')
```

上面的命令登录张三并取出 token。访问 aaa：

```bash
curl -H "Authorization: Bearer $ADMIN" http://localhost:3000/aaa
```

【预期输出】`aaa`。

访问 bbb：

```bash
curl -H "Authorization: Bearer $ADMIN" http://localhost:3000/bbb
```

【预期输出】`bbb`。

登录李四：

```bash
USER=$(curl -s -X POST http://localhost:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"lisi@example.com","password":"12345678"}' \
  | jq -r '.accessToken')
```

上面的命令登录李四。访问 aaa：

```bash
curl -H "Authorization: Bearer $USER" http://localhost:3000/aaa
```

【预期输出】`aaa`。

访问 bbb：

```bash
curl -i -H "Authorization: Bearer $USER" http://localhost:3000/bbb
```

【预期输出】403，缺少 `query_bbb`。

查看缓存：

```bash
redis-cli keys 'rbac:user_perms:*'
redis-cli ttl rbac:user_perms:<USER_ID>
```

【预期输出】TTL 大于 0，小于等于 600。

## 角色变了，权限要跟着变

给李四加管理员角色：

```ts
await db.orm.public.UserRole.create({
  userId: lisiId,
  roleId: adminRoleId,
});

await rbacService.clearUserCache(lisiId);
```

如果不删缓存，李四最多还要等 10 分钟才能拿到新权限。

给管理员角色加权限，要清掉所有管理员用户的缓存：

```ts
const adminUsers = await db.orm.public.UserRole
  .where({ roleId: adminRoleId })
  .all();

for (const userRole of adminUsers) {
  await rbacService.clearUserCache(userRole.userId);
}
```

这段代码清掉所有管理员用户的缓存。缓存能减少数据库查询，也会带来一致性问题。

授权变更后，必须主动失效。

## 前端怎么提示

```ts
if (error.response?.status === 403) {
  toast.error('你没有权限执行这个操作');
}
```

这段前端代码只处理 403。用户已经登录，只是没权限。

不要跳登录页，也不要清空 token。

RBAC0 能解决大多数后台系统。

更复杂的系统会有角色继承、互斥角色、数据范围。那些是 RBAC1、RBAC2 和 ABAC 的范围。

先把 RBAC0 用对，再考虑更复杂的模型。

## 参考链接

- [NIST RBAC](https://csrc.nist.gov/projects/role-based-access-control)：RBAC0 到 RBAC3 的模型。
- [Nest 授权](https://docs.nestjs.com/security/authorization)：角色和权限判断。
- [Nest Guards](https://docs.nestjs.com/guards)：守卫的执行时机。

<!-- chapter-nav:start -->
---

← [09.04 基于 ACL 实现权限控制](./089-基于ACL实现权限控制.md) · [返回教程目录](./README.md) · [09.06 基于 access token 与 refresh token 的登录续期](./091-基于access_token和refresh_token的登录续期.md) →
<!-- chapter-nav:end -->
