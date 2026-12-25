# 第 27 章 Guard 守卫

## GUARD 怎样读取路由元数据

角色权限常写成装饰器：

```ts
import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: string[]) =>
  SetMetadata(ROLES_KEY, roles);
```

控制器方法：

```ts
@Post()
@Roles('ADMIN')
createRoom(@Body() input: CreateRoomInput) {
  return this.roomsService.create(input);
}
```

守卫使用 `Reflector` 读取元数据：

```ts
import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from './roles.decorator.js';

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
      user?: { role?: string };
    }>();
    const currentRole = request.user?.role;

    if (!currentRole || !roles.includes(currentRole)) {
      throw new ForbiddenException('没有执行该操作的权限');
    }

    return true;
  }
}
```

`getAllAndOverride()` 先查方法，再查控制器类。

方法上写了更具体的角色，就覆盖类上的默认声明。

`ExecutionContext` 除了请求对象，还能取得当前类和当前方法引用。

这就是装饰器与守卫共享元数据的连接点。

这个最小守卫假设认证组件已经把 `request.user` 写入请求。

真实项目使用官方认证包时，不为每个接口再手写一套 token 解析。

后面的授权章会使用官方策略抽象，但读取元数据的原理相同。

![守卫先读取方法或类上的元数据，再决定是否允许进入后续管道和控制器](../../assets/0202-1-lifecycle-timeline.svg)

*图 01.07-2：请求生命周期按固定顺序执行；守卫位于中间件之后、拦截器进入逻辑之前，并可用元数据判断当前路由。*

## 细讲：03.07 守卫：一个判断，挂到所有控制器

不带 `Authorization` 请求 `/secure/admin`，接口返回 401：


```text
HTTP/1.1 401 Unauthorized
Content-Type: application/json; charset=utf-8
Content-Length: 66

{"message":"请先登录","error":"Unauthorized","statusCode":401}
```

带上 `Authorization: Bearer user` 再请求同一个接口，返回 403：


```text
HTTP/1.1 403 Forbidden
Content-Type: application/json; charset=utf-8
Content-Length: 70

{"message":"需要角色：admin","error":"Forbidden","statusCode":403}
```

换成 `Bearer admin`，同一个接口返回 200。
401 是“没登录”，403 是“登录了但角色不够”。
这两个判断拆成两个守卫，按顺序执行。

![](../../assets/0307-1-guard-position.svg)

守卫的返回值只有三种：放行、拒绝、交给下一个守卫：

![](../../assets/p1-022-01.png)

`canActivate()` 返回 `true`，请求继续。
返回 `false`，Nest 直接回 403。
抛异常时，交给异常过滤器处理。

多个守卫会按挂载顺序执行：

![](../../assets/p1-022-02.png)

前一个不通过，后面的守卫不会执行。
所以“先登录、再判角色”的顺序不能反过来。

### 先写登录守卫

`meeting-api/src/dev/auth.guard.ts`

```ts
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { NodeRequest } from '@nestjs/platform-node';

type RequestWithUser = NodeRequest & {
  user?: { role: string };
};

@Injectable()
export class AuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const token = request.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) {
      throw new UnauthorizedException('请先登录');
    }
    request.user = { role: token };
    return true;
  }
}
```

这段守卫只做登录判断。
它从 `Authorization` 头里取出 token。
没有 token 就抛 `UnauthorizedException`，Nest 返回 401。
有 token 就把用户挂到 `request.user`，再返回 `true`。

这里把 token 直接当成角色用，只为了演示守卫顺序。
真实项目要先验签，再从数据库或令牌里取角色。
验签失败也要抛 401，不要返回 `false`。

### 再写角色守卫

`meeting-api/src/dev/role.guard.ts`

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

type RequestWithUser = NodeRequest & {
  user?: { role: string };
};

@Injectable()
export class RoleGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles?.length) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    if (!request.user || !roles.includes(request.user.role)) {
      throw new ForbiddenException(`需要角色：${roles.join(', ')}`);
    }
    return true;
  }
}
```

这段守卫复用 03.06 的 `@Roles()`。
它从 `request.user` 里取角色，再和元数据比较。
角色不够就抛 `ForbiddenException`，Nest 返回 403。

两个守卫的顺序不能反。
`AuthGuard` 先执行，负责写入 `request.user`。
`RoleGuard` 后执行，才能读到用户。

挂到控制器上：

`meeting-api/src/dev/secure-demo.ts`

```ts
import { Controller, Get, Module, UseGuards } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  NestNodeApplication,
  NodeAdapter,
} from '@nestjs/platform-node';
import { Roles } from '../common/roles.decorator.js';
import { AuthGuard } from './auth.guard.js';
import { RoleGuard } from './role.guard.js';

@Controller('secure')
@UseGuards(AuthGuard, RoleGuard)
class SecureController {
  @Get('admin')
  @Roles('admin')
  admin() {
    return { route: 'secure/admin' };
  }

  @Get('user')
  @Roles('user', 'admin')
  user() {
    return { route: 'secure/user' };
  }
}

@Module({ controllers: [SecureController] })
class DemoModule {}

async function bootstrap() {
  const app = await NestFactory.create<NestNodeApplication>(
    DemoModule,
    new NodeAdapter(),
  );
  await app.listen(3107);
}
await bootstrap();
```

这段模块代码把两个守卫挂在控制器上。
`@UseGuards(AuthGuard, RoleGuard)` 按书写顺序执行。

执行：

```bash
pnpm build
node dist/dev/secure-demo.js
```

这段命令先编译，再启动守卫示例。


```text
Mapped {/secure/admin, GET} route
Nest application successfully started
```

四个请求的结果：

| 请求 | `Authorization` | 结果 |
| --- | --- | --- |
| `GET /secure/admin` | 无 | 401，`请先登录` |
| `GET /secure/admin` | `Bearer user` | 403，`需要角色: admin` |
| `GET /secure/user` | `Bearer user` | 200，`{"route":"secure/user"}` |
| `GET /secure/admin` | `Bearer admin` | 200，`{"route":"secure/admin"}` |

第一行说明请求没有进入角色守卫。
第二行说明登录成功，但角色不够。
第三行说明 `@Roles('user', 'admin')` 允许两种角色。

### 挂在哪个层级

方法级只保护一个接口：

`meeting-api/src/dev/rooms.controller.ts`（节选）

```ts
import { Controller, Delete, Param, UseGuards } from '@nestjs/common';
import { AuthGuard } from './auth.guard.js';

@Controller('rooms')
export class RoomsController {
  @UseGuards(AuthGuard)
  @Delete(':id')
  remove(@Param('id') id: string) {
    return { id };
  }
}
```

这段代码只让删除接口经过 `AuthGuard`。
其他接口不受影响。

控制器级保护整个控制器：

`meeting-api/src/dev/secure.controller.ts`（节选）

```ts
import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuthGuard } from './auth.guard.js';
import { RoleGuard } from './role.guard.js';

@Controller('secure')
@UseGuards(AuthGuard, RoleGuard)
export class SecureController {
  @Get('admin')
  admin() {
    return { route: 'secure/admin' };
  }
}
```

这段代码让控制器里的所有接口都先过两个守卫。

![](../../assets/0307-2-guard-scope.svg)

全局级用 `APP_GUARD` 注册：


```ts
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './auth.guard.js';
import { RoleGuard } from './role.guard.js';

@Module({
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RoleGuard },
  ],
})
export class AppModule {}
```

这段注册代码让两个守卫进入依赖注入容器。
全局守卫默认保护所有接口。
登录、健康检查、公开文档要显式放行。

不要用 `app.useGlobalGuards(new AuthGuard())`。
手工 `new` 出来的实例拿不到容器里的 `Reflector`、`AuthService`。

公开接口用 `@Public()` 标记：

`meeting-api/src/common/public.decorator.ts`

```ts
import { SetMetadata } from '@nestjs/common';

export const Public = () => SetMetadata('public', true);
```

这段代码只写入一条 `public: true` 元数据。
它不做判断，判断仍然在守卫里。

`meeting-api/src/auth/auth.controller.ts`（节选）

```ts
import { Controller, Post } from '@nestjs/common';
import { Public } from '../common/public.decorator.js';

@Controller('auth')
export class AuthController {
  @Public()
  @Post('login')
  login() {
    return { token: 'demo' };
  }
}
```

这段代码让登录接口跳过全局登录守卫。

`AuthGuard` 加一个 `Reflector`，并在开头读 `public` 标记：

```diff
 import {
   CanActivate,
   ExecutionContext,
   Injectable,
   UnauthorizedException,
 } from '@nestjs/common';
+import { Reflector } from '@nestjs/core';
 import type { NodeRequest } from '@nestjs/platform-node';

 @Injectable()
 export class AuthGuard implements CanActivate {
+  constructor(private readonly reflector: Reflector) {}
+
   canActivate(context: ExecutionContext): boolean {
+    const isPublic = this.reflector.getAllAndOverride<boolean>('public', [
+      context.getHandler(),
+      context.getClass(),
+    ]);
+    if (isPublic) {
+      return true;
+    }
+
     const request = context.switchToHttp().getRequest<RequestWithUser>();
```

这段改动让公开接口在登录判断之前返回。

`getAllAndOverride` 先看方法，再看控制器。

### 守卫不该做什么

守卫只回答“能不能进”。
它不写业务数据，也不替代服务层。

判断“这个预订是不是你的”需要先查数据库。
查询放在服务层，守卫只判断当前用户有没有进入接口的资格。

守卫也不应该直接写响应。
要拒绝请求就抛 `UnauthorizedException` 或 `ForbiddenException`。
写响应会让后面的拦截器和异常过滤器失效。


不带 `Authorization` 返回 401，角色不够返回 403。
`AuthGuard` 先判断有没有登录，`RoleGuard` 再判断能不能进。
方法、控制器和全局三种挂载方式，影响范围依次变大；全局守卫用 `APP_GUARD` 注册。

下一节把重复的 `request.user` 取值收进一个参数装饰器。

## 本章小结

本章围绕“Guard 守卫”展开，依次讲清：GUARD 怎样读取路由元数据。

## 参考链接

- [NestJS Middleware](https://docs.nestjs.com/middleware)
- [NestJS Guards](https://docs.nestjs.com/guards)
- [NestJS Interceptors](https://docs.nestjs.com/interceptors)
- [NestJS Pipes](https://docs.nestjs.com/pipes)
- [NestJS Exception Filters](https://docs.nestjs.com/exception-filters)
- [NestJS Execution Context](https://docs.nestjs.com/fundamentals/execution-context)
- [NestJS Request Lifecycle](https://docs.nestjs.com/faq/request-lifecycle)
- [Nest 守卫](https://docs.nestjs.com/guards)：`CanActivate` 接口和控制器级绑定。

---

← [第 26 章 Metadata 与 Reflector](26-Metadata与Reflector.md) · [返回教程目录](../../README.md) · [第 28 章 自定义参数装饰器](28-自定义参数装饰器.md) →
