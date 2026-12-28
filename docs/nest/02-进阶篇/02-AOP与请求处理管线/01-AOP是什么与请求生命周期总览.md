# AOP 是什么与请求生命周期总览

后端框架基本都是 MVC 的架构。
MVC 是 Model View Controller 的简写。
MVC 架构下，请求会先发送给 Controller，由它调度 Model 层的 Service 来完成业务逻辑，然后返回对应的 View。

![MVC 中的 Controller、Service 和响应](../../assets/nest-ref/83631cebcbdd.png)

*图 1：请求先到 Controller，再由它调用 Service 完成业务逻辑。*

在这个流程中，Nest 还提供了 AOP（Aspect Oriented Programming）的能力，也就是面向切面编程。

AOP 是什么意思，什么是面向切面编程？
一个请求过来，可能会经过 Controller、Service、Repository 的调用链路：

![请求经过 Controller、Service 和 Repository](../../assets/nest-ref/f01ce5337e14.png)

*图 2：一次查询会向下穿过多个业务层。*

如果想在这个调用链路里加入通用逻辑，比如日志记录、权限控制、异常处理，该怎么办？
容易想到的是直接改造 Controller 层代码，把日志和权限判断塞进 handler。

这样可以，但是不优雅，因为这些通用逻辑侵入到了业务逻辑里面。

会议室列表接口要记录耗时，创建预订接口也要记录耗时。
如果每个 handler 都自己写一遍，漏掉一个接口就会出现不一致。
能不能透明地给这些业务逻辑加上日志、权限等处理呢？

可以在调用 Controller 之前和之后加入一个执行通用逻辑的阶段：

![在调用链路外增加通用切面](../../assets/nest-ref/618d4dfb2603.png)

*图 3：在业务调用外增加一层，业务代码不需要知道这层逻辑存在。*

是不是就和切了一刀一样？
这样的横向扩展点就叫做切面。
用透明的方式加入切面逻辑的编程方式，就叫做 AOP，也就是面向切面编程。

AOP 的好处是可以把一些通用逻辑分离到切面中，保持业务逻辑的纯粹性。
切面逻辑可以复用，还可以动态增删。

Express 中间件的洋葱模型也是一种 AOP 实现，因为可以透明地在外面包一层，内层感知不到。
Nest 实现 AOP 的方式更多，一共有 5 种：

- Middleware，中间件
- Guard，守卫
- Pipe，管道
- Interceptor，拦截器
- ExceptionFilter，异常过滤器

## 一次创建预订请求经过哪些切面

假设用户调用 `POST /rooms/r1/bookings`，要为一间会议室创建预订。
请求进入 Nest 后，并不是直接跳到 `BookingsController.create()`。
它要沿着请求管线依次经过多个组件：

```text
请求
  → Middleware
  → Guard
  → Interceptor 前半段
  → Pipe 校验参数
  → Controller
  → Service
  → Interceptor 后半段
  → 响应
```

这条路径中最外层是 Middleware。
它在路由匹配之前执行，能拿到原始请求和响应，但拿不到最终要调用的 Controller 和 handler 方法。

接着进入 Guard。
Guard 判断这个请求有没有权限访问目标路由，返回 `false` 时直接拒绝。

然后进入 Interceptor 的前半段，再通过 Pipe 校验和转换参数。
参数确认无误后，才真正调用 Controller，Controller 再把业务交给 Service。

返回时顺序反过来。
Interceptor 的后半段可以先处理响应，再返回给客户端。
如果任意一步抛出异常，后面的正常处理会被跳过，异常交给 ExceptionFilter 映射成 HTTP 响应。

![Nest 五类 AOP 组件在请求中的位置](../../assets/nest-ref/ead27d2632f0.png)

*图 4：Middleware 位于最外层，Guard、Pipe、Interceptor 和 Filter 分别处理请求的不同阶段。*

## 五类组件分别适合什么逻辑

Middleware 适合处理所有请求都需要的通用逻辑。
例如记录访问日志、给响应加请求编号、做最外层耗时统计。
它离 HTTP 最近，可以读取 `req` 和 `res`，但拿不到 controller、handler 的元数据。

Guard 适合做访问控制。
它只回答“这个请求能不能继续”，可以判断登录状态、角色和资源归属。
Guard 放在 Pipe 之前，所以未登录请求不会先因为参数不合法而被校验器处理。

Interceptor 适合在 handler 前后加逻辑。
它能拿到 `ExecutionContext`，能通过 `Reflector` 读取 Controller 和 handler 上的元数据，还能使用 RxJS 操作符处理返回值。
记录方法耗时、统一包装成功响应、把异步结果转换成另一种结构，都可以放在这里。

Pipe 适合处理参数。
它把输入转换成期望类型，检查字段是否合法。
校验失败时通常抛出 `BadRequestException`，请求不会进入 handler。

ExceptionFilter 只处理异常。
业务代码不用在每个 handler 里拼错误响应，只要抛出带状态码的异常。
异常过滤器根据异常类型生成统一 JSON，客户端能稳定拿到 `statusCode`、`message` 等字段。

## 为什么顺序会影响结果

比例子更容易看出顺序问题。
假设 Guard 判断请求未登录，而 Pipe 又在校验请求体。
如果 Pipe 先执行，客户端收到的是“参数格式错误”，而不是“请先登录”。

攻击者还可能通过校验错误推断接口字段。
把权限判断放在参数处理之前，接口的行为才符合预期。

再比如日志记录。
Middleware 能看到所有请求，包括静态文件和 404，但它不知道最终执行了哪个 handler。
Interceptor 知道目标 Controller 和方法，适合记录业务操作的耗时。
把二者混在同一个组件里，要么拿到不该有的上下文，要么让拦截器承担它看不到的路由信息。

异常处理也有边界。
ExceptionFilter 能生成错误响应，却不能回滚已经提交的事务。
如果创建预订时先写入数据库，后续抛出异常，Filter 只能返回 500，业务回滚仍然要在 Service 或事务管理层完成。

## 从一次失败请求看管线

创建一个预订时，请求体少了 `roomId`：

```text
POST /rooms/r1/bookings
Content-Type: application/json

{"startAt":"2026-12-28T10:00:00Z"}
```

Middleware 先记录请求编号。
Guard 检查用户是否登录，登录通过后继续。
Interceptor 开始计时。

Pipe 读取 Zod Schema，发现缺少字段，抛出 `BadRequestException`。
异常过滤器接住它，返回 400：

```json
{
  "statusCode": 400,
  "message": "roomId: Required",
  "path": "/rooms/r1/bookings"
}
```

Controller 和 Service 没有执行。
Interceptor 的后半段也不会按正常路径处理返回值。
排查时先看错误来自哪一层：

1. 401 或 403，先看 Guard。
2. 400 且字段报错，先看 Pipe 和输入 Schema。
3. 响应结构不对，先看 Interceptor 和 ExceptionFilter。
4. 请求没有进入任何 handler，先看 Middleware 是否提前结束或调用了错误路由。

AOP 把这些通用逻辑从 handler 里抽出来，但不会消除它们之间的顺序关系。
下一章先拆开装饰器、元数据和 `Reflector`，看 Guard 和 Interceptor 怎么读到方法上的声明。
