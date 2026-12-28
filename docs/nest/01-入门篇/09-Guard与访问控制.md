# Guard 与访问控制

会议室接口现在可以被任何客户端调用。

创建和删除会议室会改变数据，不能一直允许匿名请求进入。

这一章在请求进入 Controller 之前增加身份检查，并观察 Guard 怎样返回 401 和 403。

## Guard 在请求流程中的位置

Guard 是路由守卫。

它在路由已经匹配、Controller handler 还没执行时判断请求能否继续。

Guard 返回 `true` 时，请求进入后续的 Interceptor、Pipe 和 handler。

Guard 返回 `false` 时，Nest 返回 403。

Guard 也可以抛出 `UnauthorizedException` 或 `ForbiddenException`。

401 表示请求没有提供有效身份。

403 表示身份有效，但没有完成当前操作的权限。

这两个状态码对应两个不同概念。

认证确认“你是谁”，授权确认“你能做什么”，完整解释在第 2 章。

这里只需要记住：Guard 可以先完成身份检查，再检查角色和资源归属。

![Guard 位于 Middleware 之后、Interceptor 与 Controller 之前](../assets/0307-1-guard-position.svg)

*图 1：Guard 在路由匹配以后、参数管道和 Controller 之前执行。*

Guard 在 Pipe 之前执行。

一个请求既没有身份、请求体又不合法时，客户端先收到 401。

客户端需要先解决身份问题，再修正请求体。

## 写一个只用于观察流程的 Guard

新建 `src/rooms/demo-auth.guard.ts`：

```ts
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { NodeRequest } from '@nestjs/platform-node';

type RequestWithUser = NodeRequest & {
  user?: { id: string };
};

@Injectable()
export class DemoAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<RequestWithUser>();
    const header = request.headers['x-user-id'];
    const userId = Array.isArray(header) ? header[0] : header;

    if (!userId) {
      throw new UnauthorizedException('缺少用户身份');
    }

    if (userId === 'blocked') {
      throw new ForbiddenException('用户没有访问权限');
    }

    request.user = { id: userId };
    return true;
  }
}
```

上面的 `canActivate()` 在每次进入受保护路由前执行。

`context.switchToHttp().getRequest()` 取得当前 HTTP 请求。

这里从请求头读取 `x-user-id`，把值记到 `request.user` 上。

没有这个请求头时抛出 `UnauthorizedException`，响应为 401。

值为 `blocked` 时抛出 `ForbiddenException`，响应为 403。

其他值表示允许继续。

这个 Guard 只用于观察执行位置。

客户端可以伪造任意请求头，真实项目不能把 `x-user-id` 当作已经验证的身份。

认证章节会改成验证签名令牌。

## 把 Guard 挂到需要保护的路由

打开 `src/rooms/rooms.module.ts`，把 `DemoAuthGuard` 加入 `providers`：

```ts
import { Module } from '@nestjs/common';
import { DemoAuthGuard } from './demo-auth.guard.js';
import { RoomsController } from './rooms.controller.js';
import { ROOMS_OPTIONS, RoomsService } from './rooms.service.js';

@Module({
  controllers: [RoomsController],
  providers: [
    RoomsService,
    DemoAuthGuard,
    {
      provide: ROOMS_OPTIONS,
      useValue: { maxCapacity: 50 },
    },
  ],
  exports: [RoomsService],
})
export class RoomsModule {}
```

打开 `src/rooms/rooms.controller.ts`，在 `@nestjs/common` 的导入中补上 `UseGuards`：

```ts
import { UseGuards } from '@nestjs/common';
```

上面的导入加入 `UseGuards` 后，再导入 Guard：

```ts
import { DemoAuthGuard } from './demo-auth.guard.js';
```

上面的 Guard 导入完成后，给创建方法加上 `@UseGuards(DemoAuthGuard)`：

```ts
  @UseGuards(DemoAuthGuard)
  @Post()
  create(
    @Body() body: CreateRoomBody,
    @Res({ passthrough: true }) response: NodeResponse,
  ): Room {
    if (
      typeof body.name !== 'string' ||
      body.name.trim().length === 0 ||
      typeof body.capacity !== 'number' ||
      !Number.isInteger(body.capacity) ||
      body.capacity <= 0
    ) {
      throw new BadRequestException('name 和 capacity 不合法');
    }

    const input: CreateRoomInput = {
      name: body.name.trim(),
      capacity: body.capacity,
    };
    const room = this.roomsService.create(input);

    response.setHeader('Location', `/rooms/${room.id}`);
    return room;
  }
```

上面的创建方法加好 Guard 后，删除方法也加上：

```ts
  @UseGuards(DemoAuthGuard)
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string): void {
    this.roomsService.remove(id);
  }
```

上面的删除方法也加上了 Guard，查询列表、详情和可用会议室仍然允许匿名访问。

Decorator 的作用范围只覆盖写了它的方法。

写在整个类上时，类里的所有 handler 都会执行这个 Guard。

## 观察 401、403 和放行

先不带身份请求创建会议室：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -d '{"name":"星河厅","capacity":10}'
```

上面的匿名创建请求返回 401，响应为：

```text
HTTP/1.1 401 Unauthorized
Content-Type: application/json; charset=utf-8

{"message":"缺少用户身份","error":"Unauthorized","statusCode":401}
```

此时 Controller 的创建方法没有执行，数组没有新增记录。

加上一个普通身份再次请求：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -H 'x-user-id: u1' \
  -d '{"name":"星河厅","capacity":10}'
```

上面的普通身份请求中，Guard 返回 `true`，请求进入 Controller。

创建成功后返回 201 和会议室对象。

使用 `blocked` 身份：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -H 'x-user-id: blocked' \
  -d '{"name":"星河厅","capacity":10}'
```

上面的拒绝身份请求返回 403，响应为：

```text
HTTP/1.1 403 Forbidden
Content-Type: application/json; charset=utf-8

{"message":"用户没有访问权限","error":"Forbidden","statusCode":403}
```

401 和 403 都发生在创建方法之前。

客户端看到 401 时，需要提供身份或重新登录。

看到 403 时，身份已经识别，但当前用户没有这个权限。

## 用一个失败请求确认执行顺序

同时发送无身份请求和不完整请求体：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -d '{"name":""}'
```

上面的无身份请求返回 401，不是输入校验的 400。

这验证了 Guard 在 Pipe 之前执行。

Nest 先判断请求有没有资格进入，再检查请求内容是否符合格式。

如果请求体本身不是合法 JSON，底层解析器可能更早拒绝，错误会在 Guard 之前出现。

这属于 HTTP 正文无法解析的问题。

## Guard 怎样挂到不同范围

`@UseGuards(DemoAuthGuard)` 可以写在方法上，也可以写在 Controller 类上。

写在方法上时，只保护那个路由。

写在类上时，保护整个 Controller。

调用 `app.useGlobalGuards()` 可以注册全局 Guard，对所有已匹配路由生效。

当前只有创建和删除需要身份，所以先用方法级 Guard。

全局 Guard 适合处理“每个业务接口都必须登录”的统一要求。

公开的登录、注册和健康检查接口通常要排除在全局登录检查之外。

## Guard 通过什么信息判断

Guard 实现 `CanActivate` 接口，只需要返回布尔值或抛异常。

`ExecutionContext` 提供当前上下文。

通过它可以得到请求、Controller 类和方法的信息。

处理 HTTP 时使用 `switchToHttp()` 取得请求和响应。

处理 WebSocket 或微服务消息时，上下文来源会发生变化。

`canActivate()` 也可以返回 `Promise<boolean>` 或 `Observable<boolean>`。

需要查询数据库或调用认证服务时，可以把它写成异步方法。

业务规则仍然放在 Service。

Guard 只负责判断当前请求能否继续。

## 权限检查失败时怎样恢复

创建请求返回 401，先检查请求是否带上了身份请求头。

真实认证接入后，再检查令牌是否过期、签名是否有效。

返回 403，检查用户的角色或资源归属。

当前示例的 `blocked` 是故意设置的拒绝分支。

加了 `@UseGuards()` 却仍然能匿名访问，检查装饰器是否挂到了目标方法上。

方法被其他 Controller 覆盖时，两个方法需要分别添加。

Guard 报错提示找不到依赖，检查它是否已经登记到模块的 `providers`。

Guard 逻辑抛出普通 `Error` 会返回 500。

权限失败应该抛出 `UnauthorizedException` 或 `ForbiddenException`。

## 本章小结

现在创建和删除会议室都需要先通过 `DemoAuthGuard`。

Guard 在 Pipe 和 Controller 之前执行，负责决定请求能否继续。

没有有效身份使用 401，身份有效但没有权限使用 403。

当前身份来自可伪造的请求头，只用来学习 Guard 的执行位置。

下一章会在 Guard 放行以后，用 Pipe 和 Zod Schema 在参数进入 Controller 前校验请求数据和查询参数。

## 参考链接

- [NestJS Guards](https://docs.nestjs.com/guards)
- [NestJS Execution context](https://docs.nestjs.com/fundamentals/execution-context)
- [NestJS Authorization](https://docs.nestjs.com/security/authorization)
