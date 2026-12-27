# Guard 守卫

会议室详情可以匿名浏览。

创建、删除会议室只允许管理员。

预订列表只允许已登录用户。

这些规则都在控制器执行前判断，因此都适合放在守卫里。

守卫通过时返回 `true`，拒绝时抛出 401 或 403。

401 表示“还没有登录”，403 表示“身份有效，但权限不够”。

## 先认证，再授权

先写一个最小身份守卫。

为了专注讲流程，这里把令牌直接映射成角色。

真实令牌校验放在后面的认证章节。

```ts
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

interface AuthenticatedRequest {
  headers: Record<string, string | undefined>;
  user?: { role: 'user' | 'admin' };
}

@Injectable()
export class AuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>();
    const token = request.headers.authorization?.slice(7);

    if (!token) {
      throw new UnauthorizedException('请先登录');
    }

    request.user = {
      role: token === 'admin' ? 'admin' : 'user',
    };
    return true;
  }
}
```

这段守卫只负责确认令牌存在，并把用户身份挂到请求对象上。

它没有检查具体业务权限。

接下来让角色守卫读取第 2 章定义的 `@Roles()` 元数据。

```ts
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<string[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!roles) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>();

    if (!request.user) {
      throw new UnauthorizedException('请先登录');
    }

    if (!roles.includes(request.user.role)) {
      throw new ForbiddenException('需要管理员权限');
    }

    return true;
  }
}
```

上面的角色守卫先读声明，再读当前用户。

没有角色声明时直接放行。

用户存在但角色不在允许列表时抛出 403。

![守卫在中间件之后、管道之前执行](../../assets/0307-1-guard-position.svg)

*图 5-1：守卫位于中间件之后、参数管道之前，因此未登录请求不会先收到 400。来源：原教程仓库既有本地示意图。*

把两个守卫按认证、授权的顺序挂到控制器：

```ts
@Controller('admin/rooms')
@UseGuards(AuthGuard, RolesGuard)
export class AdminRoomsController {
  @Post()
  @Roles('admin')
  create() {
    return { created: true };
  }
}
```

这段声明先执行 `AuthGuard`，再执行 `RolesGuard`。

如果把顺序反过来，角色守卫会读到尚未写入的 `request.user`。

结果通常是未登录请求被当成普通运行时错误，返回 500 而不是 401。

恢复时让 `AuthGuard` 始终排在 `RolesGuard` 前面。

![守卫挂在方法、控制器或全局时作用范围不同](../../assets/0307-2-guard-scope.svg)

*图 5-2：作用域只决定守卫覆盖哪些路由，不改变认证和授权的先后关系。来源：原教程仓库既有本地示意图。*

## 守卫作用在哪些范围

`@UseGuards()` 可以挂在方法、控制器或全局。

挂在方法上只影响该方法，挂在控制器上影响该控制器的全部路由。

全局守卫通过 `APP_GUARD` 注册：

```ts
{
  provide: APP_GUARD,
  useClass: ThrottlerGuard,
}
```

这段 provider 会把守卫应用到整个应用。

但如果所有路由都要求登录，公开的会议室列表也会被拦住。

使用全局认证时，要配合 `@Public()` 元数据为公开接口开例外。

局部守卫适合只有一组接口需要特殊权限的场景。

守卫返回 `false` 会被 Nest 转成 403。

需要区分 401 和 403 时，明确抛出对应异常。

## 本章小结

你现在能用两个守卫分别处理身份确认和角色判断。

顺序决定未登录请求是否先得到 401，角色不足才是 403。

守卫只做放行判断，业务规则仍留在 Service。

下一节把读取 `request.user` 的重复代码收进参数装饰器。

## 参考链接

- [NestJS Guards](https://docs.nestjs.com/guards)
- [NestJS Authorization](https://docs.nestjs.com/security/authorization)
