# 装饰器组合、元数据与 Reflector

管理员接口只允许 `admin` 调用。

直接把这个判断写进每个方法，会重复很多次。

你更希望方法只声明“需要管理员”，由一个守卫负责读取并执行。

方法上的声明不是业务数据，而是挂在类或函数上的附加说明。

这种附加说明叫元数据。

`@SetMetadata()` 负责写入，`Reflector` 负责读取。

## 写下一个角色要求

先约定一个不会重名的键，再封装成自己的装饰器。

`meeting-api/src/auth/roles.decorator.ts`

```ts
import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';

export const Roles = (...roles: string[]) =>
  SetMetadata(ROLES_KEY, roles);
```

这段代码把多个角色参数收成数组，并写到 `ROLES_KEY` 对应的元数据里。

调用时写：

```ts
@Roles('admin')
@Get('admin/reports')
report() {
  return { rooms: 3, bookings: 8 };
}
```

上面这个装饰器只保存 `['admin']`，它不检查当前用户。

真正执行检查的是另一个类。

可以在多个装饰器上叠加 `applyDecorators()`。

例如把角色要求、路由和 Swagger 说明组合成一个业务装饰器：

```ts
import { applyDecorators, Get } from '@nestjs/common';

export const AdminReport = () =>
  applyDecorators(
    Get('admin/reports'),
    Roles('admin'),
  );
```

这段代码把多个装饰器合并成一个入口。

它在运行时仍会分别写入路由和角色元数据。

## Reflector 读取类和方法上的元数据

`Reflector` 是 Nest 注入的读取工具。

查找角色时，先读方法，没有再读控制器类。

```ts
const roles = this.reflector.getAllAndOverride<string[]>(
  ROLES_KEY,
  [context.getHandler(), context.getClass()],
);
```

上面的调用顺序是先方法后类。

方法上写了 `@Roles('admin')` 时会覆盖类上的 `@Roles('user')`。

如果希望把两处角色合并，使用 `getAllAndMerge()`：

```ts
const roles = this.reflector.getAllAndMerge<string[]>(
  ROLES_KEY,
  [context.getHandler(), context.getClass()],
) ?? [];
```

这段代码会在两处都存在元数据时把它们拼在一起。

什么也没写时得到空数组，业务可以把它解释为“不限制角色”。

![Reflector 先读方法再读类，决定覆盖顺序](../../assets/0306-1-reflector-priority.svg)

*图 2-1：同一个 key 可以写在多个目标上，读取者必须明确选择目标顺序。来源：原教程仓库既有本地示意图。*

![装饰器写入元数据，守卫在运行时读取](../../assets/0302-1-decorator-readers.svg)

*图 2-2：装饰器在类定义阶段写入说明，守卫只在请求到达时读取。来源：原教程仓库既有本地示意图。*

## 守卫里使用元数据

下面的守卫读取角色，再从 `request.user` 取当前用户：

```ts
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<string[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!roles || roles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{
      user?: { role: string };
    }>();

    if (!request.user) {
      throw new UnauthorizedException('请先登录');
    }

    if (!roles.includes(request.user.role)) {
      throw new ForbiddenException(`需要角色：${roles.join(', ')}`);
    }

    return true;
  }
}
```

上面这段在没有角色声明时直接放行。

有声明但用户身份不存在时抛出 401。

身份存在但角色不在列表中时抛出 403。

如果误用 `reflector.get(ROLES_KEY, context.getHandler())`，类上的角色声明会被忽略。

结果是本来允许 `user` 的控制器也被当成“无需角色”，或反之出现 403。

恢复时改用 `getAllAndOverride()`，或者明确把声明移到方法上。

## 本章小结

你现在能用 `SetMetadata()` 写出可复用的装饰器。

`Reflector` 可以在请求阶段读取类与方法的元数据。

读取目标顺序决定谁覆盖谁，`getAllAndOverride()` 和 `getAllAndMerge()` 的语义不同。

下一节看守卫和过滤器拿到的 `ExecutionContext` 到底是什么。

## 参考链接

- [NestJS Execution context](https://docs.nestjs.com/fundamentals/execution-context)
- [NestJS Reflector](https://docs.nestjs.com/fundamentals/execution-context#reflection-and-metadata)
