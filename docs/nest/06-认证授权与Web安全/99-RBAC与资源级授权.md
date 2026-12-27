# 第 99 章 用官方授权包实现 @Policy()、@Can()、RBAC、资源归属与 401/403/404 边界

登录只回答了“你是谁”。
普通用户不能创建会议室，管理员不能随意查看别人的预订，预订创建者和管理员可以取消同一订单，这些判断属于授权。
把它们分散在 Controller 的 `if` 里，新增接口或修改角色时很容易漏掉。

`@nestjs/authorization` 把权限检查集中到策略类：路由声明要检查哪条能力，资源级操作在 Service 里用同一个策略检查当前记录。

![认证、RBAC 与资源级授权的边界](../assets/46-rbac-policy.png)

*图 1：认证守卫先确认身份，路由能力的 `@Can()` 做全局检查，Service 加载资源后调用策略做对象级归属检查。*

## 安装并保证模块顺序

安装官方授权包：

```bash
pnpm add @nestjs/authorization@1.0.0
```

这里安装官方授权包，版本与教程基线一致。

在 `AppModule` 中，认证模块必须排在授权模块之前：

```ts
imports: [
  // ...
  AuthenticationModule.forRootAsync({ /* ... */ }),
  AuthorizationModule.forRoot(),
]
```

认证守卫先运行，把 token 转换成 `request.user`；授权守卫再读取用户并调用策略。

顺序相反时，授权检查看到的用户是 `null`，本该 403 的请求会变成 401，或者公开接口被错误拒绝。
授权模块默认拒绝没有声明检查的处理器，避免新接口忘记加权限。

## 用 @Policy 定义能力

创建用户策略 `src/modules/users/account.policy.ts`：

```ts
import { Policy } from '@nestjs/authorization';
import { Role } from '../../common/enums.js';
import type { AuthUser } from '../../common/types/auth-user.js';

@Policy()
export class AccountPolicy {
  authenticated(user: AuthUser | null): boolean {
    return user !== null;
  }

  manageUsers(user: AuthUser | null): boolean {
    return user?.role === Role.ADMIN;
  }
}
```

策略方法的第一个参数必须能接收 `null`，因为守卫在未登录时也会调用检查。
每个方法是一种能力，方法名就是 `@Can()` 的第二个参数。
策略类本身是普通 Provider，需要登记到提供它的模块：

```ts
@Module({
  controllers: [UsersController],
  providers: [UsersService, AccountPolicy],
  exports: [UsersService, AccountPolicy],
})
export class UsersModule {}
```

这段模块声明把 `AccountPolicy` 注册为 Provider，并导出给需要做资源级检查的模块。

路由上声明能力：

```ts
@Get('me')
@Can(AccountPolicy, 'authenticated')
me(@CurrentUser() user: AuthUser) {
  return this.usersService.findByIdOrFail(user.id);
}

@Get()
@Can(AccountPolicy, 'manageUsers')
findAll(@Query({ schema: queryUsersSchema }) query: QueryUsersInput) {
  return this.usersService.findAll(query);
}
```

`@Can()` 在派发请求前执行，只适合不依赖具体资源行的判断：是否登录、是否是管理员、是否拥有某个全局角色。
需要加载数据库记录才能判断的规则要放到 Service，避免守卫阶段重复查库，也避免在资源不存在时提前返回 403。

公开接口使用认证包的 `@Public()`，它同时放行认证和授权检查。
没有任何 `@Can`、`@Can.Anyone()` 或 `@Public()` 的处理器会被授权模块拒绝，这是默认拒绝策略，不要为了省事在控制器上关闭全局授权。

## 资源级权限：防止 IDOR

预订策略需要知道预订属于谁。
创建 `src/modules/bookings/booking.policy.ts`：

```ts
import { Policy } from '@nestjs/authorization';
import { Role } from '../../common/enums.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import type { BookingRow } from './bookings.service.js';

@Policy()
export class BookingPolicy {
  manage(user: AuthUser | null): boolean {
    return user?.role === Role.ADMIN;
  }

  view(user: AuthUser | null, booking: BookingRow): boolean {
    return user !== null && (user.role === Role.ADMIN || booking.userId === user.id);
  }

  cancel(user: AuthUser | null, booking: BookingRow): boolean {
    return this.view(user, booking);
  }
}
```

Service 取出记录后调用 `AuthorizationService.authorize`：

```ts
@Injectable()
export class BookingsService {
  constructor(
    @Inject(PRISMA) private readonly db: Database,
    private readonly authorization: AuthorizationService,
  ) {}

  async findOne(id: string, user: AuthUser): Promise<BookingDetailRow> {
    const booking = await this.db.orm.public.Booking.where({ id }).first();
    if (!booking) {
      throw new NotFoundException('预订不存在');
    }

    await this.authorization.authorize(BookingPolicy, 'view', user, booking);
    return booking;
  }
}
```

`authorize()` 成功时返回，拒绝时抛出授权错误，官方授权模块会把错误转成 401 或 403。

先查记录再鉴权，可以保证“记录不存在”返回 404，而不是把存在性和权限混成一个 403；但如果你不希望泄露资源存在性，也可以在符合产品安全策略时反过来处理。
关键是资源归属必须由数据库记录决定，不能相信请求体里的 `userId`。

## 角色和归属的组合

管理员可以管理所有预订，普通用户只能查看和取消自己的预订，用 `view()` 中的两个分支表达。
新增“会议室管理员”时，优先扩展策略类中的能力和角色判断，不要复制到每个 Controller。

`@Can.Anyone()` 适合明确公开、但不希望使用认证包 `@Public()` 的场景；两者都能放行路由，团队应统一选择一种风格。
对于登录后即可访问的接口，可以在类上挂 `@Can(AccountPolicy, 'authenticated')`，再在方法上追加资源能力，类级和方法级检查按 AND 组合。

策略中的 `Role` 字符串要和数据库契约、枚举保持一致。
角色值属于契约的一部分，修改时同时检查 Prisma 契约、Zod 校验、策略和种子数据。

权限检查不要依赖前端传来的角色字段，前端只能用来隐藏按钮，服务端必须重新判断。

## 失败和恢复

收到 403，说明身份有效但策略方法返回了 `false`，或者请求的不是自己的资源。
收到 401，先检查访问令牌、认证模块顺序和 `@Public()`。
所有路由突然 401，检查 `AuthenticationModule` 与 `AuthorizationModule` 的导入顺序，以及策略 Provider 是否已登记。

如果资源级接口返回 403 并且日志里看到策略方法参数为 `undefined`，检查 `authorize` 是否传入了数据库行，而不是只传了 `id`。
策略方法抛错会按未知异常处理，检查方法签名是否允许 `AuthUser | null`，以及数据库行类型是否与策略声明一致。

现在认证和授权已经接上。
下一部分转向异步任务、缓存、Redis 和文件传输，先理解同步与异步、缓存一致性、重试和幂等，再写 NestJS 实现。

## 本章小结

认证负责确认身份，授权负责检查能力。
授权策略用 `@Policy()` 声明，路由用 `@Can()` 声明需要的全局能力，资源归属在 Service 中通过 `AuthorizationService.authorize()` 检查。
认证模块必须先于授权模块导入，授权默认拒绝未声明的处理器，资源不存在与无权限要分清。

## 参考链接

- [@nestjs/authorization](https://github.com/nestjs/authorization)
- [NestJS Authorization](https://docs.nestjs.com/security/authorization)
- [OWASP Broken Access Control](https://owasp.org/Top10/A01_2021-Broken_Access_Control/)
- [OWASP API Security Top 10](https://owasp.org/API-Security/)

---

← [第 98 章 刷新令牌族、轮换、重用检测与撤销](98-刷新令牌轮换与重用检测.md) · [返回教程目录](../README.md) · [第 100 章 同步、异步、I/O 与事件循环](../07-异步Redis与文件/100-异步与事件循环.md) →
