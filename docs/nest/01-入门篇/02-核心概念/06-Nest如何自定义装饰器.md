# 02.06 自定义装饰器：把重复取值收成一句话

用户模型把 `id` 改成了 `userId`。TypeScript 编译通过，上线后十几个“我的”接口统一返回空数组，日志里只有 `userId=undefined`。

问题出在每个 handler 都抄了同一段取值：

```ts
@Get('mine')
findMine(@Req() req: Request) {
  return this.bookingsService.findMine(req.user.id);
}
```

`req.user` 的类型是 `any`，`any.id` 改不改名都合法，编译器没有理由报警。改名只是导火索，真正的问题是同一段取值逻辑散在十几处，没有一处能替你更新。

收进装饰器后，handler 只剩声明：

```ts
@Get('mine')
findMine(@CurrentUser() user: AuthUser) {
  return this.bookingsService.findMine(user.id);
}
```

一句话：自定义装饰器的价值，是把“从哪里取值”和“取值之后做什么”分开；前者写一次，后者留在业务里。

## 重复取值为什么不出编译错

`req.user` 是 Passport 之类的认证中间件挂上去的，Nest 的 `Request` 类型里没有这个字段，所以项目里往往写成 `any`。`any` 会把拼写错误、字段改名、空值全部吃掉。等运行时才发现，已经是一批接口一起坏。

参数装饰器解决的就是这个重复。它挂在 handler 参数前面，不参与业务计算，只回答一个问题：这个参数的值从哪里来。`@Body()` 说从请求体来，`@Query('page')` 说从查询串来，`@CurrentUser()` 说从 `req.user` 来。它和自定义方法装饰器的分工也不同。参数装饰器只影响一个参数的值，方法装饰器影响整个方法的元数据或切面绑定。想把 `@CurrentUser()` 和 `@Roles()` 合成一个，方向就错了：一个解决取值，一个解决访问控制。

## 装饰器、元数据、反射三件套

装饰器是 TypeScript 的语法特性：一个函数，用 `@` 贴在类、方法、参数或属性前面，在类定义阶段执行。它通常只做三件事之一：往目标上写一段信息、挂上另一个装饰器、留下一个取值函数。

元数据是装饰器写下的内容。`@SetMetadata('roles', ['ADMIN'])` 里，装饰器是动作，`'roles'` 和数组是写下的字。反射是读取动作，`Reflector` 按 key 把字取出来。

打个比方：装饰器是往档案袋上贴便签，元数据是便签上的字，反射是有人来把便签读走。只贴不读，便签不会产生行为；key 对不上，等于读了一张空白便签。两种情况都不报错，只会安静地不生效。

自定义装饰器分两类。参数装饰器换掉参数的来源，方法装饰器把多条声明打包。两类都建立在同一套机制上，区别只在读的人：参数装饰器的读法是请求进来时调用取值函数，方法装饰器的读法是守卫或拦截器用 `Reflector` 查。

## 写一个 @CurrentUser()

用 `createParamDecorator(factory)` 创建参数装饰器：

```ts
// src/common/decorators/current-user.decorator.ts
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { AuthUser } from '../types/auth-user.js';

interface RequestWithUser {
  user?: AuthUser;
  headers: Record<string, string | undefined>;
}

export const CurrentUser = createParamDecorator(
  (data: keyof AuthUser | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<RequestWithUser>();

    const user: AuthUser = request.user ?? {
      id: request.headers['x-user-id'] ?? '',
      email: request.headers['x-user-email'] ?? '',
      role: request.headers['x-user-role'] === 'ADMIN' ? 'ADMIN' : 'USER',
    };

    return data === undefined ? user : user[data];
  },
);
```

工厂的两个入参位置固定。第一个是写在括号里的值，这里叫 `data`；第二个是上一节的 `ExecutionContext`。`data` 为 `undefined` 时返回整个用户对象，传 `'email'` 时只返回邮箱。漏掉那个三元判断，`@CurrentUser('email')` 会给你整个对象。`data` 的类型写成 `keyof AuthUser` 之后，`@CurrentUser('emial')` 会在编译期报错。泛型只约束 `data`，返回值仍要自己声明，别指望它自动收窄成 `string`。这是 TypeScript 装饰器工厂的常见边界。

请求头名全是小写。Node 解析时已经把名字转成小写，写成 `X-User-Id` 取到的是 `undefined`，而且不报错。

挂到控制器上：

```ts
@Controller({ path: 'bookings', version: '1' })
export class BookingsController {
  @Get('mine')
  findMine(@CurrentUser() user: AuthUser) {
    return { userId: user.id, email: user.email, role: user.role };
  }
}
```

```bash
curl -s http://localhost:3000/api/v1/bookings/mine \
  -H 'x-user-id: 7c9e6679' -H 'x-user-email: dev@example.com' \
  -H 'x-user-role: USER'
```

【预期输出】

```json
{"userId":"7c9e6679","email":"dev@example.com","role":"USER"}
```

把请求头全去掉，返回的是空字符串组成的对象，不是 401。这符合分工：装饰器只负责取值，认证是 Guard 的事。像前台登记本只抄信息，不查身份证；查身份是门口保安的活。真实项目里 `req.user` 由 `JwtAuthGuard` 写入，装饰器里那段兜底代码要删掉。

`@Get('mine')` 必须写在 `@Get(':id')` 前面。路由按声明顺序匹配，`mine` 先撞上 `:id`，会被 UUID 管道判成非法参数。看起来像装饰器坏了，实际是路由顺序。

## 工厂只在启动时跑一次

`createParamDecorator` 的工厂不是每请求执行一次。模块加载时它执行一次，返回一个取值函数；之后每个请求进来，Nest 调用的是这个返回值。

像餐厅开业前把菜单印好，不是每位客人来都重印一遍。客人点菜时照着念的动作，才是每请求一次的取值函数。

```ts
export const CurrentUser = createParamDecorator((data, ctx) => {
  console.log('factory'); // 启动时只打印一次
  return ctx.switchToHttp().getRequest().user;
});
```

这条时间线解释了一个高频报错：在工厂里写 `this.configService.get(...)`，启动就报 `Cannot read properties of undefined`；或者用 `@Inject()` 注入依赖，拿到的还是 `undefined`。工厂执行时容器还没建好，装饰器也没有实例，`this` 不指向任何东西。这也解释了为什么工厂里不能读请求。工厂执行时连第一个请求都还没来，`ctx` 参数只是将来会被传入的位置，不是当前请求的现场。把工厂想成印菜单，把返回值想成服务员，菜单上不能写今天第一位客人点了什么。

参数装饰器只取数据，不承载依赖。需要 `ConfigService`、`Logger`、数据库的逻辑，放进 Guard 或 Interceptor，它们由容器实例化，构造函数注入正常可用。

![图 02.06-1 装饰器工厂与请求期取值](../../assets/0206-1-decorator-timeline.svg)

> **图 02.06-1** 工厂只在模块加载时执行一次，返回的取值函数才在每次请求时运行。

## 取值之后交给 Pipe

装饰器只负责取，值合不合法是 Pipe 的事。Pipe 像安检机：你从哪来它不管，过机时不合规就拦下。

Nest 12 给参数装饰器加了 `schema` 选项，自定义装饰器也支持。传一个 Standard Schema，由 `StandardSchemaValidationPipe` 消费：

```ts
@Get('mine')
findMine(
  @CurrentUser() user: AuthUser,
  @CurrentUser('email', { schema: z.email() }) email: string,
) {
  return { userId: user.id, email };
}
```

`schema` 不会传进工厂，工厂仍然只收到 `'email'`。Nest 把它单独记在参数元数据上，留给 Pipe。装饰器和 Pipe 是两个环节，靠元数据串起来，谁也不调谁。

Pipe 要注册，而且必须打开 `validateCustomDecorators`：

```ts
app.useGlobalPipes(
  new StandardSchemaValidationPipe({ validateCustomDecorators: true }),
);
```

默认值是 `false`。这是刻意的：自定义装饰器取出来的可能是对象、数组，甚至不是请求里的东西，默认不校验避免误伤。不打开它，`z.email()` 就是个摆设，`abc` 会一路进到 handler。这个开关的名字容易误解。它控制的是“要不要校验自定义参数装饰器取出来的值”，不是“要不要校验自定义装饰器本身”。内置的 `@Body()`、`@Query()` 不受它影响，一直会被全局管道处理。

## 把多个装饰器打包

另一种重复在方法头上。审计要求每个写接口都记一条“谁在什么时候做了什么”，于是每个 handler 上面都叠着 `@SetMetadata` 和 `@UseInterceptors`。

`applyDecorators` 可以把多个装饰器合成一个：

```ts
export const Audited = (action: string) =>
  applyDecorators(
    SetMetadata(AUDIT_ACTION, action),
    UseInterceptors(AuditInterceptor),
  );
```

`applyDecorators` 没有隐藏语义，它只是把几个装饰器依次应用到同一个目标上。`@Audited('booking.list.mine')` 展开后就是两件事：写一条元数据，挂一个拦截器。顺序也要注意。`applyDecorators` 按传入顺序应用，后面的装饰器可能覆盖前面的同名元数据。多个 `@UseInterceptors` 会叠加，但 `@SetMetadata` 用同一个 key 时只有最后一个生效。把顺序写死在一个函数里，比散在方法头上更容易 review。

读取方得自己写。拦截器里注入 `Reflector`：

```ts
const action = this.reflector.get<string>(AUDIT_ACTION, context.getHandler());
if (action === undefined) {
  return next.handle();
}
this.logger.log(`action=${action}`);
return next.handle();
```

拦截器必须能在容器里解析。`UseInterceptors(AuditInterceptor)` 传的是类，Nest 会向容器要实例，所以它要进 `providers`。忘了注册，启动直接报 `Nest can't resolve dependencies of the AuditInterceptor`，比运行时静默失效好查得多。还有一个常见误区：把 `AuditInterceptor` 写成 `new AuditInterceptor()` 传给 `UseInterceptors`。这样容器不会注入 `Reflector`，运行时才报错。传类，让容器造；只有完全不依赖注入的拦截器，才可以传实例。

## 排错表

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 装饰器里注入的依赖是 `undefined` | 工厂在类定义期执行，容器还没建好 | 依赖逻辑移到 Guard 或 Interceptor |
| `@CurrentUser('email')` 拿到整个对象 | 工厂没判断 `data` | `data === undefined ? user : user[data]` |
| `schema` 不生效 | 没注册 Pipe，或没开 `validateCustomDecorators` | 两处同时配好 |
| `/bookings/mine` 返回 400 | 被 `@Get(':id')` 抢占 | 静态路由写在参数路由之前 |
| 取到的请求头是 `undefined` | Node 把请求头名转成了小写 | 统一用小写 key |
| 审计日志打两遍 | 方法装饰器和全局拦截器各注册了一次 | 只留一种 |

装饰器只声明意图，取值和副作用分开，它才可能被替换和复用。判断一个自定义装饰器是否合格，看删掉它之后 handler 里会不会重新出现 `req`、`res` 或 `switchToHttp`；会，就说明取值还没有真正收干净。身份来源要写清楚：示例从 `x-user-*` 取身份，前提是这些头由网关注入、外部伪造不进来。服务直接对公网时，必须改成守卫验完 JWT 写 `req.user`，装饰器只读 `req.user`。元数据 key 用常量，`'audit'` 和 `'audit:action'` 混用，`Reflector` 只会安静地返回 `undefined`。最后检查一遍命名：`@CurrentUser()` 读的是当前用户，`@CurrentUserId()` 只读 id，名字要跟返回值一致。名字含糊时，调用方会猜，猜错就变成运行时取到 `undefined`。

如果团队里已经有 `@CurrentUser()`，新接口直接复用，不要再写一份 `@Req()` 取值。两套写法并存时，字段改名只修一处，另一处仍然会坏。

装饰器写完，问题就变成“元数据写给谁看”。`SetMetadata` 存进去的东西、`Reflector` 怎么读、方法级和类级冲突时听谁的，这些是下一节的内容。

<!-- chapter-nav:start -->
---

← [02.05 ExecutionContext：切换不同上下文](05-ExecutionContext：切换不同上下文.md) · [本章目录](README.md) · [02.07 Metadata和Reflector](07-Metadata和Reflector.md) →
<!-- chapter-nav:end -->
