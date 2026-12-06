# 03.03 Guard 基础：判断请求是否继续

删除预订时，只有预订人本人或管理员可以操作。写在控制器里，每个方法都要判断一次；写在中间件里，又拿不到方法上的权限标记。

守卫（Guard）站在 handler 前面，能拿到执行上下文和路由元数据，适合做登录和权限判断。

![图 03.03-1 守卫在中间件之后、管道和 handler 之前执行](../../assets/0303-1-guard-position.svg)

> **图 03.03-1** 守卫能读方法元数据，判断当前请求能不能进入 handler；它不负责参数转换，也不写业务数据。

## 最小守卫


```ts
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<NodeRequest>();
    if (!request.headers.authorization) {
      throw new UnauthorizedException('请先登录');
    }
    return true;
  }
}
```

这段守卫只检查 `Authorization` 头是否存在，不验证令牌真假。它适合先看清执行时机：请求进入控制器之前，守卫就会运行；没有头就抛 401，后面的管道和 handler 都不会执行。真正上线时，要把这段判断换成验签并挂上用户。

返回 `true`，请求继续。返回 `false`，Nest 返回 403。抛 `UnauthorizedException`，返回 401，并带上消息。

登录失败通常用 401，已登录但没权限用 403。两者不要混，前端会根据状态码决定去登录页还是提示无权限。

## 读取用户和权限标记

真实守卫会验签，并把用户挂到请求上：


```ts
const token = request.headers.authorization?.replace(/^Bearer\s+/i, '');
request.user = await this.auth.verify(token);
```

这段从 `Bearer <token>` 里取出令牌，再调用认证服务验签。验签成功后，把用户挂到 `request.user`，后面的守卫、拦截器和控制器都能读。验签失败要让认证服务抛 401，不要在这里返回 `false`，否则状态码会变成 403。

`request.user` 不是 `NodeRequest` 自带的属性。实际项目里要先做类型扩展，或者把守卫里的请求类型写成 `NodeRequest & { user: AuthUser }`。

再读方法上的角色：


```ts
const roles = this.reflector.getAllAndOverride<string[]>('roles', [
  context.getHandler(),
  context.getClass(),
]);

if (roles?.length && !roles.includes(request.user.role)) {
  throw new ForbiddenException('没有权限');
}
```

这里先读方法上的角色要求，再和当前用户比较。`getAllAndOverride` 先看方法，再看控制器，所以方法可以覆盖控制器默认值。`roles` 为空表示这个接口没有角色要求，直接放行。只有“已登录但角色不够”才返回 403。

守卫只判断能不能进，不写业务数据。删除操作的数据库写入仍然在服务层。

## 挂在哪个层级

方法级：


```ts
@UseGuards(AuthGuard)
@Delete(':id')
remove(@Param('id') id: string) {}
```

`@UseGuards()` 挂在方法上，只保护删除接口；挂在控制器上，整个控制器的接口都会先过守卫。守卫拿不到经过管道转换的参数值，但能从 `request.params` 读到原始字符串。它不适合判断“这个预订是不是你的”，因为归属要等服务层查出记录后才能确认。

控制器级：整个控制器都走同一个守卫。

全局级：


```ts
providers: [
  {
    provide: APP_GUARD,
    useClass: AuthGuard,
  },
]
```

`APP_GUARD` 让守卫进入依赖注入容器，能拿到 `AuthService`、`Reflector` 这类 Provider。全局注册后，默认所有接口都要登录，公开接口必须显式加 `@Public()`。不要用 `app.useGlobalGuards(new AuthGuard())`，那样创建的实例拿不到容器里的依赖。

全局守卫适合“默认所有接口都要登录”。登录、健康检查、公开文档要加 `@Public()` 放行。

## 守卫和中间件的边界

中间件更早，适合请求 ID 和访问日志。守卫更晚，能读方法元数据，适合权限。

需要知道“这个接口需要什么角色”时，用守卫。只凭请求头判断，不需要路由信息时，两者都能做，但放守卫更符合语义。

## 常见错误

守卫里查数据库，失败路径也可能产生副作用。只读判断放守卫，写操作放服务。

全局守卫注册后忘记放行登录接口，用户永远拿不到令牌。先加 `@Public()`，再验证登录流程。

守卫返回 `false` 没有错误消息。需要前端知道原因时，抛明确的 `HttpException` 子类。

## 你现在能做什么

- 写一个登录守卫
- 区分 401 和 403
- 读取方法上的角色元数据
- 在方法、控制器和全局三个层级挂守卫

下一节看拦截器如何包住 handler，并在返回前后加逻辑。

<!-- chapter-nav:start -->
---

← [03.02 Nest 的 Middleware](02-Nest的Middleware.md) · [返回教程目录](../../README.md) · [03.04 RxJS 与拦截器基础](04-RxJS与拦截器基础.md) →
<!-- chapter-nav:end -->
