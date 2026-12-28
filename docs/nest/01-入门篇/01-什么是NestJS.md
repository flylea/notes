# 什么是 NestJS

Nest 是一个 Node.js 后端框架，它对标 Java 的 Spring 框架，提供了 IoC、AOP、微服务等架构特性。

你可能经常听到 Nest，会觉得它和我的工作也没啥关系呀，为什么要学习 Nest 呢？
先看看 Node 应用开发分几个层次，再认识 Nest 里的核心概念。

## Node.js 后端开发的三个层次

开发 Node 应用有 3 个层次：

- 直接用 `http`、`https` 包的 `createServer` API
- 使用 Express、Koa 这种处理请求响应的库
- 使用 Nest、Egg、Midway 这类企业级框架

直接用 `createServer` API 创建服务适合特别简单的场景，比如工具提供的开发服务。
Express、Koa 这种处理请求响应的库并不能约束代码的写法，代码可以写得很随意，所以不适合开发大型项目。
大型项目会用企业级开发框架，也就是规定了代码的写法，对很多功能都有开箱即用的解决方案的框架。

比如 Nest 代码一般都是分了很多模块：

![](../assets/nest-ref/8f13349ee7e6.png)

*图 1：一个 Nest 项目的服务端按业务划分成多个模块。*

每个模块下都是 controller、service、guard、filter、interceptor、dto 等这些代码：

![](../assets/nest-ref/50b5c9bd8388.png)

*图 2：每个模块下放 controller、service、guard、filter、interceptor、dto 等代码。*

什么代码放在哪里都是有规范的。
上面这个目录是一个 8.7k 的已经盈利的项目的服务端代码，感兴趣可以看一下：

<https://github.com/apitable/apitable/tree/35b05eb421d31a4e4b68ca0bacb1fb484186f4ea/packages/room-server>

![](../assets/nest-ref/f49fbff58a70.png)

*图 3：开源项目 apitable 的服务端目录结构。*

Nest 是在全世界都很火，在国内也越来越流行，找不到啥对手。
如果你想学习 Node 框架，那 Nest 基本是唯一的选择了。

## Nest 基础概念扫盲

Nest 是对标 Java 的 Spring 框架的后端框架，它有很多概念。
对于新手来说，上来就接触这些概念可能会有点懵。
这节我们集中来过一下（这节不用实践，理解概念就好）：

我们通过不同的 url 来访问后端接口：

```text
/user/create
/user/list
/book/create
/book/list
```

不同的 url 是不同的路由。
这些路由在 Controller 里声明：

![](../assets/nest-ref/a830f1b4f32c.png)

*图 4：路由在 Controller 里声明。*

比如这里就是声明了一个 `/user/create` 的 POST 接口，声明了一个 `/user/list` 的 GET 接口。

![](../assets/nest-ref/207721840a98.png)

*图 5：在类上和它的方法上加上 `@Controller`、`@Get`、`@Post` 这些装饰器，就声明好了接口。*

在 class 上和它的方法上加上 `@Controller`、`@Get`、`@Post` 这些装饰器就可以了。
controller 的方法叫做 handler，是处理路由的。
post 的请求体，get 的请求参数，都可以通过装饰器来取。

通过 `@Param` 取 url 中的参数，比如 `/user/111` 里的 `111`：

![](../assets/nest-ref/99cc5ec10703.png)

*图 6：`@Param` 取出路径里的参数。*

通过 `@Query` 来取 url 中的 query 参数，比如 `/user/xx?id=222` 里的 `222`：

![](../assets/nest-ref/32676056a058.png)

*图 7：`@Query` 取出查询串里的参数。*

通过 `@Body` 取 `/book/create` 的请求体内容：

![](../assets/nest-ref/fcaedb528f43.png)

*图 8：`@Body` 取出请求体。*

请求体一般会传递 json，比如 `{ username: 'xxx', password: 'xxx' }`。
我们会通过 dto（data transfer object）来接收。

![](../assets/nest-ref/dfd84b0fa042.png)

*图 9：定义 DTO 类来描述请求体。*

![](../assets/nest-ref/200be09c68f0.png)

*图 10：进入 handler 的已经是 DTO 对象。*

传递到 handler 的就已经是 dto 对象了。
也就是说，**controller 是处理路由和解析请求参数的**。

请求参数解析出来了，下一步就是做业务逻辑的处理了。
这些东西不写在 controller 里，而是放在 service 里。

![](../assets/nest-ref/5ff1876f6ee2.png)

*图 11：Controller 把业务逻辑交给 Service。*

**service 里做业务逻辑的具体实现，比如操作数据库等。**

同理，`/book/list`、`/book/create` 接口是在另一个 `BookController` 里：

![](../assets/nest-ref/c702963d865b.png)

*图 12：BookController 声明图书接口。*

它的业务逻辑实现也是在 `BookService` 里。

![](../assets/nest-ref/e28c92b78cfc.png)

*图 13：BookService 实现图书业务逻辑。*

很明显，`UserController` 和 `UserService` 是一块的，`BookController` 和 `BookService` 是一块的。
所以，Nest 有了模块的划分，每个模块里都包含 controller 和 service：

![](../assets/nest-ref/3ca68dac1829.png)

*图 14：按业务把 Controller 和 Service 放进同一个模块。*

![](../assets/nest-ref/6cdcb113812c.png)

*图 15：src 下的 user 和 book 两个模块。*

通过 `@Module` 声明模块，它包含 `controllers` 和 `providers`。
为啥不是 services 而是 providers 呢？
因为 Nest 实现了一套依赖注入机制，叫做 IoC（Inverse of Control，控制反转）。
简单说就是你只需要声明依赖了啥就行，不需要手动去 new 依赖，Nest 的 IoC 容器会自动给你创建并注入依赖。

比如这个 `UserController` 依赖了 `JwtService`，只需要在构造器参数里声明这个依赖，然后就可以在方法里用了：

![](../assets/nest-ref/17a1873682ac.png)

*图 16：UserController 声明自己的依赖。*

运行的时候会自动查找这个 `JwtService` 的实例来注入。
在 `@Module` 的 `providers` 数组里，声明要往 IoC 容器里提供的对象，所以这里叫做 providers。

provider 有很多种写法：

![](../assets/nest-ref/f2b1245ae9b0.png)

*图 17：provider 的几种写法。*

默认的 `XxxService` 只是一种简化的写法。
还可以直接 `useValue` 创建，通过 `useFactory` 创建等。

![](../assets/nest-ref/a9f81779507f.png)

*图 18：useValue 和 useFactory 的写法。*

刚才提到了 IoC 会自动从容器中查找实例来注入，注入的方式有两种：

属性注入和构造器注入。

![](../assets/nest-ref/7b8955e22319.png)

*图 19：构造器注入和属性注入。*

这种写在构造器里的依赖，就是构造器注入。
`@Inject` 写在属性上的依赖，就是属性注入。
效果是一样的，只是注入的时机不同。

每个模块都会包含 controller、service、module、dto、entities 这些东西：

![](../assets/nest-ref/0c7276851c36.png)

*图 20：一个模块目录里常见的文件。*

controller 是处理路由、解析请求参数的。
service 是处理业务逻辑的，比如操作数据库。
dto 是封装请求参数的。
entities 是封装对应数据库表的实体的。

Nest 应用跑起来后，会从 `AppModule` 开始解析，初始化 IoC 容器，加载所有的 service 到容器里，然后解析 controller 里的路由，接下来就可以接收请求了。

![](../assets/nest-ref/83631cebcbdd.png)

*图 21：从 AppModule 开始解析模块、创建对象、注册路由。*

其实这种架构叫做 MVC 模式，也就是 model、view、controller。
controller 接收请求参数，交给 model 处理（model 就是处理 service 业务逻辑、处理 repository 数据库访问），然后返回 view，也就是响应。

应用中会有很多 controller、service，那如果是跨多个 controller 的逻辑呢？
这种在 Nest 提供了 AOP（Aspect Oriented Programming，面向切面编程）的机制。

![](../assets/nest-ref/618d4dfb2603.png)

*图 22：跨多个 Controller 的通用逻辑用 AOP 处理。*

具体来说，有 Middleware、Guard、Interceptor、Pipe、Exception Filter 这五种。

![](../assets/nest-ref/ead27d2632f0.png)

*图 23：五种切面的位置。*

它们都是在目标 controller 的 handler 前后，额外加一段逻辑的。
比如你可以通过 interceptor 实现请求到响应的时间的记录：

![](../assets/nest-ref/82e838ff4703.png)

*图 24：用 Interceptor 记录请求到响应的耗时。*

这种逻辑适合放在 controller 里么？
不适合，这种通用逻辑应该通过 interceptor 等方式抽离出来，然后需要用的时候在 controller 上声明一下：

![](../assets/nest-ref/26a32ed31bf9.png)

*图 25：把耗时统计抽成 Interceptor，在 Controller 上声明使用。*

如果每个 Controller 都自己记时间，新增接口时漏掉一行，统计结果就是错误的。
这也是通用逻辑要交给 AOP 处理的原因：它在请求管线里统一执行，不依赖某个 handler 记得加代码。

这些就是 Nest 的核心概念了。
此外，创建 Nest 项目自然也是有 cli 工具的。
比如创建新项目：

![](../assets/nest-ref/939668a39aa1.png)

*图 26：用 CLI 创建新项目。*

创建项目里的某个新模块：

![](../assets/nest-ref/af13ddc69345.png)

*图 27：用 CLI 创建模块。*

都可以通过 `@nestjs/cli` 来做。
所以我们后面的学习顺序是先学会 cli 的使用，然后学习 Nest 的核心概念，之后学下涉及到的数据库、ORM 框架等，最后来做项目实战。

## 总结

这一节我们讲了很多 Nest 里的概念，比如 controller、handler、service、dto、module、entity、ioc、aop、nest cli 等。

- **controller**：控制器，用于处理路由，解析请求参数。
- **handler**：控制器里处理路由的方法。
- **service**：实现业务逻辑的地方，比如操作数据库等。
- **dto**：data transfer object，数据传输对象，用于封装请求体里数据的对象。
- **module**：模块，包含 controller、service 等，比如用户模块、书籍模块。
- **entity**：对应数据库表的实体。
- **ioc**：Inverse of Control，控制反转，也常叫依赖注入；声明依赖后，运行时 Nest 会自动注入依赖的实例。
- **aop**：Aspect Oriented Programming，面向切面编程，把多个请求响应流程中可复用的逻辑抽出来，比如日志记录；具体包含 middleware、interceptor、guard、exception filter、pipe。
- **nest cli**：创建项目、创建模块、创建 controller、创建 service 等都可以用这个 CLI 工具来做。

现在只要能大概理解概念就行，后面我们会深入学习这些。

下一章补齐客户端、服务端、HTTP、JSON、DTO、ORM、MVC 和认证等后端基础。
