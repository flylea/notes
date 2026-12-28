# 装饰器组合、元数据与 Reflector

管理员接口只允许 `admin` 调用。

最直接的写法是在每个控制器方法里判断 `request.user.role`。

这样做会把同一段权限代码复制到每个管理员接口。

还有一种更清楚的写法。

控制器只声明“这个方法需要管理员”。

执行检查的组件读取这条声明，再决定是否放行。

这里出现了两个不同动作：声明要求和读取要求。

声明发生在类定义阶段，读取发生在请求到达时。

连接两个动作的信息叫元数据。

元数据是一组挂在类、方法或参数上的附加记录。

它不会成为业务对象的普通字段，也不会改变方法自身的实现。

`@SetMetadata()` 负责写入元数据。

`Reflector` 负责在守卫或拦截器里读取元数据。

## 写一个声明角色的装饰器

在 `meeting-api/src/auth/roles.decorator.ts` 中定义键和装饰器。

```ts
import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';
export type UserRole = 'user' | 'admin';

export const Roles = (...roles: UserRole[]) =>
  SetMetadata(ROLES_KEY, roles);
```

这段代码只创建一个装饰器工厂。

`ROLES_KEY` 是读写双方共同约定的键。

`Roles('admin')` 返回一个函数，这个函数会把 `['admin']` 写到目标对象上。

在控制器里使用方法装饰器。

```ts
import { Get, Controller } from '@nestjs/common';
import { Roles } from '../auth/roles.decorator.js';

@Controller('admin/reports')
export class ReportsController {
  @Roles('admin')
  @Get('summary')
  summary() {
    return { rooms: 3, bookings: 8 };
  }
}
```

上面的 `@Roles('admin')` 只保存一条记录。

它不会检查当前请求的用户。

检查动作需要由守卫完成，所以装饰器可以单独复用。

例如，同一个 `@Roles('admin')` 既能被守卫读取，也能被 Swagger 文档读取。

## 元数据到底写到了哪里

Nest 的 `@SetMetadata()` 底层会调用 `Reflect.defineMetadata()`。

方法装饰器可以拿到方法的属性描述符，因此会把值写到方法函数上。

类装饰器拿不到方法的描述符，因此会把值写到构造函数上。

下面用一个最小示例观察写入位置。

```ts
import 'reflect-metadata';

class ReportsController {
  summary() {
    return { rooms: 3 };
  }
}

Reflect.defineMetadata('roles', ['admin'], ReportsController.prototype.summary);
const roles = Reflect.getMetadata(
  'roles',
  ReportsController.prototype.summary,
);

console.log(roles);
```

上面这段代码在 `summary` 函数对象上写入一个数组，再读回这个数组。

终端打印 `['admin']`。

关键点是宿主对象。

类和函数都能承载元数据，但它们不是同一个对象。

把元数据写到 `ReportsController` 构造函数上，方法装饰器读取时找不到这条记录。

把元数据写到 `summary` 函数上，类装饰器读取时也找不到这条记录。

## 用 Reflector 读取类和方法上的声明

守卫通常需要同时检查方法声明和控制器声明。

例如，整个管理员控制器都要求 `admin` 角色。

只有一个报表方法额外允许 `auditor` 访问。

这时可以分别读取当前方法函数和当前控制器构造函数。

```ts
const roles = this.reflector.getAllAndOverride<UserRole[]>(
  ROLES_KEY,
  [context.getHandler(), context.getClass()],
);
```

这段调用会先读取当前方法。

方法上没有元数据时，再读取控制器类。

如果两处都写了 `roles`，方法的声明优先。

传入数组的顺序决定优先级，顺序写错会改变权限结果。

需要合并两处声明时，使用 `getAllAndMerge()`。

```ts
const roles =
  this.reflector.getAllAndMerge<UserRole[]>(
    ROLES_KEY,
    [context.getHandler(), context.getClass()],
  ) ?? [];
```

上面的调用会把方法级和类级的角色列表拼接起来。

两处都没有声明时，结果为空数组。

业务代码必须明确区分“没有声明”和“声明不允许任何人”。

一种常见做法是把空数组解释成“不限制角色”。

![Reflector 先读方法再读类，决定覆盖顺序](../../assets/0306-1-reflector-priority.svg)

*图 2-1：同一个 key 可以写在多个目标上，读取者必须明确选择目标顺序。*

![装饰器写入元数据，守卫在请求到达时读取](../../assets/0302-1-decorator-readers.svg)

*图 2-2：装饰器在类定义阶段写入说明，守卫只在请求到达时读取。*

## 把角色声明接到守卫

守卫通过 `ExecutionContext` 找到当前方法和控制器。

然后交给 `Reflector` 读取 `ROLES_KEY`。

```ts
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ROLES_KEY,
  type UserRole,
} from './roles.decorator.js';

interface AuthenticatedRequest {
  user?: { id: string; role: UserRole };
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles =
      this.reflector.getAllAndOverride<UserRole[]>(
        ROLES_KEY,
        [context.getHandler(), context.getClass()],
      );

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>();

    if (!request.user) {
      throw new UnauthorizedException('请先登录');
    }

    if (!requiredRoles.includes(request.user.role)) {
      throw new ForbiddenException('当前角色无权访问');
    }

    return true;
  }
}
```

上面这段守卫先读声明，再检查当前用户。

没有声明时直接放行。

用户不存在时抛出 401。

用户存在但角色不在允许列表时抛出 403。

`request.user` 需要由认证守卫提前写入。

因此全局注册时，认证守卫必须排在角色守卫之前。

## 把类和方法组合成业务装饰器

多个装饰器经常一起出现，例如路由、权限和文档说明。

`applyDecorators()` 可以把它们组合成一个更短的入口。

```ts
import {
  applyDecorators,
  Get,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse } from '@nestjs/swagger';
import { Roles } from './roles.decorator.js';

export const AdminReport = () =>
  applyDecorators(
    Get('summary'),
    Roles('admin'),
    ApiBearerAuth('access-token'),
    ApiOkResponse({ description: '会议室使用统计' }),
  );
```

这段代码没有改变执行时机。

它只是依次应用四个装饰器，效果等于在方法上写四行。

使用后，控制器可以写得更短。

```ts
@Controller('admin/reports')
export class ReportsController {
  @AdminReport()
  summary() {
    return { rooms: 3, bookings: 8 };
  }
}
```

上面的组合装饰器适合表达稳定的业务入口。

如果每个方法只需要其中一部分，保留单独装饰器更容易调整。

## 常见失败与恢复

最常见的问题是方法和类读取了不同的对象。

守卫只调用 `reflector.get(ROLES_KEY, context.getHandler())` 时，类上的 `@Roles('admin')` 会被忽略。

控制器方法因此被当成“没有角色要求”，请求可能被错误放行。

恢复办法是同时传入 `context.getHandler()` 和 `context.getClass()`。

另一个问题是写入和读取使用了不同的键。

一处写 `'roles'`，另一处用 `Symbol('roles')`，两者不会匹配。

把键定义在同一个模块并导出，让读写双方引用同一个变量。

如果未登录请求得到 500，先检查认证守卫是否在角色守卫之前执行。

`request.user` 尚未写入时，读取 `request.user.role` 会抛出普通 `TypeError`。

补回认证守卫，或者让角色守卫先判断 `request.user` 是否存在。

## 参考拆解：SetMetadata 与 Reflector 的读取规则

下面保留参考教程的步骤、代码和截图，用来对照理解概念。示例里出现的 Express、`@nestjs/platform-express`、`@nestjs/swagger`、`class-validator`、cookie-parser 或 Redis 依赖属于参考项目背景；当前主线按 NestJS 12、NodeAdapter、Zod 4、Prisma 8 与官方认证包编写，新项目不要直接照抄这些依赖组合。

Nest 的装饰器都是依赖 reflect-metadata 实现的，而且还提供了一个 @SetMetadata 的装饰器让我们可以给 class、method 添加一些 metadata：

![图 3](../../assets/nest-ref/ea1b43eafee4.png)

*图 3：参考教程中与“Nest 的装饰器都是依赖 reflect-metadata 实现的，而且还…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0ea48d21da6943bfad91b6d81562cafa~tplv-k3u1fbpfcp-watermark.image?)。*

这个装饰器的底层实现自然是 Reflect.defineMetadata：

![图 4](../../assets/nest-ref/10cd0ceeb5e0.png)

*图 4：参考教程中与“这个装饰器的底层实现自然是 Reflect.defineMetadata：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0da98c74bf4242fba7e65512d2992a8c~tplv-k3u1fbpfcp-watermark.image?)。*

Nest 为什么暴露这样一个底层的 metadata api 出来呢？

因为这个 metadata 是可以在代码里取出来用的：

我们创建新项目来测试下：

```bash
nest new metadata-and-reflector -p npm
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

创建 guard 和 interceptor：

```bash
nest g interceptor aaa --flat --no-spec
nest g guard aaa --flat --no-spec
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 5](../../assets/nest-ref/d6a63d5bb6be.png)

*图 5：参考教程中与“创建 guard 和 interceptor：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0806331a696341bbacccc66a182fb9c7~tplv-k3u1fbpfcp-watermark.image?)。*

在路由级别应用：

![图 6](../../assets/nest-ref/5ce5ebf7c315.png)

*图 6：参考教程中与“在路由级别应用：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9adde1c019d54639976f3dfdbd98f72a~tplv-k3u1fbpfcp-watermark.image?)。*

加个打印语句：

![图 7](../../assets/nest-ref/3699e47dd19f.png)

*图 7：参考教程中与“加个打印语句：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c704ae3bc02047b382cd030fc726b182~tplv-k3u1fbpfcp-watermark.image?)。*

![图 8](../../assets/nest-ref/bc2b2a06748e.png)

*图 8：参考教程中与“加个打印语句：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9d3db5800377466693337238e4c17ba2~tplv-k3u1fbpfcp-watermark.image?)。*

然后 nest start --watch 把服务跑起来。

浏览器访问：

![图 9](../../assets/nest-ref/26638cc75bd1.png)

*图 9：参考教程中与“浏览器访问：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d8f1ac70d54c45e28dc0d9057599357d~tplv-k3u1fbpfcp-watermark.image?)。*

可以看到 guard 和 interceptor 成功执行了：

![图 10](../../assets/nest-ref/fd981fb3f23f.png)

*图 10：参考教程中与“可以看到 guard 和 interceptor 成功执行了：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/86989a513c4b499bbad8ccd87835e13d~tplv-k3u1fbpfcp-watermark.image?)。*

然后我们用 @SetMetadata 在 controller 上加个 metadata：

![图 11](../../assets/nest-ref/9d60a4089909.png)

*图 11：参考教程中与“然后我们用 @SetMetadata 在 controller 上加个 me…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e61d10f799764322bb0127432b43604d~tplv-k3u1fbpfcp-watermark.image?)。*

在 guard 和 interceptor 就就可以这样取出来：

![图 12](../../assets/nest-ref/9b6bc24bb5d3.png)

*图 12：参考教程中与“在 guard 和 interceptor 就就可以这样取出来：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cef2879ad7db444289320fa0f1aa05cb~tplv-k3u1fbpfcp-watermark.image?)。*

通过 ExecutationContext 取到目标 handler，然后注入 reflector，通过 reflector.get 取出 handler 上的 metadata。

interceptor 里也是这样，这里换种属性注入方式：

![图 13](../../assets/nest-ref/52c2e44ab45d.png)

*图 13：参考教程中与“interceptor 里也是这样，这里换种属性注入方式：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b407535dd6614d9b994f910b1b1d8634~tplv-k3u1fbpfcp-watermark.image?)。*

刷新下页面，就可以看到已经拿到了 metadata：

![图 14](../../assets/nest-ref/8779fd083e51.png)

*图 14：参考教程中与“刷新下页面，就可以看到已经拿到了 metadata：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/10dc4b40265c433bb20e0fd4a1f862e6~tplv-k3u1fbpfcp-watermark.image?)。*

拿到 metadata 有什么用呢？

可以判断权限呀，比如这个路由需要 admin 角色，那可以取出 request 的 user 对象，看看它有没有这个角色，有才放行。

当然这只是一种用途。

除了能拿到 handler 上的装饰器，也可以拿到 class 上的：

![图 15](../../assets/nest-ref/098523c55536.png)

*图 15：参考教程中与“除了能拿到 handler 上的装饰器，也可以拿到 class 上的：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/12538621a1a74dbd88c0bb20a8ef3e87~tplv-k3u1fbpfcp-watermark.image?)。*

![图 16](../../assets/nest-ref/5b5bde9fc791.png)

*图 16：参考教程中与“除了能拿到 handler 上的装饰器，也可以拿到 class 上的：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ad6a4834d0974b31b6528a3942ed0535~tplv-k3u1fbpfcp-watermark.image?)。*

![图 17](../../assets/nest-ref/062cd6e03864.png)

*图 17：参考教程中与“除了能拿到 handler 上的装饰器，也可以拿到 class 上的：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9d46cbf4ac5848c4b303ea0648f30fb2~tplv-k3u1fbpfcp-watermark.image?)。*

reflector 还有 3 个方法：

![图 18](../../assets/nest-ref/bd8a1534864b.png)

*图 18：参考教程中与“reflector 还有 3 个方法：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4c2d3d5f95af42f285627e55f1cc4f70~tplv-k3u1fbpfcp-watermark.image?)。*

这 4 个方法有啥区别呢？

看下[它们的源码](https://github.com/nestjs/nest/blob/5bba7e9d264319490f142ca5e8099c559fa7e7e3/packages/core/services/reflector.service.ts#L11-L97)就知道了：

![图 19](../../assets/nest-ref/d1126d4e84df.png)

*图 19：参考教程中与“看下它们的源码就知道了：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/85d6f8b0a5504b9eaf7099bf6912d8d9~tplv-k3u1fbpfcp-watermark.image?)。*

get 的实现就是 Reflect.getMetadata。

![图 20](../../assets/nest-ref/c43de7980cb4.png)

*图 20：参考教程中与“get 的实现就是 Reflect.getMetadata。”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/fc0456df139b40998bb735047684b332~tplv-k3u1fbpfcp-watermark.image?)。*

getAll 是返回一个 metadata 的数组。

![图 21](../../assets/nest-ref/3d9ab2d4bf6e.png)

*图 21：参考教程中与“getAll 是返回一个 metadata 的数组。”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/136db1840afc4b44b9f38c555cb0db02~tplv-k3u1fbpfcp-watermark.image?)。*

getAllAndMerge，会把它们合并为一个对象或者数组。

![图 22](../../assets/nest-ref/b93331574be4.png)

*图 22：参考教程中与“getAllAndMerge，会把它们合并为一个对象或者数组。”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7081c65ccd744f83ac28df0a43eae4ed~tplv-k3u1fbpfcp-watermark.image?)。*

getAllAndOverride 会返回第一个非空的 metadata。

我们试一下：

![图 23](../../assets/nest-ref/d7bad32c2b8d.png)

*图 23：参考教程中与“我们试一下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/af05ff6a849642e799db7124c8425ab0~tplv-k3u1fbpfcp-watermark.image?)。*

可以看到它们结果的区别：

![图 24](../../assets/nest-ref/5d681d0d49c4.png)

*图 24：参考教程中与“可以看到它们结果的区别：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4af40c29df31495eb94d6636f3f1dece~tplv-k3u1fbpfcp-watermark.image?)。*

案例代码在[小册仓库](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/metadata-and-reflector)。

## 本章小结

你现在能用 `SetMetadata()` 声明角色，也能用 `Reflector` 读取类和方法上的元数据。

方法级声明优先于类级声明，`getAllAndMerge()` 则用于合并两处结果。

装饰器只写说明，守卫在请求到达时读取并执行判断。

下一节拆开守卫和过滤器共用的 `ExecutionContext`，看清它怎样访问当前请求。

## 参考链接

- [NestJS Reflector](https://docs.nestjs.com/fundamentals/execution-context#reflection-and-metadata)
- [NestJS Guards](https://docs.nestjs.com/guards)
- [NestJS Custom decorators](https://docs.nestjs.com/custom-decorators)
