# 第 26 章 Metadata 与 Reflector

## `Reflector` 如何沿调用链取元数据

`Reflector` 提供几个常用方法：

| 方法 | 取值规则 |
| --- | --- |
| `get(key, target)` | 从单个目标读取 |
| `getAll(key, targets)` | 返回多个目标中读到的全部值 |
| `getAllAndMerge(key, targets)` | 合并数组或对象结果 |
| `getAllAndOverride(key, targets)` | 第一个有值的定义覆盖后面的值 |

目标通常包含 `context.getHandler()` 和 `context.getClass()`。

方法级元数据比类级更具体。

`getAllAndOverride` 的参数数组顺序决定谁优先。

让方法覆盖类，就把 handler 放在 class 前面。

这个机制用于认证的 `@Public()`、授权的 `@Policy()` 和文档元数据。

读取元数据只是判断的一部分。

守卫仍要验证当前用户身份。

只在路由上写了角色，不等于用户真的拥有角色。

## `Reflector`：读取方法上的标记

先看最直接的内置元数据 API：

```ts
import { SetMetadata } from '@nestjs/common';

@Post()
@SetMetadata('roles', ['admin'])
createBooking() {
  return this.bookingsService.create();
}
```

`@SetMetadata('roles', ['admin'])` 把 `'roles'` 这个键写到了方法上。

读取它需要注入 `Reflector`：

```ts
import { Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

@Injectable()
export class RolesGuard {
  constructor(private readonly reflector: Reflector) {}
}
```

`Reflector` 来自 `@nestjs/core`。

在守卫里读取：

```ts
const roles = this.reflector.get<string[]>(
  'roles',
  context.getHandler(),
);
```

第一个参数是元数据键，第二个参数是目标（方法或类）。

`get()` 只读取传入的那个目标，找不到时返回 `undefined`。

也可以读取类级元数据：

```ts
const classRoles = this.reflector.get<string[]>(
  'roles',
  context.getClass(),
);
```

类级标记适合给整个 Controller 一个默认值。

例如 `@Controller('admin')` 上写 `@SetMetadata('roles', ['admin'])`，所有方法默认都要求管理员。

## 用 `Reflector.createDecorator()` 创建强类型装饰器

直接写字符串键容易出现拼写错误。

`Reflector.createDecorator<T>()` 创建一个带类型的装饰器：

```ts
import { Reflector } from '@nestjs/core';

export const Roles = Reflector.createDecorator<string[]>();
```

使用时传入 `string[]`：

```ts
@Post()
@Roles(['admin'])
createBooking() {
  return this.bookingsService.create();
}
```

读取时把装饰器本身当作键：

```ts
const roles = this.reflector.get(
  Roles,
  context.getHandler(),
);
```

此时 `roles` 被推断为 `string[] | undefined`。

装饰器引用代替了字符串，因此重命名或重构时编译器能帮忙检查。

如果装饰器需要接收多个独立参数，例如 `@Roles('admin', 'manager')`，用下面的工厂写法更顺手：

```ts
import { SetMetadata } from '@nestjs/common';

export const Roles = (...roles: string[]) =>
  SetMetadata('roles', roles);
```

这种写法底层仍然是 `SetMetadata`，但调用处可以传任意数量的角色。

## `getAllAndOverride` 与 `getAllAndMerge`

同一个标记可能同时出现在类和方法上。

类上是默认值，方法是例外，这种情况用“覆盖”：

```ts
@Roles(['user'])
@Controller('bookings')
export class BookingsController {
  @Post()
  @Roles(['admin'])
  createBooking() {
    return this.bookingsService.create();
  }
}
```

读取：

```ts
const roles = this.reflector.getAllAndOverride(Roles, [
  context.getHandler(),
  context.getClass(),
]);
```

`getAllAndOverride` 按数组顺序检查，返回第一个已定义的值。

方法在前、类在后，所以这里得到 `['admin']`。

顺序写反，方法上的限制就永远覆盖不了类。

另一种语义是“合并”：

```ts
const roles = this.reflector.getAllAndMerge(Roles, [
  context.getHandler(),
  context.getClass(),
]);
```

`getAllAndMerge` 会把数组拼接、把对象浅合并。

结果是 `['admin', 'user']`，顺序与目标数组一致。

它适合“叠加权限”的场景，不适合“方法覆盖默认值”的场景。

把这两种语义记清楚，可以避免一半权限检查悄悄失效。

![Reflector 读取方法级与类级元数据时，覆盖和合并是两种不同语义](../../assets/0306-1-reflector-priority.svg)

*图 01.08-3：`get()` 只看一个目标；`getAllAndOverride` 方法优先；`getAllAndMerge` 按顺序拼接或浅合并。*

`getAll` 也会返回各目标上的值，但它不做合并，返回的是一个值数组。

需要同时看每个目标写了什么时使用 `getAll`。

需要直接得到一个最终结果时，使用后两个方法。

在会议室项目里，角色守卫可以写成：

```ts
import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Roles } from './roles.decorator.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride(Roles, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!required || required.length === 0) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>();
    const user = request.user;
    if (!user) {
      throw new ForbiddenException('缺少用户身份');
    }

    const allowed = required.some((role) =>
      user.roles.includes(role),
    );
    if (!allowed) {
      throw new ForbiddenException('角色不足');
    }
    return true;
  }
}
```

守卫只做判断，不修改请求。

认证守卫先设置 `request.user`，角色守卫再读取它。

两个守卫的注册顺序要与数据流方向一致。

## 细讲：03.06 方法上的标记，守卫怎么读

给 `/admin/rooms` 带上 `x-user-role: user`，接口返回 403：


```text
HTTP/1.1 403 Forbidden
Content-Type: application/json; charset=utf-8
Content-Length: 70

{"message":"需要角色：admin","error":"Forbidden","statusCode":403}
```

换成 `x-user-role: admin`，同一个接口返回 200。
差别不在请求体，而在方法上写了 `@Roles('admin')`。

这层信息叫元数据（metadata）。
它不承载请求数据。它挂在类或方法上，用来放说明。

Reflect 提供读写对象属性的能力：

![](../../assets/p1-021-01.png)

元数据 API 在此基础上多存了一层键值：

![](../../assets/p1-021-02.png)

装饰器负责写，Reflector 负责读。
请求进来时，守卫按同一个键把值取出来。

### 先把角色写到方法上

`meeting-api/src/common/roles.decorator.ts`

```ts
import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);
```

这段代码只定义一个装饰器工厂。

`SetMetadata()` 把一个键值对挂到类或方法上。
这里键是 `'roles'`，值是角色数组。

`@Roles('admin')` 不是权限判断。
它在类定义时写一条元数据，真正读取这条元数据的是守卫。

控制器这样用：

`meeting-api/src/dev/roles-demo.ts`

```ts
import { Controller, Get, Module, UseGuards } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  NestNodeApplication,
  NodeAdapter,
} from '@nestjs/platform-node';
import { Roles } from '../common/roles.decorator.js';
import { MergeRolesGuard } from './merge-roles.guard.js';
import { RolesGuard } from './roles.guard.js';

@Controller('admin')
@UseGuards(RolesGuard)
@Roles('user')
class AdminController {
  @Get('rooms')
  @Roles('admin')
  rooms() {
    return { route: 'admin/rooms' };
  }

  @Get('public')
  publicRoute() {
    return { route: 'admin/public' };
  }
}

@Controller('merge')
@UseGuards(MergeRolesGuard)
@Roles('user')
class MergeController {
  @Get('rooms')
  @Roles('admin')
  rooms() {
    return { route: 'merge/rooms' };
  }
}

@Module({ controllers: [AdminController, MergeController] })
class DemoModule {}

async function bootstrap() {
  const app = await NestFactory.create<NestNodeApplication>(
    DemoModule,
    new NodeAdapter(),
  );
  await app.listen(3106);
}
await bootstrap();
```

这段模块代码注册了两个控制器。
`AdminController` 用覆盖语义，`MergeController` 用合并语义。
两个控制器都有一条类级 `@Roles('user')`。
`rooms()` 上又写了一条方法级 `@Roles('admin')`。

### 守卫怎么读出来

`meeting-api/src/dev/roles.guard.ts`

```ts
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { NodeRequest } from '@nestjs/platform-node';
import { ROLES_KEY } from '../common/roles.decorator.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles?.length) {
      return true;
    }

    const request = context.switchToHttp().getRequest<NodeRequest>();
    const role = request.headers['x-user-role'];
    if (typeof role !== 'string' || !roles.includes(role)) {
      throw new ForbiddenException(`需要角色：${roles.join(', ')}`);
    }
    return true;
  }
}
```

这段守卫先读元数据，再判断请求头里的角色。

`Reflector` 由构造器注入。
`getAllAndOverride()` 先看方法，再看控制器。
方法上有 `@Roles('admin')`，就用 `['admin']`。
方法上没有标记时，才回退到类上的 `['user']`。

启动服务：

```bash
pnpm build
node dist/dev/roles-demo.js
```

这段命令先编译，再启动角色示例。


```text
Mapped {/admin/rooms, GET} route
Mapped {/admin/public, GET} route
Nest application successfully started
```

`rooms()` 要求 `admin`，`publicRoute()` 只要求类级的 `user`。
三个请求的结果：

| 请求 | `x-user-role` | 结果 |
| --- | --- | --- |
| `GET /admin/rooms` | `user` | 403，提示需要 `admin` |
| `GET /admin/rooms` | `admin` | 200，返回 `{"route":"admin/rooms"}` |
| `GET /admin/public` | `user` | 200，返回 `{"route":"admin/public"}` |

第二行能通过，因为方法级 `@Roles('admin')` 覆盖了类级 `@Roles('user')`。
第三行能通过，因为 `publicRoute()` 没有方法级标记，守卫回退到类级。

### 覆盖还是合并

`getAllAndMerge()` 不覆盖，它把两边的数组拼起来。

`meeting-api/src/dev/merge-roles.guard.ts`

```ts
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../common/roles.decorator.js';

@Injectable()
export class MergeRolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndMerge<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    console.log('[merge] roles:', JSON.stringify(roles));
    return true;
  }
}
```

这段守卫只打印合并结果，不判断权限。

请求 `/merge/rooms` 后，日志是：


```text
[merge] roles: ["admin","user"]
```

顺序和方法参数一致：先方法，后控制器。
方法级 `['admin']` 在前，类级 `['user']` 在后。

![](../../assets/0306-1-reflector-priority.svg)

需要“方法覆盖类”时用 `getAllAndOverride()`。
需要“方法额外增加角色”时用 `getAllAndMerge()`。
两个方法都不会报错，选错只会得到另一套权限结果。

### 元数据不是请求数据

元数据在类定义时写入，所有请求共享。
它适合放角色、权限、缓存时间这类配置。
它不适合放当前用户、当前订单这类请求级数据。

把用户 ID 写进元数据，所有请求都会读到同一个值。
请求级数据放在 `request` 上，或者从服务层查。

这段守卫把“没有 `roles` 标记”当成公开接口。
如果键名写错，`getAllAndOverride()` 返回 `undefined`。
守卫会走 `if (!roles?.length) return true`，直接放行。
它不会报错，也不会提醒你少了一个标记。

所有接口都要求权限时，可以把默认分支改成拒绝。
这是设计选择，不是框架强制。


`@Roles('admin')` 在定义阶段把角色写进元数据，守卫用 `Reflector` 读出来。
方法级标记优先用 `getAllAndOverride()`，需要合并时用 `getAllAndMerge()`。
键名写错时守卫会静默放行，记得核对常量。

下一节看守卫的作用范围。
同一个守卫挂在方法、控制器和全局时，执行顺序和影响范围不一样。

## 本章小结

本章围绕“Metadata 与 Reflector”展开，依次讲清：`Reflector` 如何沿调用链取元数据、`Reflector`：读取方法上的标记、用 `Reflector.createDecorator()` 创建强类型装饰器、`getAllAndOverride` 与 `getAllAndMerge`。


参数装饰器把请求取值集中到一个可复用的声明上，自定义参数同样经过管道，但需要通过 `validateCustomDecorators` 明确打开校验。`ExecutionContext` 在 `ArgumentsHost` 的基础上提供 `getClass()` 与 `getHandler()`，让守卫和拦截器能够读取当前处理器的身份。`Reflector` 负责按类或方法读取元数据，`getAllAndOverride` 由方法覆盖类，`getAllAndMerge` 按顺序合并。`DiscoveryService` 用于框架级扫描，能发现全应用的 Provider、Controller 与装饰器元数据，但不应替代正常的构造器注入。

## 参考链接

- [NestJS Middleware](https://docs.nestjs.com/middleware)
- [NestJS Guards](https://docs.nestjs.com/guards)
- [NestJS Interceptors](https://docs.nestjs.com/interceptors)
- [NestJS Pipes](https://docs.nestjs.com/pipes)
- [NestJS Exception Filters](https://docs.nestjs.com/exception-filters)
- [NestJS Execution Context](https://docs.nestjs.com/fundamentals/execution-context)
- [NestJS Request Lifecycle](https://docs.nestjs.com/faq/request-lifecycle)
- [NestJS Custom decorators](https://docs.nestjs.com/custom-decorators)
- [NestJS Execution context](https://docs.nestjs.com/fundamentals/execution-context)
- [NestJS Discovery service](https://docs.nestjs.com/fundamentals/discovery-service)
- [Reflector](https://docs.nestjs.com/fundamentals/execution-context)：读取装饰器写入的元数据。
- [reflect-metadata](https://github.com/rbuckton/reflect-metadata)：`Reflect.defineMetadata()` 和 `getMetadata()` 的实现库。

---

← [第 25 章 ArgumentsHost 与 ExecutionContext](25-ArgumentsHost与ExecutionContext.md) · [返回教程目录](../../README.md) · [第 27 章 Guard 守卫](27-Guard守卫.md) →
