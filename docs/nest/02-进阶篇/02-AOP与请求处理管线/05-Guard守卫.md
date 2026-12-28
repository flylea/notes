# Guard 守卫

Guard 是路由守卫的意思。
它可以用于在调用 Controller 之前判断权限，返回 `true` 或 `false` 来决定是否放行。

入门篇里的 `JwtAuth` 已经负责验证访问令牌，这一章在认证之后再加一层“这个用户能不能执行这个操作”的判断。

![Guard 在中间件之后、Pipe 之前执行](../../assets/0307-1-guard-position.svg)

*图 1：Guard 先判断身份和权限，参数校验在它之后执行。*

## 先分清 401 和 403

401 和 403 表示不同的问题。
401 Unauthorized 表示没有提供有效身份，或者令牌已经过期。
403 Forbidden 表示身份有效，但当前用户没有执行该操作的权限。

会议室接口中，未登录用户尝试创建会议室，应当返回 401。
已经登录的普通成员尝试删除别人的会议室，应当返回 403。
这两个响应如果混在一起，客户端就无法判断应该跳转登录页，还是提示“没有权限”。

认证通常放在全局 Guard 中，例如 `@nestjs/authentication` 提供的全局守卫。
授权可以再写一个独立的 `RolesGuard` 或 `ResourceOwnerGuard`。

认证回答“你是谁”，授权回答“你能做什么”，两个职责分开更容易测试。

## 写一个角色守卫

先定义一个角色装饰器：

```ts
import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: string[]) =>
  SetMetadata(ROLES_KEY, roles);
```

再实现 `RolesGuard`：

```ts
import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from './roles.decorator.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const role = request.user?.role;
    return requiredRoles.includes(role);
  }
}
```

这段代码先从方法或 Controller 上读取 `roles` 元数据。
如果没有声明角色要求，直接放行。
如果声明了，就从 `request.user` 取出当前用户角色，判断角色是否在允许列表中。

`getAllAndOverride()` 会先读方法，再读 Controller，所以方法上的声明可以覆盖类上的默认策略。

在需要管理员权限的路由上加 `@Roles('admin')`：

```ts
@Roles('admin')
@Get('reports')
findReports() {
  return this.reportsService.list();
}
```

这段路由只对 `admin` 开放。
非管理员通过认证后访问它，Guard 返回 `false`，Nest 会返回 403。
没有登录的请求会在更早的认证守卫处返回 401，不会进入这个角色判断。

## 全局 Guard 为什么要用 Provider 注册

Guard 可以只挂在某个路由、某个 Controller 上，也可以全局启用：

```ts
app.useGlobalGuards(new RolesGuard());
```

这种方式手动 `new` 了一个 Guard 实例，它不在 IoC 容器里。
如果 `RolesGuard` 需要注入 `Reflector`、用户服务或配置服务，直接 `new` 就无法获得依赖。

更常见的全局注册方式是在 `AppModule` 里使用 `APP_GUARD`：

```ts
import { APP_GUARD } from '@nestjs/core';
import { RolesGuard } from './common/roles.guard.js';

@Module({
  providers: [
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AppModule {}
```

用 Provider 方式声明的 Guard 由 Nest 创建，可以正常注入依赖。
如果项目里有多个全局 Guard，它们的执行顺序和注册顺序有关。
通常把认证 Guard 放在授权 Guard 之前，保证角色判断拿得到 `request.user`。

![Guard 的作用范围](../../assets/0307-2-guard-scope.svg)

*图 2：方法、Controller 和全局 Guard 的作用范围不同，嵌套时按外层到内层执行。*

## 资源归属守卫

角色只能回答“是不是管理员”。
普通成员修改会议室、取消预订时，还要判断“这条资源是不是属于当前用户”。
这类判断需要访问 Service，因此 Guard 要注入业务依赖：

```ts
@Injectable()
export class BookingOwnerGuard implements CanActivate {
  constructor(
    private readonly bookings: BookingsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const bookingId = request.params.id;
    const userId = request.user?.id;

    if (!userId) {
      return false;
    }

    const booking = await this.bookings.findOne(bookingId);
    return booking.ownerId === userId;
  }
}
```

这段代码从路径参数取出预订编号，再查询预订所属用户。
如果当前用户不是预订人，返回 `false`。

注意查询不到资源时不要返回 `false` 了事。
如果资源不存在，返回 404 通常比 403 更准确。
所以更完整的 Guard 应当抛出 `NotFoundException`，让客户端知道请求的动作本身没有对象。

## 常见失败与恢复

角色 Guard 返回 `false`，接口返回 403，这说明认证已通过，但权限不足。
如果返回 401，说明认证守卫没有把用户放进 `request.user`。
先检查全局认证守卫的注册顺序，再检查角色字段名是否一致。

如果所有接口都返回 403，先检查 `getAllAndOverride()` 的目标顺序和 `@Roles()` 的写法。
把 Controller 上的默认角色误写成 `['admin']`，可能把普通成员全部挡住。

恢复时把公共权限放回明确的公开装饰器或默认策略，再给敏感接口单独加角色。

如果 Guard 里直接 `new RolesGuard()`，构造器依赖会变成 `undefined`。
恢复时改用 `APP_GUARD` 注册，或者在模块中把 Guard 作为 Provider 注册后再通过 `@UseGuards(RolesGuard)` 使用。

不要把权限判断塞进 Controller 方法内部，否则测试和复用都会变差。

下一章看 `createParamDecorator`，把请求对象里的用户信息提取成更清楚的参数装饰器。
