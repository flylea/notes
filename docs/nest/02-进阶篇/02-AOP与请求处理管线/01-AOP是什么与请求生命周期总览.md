# AOP 是什么与请求生命周期总览

创建一条会议室预订时，`BookingsService` 只需要检查会议室、时间和冲突。

客户端发来的请求却还要先确认登录状态，再检查角色，再校验时间格式。

返回结果以后，接口还要统一包装响应并记录耗时。

把这些工作全部写进每一个控制器方法，代码很快就会重复。

例如十个接口都要写相同的登录检查，第十一次改动就要修改十处。

这类在多个业务方法前后重复出现的工作，通常叫横切关注点。

权限、日志、参数校验、响应格式和异常处理都属于横切关注点。

把这些逻辑从业务方法中提出来，再统一挂到请求处理流程上，这种做法叫面向切面编程。

英文名称是 Aspect-Oriented Programming，简称 AOP。

NestJS 没有引入新的编程语言特性来实现 AOP。

它通过装饰器、元数据和请求管线，把通用逻辑放进固定的组件位置。

## 先看一条请求会经过哪些组件

请求先到达 HTTP 适配器。

NodeAdapter 把底层 HTTP 请求交给 Nest 的路由解析流程。

路由找到对应的控制器方法以后，请求依次经过中间件、守卫、拦截器、管道和处理器。

处理器就是控制器方法，也就是 handler。

方法调用 Service 并得到结果以后，执行顺序反过来向外返回。

拦截器可以在这条返回路径上修改结果，响应拦截器就工作在这里。

任何一层抛出异常，正常的返回路径都会中断。

异常会进入异常过滤器，再由过滤器写出错误响应。

![请求经过中间件、守卫、拦截器、管道和异常过滤器](../../assets/06-request-pipeline.png)

*图 1-1：正常请求从外向内进入控制器，再从内向外返回；失败路径进入异常过滤器。*

来源：原教程仓库既有本地示意图。

![五类切面在请求链中的位置](../../assets/0303-1-aop-pipeline.svg)

*图 1-2：五类切面围绕控制器方法工作，每类组件只处理请求生命周期中的一段。*

来源：原教程仓库既有本地示意图。

## 用一条创建预订请求走完整个流程

客户端向 `POST /api/bookings` 发送下面这份请求体。

```json
{
  "roomId": "4a63e12f-6bb2-4be7-b5a1-9b7d8eeb0a2e",
  "startAt": "2026-12-28T09:00:00+08:00",
  "endAt": "2026-12-28T10:00:00+08:00"
}
```

这段 JSON 只有三个业务字段。

客户端没有在请求体里说明自己是谁，也没有附带角色信息。

身份由请求头里的访问令牌决定。

请求进入中间件时，框架还没有验证令牌。

中间件可以先读取 `x-request-id`，为本次请求生成一个编号。

编号会写回响应头，日志也使用同一个值。

请求继续进入全局认证守卫。

守卫读取 `Authorization` 请求头，检查令牌是否有效。

令牌无效时，守卫抛出 `UnauthorizedException`，接口返回 401。

令牌有效时，守卫把用户信息写入 `request.user`，并返回 `true`。

接着执行授权守卫。

授权守卫读取 `@Can()` 或角色元数据，判断当前用户能不能创建预订。

身份有效但权限不足时，接口返回 403。

守卫通过以后，拦截器开始执行 `next.handle()` 之前的部分。

这一部分可以记录开始时间，也可以把请求编号写入日志上下文。

随后，全局 `StandardSchemaValidationPipe` 读取 `@Body({ schema })` 上的 Zod Schema。

它把字符串形式的日期检查和转换成方法需要的类型。

请求体不合法时，管道抛出 400。

控制器方法不会执行，Service 也不会收到坏数据。

参数合法以后，控制器调用 `BookingsService.create()`。

Service 检查会议室是否存在、时间是否冲突、用户有没有权限。

检查全部通过时，Service 返回新建的预订对象。

返回值沿着管线向外走，响应拦截器把它包成 `{ data: booking }`。

拦截器还可以在返回以后统计耗时。

响应最终写回客户端。

## 控制器只保留业务入口

控制器方法可以写得只剩参数声明和一次 Service 调用。

```ts
import {
  Body,
  Controller,
  Post,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { CurrentUser, type AuthUser } from '../auth/current-user.decorator.js';
import {
  createBookingSchema,
  type CreateBookingInput,
} from './dto/create-booking.schema.js';
import { BookingPolicy } from './booking.policy.js';
import { BookingsService } from './bookings.service.js';

@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Can(BookingPolicy, 'create')
  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createBookingSchema })
    input: CreateBookingInput,
  ) {
    return this.bookingsService.create(input, user);
  }
}
```

上面的方法只表达两件业务事实。

当前用户提交了一份合法的预订输入，预订由 `BookingsService` 创建。

登录检查由全局认证守卫完成，角色和资源权限由授权守卫完成。

时间格式和字段范围由 Zod Schema 与校验管道完成。

统一响应由响应拦截器完成，错误响应由全局异常过滤器完成。

这就是 AOP 在当前项目里的实际用途。

业务规则仍留在 Service，控制器只处理 HTTP 入口。

## 为什么组件顺序很重要

假设一个未登录请求同时缺少 `roomId`。

如果管道先执行，客户端会先收到 400。

客户端补全字段以后再次请求，才会收到 401。

客户端要做两轮修改，排查体验很差。

如果守卫先执行，客户端第一次就能收到 401。

客户端先登录，再提交完整请求，流程更自然。

因此 Nest 把守卫固定在管道之前。

中间件也早于守卫。

中间件拿不到守卫写入的 `request.user`。

在中间件里检查角色，会缺少已经验证过的用户信息。

身份验证必须放在守卫，不能挪到中间件。

同理，响应包装发生在处理器返回以后。

在处理器执行前包装结果，只会得到一个尚未产生的值。

拦截器通过 `next.handle()` 返回的 Observable 把返回路径也包住。

这正是它能同时观察进入和返回两个时刻的原因。

## 五类组件分别适合做什么

先理解每类组件拿到的数据和执行时机，再看它们的用途。

中间件拿到原始 HTTP 请求和响应，适合请求编号、跨域响应头和基础访问日志。

守卫决定请求能不能继续，适合登录、角色和权限判断。

拦截器包住处理器调用，适合耗时记录、日志上下文和响应包装。

管道处理将要传给方法的参数，适合类型转换和输入校验。

异常过滤器接住任意一层抛出的错误，适合生成统一错误响应。

这五类组件都不应该承担会议室冲突、取消规则等业务判断。

业务规则需要读取业务数据，也会随产品变化改变。

把它们放进通用组件，会让权限和参数代码越来越难读。

## 观察失败请求怎样跳过后面的步骤

创建一个缺少令牌的请求。

```bash
curl -i -X POST http://localhost:3000/api/bookings \
  -H 'content-type: application/json' \
  -d '{"roomId":"not-a-uuid"}'
```

上面的请求既没有令牌，也没有合法的 `roomId`。

全局认证守卫先执行，请求在进入管道前就返回 401。

服务端日志里不会出现 `BookingsService` 的执行记录。

补上有效令牌以后再次发送。

```bash
curl -i -X POST http://localhost:3000/api/bookings \
  -H 'content-type: application/json' \
  -H "authorization: Bearer ${ACCESS_TOKEN}" \
  -d '{"roomId":"not-a-uuid"}'
```

上面的请求这次通过守卫，管道发现 `roomId` 不是 UUID，接口返回 400。

错误响应仍由全局异常过滤器生成。

守卫抛出的 401、管道抛出的 400 和 Service 抛出的 409 共用同一个错误出口。

## 排查时先确定失败发生在哪一层

如果请求返回 401 或 403，先检查守卫。

查看令牌是否过期、`Authorization` 头是否写对、角色或策略是否匹配。

如果返回 400，先检查参数 Schema 和 Pipe。

查看请求字段名、类型、必填项和转换规则。

如果日志里出现 Service 的执行记录，却返回 409，问题在业务规则。

如果日志里抛出 `TypeError`，并且接口返回 500，先检查控制器拿到的参数形状。

如果返回的内容缺少 `data` 外壳，检查响应拦截器是否注册成功。

如果文件下载也被包成 JSON，检查响应拦截器有没有跳过 `StreamableFile`。

先从状态码定位组件，再查看对应组件的代码，比从控制器第一行开始读更快。

## 参考拆解：AOP 把哪些逻辑从业务里抽出来

下面保留参考教程的完整步骤、代码和截图，用来把概念和实际操作对应起来。

代码里出现的 TypeORM、MySQL、class-validator、Passport、@nestjs/jwt、Swagger 或 Express 写法属于参考项目背景；当前项目按 NestJS 12、NodeAdapter、Zod 4 与官方认证包编写，读到旧写法时只对照思路，不直接照抄进新项目。

后端框架基本都是 MVC 的架构。

MVC 是 Model View Controller 的简写。

MVC 架构下，请求会先发送给 Controller，由它调度 Model 层的 Service 来完成业务逻辑，然后返回对应的 View。

![图 2](../../assets/nest-ref/83631cebcbdd.png)

*图 2：参考教程中与“MVC 是 Model View Controller 的简写。MVC 架构…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/580375b654ac445cb2cd07784824104c~tplv-k3u1fbpfcp-watermark.image?)。*

在这个流程中，Nest 还提供了 AOP（Aspect Oriented Programming）的能力，也就是面向切面编程的能力。

AOP 是什么意思呢？

什么是面向切面编程呢？

一个请求过来，可能会经过 Controller（控制器）、Service（服务）、Repository（数据库访问）的逻辑：

![图 3](../../assets/nest-ref/f01ce5337e14.png)

*图 3：参考教程中与“一个请求过来，可能会经过 Controller（控制器）、Service（服…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/109025024af543febb44ca2a70ca9f92~tplv-k3u1fbpfcp-watermark.image?)。*

如果想在这个调用链路里加入一些通用逻辑该怎么加呢？

比如日志记录、权限控制、异常处理等。

容易想到的是直接改造 Controller 层代码，加入这段逻辑。

这样可以，但是不优雅，因为这些通用的逻辑侵入到了业务逻辑里面。

能不能透明的给这些业务逻辑加上日志、权限等处理呢？

那是不是可以在调用 Controller 之前和之后加入一个执行通用逻辑的阶段呢？

比如这样：

![图 4](../../assets/nest-ref/618d4dfb2603.png)

*图 4：参考教程中与“比如这样：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9f99087120e847eab901738bf8504d21~tplv-k3u1fbpfcp-watermark.image?)。*

是不是就和切了一刀一样？

这样的横向扩展点就叫做切面，这种透明的加入一些切面逻辑的编程方式就叫做 AOP（面向切面编程）。

**AOP 的好处是可以把一些通用逻辑分离到切面中，保持业务逻辑的纯粹性，这样切面逻辑可以复用，还可以动态的增删。**

其实 Express 的中间件的洋葱模型也是一种 AOP 的实现，因为你可以透明的在外面包一层，加入一些逻辑，内层感知不到。

而 Nest 实现 AOP 的方式更多，一共有五种，包括 Middleware、Guard、Pipe、Interceptor、ExceptionFilter。

新建个 nest 项目，我们挨个试一下：

```bash
nest new aop-test
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 5](../../assets/nest-ref/f8f7b368b924.png)

*图 5：参考教程中与“新建个 nest 项目，我们挨个试一下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0b73ed377eb44e3f85ff0c818fa37e1a~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=908&h=736&s=165169&e=png&b=020202)。*

## 参考拆解：几种 AOP 机制的执行顺序

Middleware、Guard、Pipe、Interceptor、ExceptionFilter 都可以透明的添加某种处理逻辑到某个路由或者全部路由，这就是 AOP 的好处。

但是它们之间的顺序关系是什么呢？

调用关系这个得看源码了。

对应的源码是这样的：

![图 6](../../assets/nest-ref/1cf26a73320d.png)

*图 6：参考教程中与“对应的源码是这样的：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1a6c3d7eebcc4d248bd8df8c1f71f7ed~tplv-k3u1fbpfcp-watermark.image?)。*

很明显，进入这个路由的时候，会先调用 Guard，判断是否有权限等，如果没有权限，这里就抛异常了：

![图 7](../../assets/nest-ref/8c15aa9dbdbc.png)

*图 7：参考教程中与“很明显，进入这个路由的时候，会先调用 Guard，判断是否有权限等，如果没有…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f066097b408148f7aa96b301e4613ca9~tplv-k3u1fbpfcp-watermark.image?)。*

抛出的 ForbiddenException 会被 ExceptionFilter 处理，返回 403 状态码。

如果有权限，就会调用到拦截器，拦截器组织了一个链条，一个个的调用，最后会调用的 controller 的方法：

![图 8](../../assets/nest-ref/de1bc1f67773.png)

*图 8：参考教程中与“如果有权限，就会调用到拦截器，拦截器组织了一个链条，一个个的调用，最后会调用…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/20d438fd167e438cb63307c10643308a~tplv-k3u1fbpfcp-watermark.image?)。*

调用 controller 方法之前，会使用 pipe 对参数做处理：

![图 9](../../assets/nest-ref/2e7452c56d9a.png)

*图 9：参考教程中与“调用 controller 方法之前，会使用 pipe 对参数做处理：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cc6133a5919044d29decd780253b7f6f~tplv-k3u1fbpfcp-watermark.image?)。*

会对每个参数做转换：

![图 10](../../assets/nest-ref/9799a057efb5.png)

*图 10：参考教程中与“会对每个参数做转换：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2017b403a0fb4bc6a41b261fd7cb2da0~tplv-k3u1fbpfcp-watermark.image?)。*

ExceptionFilter 的调用时机很容易想到，就是在响应之前对异常做一次处理。

而 Middleware 是 express 中的概念，Nest 只是继承了下，那个是在最外层被调用。

![图 11](../../assets/nest-ref/ead27d2632f0.png)

*图 11：参考教程中与“而 Middleware 是 express 中的概念，Nest 只是继承了…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a4d0291cafa9449ca4702617464c5979~tplv-k3u1fbpfcp-watermark.image?)。*

这就是这几种 AOP 机制的调用顺序。

把这些理清楚，就知道什么逻辑放在什么切面里了。

案例代码在[小册仓库](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/aop-test)。

## 本章小结

你现在能把一条请求拆成中间件、守卫、拦截器、管道、控制器和异常过滤器。

组件顺序决定客户端先收到哪类错误，也决定每类组件能看到哪些数据。

通用逻辑放在切面里，会议室冲突和预订规则继续放在 Service。

接下来的章节会沿着这条请求路径逐个拆开组件，并给出对应的失败恢复办法。

## 参考链接

- [NestJS Middleware](https://docs.nestjs.com/middleware)
- [NestJS Guards](https://docs.nestjs.com/guards)
- [NestJS Interceptors](https://docs.nestjs.com/interceptors)
- [NestJS Pipes](https://docs.nestjs.com/pipes)
- [NestJS Exception filters](https://docs.nestjs.com/exception-filters)
