# 装饰器组合、元数据与 Reflector

Nest 的装饰器都是依赖 `reflect-metadata` 实现的。
在写业务之前的入门章节里，我们看到 `@Controller`、`@Get`、`@Injectable` 似乎只是加在类和方法上的一行标记。
实际上，这些装饰器把信息写成了元数据。
应用启动和请求处理时，Nest 再通过 `Reflect` 的 metadata API 把信息读出来。

## SetMetadata 把信息写到哪里

Nest 提供了 `@SetMetadata()` 装饰器，可以给类、方法添加元数据：

```ts
import { SetMetadata } from '@nestjs/common';

@SetMetadata('roles', ['admin'])
@Get('reports')
findReports() {
  return this.reportsService.list();
}
```

这个装饰器的底层实现是 `Reflect.defineMetadata`。
它把 `roles` 这个 key 和 `['admin']` 这个值写在目标方法上。

![SetMetadata 的定义](../../assets/nest-ref/ea1b43eafee4.png)

*图 1：`@SetMetadata()` 接收元数据 key、value 和目标对象。*

![SetMetadata 调用 Reflect.defineMetadata](../../assets/nest-ref/10cd0ceeb5e0.png)

*图 2：Nest 把 `@SetMetadata()` 的调用转换成 `Reflect.defineMetadata()`。*

元数据不是业务数据，它不参与方法参数，也不会被直接返回给客户端。
它是一份随类或方法附着的说明，给容器、Guard、Interceptor 等读取者使用。
这样，路由处理和权限判断可以分开写。

## 用 Reflector 读取元数据

Nest 在运行时提供了 `Reflector`。
它封装了 `Reflect.getMetadata`，并且支持同时检查类和 handler：

```ts
import { Injectable, Reflector, CanActivate, ExecutionContext } from '@nestjs/common';

export const ROLES_KEY = 'roles';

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

    const request = context.switchToHttp().getRequest();
    return roles.includes(request.user?.role);
  }
}
```

`reflector.getAllAndOverride()` 按传入数组的顺序查找。
它先看当前 handler 上有哪些 `roles`，找不到再看 Controller 上的 `roles`。
前面的结果会覆盖后面的结果。

![在 Guard 和 Interceptor 中读取元数据](../../assets/nest-ref/d6a63d5bb6be.png)

*图 3：装饰器写入元数据，Guard 和 Interceptor 在请求到达时读取。*

如果只检查 Handler，写成：

```ts
const roles = this.reflector.get<string[]>(
  ROLES_KEY,
  context.getHandler(),
);
```

那么写在 Controller 上的默认角色规则不会被读到。
当项目里同时允许类级别和方法级别的权限声明时，应该使用 `getAllAndOverride()` 并明确两个目标的顺序。

## 把装饰器组合成业务声明

每次在路由上写 `@SetMetadata('roles', ['admin'])` 会把字符串散落在业务代码里。
可以定义一组语义明确的装饰器：

```ts
import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: string[]) =>
  SetMetadata(ROLES_KEY, roles);
```

路由代码就变成：

```ts
@Roles('admin')
@Get('reports')
findReports() {
  return this.reportsService.list();
}
```

`@Roles()` 返回的仍然是 `SetMetadata` 的装饰器。
它没有额外运行逻辑，只是把 `'roles'` 这个 key 固定下来，并通过参数列表表达业务含义。
类似地，可以组合 `@Public()`、`@RequirePermission()`、`@Audit()`。

装饰器的组合顺序也会影响元数据。
如果两个装饰器写同一个 key，后执行的装饰器会覆盖前面的值。
项目里最好把元数据 key 集中在常量文件里。
不要让一个 Guard 读 `roles`，另一个 Guard 读 `Role`，最后才发现大小写不一致。

## 元数据读取失败的排查

最常见的问题是 Guard 读不到元数据。
先检查三处：装饰器是否真的加在了会被匹配的目标上、key 是否一致、读取时传入的是 handler 还是类。
如果写成了：

```ts
this.reflector.get(ROLES_KEY, context.getClass());
```

那么只写在方法上的 `@Roles()` 不会被看到。
如果方法上写了 `@Roles('admin')`，Controller 上又写了 `@Roles('member')`，`getAllAndOverride` 的数组顺序会决定最终结果。

恢复办法是先把读取目标打印出来，确认 `context.getHandler()` 和 `context.getClass()` 对应哪个类、哪个方法。
再检查 `getAllAndOverride` 的两个目标顺序是否和业务约定一致。
不要为了“先跑起来”把所有元数据都写在同类上，否则单个接口的权限差异会丢失。

元数据是 Nest 依赖注入和 AOP 的共同基础。
下一章继续看 `ArgumentsHost` 和 `ExecutionContext`，它们在 Guard、Filter 和 Interceptor 里承担不同的上下文读取职责。
