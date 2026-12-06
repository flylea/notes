# 03.02 Nest 的 Middleware

三个接口都需要在响应里带一个请求 ID。最先想到的办法，是在每个控制器里生成一次：


```ts
@Get()
findAll(@Res({ passthrough: true }) res: NodeResponse) {
  res.setHeader('x-request-id', randomUUID());
  return this.bookings.findAll();
}
```

复制三次以后，很快就会漏掉一个接口。中间件适合做这种“请求刚进来就要执行”的事。

![图 03.02-1 中间件在路由匹配之前执行](../../assets/0302-1-middleware-position.svg)

> **图 03.02-1** 中间件只拿到原始请求和响应，适合生成请求 ID、记录访问日志、设置响应头；它看不到最终会调用哪个 handler。

## 函数版中间件


```ts
export function requestId(
  req: NodeRequest,
  res: NodeResponse,
  next: () => void,
) {
  const id = req.headers['x-request-id'] ?? randomUUID();
  (req as NodeRequest & { requestId: string }).requestId = String(id);
  res.setHeader('x-request-id', id);
  next();
}
```

`next()` 调用后，请求继续往后走。不调用 `next()`，请求就停在这里。

注册到模块：


```ts
@Module({})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(requestId).forRoutes('*');
  }
}
```

`forRoutes('*')` 表示所有路由。也可以只绑某个控制器或某段路径。

## 类中间件

需要注入依赖时，写成类：


```ts
@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  constructor(private readonly config: ConfigService) {}

  use(req: NodeRequest, res: NodeResponse, next: () => void) {
    const id = req.headers['x-request-id'] ?? randomUUID();
    (req as NodeRequest & { requestId: string }).requestId = String(id);
    res.setHeader('x-request-id', id);
    res.setHeader('x-app-env', this.config.getOrThrow('NODE_ENV'));
    next();
  }
}
```

构造器注入让中间件能拿配置和日志。函数版拿不到容器里的 Provider，适合非常简单、无依赖的逻辑。

## 中间件能看见什么

中间件在 handler 之前执行，拿得到原始请求和响应，拿不到最终 handler 的方法元数据。它不知道“这个方法需要 ADMIN 还是 USER”。

需要读取控制器或方法上的权限标记时，用守卫。需要改返回值时，用拦截器。中间件只适合请求 ID、访问日志、CORS 这类原始请求处理。

## 常见错误

忘记调用 `next()`，请求会一直挂着。浏览器最终超时，日志里也没有后续记录。

在中间件里直接写响应，后面的守卫和控制器都不会执行。确实要拦截时，明确返回状态码，并说明这是终止请求。

把登录判断塞进中间件，后面读不到路由元数据，公开接口和权限接口只能靠路径字符串硬编码。登录判断放守卫。

## 你现在能做什么

- 写函数版和类中间件
- 用 `forRoutes` 控制作用范围
- 判断中间件能拿到什么、拿不到什么
- 知道登录和权限为什么不该放中间件

下一节写真正的守卫，让登录判断只出现一次。

<!-- chapter-nav:start -->
---

← [03.01 Nest 和 HTTP 适配器：只用 NodeAdapter](01-Nest和HTTP适配器-只用NodeAdapter.md) · [返回教程目录](../../README.md) · [03.03 Guard 基础：判断请求是否继续](03-Guard基础.md) →
<!-- chapter-nav:end -->
