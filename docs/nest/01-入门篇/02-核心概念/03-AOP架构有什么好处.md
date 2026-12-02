# 02.03 AOP：把横切逻辑从业务里拿出来

给 `GET /bookings` 加一个耗时响应头，最直接的写法是在 handler 里记两次时间。第二个接口、第三个接口也这么写，很快就会出现四十份重复代码。

先用一次请求看看现状：

```bash
curl -i -s http://localhost:3000/bookings
```

【预期输出】

```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
```

没有耗时，也没有请求 ID。想统一加，就得找一个能包住所有 handler 的位置。

一句话：**AOP 把日志、鉴权、校验、计时这些横着穿过所有业务的功能，放进请求链的固定插槽，业务方法只留业务。**

## 横切逻辑为什么不能复制

这类逻辑像每道菜出锅前撒的那把盐。它不属于任何一道菜，可每道菜都得撒。真让你在四十个菜谱里各写一行“撒盐”，菜谱就没法看了。

业务按用例竖着切：下单、取消、查询，各是一条线。日志、鉴权、计时横着穿过所有用例，所以叫横切关注点。把它们抄进每个 handler，业务代码会被淹没；抽成普通函数，又拿不到 `Logger`、`ConfigService` 这些靠依赖注入才有的实例，也拿不到“当前是哪个类、哪个方法”。

处理这类问题的编程范式叫面向切面编程，英文缩写 AOP。它不改业务方法源码，在方法执行前、执行后或抛异常时插入统一逻辑。

OOP 用继承和组合复用纵向结构，AOP 负责横向的公共行为。两者互补。Nest 也不是完整的 AOP 框架：没有切点表达式，不做编译期织入，不生成代理类。它靠装饰器写下元数据，请求进来时由运行时按固定顺序调用你注册的切面类。

所以 Nest 里的“切面”没有新语法，就是实现了 Middleware、Guard、Pipe、Interceptor、ExceptionFilter 之一，并注册到某个位置的类。

## 五个插槽

同样一件事，塞进中间件会拿不到路由元数据，塞进拦截器又太晚。先看清每一段能看到什么。

这些词在 01.02 的零件表里已经出现过，这里只讲它们在请求链路里的分工和边界。

| 切面 | 能看到什么 | 适合做 | 做不到 |
| --- | --- | --- | --- |
| Middleware | 原始 `req`、`res`、`next` | 请求 ID、CORS、压缩 | 不知道命中哪个 Controller |
| Guard | `ExecutionContext`、路由元数据 | 登录、角色、租户判断 | 不能改响应体 |
| Pipe | 参数值、参数类型、schema | 转换、校验、默认值 | 只管参数，管不到响应 |
| Interceptor | `ExecutionContext`、`next.handle()` | 计时、缓存、响应包装 | 拿不到参数值 |
| ExceptionFilter | 异常对象、`ArgumentsHost` | 统一错误体、上报 | 接不到正常返回值 |

一句话记这五层：中间件管进门之前，守卫管让不让进，管道管带进来的东西对不对，拦截器管进去和出来时顺手做点什么，过滤器管出事了怎么收场。

中间件和拦截器最容易混。中间件跑在路由匹配之前，拿到的是平台原始的请求对象，适合做请求 ID、CORS、压缩这类与业务无关的入口处理。拦截器跑在路由匹配之后，知道当前是哪个 Controller、哪个方法，还能拿到 handler 的返回值，适合做计时、缓存、响应包装。

写第一行代码前先问：我需要的信息，这个位置有没有？答案是否，就换下一个插槽，别硬凑。

登录校验放 Guard，因为它只需要请求头和路由元数据，拒绝得越早越省资源。参数校验放 Pipe，因为只有它拿得到参数值和参数类型。统一错误体放 ExceptionFilter，因为只有它能保证异常从哪层抛出都被接住。

Guard 拿到的 `ExecutionContext` 能切出 HTTP 请求，也能切出 RPC 的上下文。同一份守卫换一个适配器还能用，这是它比中间件更适合做鉴权的原因。

反过来，把查库的权限判断放 Guard，会让每个请求先打一次库。把计时放 Middleware，日志里只剩 URL，没有 handler 名。

中间件也能计时，但它只能看到 URL 和状态码。想知道“是 `BookingsController.findOne` 慢，还是下游数据库慢”，必须拿到 handler 的元数据。拦截器的 `ExecutionContext` 正好提供这些信息，所以计时、审计这类要归属到具体方法的逻辑，放在拦截器更合适。

![图 02.03-1 请求穿过五类切面的固定顺序](../../assets/0203-1-aop-pipeline.svg)

> **图 02.03-1** 正常请求从上往下走；任何一层抛错，都会转到右侧的异常过滤器。

## 顺序规则

几乎所有“为什么没生效”都能从顺序里找到答案。

Guard 由外向内：全局 Guard、控制器级、方法级，任何一层返回 `false` 或抛异常，后面的都不执行。

Interceptor 进入正序、退出逆序。先注册的在最外层。日志里看到 `A enter → B enter → B exit → A exit` 才是对的。

ExceptionFilter 从最具体开始找：方法级、控制器级、全局，命中第一个 `@Catch()` 匹配的就停，异常不会在过滤器之间接力。

`@Catch()` 不带参数表示接所有异常；写 `@Catch(HttpException)` 只接 HTTP 异常，其他异常继续往上抛。生产里常用两个过滤器：一个接业务异常，一个接未知异常，后者负责记堆栈和返回兜底错误体。

Pipe 按参数执行。一个 handler 有三个参数，就有三次转换和校验，任何一个失败都会转进异常过滤器。

还有一条更隐蔽：路由没匹配上时，守卫、管道、拦截器都不执行，但全局 ExceptionFilter 仍会接住这个 404。原因是 Nest 给未匹配路由单独挂了一个 not-found handler，它也走异常过滤器。

## 先加一个计时拦截器

计时只需要进入和离开两个点，拦截器正好有 `next.handle()`：

```ts
@Injectable()
export class TimingInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const start = performance.now();
    const res = context.switchToHttp().getResponse<Response>();
    return next.handle().pipe(
      tap(() => {
        res.setHeader('X-Response-Time', `${(performance.now() - start).toFixed(1)}ms`);
      }),
    );
  }
}
```

`next.handle()` 返回 RxJS Observable。`tap` 在成功返回时执行，此时响应还没写出去，改响应头安全。换成 `finalize` 也能计时，但它在响应结束后才跑，这时再 `setHeader` 会报响应头已发送。

注册成全局拦截器：

```ts
const app = await NestFactory.create(AppModule);
app.useGlobalInterceptors(new TimingInterceptor());
await app.listen(3000);
```

没有依赖的切面可以直接 `new`。需要注入 `Logger`、`ConfigService` 时，改用 `APP_INTERCEPTOR` 令牌注册，让容器负责创建。

```ts
@Module({
  providers: [
    { provide: APP_INTERCEPTOR, useClass: TimingInterceptor },
  ],
})
export class AppModule {}
```

`APP_INTERCEPTOR` 注册的拦截器也是全局的，区别只在于它由容器创建，构造器里可以注入其他 Provider。

## 业务与错误各跑一遍

控制器只留业务：

```ts
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get()
  findAll() {
    return this.bookings.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.bookings.findOne(id);
  }
}
```

服务找不到预订时抛 `NotFoundException`。这个异常会跳过拦截器的成功分支，转进过滤器：

```ts
findOne(id: string) {
  const booking = this.bookings.get(id);
  if (booking === undefined) {
    throw new NotFoundException(`预订 ${id} 不存在`);
  }
  return booking;
}
```

全局过滤器负责统一错误体，并带一个错误 ID：

```ts
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    res.status(status).json({
      statusCode: status,
      message: exception instanceof Error ? exception.message : 'Unknown error',
      errorId: randomUUID(),
    });
  }
}
```

`exception instanceof HttpException` 用来区分主动抛出的业务异常和没接住的未知错误。前者保留状态码和 message，后者统一返回 500，堆栈只写日志，不返回给客户端。

写过滤器时先判断 `res.headersSent`。响应已经发出去，再调 `res.status()` 会抛 `ERR_HTTP_HEADERS_SENT`，把原始错误盖掉。流式响应和 SSE 尤其容易碰到这种情况。

在入口注册：

```ts
app.useGlobalFilters(new AllExceptionsFilter());
```

## 验证

成功请求会带上耗时：

```bash
curl -i -s http://localhost:3000/bookings
```

【预期输出】

```text
HTTP/1.1 200 OK
X-Response-Time: 0.8ms
```

请求一个不存在的路由：

```bash
curl -i -s http://localhost:3000/nope
```

【预期输出】

```text
HTTP/1.1 404 Not Found
X-Error-Id: 6f1c2a9e-3b7d-4c8e-9a1f-2d5b7c9e0a3f
```

这个 404 没有 `X-Response-Time`。拦截器没跑，过滤器跑了。把这两条结果放在一起，就能记住切面的边界。

## 边界

多个全局拦截器按注册顺序进入，按相反顺序退出。日志里先出现的 enter 属于最外层，别把顺序读反。

拦截器里不能做太重的活。它在每个请求的主路径上，查一次库就多一次延迟。缓存命中判断可以做，缓存回源要慎重。

响应已经写出去以后，不能再改头。SSE、文件流这类场景，拦截器只适合做前置判断，不适合包一层 `tap` 去改响应。

异常过滤器只接异常，管不到正常返回值。统一响应格式要在拦截器里做，错误格式在过滤器里做，两边各管一段。

切面也不该藏业务规则。把价格计算、库存扣减塞进拦截器，调试时很难看出这笔订单为什么少了一件。切面只做与业务无关的重复动作。

还有一类逻辑不适合切面：需要精确控制执行位置的。事务提交必须在业务返回之后、响应发出之前，用拦截器写要非常小心顺序，放回服务层用显式调用反而更清楚。顺序错一次，事务可能已经提交，响应却失败了。

## 收束

AOP 的价值在收口。日志、鉴权、校验、计时各回各的插槽，业务方法只写业务。选插槽时先看信息够不够，再看执行时机对不对。顺序记不住就记一句：守卫决定进不进，管道决定参数对不对，拦截器包住进出，过滤器兜住异常。

下一节把 Nest 的装饰器按用途分组，一次看清它们各自往哪一层写信息。

<!-- chapter-nav:start -->
---

← [02.02 全局模块与关闭钩子](02-全局模块和生命周期.md) · [本章目录](README.md) · [02.04 装饰器：写便签的人和读便签的人](04-一网打尽Nest全部装饰器.md) →
<!-- chapter-nav:end -->
