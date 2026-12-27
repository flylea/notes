# ArgumentsHost 与 ExecutionContext

一个守卫通常只写一个 `canActivate()` 方法。

但同样的代码可能用于 HTTP 请求、WebSocket 消息或其他传输层。

这些入口的原始参数并不一样：HTTP 有请求和响应，消息通道有客户端和数据。

如果守卫直接写 `(request, response)`，换一种传输方式就要重写。

`ArgumentsHost` 把不同入口的参数包装成统一查询对象。

`ExecutionContext` 在它之上增加“当前类”和“当前方法”的信息。

## 从 ArgumentsHost 取原始参数

控制器方法里可以接收任意参数。

在守卫、拦截器和过滤器里，它们藏在 `ArgumentsHost` 中。

```ts
@Injectable()
export class ContextProbeGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const type = context.getType();
    const controller = context.getClass().name;
    const handler = context.getHandler().name;
    const request = context
      .switchToHttp()
      .getRequest<{ url: string }>();

    console.log({ type, controller, handler, url: request.url });
    return true;
  }
}
```

这段代码输出了入口类型、控制器名、方法名和请求地址。

`getType()` 在普通接口上是 `'http'`。

`switchToHttp()` 切换到 HTTP 适配器，返回请求和响应的读取接口。

如果只用 `ArgumentsHost`，可以调用 `getArgs()` 拿原始参数数组。

`ExecutionContext` 多出来的 `getClass()` 和 `getHandler()` 常用于读取元数据。

![ArgumentsHost 把不同入口的参数统一成可查询接口](../../assets/0305-1-context-normalize.svg)

*图 3-1：HTTP 请求、WebSocket 消息和其他传输层都能通过同一个上下文接口查询。来源：原教程仓库既有本地示意图。*

## HTTP 与消息入口不能混用

在 WebSocket 的守卫里直接调用 `context.switchToHttp()`，会拿到不匹配的宿主接口。

继续读取 `getRequest().headers` 时可能得到 `undefined`，甚至在更早的步骤抛出错误。

先根据 `getType()` 分支：

```ts
if (context.getType() === 'http') {
  const request = context.switchToHttp().getRequest();
  return this.checkHttp(request);
}

if (context.getType() === 'ws') {
  const client = context.switchToWs().getClient();
  return this.checkWs(client);
}

return false;
```

这段代码按入口类型走不同分支。

不认识的入口直接拒绝，避免误把消息对象当成 HTTP 请求。

恢复办法是在上下文不同时改变检查逻辑，而不是强行转换。

![执行上下文在请求管线中的位置](../../assets/0303-1-aop-pipeline.svg)

*图 3-2：守卫、拦截器、管道和过滤器都会收到同一种 ExecutionContext。来源：原教程仓库既有本地示意图。*

## 在组件里回看当前方法

`getClass()` 和 `getHandler()` 不直接参与业务逻辑。

它们让泛型组件知道“现在装饰的是哪个类、哪个方法”。

权限守卫据此读取 `@Roles()`。

日志守卫据此记录方法名称。

异常过滤器据此判断是否属于某一个业务控制器。

这些信息都来自当前请求，不会混到其他并发请求里。

处理函数执行完后，当前上下文失效。

不要在全局单例里把 `context` 保存为实例字段，否则下一个请求会覆盖它。

需要跨异步调用保留请求信息时，把 `requestId` 提取成值参数，或使用每请求存储。

## 本章小结

你现在能用 `ArgumentsHost` 和 `ExecutionContext` 读取入口类型、原始参数、控制器与处理方法。

先检查 `getType()`，再调用对应的 `switchTo...()`，可以避免跨传输层误用。

下一节把请求编号放进中间件，观察它为什么必须早于守卫执行。

## 参考链接

- [NestJS Execution context](https://docs.nestjs.com/fundamentals/execution-context)
