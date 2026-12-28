# Guard 与访问控制

上一章把业务逻辑移进了 Service，Controller 只负责 HTTP 入口。
这一章在请求进入 Controller 之前加一道 Guard，做身份和权限检查。

## 为什么需要 AOP

后端框架基本都是 MVC 的架构。
MVC 是 Model View Controller 的简写，MVC 架构下，请求会先发送给 Controller，由它调度 Model 层的 Service 来完成业务逻辑，然后返回对应的 View。

![](../assets/nest-ref/83631cebcbdd.png)

*图 1：MVC 架构下请求先到 Controller，再交给 Model 层处理。*

在这个流程中，Nest 还提供了 AOP（Aspect Oriented Programming）的能力，也就是面向切面编程的能力。
AOP 是什么意思呢？
什么是面向切面编程呢？

一个请求过来，可能会经过 Controller（控制器）、Service（服务）、Repository（数据库访问）的逻辑：

![](../assets/nest-ref/f01ce5337e14.png)

*图 2：一个请求依次经过 Controller、Service、Repository。*

如果想在这个调用链路里加入一些通用逻辑该怎么加呢？
比如日志记录、权限控制、异常处理等。
容易想到的是直接改造 Controller 层代码，加入这段逻辑。
这样可以，但是不优雅，因为这些通用的逻辑侵入到了业务逻辑里面。
能不能透明地给这些业务逻辑加上日志、权限等处理呢？
那是不是可以在调用 Controller 之前和之后加入一个执行通用逻辑的阶段呢？

比如这样：

![](../assets/nest-ref/618d4dfb2603.png)

*图 3：在调用 Controller 前后加一个执行通用逻辑的阶段。*

是不是就和切了一刀一样？
这样的横向扩展点就叫做切面，这种透明地加入一些切面逻辑的编程方式就叫做 AOP（面向切面编程）。
**AOP 的好处是可以把一些通用逻辑分离到切面中，保持业务逻辑的纯粹性，这样切面逻辑可以复用，还可以动态地增删。**

其实 Express 的中间件的洋葱模型也是一种 AOP 的实现，因为你可以透明地在外面包一层，加入一些逻辑，内层感知不到。
而 Nest 实现 AOP 的方式更多，一共有五种，包括 Middleware、Guard、Pipe、Interceptor、ExceptionFilter。

新建个 nest 项目，我们挨个试一下：

```bash
pnpm dlx @nestjs/cli@12.1.0 new aop-test --package-manager pnpm
```

上面的命令创建了一个用来练习切面的项目。

![](../assets/nest-ref/f8f7b368b924.png)

*图 4：创建 aop-test 项目。*

## Guard：判断这一步能不能放行

Guard 是路由守卫的意思，可以用于在调用某个 Controller 之前判断权限，返回 `true` 或者 `false` 来决定是否放行：

![](../assets/nest-ref/53cecd0306b4.png)

*图 5：Guard 在 Controller 之前执行。*

我们创建个 Guard：

```bash
pnpm exec nest g guard login --no-spec --flat
```

![](../assets/nest-ref/4744d22527a3.png)

*图 6：用 CLI 生成 login guard。*

生成的 Guard 代码是这样的：

![](../assets/nest-ref/dea15f7e19dc.png)

*图 7：生成的 Guard 实现了 `CanActivate`。*

Guard 要实现 `CanActivate` 接口，实现 `canActivate` 方法，可以从 context 拿到请求的信息，然后做一些权限验证等处理之后返回 `true` 或者 `false`。
我们加个打印语句，然后返回 `false`：

```javascript
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Observable } from 'rxjs';
@Injectable()
export class LoginGuard implements CanActivate {
  canActivate(
    context: ExecutionContext,
  ): boolean | Promise<boolean> | Observable<boolean> {
    console.log('login check')
    return false;
  }
}
```

上面的 `canActivate` 返回 `false` 时，请求不会进入 Controller。
之后在 `AppController` 里启用：

![](../assets/nest-ref/78f100b40548.png)

*图 8：在 handler 上用 `@UseGuards(LoginGuard)` 启用。*

然后再访问一下：

![](../assets/nest-ref/42414c352318.png)

*图 9：控制台打印了 login check。*

![](../assets/nest-ref/c9837e4310d7.png)

*图 10：请求被 Guard 拦下。*

aaa 没有权限，返回了 403。
Controller 本身不需要做啥修改，却透明地加上了权限判断的逻辑，这就是 AOP 架构的好处。

而且，就像 Middleware 支持全局级别和路由级别一样，Guard 也可以全局启用：

![](../assets/nest-ref/353518289758.png)

*图 11：用 `useGlobalGuards` 全局启用 Guard。*

这样每个路由都会应用这个 Guard：

![](../assets/nest-ref/289dd431ebd4.png)

*图 12：全局 Guard 对所有路由生效。*

还有一种全局启用的方式，是在 `AppModule` 里这样声明：

![](../assets/nest-ref/42e462c66106.png)

*图 13：在 AppModule 里用 `APP_GUARD` 注册。*

```javascript
{
  provide: APP_GUARD,
  useClass: LoginGuard
}
```

上面的写法把 `LoginGuard` 作为 token 为 `APP_GUARD` 的 provider 放进容器。
把 `main.ts` 里的 `useGlobalGuards` 注释掉：

![](../assets/nest-ref/3c5faacc4354.png)

*图 14：注释掉手动注册的全局 Guard。*

再试下：

![](../assets/nest-ref/d1c5114069ed.png)

*图 15：用 APP_GUARD 注册的 Guard 依然生效。*

可以看到，Guard 依然是生效的。
那为什么都是声明全局 Guard，需要有两种方式呢？
因为之前这种方式是手动 new 的 Guard 实例，不在 IoC 容器里：

![](../assets/nest-ref/425afb494da7.png)

*图 16：`useGlobalGuards` 手动创建实例，不在容器里。*

而用 provider 的方式声明的 Guard 是在 IoC 容器里的，可以注入别的 provider：

![](../assets/nest-ref/f309d02e01a5.png)

*图 17：用 provider 注册的 Guard 可以注入依赖。*

我们注入下 `AppService` 试试：

![](../assets/nest-ref/2be7b21513b7.png)

*图 18：在 LoginGuard 里注入 AppService。*

```javascript
@Inject(AppService)
private appService: AppService;
```

这段代码用属性注入拿到了 `AppService`。
浏览器访问下：

![](../assets/nest-ref/de4b7ec5efac.png)

*图 19：注入的 AppService 在 Guard 里生效。*

可以看到，注入的 `AppService` 生效了。
所以，当需要注入别的 provider 的时候，就要用第二种全局 Guard 的声明方式。

## 认证通过之后，再做鉴权

有的接口不只需要登录，可能还需要一定的权限，这时就需要鉴权（Authorization）。
比如管理员登录后，可以调用用户管理的接口，但普通用户登录后就不可以。
也就是说，身份验证通过之后还需要再做一步权限的校验，也就是鉴权。
这俩单词也比较相似：身份验证（Authentication）、鉴权（Authorization）。

最简单的方式自然是直接给用户分配权限，这种记录每个用户有什么权限的方式叫做访问控制表（Access Control List）。
RBAC 是 Role Based Access Control，基于角色的权限控制。
它是给角色分配权限，然后给用户分配角色：

比如管理员有 aaa、bbb、ccc 3 个权限，而张三、李四、王五都是管理员。
有一天想给管理员添加一个 ddd 的权限，如果是 ACL 的权限控制，需要给张三、李四、王五分别分配这个权限。
而 RBAC 只需要给张三、李四、王五分配管理员的角色，然后只更改管理员角色对应的权限就好了。

所以说，当用户很多的时候，给不同的用户分配不同的权限会很麻烦，这时候我们一般会先把不同的权限封装到角色里，再把角色授予用户。

本教程 2026 主线使用 `@nestjs/authorization` 的 `@Policy()` 与 `@Can()` 做授权，后面的认证授权章节会展开。

## 放回 meeting-api：一个最小的登录 Guard

课堂演示用 `return false` 拦下了全部请求。
放到会议室项目里，先做一个只读当前请求头里 `x-user-id` 的最小 Guard：

```ts
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

@Injectable()
export class DemoAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ headers: Record<string, string | undefined> }>();
    const userId = request.headers['x-user-id'];

    if (!userId) {
      throw new UnauthorizedException('缺少 x-user-id');
    }

    return true;
  }
}
```

上面的 Guard 从 `ExecutionContext` 里取出请求，检查 `x-user-id`，没有就抛出 401。
返回 401 表示没有有效身份，返回 403 表示身份有效但权限不够，这两个状态码不要混。
把 `DemoAuthGuard` 写进 `RoomsModule` 的 `providers`，再给需要登录的接口加上 `@UseGuards(DemoAuthGuard)` 即可。

`x-user-id` 谁都可以伪造，它只是用来观察流程的演示写法，第 13 章会换成真实的访问令牌。

## 被 Guard 拦下时怎样恢复

请求一直返回 403，先看 Guard 的 `canActivate` 是不是写死了 `return false`。
请求一直返回 401，先看请求头里有没有带上 `x-user-id`。

启动时报 `Nest can't resolve dependencies of the DemoAuthGuard`，说明 Guard 里注入了别的 provider，但它没有在 `providers` 里登记；用 `APP_GUARD` 的方式注册即可。

## 总结

Guard 是路由守卫，在调用 Controller 之前执行，通过 `canActivate` 返回 `true` 或 `false` 决定是否放行。
它可以用 `@UseGuards` 挂在某个路由或 Controller 上，也可以用 `useGlobalGuards` 全局启用。
需要注入其他 provider 时，用 `APP_GUARD` 在模块里注册。

认证解决“你是谁”，授权解决“你能做什么”，Guard 正好放在这两步的位置上。

下一章在参数进入 handler 之前加一道 Pipe 做校验和转换。
