# 02.05 ArgumentsHost 与 ExecutionContext

守卫、拦截器和过滤器都不直接接收 `Request`。它们拿到的是一个“当前执行环境”的对象，再从里面取出请求和响应。

这样写，同一个守卫才有机会适配 HTTP、WebSocket 和其他入口。代价是：取请求之前，要先说清当前是什么环境。

`ArgumentsHost` 是参数宿主，负责告诉你“当前这组参数从哪种入口来”。`ExecutionContext` 在它上面多加了“当前在执行哪个控制器方法”的信息。

![图 02.05-1 三种入口通过 ExecutionContext 收敛成同一套读取方式](../../assets/0206-1-context-normalize.svg)

> **图 02.05-1** 守卫、拦截器和过滤器先看 `getType()`，再用 `switchToHttp()` 等视图取当前入口的请求、响应或数据。

## 从上下文里取请求

一个 HTTP 守卫：


```ts
@Injectable()
export class AuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<NodeRequest>();
    return Boolean(request.headers.authorization);
  }
}
```

`ExecutionContext` 继承自 `ArgumentsHost`。`switchToHttp()` 表示“按 HTTP 的方式取参数”，`getRequest()` 拿到请求对象。

同样的写法还能拿响应：


```ts
const response = context.switchToHttp().getResponse<NodeResponse>();
```

这里的 `response` 是当前 HTTP 请求对应的响应对象。只有在确实要读响应头、判断 `headersSent`，或者写浏览器的 Cookie 时才用它。普通返回值仍然交给 handler 返回，不要让守卫和过滤器抢着写响应。

## ArgumentsHost 和 ExecutionContext 差在哪

`ArgumentsHost` 只提供“切换环境”和“取参数”的能力：


```ts
const [request, response] = host.getArgs();
```

`getArgs()` 按当前执行环境返回参数数组。HTTP 环境里，前两个通常是请求和响应；WebSocket 环境里，顺序和对象都不同。所以它只适合明确知道环境的地方。需要跨入口复用时，先判断 `getType()`，不要直接按下标取。

`ExecutionContext` 多了控制器方法相关的信息：


```ts
const handler = context.getHandler();
const controller = context.getClass();
```

这两行拿到的是“当前正在执行哪个方法、哪个控制器”，不是请求数据。守卫要读取 `@Roles()`、`@Public()` 这类方法元数据时，必须拿到这两个引用，否则 `Reflector` 不知道去哪里找标记。

`getHandler()` 返回当前方法，`getClass()` 返回当前控制器。守卫需要读方法上的权限标记时，用这两个方法。

## 一个守卫怎么兼容多种入口

如果守卫只服务 HTTP，直接用 `switchToHttp()` 就够了。要兼容 WebSocket 或其他入口，先判断当前类型：


```ts
switch (context.getType()) {
  case 'http':
    return context.switchToHttp().getRequest<NodeRequest>();
  case 'ws':
    return context.switchToWs().getClient();
  default:
    throw new Error(`unsupported context: ${context.getType()}`);
}
```

这份记录的主线是 HTTP，其他入口只在后面按需展开。现在不要把三种入口的代码全塞进一个守卫，先把 HTTP 写对。

## 常见错误

在非 HTTP 环境里调用 `switchToHttp()`，取到的对象可能是 `undefined`。先看 `getType()`，再切换。

把 `ArgumentsHost` 当成 `ExecutionContext`，会少掉 `getHandler()` 和 `getClass()`。守卫要读方法元数据时，参数类型写 `ExecutionContext`。

在守卫里直接改响应，会让后面的拦截器和过滤器失效。守卫只回答“能不能进”，不要提前写响应体。

## 你现在能做什么

- 从 `ExecutionContext` 里取 HTTP 请求和响应
- 用 `getHandler()` 和 `getClass()` 读取当前方法信息
- 判断当前执行环境，再选择对应的取值方法
- 知道守卫不该提前写响应

下一节用这些上下文写一个能复用的守卫，并看它为什么不能把逻辑塞进中间件。

<!-- chapter-nav:start -->
---

← [02.04 装饰器基础](04-装饰器基础.md) · [返回教程目录](../../README.md) · [02.06 守卫如何适配多个控制器](06-守卫如何适配多个控制器.md) →
<!-- chapter-nav:end -->
