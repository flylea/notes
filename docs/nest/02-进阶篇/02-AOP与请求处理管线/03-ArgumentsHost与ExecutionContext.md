# ArgumentsHost 与 ExecutionContext

Nest 支持创建多种类型的服务：

包括 HTTP 服务、WebSocket 服务，还有基于 TCP 通信的微服务。
这三种服务都会支持 Guard、Interceptor、Exception Filter 功能。
不同类型的服务能拿到的参数不同。
HTTP 服务可以拿到 request、response 对象，WebSocket 服务就没有。

也就是说，你不能在 Guard、Interceptor、Exception Filter 里直接操作 request、response，不然就没法复用了，因为 WebSocket 没有这些对象。
那如何让同一个 Guard、Interceptor、Exception Filter 在不同类型的服务里复用呢？
Nest 的解决方法是 `ArgumentsHost` 这个类。

## ArgumentsHost 能切换到不同上下文

`ArgumentsHost` 保存当前执行环境的原始参数。
它提供了这些方法：

```ts
host.getArgs();           // 当前上下文全部参数
host.getArgByIndex(0);    // 按索引取参数
host.switchToHttp();      // 切到 HTTP 上下文
host.switchToWs();        // 切到 WebSocket 上下文
host.switchToRpc();       // 切到 RPC 上下文
```

一般不会直接用 `getArgByIndex` 取请求对象。
更推荐先调用 `host.getType()`，再根据类型切换：

```ts
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
} from '@nestjs/common';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() === 'http') {
      const ctx = host.switchToHttp();
      const response = ctx.getResponse();
      const request = ctx.getRequest();

      response.status(500).json({
        statusCode: 500,
        message: '服务器内部错误',
        path: request.url,
      });
    }
  }
}
```

这段代码先判断上下文类型。
只有 HTTP 请求才去读取 `response` 和 `request`。
如果直接写 `host.switchToHttp()`，过滤器只能在 HTTP 服务里工作。

![ArgumentsHost 提供上下文切换方法](../../assets/nest-ref/6e00c07e69aa.png)

*图 1：`ArgumentsHost` 能读取参数，也能切换 HTTP、WebSocket 和 RPC 上下文。*

![在不同上下文中选择对应的参数对象](../../assets/nest-ref/7cae13caf303.png)

*图 2：`switchToHttp()` 返回 HTTP 上下文，里面才有 request 和 response。*

在 HTTP 服务里，`switchToHttp().getRequest()` 和 `getResponse()` 返回的是平台适配后的请求和响应对象。
本教程使用 `NodeAdapter`，所以它们与 Node.js 的 HTTP 对象相容。
在 WebSocket 服务里，`switchToWs()` 会返回 `client` 和 `data`。
在 RPC 服务里，`switchToRpc()` 返回 RPC 调用数据。

## ExecutionContext 多了什么

Guard 和 Interceptor 拿到的是 `ExecutionContext`：

```ts
import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';

@Injectable()
export class LoginGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    return Boolean(request.headers.authorization);
  }
}
```

`ExecutionContext` 是 `ArgumentsHost` 的子类。
它扩展了两个方法：

```ts
context.getClass();   // 当前要调用的 Controller 类
context.getHandler(); // 当前要调用的方法
```

为什么 `ExecutionContext` 需要拿到目标 class 和 handler？
因为 Guard、Interceptor 的逻辑可能要根据目标类、方法有没有某些装饰来决定怎么处理。
比如权限验证时，会先定义几个角色：

```ts
export enum Role {
  Admin = 'admin',
  Member = 'member',
}
```

然后在 handler 上添加 `@SetMetadata('roles', ['admin'])`。
Guard 可以在 `canActivate` 里通过 `context.getHandler()` 拿到这个方法，再用 `Reflector` 读取它的 metadata：

```ts
const requiredRoles = this.reflector.get<string[]>(
  'roles',
  context.getHandler(),
);
```

如果没有 `roles` 元数据，说明不需要权限，直接放行。
如果有，就从请求对象里取出当前用户的角色。
角色不匹配时返回 `false`，Nest 会返回 403。

## 管道里为什么只拿到参数

Pipe 的 `transform()` 方法签名和 Guard 不同：

```ts
transform(value: unknown, metadata: ArgumentMetadata) {
  return value;
}
```

Pipe 关心的是某个参数值，例如 `@Body()` 里的对象或 `@Param('id')` 的字符串。
它拿到 `ArgumentMetadata`，里面说明参数类型、参数名和数据来源。
它不需要 `ArgumentsHost` 去切换 WebSocket 或 RPC，因为管道本来就工作在参数提取之后。

这不是说 Pipe 看不到上下文。
如果确实需要读取请求，Pipe 可以注入 `REQUEST`，或者由 Controller 的参数装饰器提取请求内容。
但把管道写成只依赖 `value` 和 `metadata`，可以让它更容易测试，也能复用到不同路由。

## 上下文对象不能跨请求保存

`ExecutionContext` 只在当前调用链里有效。
不要把它存进单例 Service 的字段：

```ts
@Injectable()
export class UnsafeService {
  private context?: ExecutionContext;

  setContext(context: ExecutionContext) {
    this.context = context;
  }
}
```

两个请求同时进来时，后一个请求会覆盖前一个请求的上下文。
需要请求级状态时，用请求作用域的 Provider，或者把当前请求需要用到的值提取出来作为参数传递。

## 常见失败与恢复

如果在 WebSocket 服务里使用只写 HTTP 的 Filter，启动可能正常，但请求出错时会因为找不到 `response` 而报错。
恢复方法是按 `host.getType()` 分支处理，分别调用 `switchToHttp()`、`switchToWs()` 或 `switchToRpc()`。
不要在一个过滤器里假设所有上下文都有 `request.url`。

如果 Guard 里调用 `context.switchToHttp()` 报错，先确认当前 Guard 是不是挂在了 WebSocket Gateway 上。
如果是，就应当使用 `switchToWs()`，或者把认证逻辑拆成与传输层无关的服务。
最后，`context.getHandler()` 返回的是当前路由方法；如果路径没匹配到目标 handler，上下文也就不存在。
排查时先确认路由，再看 Guard 里的上下文读取。

下一章深入最外层的 Middleware，看它和 Guard、Interceptor 的边界，以及中间件为什么不能完成权限判断。
