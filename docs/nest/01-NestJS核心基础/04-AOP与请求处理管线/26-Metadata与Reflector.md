# 第 26 章 Metadata 与 Reflector

## 方法上的标记，守卫怎么读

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
它不承载请求数据。
它挂在类或方法上，用来放说明。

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

读完并跑过本章示例后，你应该能用 `Reflector` 读取方法、类和全局元数据，并解释优先级。

需要记住的边界是：元数据不会自动生效，必须有代码读取它。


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
