# RBAC、Policy 与资源级授权

角色能回答“这个人是不是管理员”，却不能独自回答“他能不能取消这条预订”。

普通用户需要取消自己的预订，管理员可以取消任何预订，审计员可以查看但不能修改。

这就要把角色检查和具体资源记录放进同一个授权判断。

![身份认证后先检查角色能力，再检查资源归属](../../assets/46-rbac-policy.png)

*图 1：认证确定用户，路由能力检查角色，Service 加载记录后再检查归属。*

## 路由级能力

沿用 `@nestjs/authorization` 的 `@Policy()` 与 `@Can()`：

```ts
@Policy()
export class BookingPolicy {
  list(user: AuthUser | null): boolean {
    return user !== null;
  }

  view(user: AuthUser | null, booking: BookingRow): boolean {
    return user?.role === Role.ADMIN ||
      (user !== null && booking.userId === user.id);
  }

  cancel(user: AuthUser | null, booking: BookingRow): boolean {
    return this.view(user, booking) && booking.status !== 'CANCELLED';
  }
}
```

路由上声明不会依赖具体记录的能力：

```ts
@Get('mine')
@Can(BookingPolicy, 'list')
mine(@CurrentUser() user: AuthUser) {
  return this.bookings.listByUser(user.id);
}
```

## 资源级检查读数据库里的 owner

创建、取消和查看单条记录时，Service 先查记录，再调用授权服务：

```ts
const booking = await this.db.orm.public.Booking.where({ id }).first();
if (!booking) throw new NotFoundException('预订不存在');
await this.authorization.authorize(BookingPolicy, 'cancel', user, booking);
```

归属只看数据库记录里的 `userId`，不能相信请求体里传来的 `userId`。

管理员绕过的是“归属”限制，不是数据存在性检查；不存在的预订仍然返回 404。

![资源级授权与角色、记录字段的关系](../../assets/20-auth-flow.png)

*图 2：登录产生身份，授权策略读取身份和记录字段，最后决定放行或拒绝。*

## 常见失败与恢复

把归属判断放在 Controller 的 `if` 中，新增接口时很容易漏掉；让所有单条记录操作都经过同样的 Service。

普通用户拿到别人的 id 时应该得到 403 或 404，绝不能返回记录内容。

缓存权限结果时要把用户角色和记录归属的变化包含进去，最简单可靠的做法是在资源变化后失效缓存。

## 本章小结

RBAC 管理角色能力，Policy 把能力和资源字段组合起来。

路由级判断放在守卫，需要记录才能判断的规则放在 Service。

## 参考链接

- [NestJS Authorization](https://docs.nestjs.com/security/authorization)

- [OWASP Broken Access Control](https://owasp.org/Top10/A01_2021-Broken_Access_Control/)
