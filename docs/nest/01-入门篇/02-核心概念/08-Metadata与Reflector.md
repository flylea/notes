# 02.08 Metadata 与 Reflector

守卫要知道“这个接口需要什么角色”。角色信息不能写在请求体里，也不该在每个守卫里硬编码。更合适的做法，是把标记贴在控制器或方法上，运行时再读出来。

Nest 用元数据（metadata）存这类标记。`Reflector` 负责从当前控制器和方法上读取它。

![图 02.08-1 方法级元数据覆盖类级元数据，合并与覆盖是两种语义](../../assets/0208-1-reflector-priority.svg)

> **图 02.08-1** `getAllAndOverride` 先看方法再看控制器，方法有值就覆盖类上的默认值；`getAllAndMerge` 则会把数组拼起来。

## 先把标记贴上去


```ts
export const Roles = (...roles: string[]) =>
  SetMetadata('roles', roles);
```

`SetMetadata` 把一个键值对挂到类或方法上。这里键是 `roles`，值是角色数组。

使用方法：


```ts
@Roles('ADMIN')
@Delete(':id')
remove(@Param('id') id: string) {}
```

`@Roles('ADMIN')` 不是权限判断本身，它只是把一个键值对写到方法元数据里。真正读取这条元数据的是守卫。

## 在守卫里读出来


```ts
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<string[]>('roles', [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!roles?.length) return true;

    const request = context.switchToHttp().getRequest<NodeRequest & { user: User }>();
    return roles.includes(request.user.role);
  }
}
```

`getAllAndOverride` 先看方法，再看控制器。方法上写了 `@Roles('ADMIN')`，就用方法上的值；方法没写，才看控制器。这个顺序适合“控制器默认角色，方法覆盖例外”的场景。

`getAllAndMerge` 会把两边的数组合并。需要“方法额外增加角色”时用它，不要用覆盖。

## 元数据不是请求数据

元数据在类定义时写入，所有请求共享。它适合放角色、权限、缓存时间这类配置，不适合放当前用户、当前订单这类请求级数据。

把用户 ID 写进元数据，所有请求都会读到同一个值。请求级数据放在 `request` 上，或者从服务层查。

## 常见错误

守卫里读不到 `roles`，先确认装饰器是不是贴在当前方法或控制器上，再确认键名一致。`SetMetadata('role', ...)` 和 `getAllAndOverride('roles', ...)` 不是同一个键。

控制器和方法都有标记时，先想清楚要覆盖还是合并。默认用 `getAllAndOverride`，需要累加时再用 `getAllAndMerge`。

`Reflector` 必须通过构造器注入。手工 `new RolesGuard()` 时没有容器提供它，守卫会在启动或首次请求时报错。

## 你现在能做什么

- 用 `SetMetadata` 给控制器或方法加标记
- 用 `Reflector` 在守卫里读取标记
- 区分覆盖和合并
- 判断什么数据该放元数据，什么数据该放请求

下一节看两个服务互相依赖时，循环是怎么形成的，以及怎么拆掉。

<!-- chapter-nav:start -->
---

← [02.07 自定义装饰器](07-自定义装饰器.md) · [返回教程目录](../../README.md) · [02.09 循环依赖](09-循环依赖.md) →
<!-- chapter-nav:end -->
