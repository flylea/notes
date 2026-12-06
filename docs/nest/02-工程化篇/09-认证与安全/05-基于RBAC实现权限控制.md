# 09.05 基于 RBAC 实现权限控制

09.04 的 ACL 表运行两周后，运维会提出一个很具体的问题：开一个部门管理员，要插 30 行。

给 20 个人开权限，就是 600 行 `INSERT`。有人转岗时，流程里只改了部门，没有删 `user_permissions`，旧权限就留在表里。审计要一份“谁有审批权”的名单，只能看到一堆用户 id 和权限 id，没人解释得清这些人为什么被授权。

问题不在 SQL，在数据模型。需求的原话是“部门管理员这个身份，拥有这些权限”。权限应该挂在身份上，不是挂在每一个会变动的人身上。

RBAC（Role-Based Access Control，基于角色的访问控制）把这句话拆成三层：人通过角色获得权限。

![RBAC 的三个要素](../../assets/0905-1-rbac-overview.png)

> **图 09.05-1** RBAC 的三个要素：谁（安全主体）、能做什么（角色定义）、在哪个范围生效（作用域）。本项目把作用域简化成全局角色加资源归属。来源：[Microsoft Learn](https://learn.microsoft.com/en-us/azure/role-based-access-control/overview)

## 从 600 行授权到三层关系

ACL 直接连接用户和权限。RBAC 在中间加一层角色：用户连接角色，角色连接权限。

```mermaid
flowchart LR
  subgraph ACL["ACL 直连"]
    U1["用户"] --> UP["user_permissions"] --> P1["权限"]
  end
  subgraph RBAC["RBAC"]
    U2["用户"] --> UR["user_roles"] --> R1["角色"]
    R1 --> RP["role_permissions"] --> P2["权限"]
    R2["父角色"] -.->|被继承| R1
  end
```

上面这张图里，用户和权限之间不再有直接连线。用户只连角色，角色再连权限。

算一笔账。200 个用户、60 个权限码，最坏情况直连表要 12,000 行。RBAC 下是 200 条 `user_roles`，加 8 个角色平均 25 个权限，共 200 条 `role_permissions`，合计 400 行。

行数少了一个数量级，但更重要的是变更单位变了。给 20 个部门管理员加一个权限，ACL 要插 20 行，RBAC 只改角色和权限的一条关系。

一个人转岗，ACL 要精确删掉他的 30 行，漏一行就是漏洞。RBAC 删一条 `user_roles`，再插一条新角色关系。

## 建角色表，先避开 enum Role 的命名冲突

示例契约里已经有 `enum Role`，用来表示旧的 `ADMIN` / `USER` 两值角色。再定义一个同名 `model Role` 会撞名。

过渡期把模型命名为 `RbacRole`，再用 `@@map("roles")` 映射到数据库表。代码里读 `RbacRole`，数据库里仍然是 `roles`，不会和旧枚举混在一起。

先建角色、用户角色、角色权限和继承关系四张表：

```prisma
model RbacRole {
  id          Uuid   @id @onCreate(uuid())
  code        String @unique
  name        String
  description String?
  createdAt   TimestamptzString @default(now()) @map("created_at")
  updatedAt   DateTime(as: string)
    @onCreate(now()) @onUpdate(now()) @map("updated_at")

  userRoles       UserRole[]
  rolePermissions RolePermission[]
  inherits        RoleInheritance[] @relation("inheritance_child")
  inheritedBy     RoleInheritance[] @relation("inheritance_parent")

  @@map("roles")
}

model RoleInheritance {
  id        Uuid @id @onCreate(uuid())
  parentId  Uuid @map("parent_id")
  childId   Uuid @map("child_id")
  createdAt TimestamptzString @default(now()) @map("created_at")

  parent RbacRole
    @relation("inheritance_parent", fields: [parentId], references: [id], onDelete: Cascade)
  child  RbacRole
    @relation("inheritance_child", fields: [childId], references: [id], onDelete: Cascade)

  @@unique([parentId, childId], map: "uq_role_inheritance_parent_child")
  @@index([childId], map: "idx_role_inheritance_child")
  @@map("role_inheritance")
}
```

上面这段里，`parentId` 是被继承的基础角色，`childId` 是继承它的角色。ADMIN 继承 USER 时，写入 `parent=USER, child=ADMIN`。

读法是“ADMIN 的 parents 里有 USER”。后面展开继承时，从当前角色沿 `parents` 向上走。

`RbacRole` 上两个关系字段分别对应继承边的两端。`inherits` 是“本角色继承谁”，`inheritedBy` 是“谁继承了本角色”，名字比 `parent` / `child` 更不容易读反。

再建两张关联表：

```prisma
model UserRole {
  id        Uuid @id @onCreate(uuid())
  userId    Uuid @map("user_id")
  roleId    Uuid @map("role_id")
  createdAt TimestamptzString @default(now()) @map("created_at")

  user User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  role RbacRole @relation(fields: [roleId], references: [id], onDelete: Cascade)

  @@unique([userId, roleId], map: "uq_user_roles_user_role")
  @@index([roleId], map: "idx_user_roles_role")
  @@map("user_roles")
}

model RolePermission {
  id           Uuid @id @onCreate(uuid())
  roleId       Uuid @map("role_id")
  permissionId Uuid @map("permission_id")
  createdAt    TimestamptzString @default(now()) @map("created_at")

  role       RbacRole  @relation(fields: [roleId], references: [id], onDelete: Cascade)
  permission Permission @relation(fields: [permissionId], references: [id], onDelete: Cascade)

  @@unique([roleId, permissionId], map: "uq_role_permissions_role_permission")
  @@index([permissionId], map: "idx_role_permissions_permission")
  @@map("role_permissions")
}
```

上面这段沿用 09.04 的关联表写法：两个外键、一个唯一约束、一个反向索引。唯一约束挡住重复授权，反向索引让“这个角色被谁使用”这类查询不必全表扫描。

还要给已有的 `User` 和 `Permission` 补反向关系：`User.userRoles UserRole[]`、`Permission.rolePermissions RolePermission[]`。Prisma 要求关系两端都声明，漏了 `db:emit` 会报错。

迁移时不要立刻删除 `users.role`。先建表、回填、校验，确认没有遗漏，再删旧列：

```bash
pnpm db:emit
pnpm db:plan --name add_rbac_role_tables
pnpm db:migrate
```

这段命令会生成四张新表和对应索引。计划里应看到 `roles`、`user_roles`、`role_permissions`、`role_inheritance`。

回填用 SQL 完成，最后一条查询是闸门：

```sql
BEGIN;

INSERT INTO roles (id, code, name, created_at, updated_at)
VALUES
  (gen_random_uuid(), 'USER', '普通用户', now(), now()),
  (gen_random_uuid(), 'ADMIN', '系统管理员', now(), now())
ON CONFLICT (code) DO NOTHING;

INSERT INTO user_roles (id, user_id, role_id, created_at)
SELECT gen_random_uuid(), u.id, r.id, now()
FROM users u
JOIN roles r ON r.code = u.role::text
ON CONFLICT (user_id, role_id) DO NOTHING;

SELECT count(*) AS orphan_users
FROM users u
LEFT JOIN user_roles ur ON ur.user_id = u.id
WHERE ur.id IS NULL;

COMMIT;
```

上面这段把旧的 `users.role` 翻译成 `user_roles`。`orphan_users` 必须是 0，才能进入下一步。

漏回填的人在 RBAC 里等于没有任何权限。表现是登录成功，但处处 403，比 500 更难查。等所有读写都切到 `user_roles`，观察一两天，再单独发一个迁移删除旧列。

## 展开继承、合并权限

数据表只解决“存”，判定规则还有三条：

1. 一个人可以有多个角色，权限取并集。
2. 角色可以继承，ADMIN 继承 USER 后，USER 新增的权限 ADMIN 自动拥有。
3. 权限码支持 `资源:*`，但它只减少书写，不改变语义。

继承展开要防环。`A 继承 B、B 继承 A` 如果进了表，递归会打爆栈，或者把权限判成永远有。写入时检查，读取时再用 `seen` 兜底。

```ts
// src/modules/permissions/permission-resolver.ts（片段）
export interface RoleNode {
  code: string;
  direct: string[];
  parents: string[];
}

export function expandRole(
  code: string,
  graph: Map<string, RoleNode>,
): string[] {
  const seen = new Set<string>();
  const stack = [code];

  while (stack.length > 0) {
    const current = stack.pop()!;
    if (seen.has(current)) continue;

    seen.add(current);
    stack.push(...(graph.get(current)?.parents ?? []));
  }

  return [...seen];
}

export function covers(granted: string, required: string): boolean {
  const [grantedResource, ...grantedRest] = granted.split(':');
  const [requiredResource, ...requiredRest] = required.split(':');

  if (grantedResource !== requiredResource) return false;

  const grantedAction = grantedRest.join(':');
  return grantedAction === '*' || grantedAction === requiredRest.join(':');
}
```

上面这段从当前角色出发，沿 `parents` 一路向上，`seen` 保证每个角色只访问一次。ADMIN 的 `parents` 是 `['USER']`，展开结果就是 `['ADMIN', 'USER']`。

`covers` 只支持 `资源:*`。不要用字符串前缀匹配：`booking-archive:read` 也以 `booking` 开头，会被 `booking:*` 误放行。

动作部分要把剩余整段 `join` 回去。权限码是三段式 `booking:read:any`，只取 `split(':')[1]` 会把 `booking:read:any` 和 `booking:read` 判成相等。

守卫也要从精确匹配改成 `covers`：

```ts
// src/common/guards/permission.guard.ts（节选）
import { covers } from '../../modules/permissions/permission-resolver.js';
import type { PermissionResolver } from '../../modules/permissions/permission-resolver.js';

export class PermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissions: PermissionResolver,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // 读取 required、取出 request.user 的代码和 09.04 一样，这里省略
    const granted = await this.permissions.codesOf(user.id);
    const missing = required.filter(
      (code) => ![...granted].some((item) => covers(item, code)),
    );

    if (missing.length > 0) {
      throw new ForbiddenException(`缺少权限：${missing.join(', ')}`);
    }

    return true;
  }
}
```

这段替换的是 09.04 守卫里的两处：注入类型从 `PermissionService` 改成 `PermissionResolver`，判断从 `granted.has(code)` 改成 `covers`。两个服务都提供 `codesOf(userId): Promise<Set<string>>`，所以 `canActivate` 的其余部分不用动。迁移时可以先把 `PermissionService` 留着，等所有调用点都换完再删。

改完之后，权限集合里的 `booking:*` 能覆盖 `booking:approve`。如果仍然用 `Set.has`，通配符只会存进去，不会生效。

`booking:*` 还会覆盖该资源下以后新增的所有动作，包括删除别人预订。授通配符前先确认这个资源下没有不想给的动作，有就把权限码拆细。

## 缓存按变更单位切，撤权立刻生效

如果每个请求都查 `user_roles`、`role_permissions` 和 `role_inheritance`，QPS 200 时数据库会先被权限校验打满。

缓存不能随便塞。把权限塞进 JWT，撤权要等 access 过期；缓存“用户 → 权限集合”，改角色权限时要找出所有用户逐个删 key。

这里按变更单位切两层：

- `rbac:graph`：整张角色图，包含每个角色的直接权限和 parents，TTL 600 秒。
- `rbac:user_roles:{userId}`：用户拥有的角色 code，TTL 60 秒。

改角色权限只删 `rbac:graph`，改用户角色只删对应的用户 key。生效范围与用户数无关，也不需要扇出。

```ts
// src/modules/permissions/permission-resolver.ts（续）
const GRAPH_TTL_SECONDS = 600;
const USER_ROLES_TTL_SECONDS = 60;

@Injectable()
export class PermissionResolver {
  constructor(
    @Inject(PRISMA) private readonly db: Database,
    private readonly redis: RedisService,
  ) {}

  async codesOf(userId: string): Promise<Set<string>> {
    const [roleCodes, direct] = await Promise.all([
      this.roleCodesOf(userId),
      this.directCodesOf(userId),
    ]);

    const codes = new Set(direct);
    if (roleCodes.length === 0) return codes;

    const graph = await this.graph();
    for (const roleCode of roleCodes) {
      for (const inherited of expandRole(roleCode, graph)) {
        for (const code of graph.get(inherited)?.direct ?? []) {
          codes.add(code);
        }
      }
    }
    return codes;
  }

  private async roleCodesOf(userId: string): Promise<string[]> {
    const key = `rbac:user_roles:${userId}`;
    const hit = await this.redis.getJson<string[]>(key);
    if (hit !== null) return hit;

    const rows = await this.db.orm.public.UserRole.where({ userId })
      .include('role')
      .all();
    const codes = rows.map((row) => row.role.code);
    await this.redis.setJson(key, codes, USER_ROLES_TTL_SECONDS);
    return codes;
  }

  private async directCodesOf(userId: string): Promise<Set<string>> {
    const rows = await this.db.orm.public.UserPermission.where({ userId })
      .include('permission')
      .all();

    return new Set(
      rows.map((row) => `${row.permission.resource}:${row.permission.action}`),
    );
  }

  private async graph(): Promise<Map<string, RoleNode>> {
    const key = 'rbac:graph';
    const hit = await this.redis.getJson<RoleNode[]>(key);
    if (hit !== null) return new Map(hit.map((node) => [node.code, node]));

    const [roles, rolePermissions, inheritances] = await Promise.all([
      this.db.orm.public.RbacRole.all(),
      this.db.orm.public.RolePermission.include('permission').all(),
      this.db.orm.public.RoleInheritance.all(),
    ]);

    const codeById = new Map(roles.map((role) => [role.id, role.code]));
    const directByRoleId = new Map<string, string[]>();

    for (const item of rolePermissions) {
      const code = `${item.permission.resource}:${item.permission.action}`;
      const list = directByRoleId.get(item.roleId) ?? [];
      list.push(code);
      directByRoleId.set(item.roleId, list);
    }

    const parentsByRoleId = new Map<string, string[]>();
    for (const edge of inheritances) {
      const parentCode = codeById.get(edge.parentId);
      if (!parentCode) continue;

      const list = parentsByRoleId.get(edge.childId) ?? [];
      list.push(parentCode);
      parentsByRoleId.set(edge.childId, list);
    }

    const nodes: RoleNode[] = roles.map((role) => ({
      code: role.code,
      direct: directByRoleId.get(role.id) ?? [],
      parents: parentsByRoleId.get(role.id) ?? [],
    }));

    await this.redis.setJson(key, nodes, GRAPH_TTL_SECONDS);
    return new Map(nodes.map((node) => [node.code, node]));
  }
}
```

上面这段先合并特批权限和角色权限，再按角色图展开继承。`directCodesOf` 故意不缓存，特批权限少，撤销要求立刻生效。

`graph()` 里先把 `parentId` 翻成 `code`，再放进 `parents`。直接把 `parentId` 丢进去不会报错，只会让继承静默失效。

示例工程的 `RedisService` 目前只有 `getJson` 和 `setJson`，先补一个 `del`：

```ts
// src/redis/redis.service.ts（新增）
async del(key: string): Promise<void> {
  if (!this.available || !this.client) return;

  try {
    await this.client.del(key);
  } catch (error) {
    this.logger.warn(`Redis DEL ${key} 失败：${this.describe(error)}`);
  }
}
```

上面这段和其他方法一样静默降级。Redis 不可用时直接返回，命令失败只打日志。删除失败不回滚数据库，交给 TTL 兜底。

授予和撤销角色时，先写库，再删缓存：

```ts
const isUniqueViolation = (error: unknown, constraintName: string): boolean => {
  if (typeof error !== 'object' || error === null) return false;

  const { sqlState, constraint } = error as {
    sqlState?: string;
    constraint?: string;
  };

  return sqlState === '23505' && constraint === constraintName;
};

// src/modules/permissions/role-admin.service.ts（节选）
const USER_ROLE_CONSTRAINT = 'uq_user_roles_user_role';

async grantRole(userId: string, roleCode: string): Promise<void> {
  const role = await this.db.orm.public.RbacRole.where({ code: roleCode }).first();
  if (!role) throw new NotFoundException('角色不存在');

  try {
    await this.db.orm.public.UserRole.create({ userId, roleId: role.id });
  } catch (error) {
    if (isUniqueViolation(error, USER_ROLE_CONSTRAINT)) {
      throw new ConflictException('该用户已经拥有这个角色');
    }
    throw error;
  }

  await this.redis.del(`rbac:user_roles:${userId}`);
}

async revokeRole(userId: string, roleCode: string): Promise<void> {
  const role = await this.db.orm.public.RbacRole.where({ code: roleCode }).first();
  if (!role) throw new NotFoundException('角色不存在');

  await this.db.orm.public.UserRole.where({ userId, roleId: role.id }).delete();
  await this.redis.del(`rbac:user_roles:${userId}`);
}
```

上面这段先判断唯一冲突，再写库并删缓存。`isUniqueViolation` 只看 SQLSTATE 和约束名，错误对象来自 Prisma 8 规范化后的 `SqlQueryError`。

删除放在写库之后。先删缓存再写库，会出现“缓存已删、数据库还没提交”的窗口，并发请求会把旧值重新写回去。

`isUniqueViolation` 和 09.03 的判断一样，看 `sqlState === '23505'` 和 `constraint`。重复授权返回 409，不是 500。撤销删 0 行也返回 204，重复点击不会报错。

改角色权限或继承关系后，删 `rbac:graph`。不要遍历该角色的用户删 key，角色图一变，下一个请求会自然读到新值。

TTL 是兜底，不是主机制。一次失败的 `DEL` 会让旧值留在缓存里，TTL 决定错误权限最多还能活多久。角色图容忍 10 分钟，用户角色最多 60 秒。

撤权必须立刻生效，授权可以等 TTL。“晚 60 秒拿到新权限”只是让人等一会儿，“晚 60 秒才失去权限”意味着被开除的人还能操作一分钟。

检查点：先确认 Alice 没有审批权，授予角色后立刻重试，再撤销并立刻重试。

```bash
# 1) 普通用户审批，应被拒
curl -s -o /dev/null -w '%{http_code}\n' -X PATCH \
  -H "Authorization: Bearer $ALICE" \
  http://127.0.0.1:3000/api/bookings/$BOOKING/approve
# 预期：403

# 2) 授予 DEPT_MANAGER，立刻重试
curl -s -o /dev/null -w '%{http_code}\n' -X POST \
  -H "Authorization: Bearer $ADMIN" \
  -H 'Content-Type: application/json' \
  -d '{"role":"DEPT_MANAGER"}' \
  http://127.0.0.1:3000/api/admin/users/$ALICE_ID/roles
# 预期：204

curl -s -o /dev/null -w '%{http_code}\n' -X PATCH \
  -H "Authorization: Bearer $ALICE" \
  http://127.0.0.1:3000/api/bookings/$BOOKING/approve
# 预期：200

# 3) 撤销后立刻重试
curl -s -o /dev/null -w '%{http_code}\n' -X DELETE \
  -H "Authorization: Bearer $ADMIN" \
  http://127.0.0.1:3000/api/admin/users/$ALICE_ID/roles/DEPT_MANAGER
# 预期：204

curl -s -o /dev/null -w '%{http_code}\n' -X PATCH \
  -H "Authorization: Bearer $ALICE" \
  http://127.0.0.1:3000/api/bookings/$BOOKING/approve
# 预期：403
```

以上路由是本章新增的管理接口，需要 `@HttpCode(204)`。如果授权后仍是 403，先比对写入和删除的 key 是否一致。

最后确认缓存 TTL：

```bash
redis-cli GET rbac:user_roles:$ALICE_ID
# 预期：["DEPT_MANAGER"]，撤销后应为 [] 或 key 不存在

redis-cli TTL rbac:user_roles:$ALICE_ID
# 预期：0 < TTL ≤ 60

redis-cli TTL rbac:graph
# 预期：0 < TTL ≤ 600
```

TTL 返回 `-1` 表示 key 被写成永久，精确失效漏一次就会永久错下去。返回 `-2` 表示 key 不存在，授权后立刻看到 `-2`，要检查缓存是不是又被删了一次。

RBAC 仍然回答不了对象归属和条件授权。`booking:read:any` 通过不代表能读这一条，service 里的归属校验还要保留。部门管理员只能看本部门，要把范围写进 `WHERE`。金额阈值、时间段、导出次数属于 ABAC（Attribute-Based Access Control，基于属性的访问控制）和策略层，不该继续往角色表里塞。

<!-- chapter-nav:start -->
---

← [09.04 基于 ACL 实现权限控制](04-基于ACL实现权限控制.md) · [返回教程目录](../../README.md) · [09.06 基于 access token 与 refresh token 的登录续期](06-基于access_token和refresh_token的登录续期.md) →
<!-- chapter-nav:end -->
