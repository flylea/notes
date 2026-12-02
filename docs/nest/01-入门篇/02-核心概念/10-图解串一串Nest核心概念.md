# 02.10 串一串：启动时装配，请求时短路

同一个请求里的用户查询，在 `TraceGuard` 里做了一次，在 `TraceInterceptor` 里又做了一次。看一条 403 的日志会发现：`1 middleware`、`7 filter` 都在，`3 interceptor before` 根本没出现。被守卫拒绝的请求走不到拦截器，在拦截器里查用户，403 时就是白查。

Middleware、Guard、Interceptor、Pipe、ExceptionFilter 单独看都不难，难的是它们在一条请求里谁先谁后、谁把后面的步骤短路掉、异常又从哪条路返回。

一句话：这五样东西都不写业务，只负责给业务代码排一条固定通道；通道定好了，Controller 里才只剩业务本身。

## 两条时间线

Nest 里很多困惑，来自把“启动时”和“请求时”当成一回事。像开餐馆：开店前摆桌椅、定菜单、招人，只做一次；每来一桌客人，迎宾、验预约、点单、后厨、上菜，重走一遍。

两条时间线也会交叉。启动时创建的 Provider 会被每个请求复用，所以它的实例字段是共享的；请求时产生的数据，不能随手塞回启动时创建的对象里。

启动时，Nest 扫描模块树，实例化 Provider，解决依赖，登记 `method + path → handler`，再把这些切面挂到对应路由上。请求时，适配器收包，经过中间件、路由匹配、守卫、拦截器前半段、管道、handler、拦截器后半段，最后写响应。哪一步抛错，就拐进异常过滤器。这条通道是固定的，业务代码只负责在 handler 里返回结果或抛异常。

这个区别有个很实际的后果：Provider 默认在启动时就 new 好了，构造函数执行时还没有任何请求。所以构造函数里注入不到当前请求，也读不到当前用户。要请求数据，得从 `ExecutionContext` 或 `ArgumentsHost` 里取。

启动时和请求时分开之后，很多“为什么这里拿不到”就有了统一答案：原因往往不在代码，而在对象根本不在当前时间线上。没分清会卡在哪？在构造函数里想拿当前请求，单例 Provider 里根本还没有请求这回事，硬拿只能拿到空值，或者被迫把整个 Provider 改成 `Scope.REQUEST`。把当前用户存进单例 Provider 的实例字段，两个请求同时进来会互相串数据。

两类错误的表现完全不同。时间线搞错，通常报“字段是 undefined”；单例存请求状态，通常表现为偶发的数据串号，测试环境很难复现。前者改代码位置，后者改 Provider 作用域，别用同一个办法修。

## 五道岗各自能看到什么

按请求经过的顺序：

- 中间件是写字楼门口的闸机。所有人先刷卡进楼，但它不知道你上去找谁。没有它，日志、CORS、body 解析这些进门就该做的事得散在几十个路由里。
- 守卫是前台查预约。它知道你要去哪个房间，能决定放不放行。没有它，每个 handler 开头都得写一遍“登录了没、有权限没”。
- 拦截器是包在 handler 外面的夹层。进去之前垫一句，出来之后补一句。没有它，统计耗时、统一包装返回值得在每个 handler 里重复。
- 管道是安检机。只管这个东西能不能带进去、要不要换个形态，一次处理一个参数。没有它，`@Body()` 拿到的是随便什么形状的 JSON。
- 异常过滤器是整栋楼的排水口。哪一层漏水最后都从这儿出去。没有它，404、400、500 会各长各的样子。

它们各自能拿到什么，直接决定能干什么：

| 组件 | 拿到的上下文 | 能做什么 | 不能做什么 |
| --- | --- | --- | --- |
| Middleware | 原始 req、res、next | 改请求头、日志、CORS | 不知道 handler、拿不到路由元数据 |
| Guard | ExecutionContext、Reflector | 读元数据、查用户、短路请求 | 改响应体、包装 handler |
| Interceptor | ExecutionContext、CallHandler | 包裹 handler、改返回值、超时 | 不知道参数的校验结果 |
| Pipe | value、ArgumentMetadata | 转换、校验单个参数 | 访问 handler 的业务结果 |
| ExceptionFilter | exception、ArgumentsHost | 改写错误响应、记录日志 | 恢复业务、重试 |

这五道岗没有哪一道更高级，只有位置不同。把业务逻辑塞进任何一道，都会让下一道岗拿不到它需要的信息。上下文越窄，能做的事越少，也越不容易写出越权代码。一句话：手里有什么，决定你能干什么。想在中间件里读 `@Roles()`，或者在管道里查数据库判断权限，不是写不出来，是选错了层。拿不到就是拿不到，硬塞只能靠全局变量。

![图 02.10-1 启动装配与请求链路](../../assets/0210-1-request-pipeline.svg)

> **图 02.10-1** 启动时扫描、实例化、登记路由；请求时逐层经过五类组件，任何一层抛错都转向过滤器。

同类组件有多个时，顺序按范围从大到小：守卫和拦截器是全局、控制器、方法；管道是全局、控制器、方法、参数；过滤器只执行第一个匹配的。拦截器的“大”体现在外层：先注册的包住后注册的，前半段先执行，后半段逆序执行。这就是洋葱模型，理解了它，多个拦截器的日志顺序就不用死记。

## 五种短路路径

先写一条带编号的 trace，让日志自己把顺序打出来。中间件、守卫、拦截器各一：

```ts
@Injectable()
export class TraceMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction): void {
    console.log(`1 middleware ${req.originalUrl}`);
    next();
  }
}
@Injectable()
export class TraceGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    console.log(`2 guard ${request.originalUrl}`);
    if (request.header('x-trace-block') === '1') {
      throw new ForbiddenException('trace blocked');
    }
    return true;
  }
}
@Injectable()
export class TraceInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    console.log('3 interceptor before');
    return next.handle().pipe(
      tap(() => console.log('6 interceptor after')),
      catchError((error) => {
        console.log('6 interceptor error');
        return throwError(() => error);
      }),
    );
  }
}
```

管道、过滤器、控制器各一：

```ts
@Injectable()
export class TracePipe implements PipeTransform<string, string> {
  transform(value: string): string {
    console.log(`4 pipe ${value}`);
    if (value === 'blocked') {
      throw new BadRequestException('name is blocked');
    }
    return value.trim();
  }
}
```

```ts
@Catch()
export class TraceFilter implements ExceptionFilter {
  constructor(private readonly adapterHost: HttpAdapterHost) {}
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    console.log(`7 filter ${status}`);
    this.adapterHost.httpAdapter.reply(ctx.getResponse(), { statusCode: status }, status);
  }
}
```

```ts
@Controller('trace')
export class TraceController {
  @Get('ok')
  ok(@Query('name', new DefaultValuePipe('guest'), TracePipe) name: string) {
    console.log('5 handler ok');
    return { name };
  }
  @Get('fail')
  fail(): never {
    console.log('5 handler fail');
    throw new Error('demo failure');
  }
}
```

注册时，全局的归全局，具体的归具体：

```ts
@Module({
  controllers: [TraceController],
  providers: [
    { provide: APP_GUARD, useClass: TraceGuard },
    { provide: APP_INTERCEPTOR, useClass: TraceInterceptor },
    { provide: APP_FILTER, useClass: TraceFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(TraceMiddleware).forRoutes(TraceController);
  }
}
```

`TracePipe` 只挂在参数上。中间件绑定到控制器，Nest 会扫描该控制器的每个 handler，逐条展开成精确路由，所以 `/api/trace/nope` 不会执行 `1`。只有 `forRoutes('*splat')` 这类通配符，才能让 404 也先经过中间件。

```bash
curl -s 'http://localhost:3000/api/trace/ok?name=alice'
curl -s 'http://localhost:3000/api/trace/ok?name=blocked'
curl -s 'http://localhost:3000/api/trace/fail'
curl -s -H 'x-trace-block: 1' 'http://localhost:3000/api/trace/ok?name=alice'
```

【预期输出】

```text
200 {"name":"alice"}
400 {"statusCode":400,"message":"name is blocked"}
500 {"statusCode":500,"message":"Internal server error"}
403 {"statusCode":403,"message":"trace blocked"}
```

对应日志是五种序列：

```text
成功：1 → 2 → 3 → 4 → 5 → 6
守卫拒绝：1 → 2 → 7
管道失败：1 → 2 → 3 → 4 → 6(error) → 7
handler 抛错：1 → 2 → 3 → 4 → 5 → 6(error) → 7
路由不存在：7
```

日志顺序不要靠背。把五条路径各跑一次，对比哪一号没出现，比记“守卫在管道前”更可靠。日志里的编号只是教学顺序，真实项目不要在日志里写数字，写阶段名，否则插入一个新切面就要改所有编号。管道失败和 handler 抛错都会打 `6 interceptor error`，区别在前者没有 `5`、后者有；守卫拒绝连 `3` 都没有。每个请求都会经过每一层这句话是错的，前面一道岗摆手，后面的人根本不知道有人来过。

两个顺序最容易记反。守卫在管道之前，像进演唱会先验票再安检，没票的人不该先被搜一遍包。拦截器的前半段在管道之前，后半段在 handler 之后，像包住 handler 的两片面包；管道失败时 `catchError` 能看见错误，但 handler 根本不会执行。

## 数据形状换了几次

同一个人，进公司刷工牌、在工位上是员工、报销单上是一行身份证号、对外名片上是头衔。形状变化的目的，是让每一层只看见自己需要的数据，避免数据库字段一路泄露到响应。数据也一样，从网络进来到落进数据库，形状换了好几次：

![图 02.10-2 数据形状的变化](../../assets/0210-2-data-shapes.svg)

> **图 02.10-2** 同一个业务对象在入口、业务层、持久层和响应层使用不同形状。客户端 JSON、DTO、Service 的业务参数、Repository 的查询条件、数据库行、Mapper 裁出的 VO、最后的响应 JSON。

| 词 | 一句话 | 判断标准 |
| --- | --- | --- |
| DTO | 跨层传数据的载体，不带业务逻辑 | 面向接口契约，字段可裁剪、组合、改名 |
| Entity / PO | 领域对象，或与表一一对应的行对象 | 字段跟列一一对应 |
| VO | 给某一端消费的裁剪结果 | 没有业务不变量，只为好消费 |
| Repository | 面向聚合根或表的持久化抽象 | 只管怎么取，不管取来干什么 |
| Mapper | 在形状之间搬字段的代码 | 只做转换，不做业务判断 |

接口契约变更时，先改 DTO 和 Mapper，不要直接改数据库行对象。DTO 和 PO 的区别在方向。拿 PO 直接当响应，`users` 表加一列密码哈希，接口就多泄露一个字段；拿请求 DTO 当响应，客户端传的 `isAdmin` 会原样回来。另外 DTO 必须是 `class` 而不是 `interface`，因为校验管道要靠运行时还存在的类找规则，`interface` 编译后会被擦成 `Object`。

判断一个类是不是 Provider，看它有没有被容器托管，不看名字里有没有 Service。Service 和 Provider 也不是一回事。Service 是角色，Provider 是容器概念。像公司花名册，不管你是开发、保安还是外包，只要挂在册子上就都算员工。`@Injectable()` 标记的类进容器，容器里托管的一切都叫 Provider：Service、Guard、Repository、工厂都是。

把 HTTP 类型挡在入口，Service 才能在定时任务、CLI 和消息消费者里复用。判断 Controller 和 Service 的标准很硬：这段代码需不需要 HTTP 才能成立。要 `@Body()`、`@Param()`、`@Res()`，要拼状态码，它在 Controller；只吃普通参数、只吐普通对象，它在 Service。Service 里出现 `Request`、`Response` 或任何 HTTP 装饰器，就是越界了。

中间件的注册范围决定它能不能看见 404。绑到控制器上，只覆盖该控制器展开后的路由；绑通配符，才会连未命中的请求一起接住。

守卫返回 `false` 和抛异常都能短路，但前者没有错误信息。需要客户端知道原因时，抛 `ForbiddenException` 更合适。

拦截器的顺序按注册顺序套娃。先注册的在外层，后半段最后执行；调换两个全局拦截器，日志顺序就会反过来。

管道的职责只有转换和校验。把权限判断塞进管道，等于绕过了守卫的顺序，还会让参数校验承担它不该承担的上下文。

过滤器只负责把异常翻译成响应。在过滤器里重试业务、补数据库写入，都会让一次失败变成两次副作用。

trace 里的编号只适合教学。真实项目用阶段名和请求 ID，新增一层时不用改所有日志。

性能优化先测量，再决定砍哪一层。全局守卫和全局管道最容易变成每请求的固定开销，但也最容易被误判成“框架慢”。

选层先看上下文，再看习惯。需要原始请求用中间件，需要用户和元数据用守卫，需要包裹返回值用拦截器，需要参数格式用管道，需要统一错误用过滤器。

## 排错表

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 守卫里拿不到 `request.user` | 认证中间件还没执行，或守卫顺序不对 | 认证放在守卫链前 |
| 鉴权没执行，管道却已校验参数 | 守卫没有全局注册，或被路由排除 | 检查绑定范围 |
| 拦截器里 `next.handle()` 没执行 | 提前返回缓存，或忘记返回 | 明确缓存命中与正常路径的分支 |
| 404 返回框架默认结构 | 全局过滤器没注册 | 用 APP_FILTER 兜底 |
| 过滤器拿到的响应已发送 | 用了 `@Res()` 并手动 `json()` | 检查 headersSent，或改用 passthrough |
| 全局管道把 `@Req()` 也校验了 | 全局管道作用于所有参数 | 用参数级管道 |
| 拦截器顺序与预期相反 | 先注册的在外层，后半段逆序 | 按洋葱模型推一遍 |
| 以为 404 不会跑中间件 | 当前只绑了具体路由 | 要覆盖 404，用通配符 |

几条边界，越早定越好。全局增强器要有清单，`APP_GUARD`、`APP_INTERCEPTOR`、`APP_PIPE`、`APP_FILTER` 分散在各模块时，新人很难还原执行顺序。性能开销在全局层会被放大，全局守卫每请求一次鉴权查询、全局管道每参数一次校验，都会随 QPS 放大。可观测性只做一次，请求 ID 在中间件生成，异常过滤器带出，日志里贯穿，不要在五层各生成一个。

跑通这条 trace 之后，再遇到“这个逻辑放哪”的问题，先问它需要什么上下文，而不是先找拦截器。分层解决写在哪，链路解决什么时候执行，两个维度合起来，一个需求落到代码里就有位置了。

<!-- chapter-nav:start -->
---

← [02.09 如何创建动态模块](09-如何创建动态模块.md) · [本章目录](README.md) · [03.01 Nest和Express的关系，如何切到fastify](../03-请求链路/01-Nest和Express的关系，如何切到fastify.md) →
<!-- chapter-nav:end -->
