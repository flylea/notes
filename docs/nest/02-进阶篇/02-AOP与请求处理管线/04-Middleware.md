# Middleware

前端排查一次失败请求时，浏览器 Network 面板里只有一个地址和状态码。

服务端日志却可能同时写入几百行，来自不同用户的请求混在一起。

你希望前后端能用一个编号对上一次请求。

这个编号必须在请求进入控制器之前生成。

生成以后还要同时写入响应头和服务端日志。

中间件适合做这件事。

中间件是请求处理前的一层函数。

它拿到原始请求和响应，可以读写请求头、设置响应头，再决定是否继续向后传递。

它运行在守卫、拦截器、管道和控制器之前。

![中间件在守卫和控制器之前执行](../../assets/0304-1-middleware-position.svg)

*图 4-1：中间件位于请求管线外层，可以读取原始请求和响应。*

![中间件、守卫和管道在管线中的先后位置](../../assets/0303-1-aop-pipeline.svg)

*图 4-2：中间件先于守卫和管道执行，身份判断由守卫负责。*

## 写出请求编号中间件

在 `meeting-api/src/common/request-id.middleware.ts` 中创建一个可注入的类。

```ts
import { randomUUID } from 'node:crypto';
import {
  Injectable,
  type NestMiddleware,
} from '@nestjs/common';
import type {
  NodeRequest,
  NodeResponse,
} from '@nestjs/platform-node';

export type RequestWithId = NodeRequest & {
  id?: string;
};

@Injectable()
export class RequestIdMiddleware
  implements NestMiddleware
{
  use(
    request: RequestWithId,
    response: NodeResponse,
    next: () => void,
  ): void {
    const incoming = request.headers['x-request-id'];
    const header = Array.isArray(incoming)
      ? incoming[0]
      : incoming;
    const requestId =
      header && header.trim().length > 0
        ? header.slice(0, 128)
        : randomUUID();

    request.id = requestId;
    response.setHeader('x-request-id', requestId);
    next();
  }
}
```

这段代码先读取客户端传来的 `x-request-id`。

请求头可能存在数组形式，所以先取第一个值。

没有请求头时，使用 `randomUUID()` 生成一个新编号。

编号会限制在 128 个字符以内，防止异常长的请求头占满日志。

写回响应头以后，客户端也能看到同一个编号。

`next()` 表示把请求继续交给后面的处理者。

漏掉 `next()` 时，请求会停在这里，客户端一直等不到响应。

## 在模块里登记中间件

中间件类写好以后，Nest 不会自动执行它。

根模块可以实现 `NestModule`，在 `configure()` 里决定挂载范围。

```ts
import {
  Module,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import { RequestIdMiddleware } from './common/request-id.middleware.js';
import { RoomsController } from './modules/rooms/rooms.controller.js';
import { BookingsController } from './modules/bookings/bookings.controller.js';

@Module({
  imports: [],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(RequestIdMiddleware)
      .forRoutes(RoomsController, BookingsController);
  }
}
```

这段配置把中间件应用到两个控制器的全部路由。

请求 `/api/rooms` 时，响应头会出现 `x-request-id`。

可以使用 `curl -i` 查看响应头。

```bash
curl -i http://localhost:3000/api/rooms
```

上面的响应里的 `x-request-id` 应该和日志里的编号一致。

如果只希望匹配某个路径，可以使用字符串或通配符。

```ts
consumer
  .apply(RequestIdMiddleware)
  .forRoutes('rooms/*');
```

这段配置只把中间件挂到 `/rooms` 下的子路径。

要排除健康检查或静态资源，可以在后面继续调用 `exclude()`。

```ts
consumer
  .apply(RequestIdMiddleware)
  .exclude('health')
  .forRoutes('*');
```

上面的配置对大多数路由生效，但跳过 `/health`。

路径匹配的最终结果取决于全局前缀和路由配置。

改完路径以后，先用一次 `curl -i` 确认响应头，再写入文档。

## 类中间件、函数中间件和全局中间件

类中间件实现 `NestMiddleware`，可以通过构造器注入其他 Provider。

需要读取配置、生成编号或调用依赖时，优先使用类中间件。

函数中间件接收 `(request, response, next)` 三个参数。

它写起来更短，适合只做一次简单设置的场景。

```ts
export function legacyHeaderMiddleware(
  request: NodeRequest,
  response: NodeResponse,
  next: () => void,
): void {
  response.setHeader('x-api-version', '1');
  next();
}
```

上面的函数只设置一个固定响应头，然后继续传递请求。

类中间件需要在模块里通过 `consumer.apply()` 登记。

函数中间件还可以在 `main.ts` 中通过 `app.use()` 注册。

```ts
app.use((request: NodeRequest, response: NodeResponse, next: () => void) => {
  response.setHeader('x-powered-by', 'meeting-api');
  next();
});
```

这段函数会对进入应用的全部请求生效。

全局函数中间件最早执行，通常不参与依赖注入。

全局注册和模块注册同时存在时，要注意它们都会执行。

## 中间件适合做什么

中间件靠近底层 HTTP，最适合与业务模型无关的工作。

例如生成请求编号、压缩响应、记录粗略的访问日志和设置安全响应头。

这些工作只需要请求和响应对象。

它们不需要知道当前用户是谁，也不需要知道预订规则。

中间件还可以修改 `request` 对象，例如写入 `request.id`。

后面的守卫和控制器都能读取这个值。

## 中间件不能替代守卫

守卫负责确认用户身份和权限。

守卫在中间件之后执行。

因此中间件运行时，`request.user` 通常还没有写入。

如果在中间件里判断 `request.user.role`，得到的结果通常是 `undefined`。

把登录检查写进中间件，还会绕过 Nest 的守卫执行规则和权限元数据。

中间件也不应该校验请求体。

请求体由参数管道和 Zod Schema 处理。

请求体不合法时，管道会在进入控制器前返回 400。

## 多个中间件的执行顺序

同类中间件按登记顺序执行。

第一个中间件执行完 `next()` 前的代码以后，请求进入第二个中间件。

第二个中间件调用 `next()` 以后，请求进入守卫和控制器。

控制器返回结果以后，再按相反顺序执行 `next()` 后的代码。

这种前后包裹的调用方式常被称为洋葱模型。

如果第一个中间件在 `next()` 后写日志，日志会在控制器返回以后才出现。

如果它没有调用 `next()`，后面的中间件和控制器都不会执行。

## 常见失败与恢复

定义中间件以后没有生效，先检查有没有在模块的 `configure()` 中登记。

只写一个类文件不会自动挂到请求上。

响应一直没有返回，先检查是否漏掉了 `next()`，或者已经自己发送响应又继续调用 `next()`。

同一个响应只能由一方发送。

如果响应头里没有 `x-request-id`，检查中间件挂载的路由是否匹配当前路径。

全局前缀为 `/api` 时，`forRoutes('rooms')` 和 `forRoutes('/api/rooms')` 的含义不同。

先用最宽的路由范围验证，再缩小到具体控制器。

报 `Nest can't resolve dependencies of the RequestIdMiddleware` 时，检查中间件是否被当作 Provider 正确登记。

在使用类中间件的模块里，把类加入相应模块的 `providers`，或者确认它已被框架实例化。

## 参考拆解：在 Nest 中编写 Middleware

下面保留参考教程的完整步骤、代码和截图，用来把概念和实际操作对应起来。

代码里出现的 TypeORM、MySQL、class-validator、Passport、@nestjs/jwt、Swagger 或 Express 写法属于参考项目背景；当前项目按 NestJS 12、NodeAdapter、Zod 4 与官方认证包编写，读到旧写法时只对照思路，不直接照抄进新项目。

Nest 里也有中间件 Middleware 的概念，它和 Express 的 Middleware 是一个东西么？

很像，但不一样。

上节讲过，Nest 并不是直接依赖于 Express，可以切换到别的 http 请求处理库，那 Nest 的特性肯定也不直接是 Express 里的。

我们创建个项目，边写边看：

```bash
nest new middleware-test
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

进入项目，执行：
```bash
nest g middleware aaa --no-spec --flat
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

创建个 middleware：

![图 5](../../assets/nest-ref/f7958c3b93fb.png)

*图 5：参考教程中与“创建个 middleware：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2120886bafd547569e157e22618acc9e~tplv-k3u1fbpfcp-watermark.image?)。*

因为这时候并不知道你用的 express 还是 fastify，所以 request、response 是 any，手动标注下类型就好了：

![图 6](../../assets/nest-ref/488f3b054778.png)

*图 6：参考教程中与“因为这时候并不知道你用的 express 还是 fastify，所以 req…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2bba52f7fe81499290cbdaa94e1e38f0~tplv-k3u1fbpfcp-watermark.image?)。*

这里是 express 的 request、response。

加一下前后的的逻辑：

```ts
import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response } from 'express';

@Injectable()
export class AaaMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: () => void) {
    console.log('brefore');
    next();
    console.log('after');
  }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

然后在 Module 里这样使用：

![图 7](../../assets/nest-ref/345da918a8ef.png)

*图 7：参考教程中与“然后在 Module 里这样使用：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dd6492db33c249b8a68fdb40eb733fac~tplv-k3u1fbpfcp-watermark.image?)。*

```ts
import { AaaMiddleware } from './aaa.middleware';
import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';

@Module({
  imports: [],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule implements NestModule{

  configure(consumer: MiddlewareConsumer) {
    consumer.apply(AaaMiddleware).forRoutes('*');
  }
}

```

实现 NestModule 接口的 configure 方法，在里面应用 AaaMiddleware 到所有路由。

然后跑起来试一下：

```bash
nest start --watch
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

浏览器访问 <http://localhost:3000>

![图 8](../../assets/nest-ref/f48d6254882a.png)

*图 8：参考教程中与“浏览器访问 <http://localhost:3000>”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2800e674faae47eaae69583181759c70~tplv-k3u1fbpfcp-watermark.image?)。*

可以看到中间件的逻辑都执行了：

![图 9](../../assets/nest-ref/88b1f17d5267.png)

*图 9：参考教程中与“可以看到中间件的逻辑都执行了：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/851f6daac9024c909d6b25ffe6509065~tplv-k3u1fbpfcp-watermark.image?)。*

这里也可以指定更精确的路由。

我们添加几个 handler：

![图 10](../../assets/nest-ref/7effc972de9f.png)

*图 10：参考教程中与“我们添加几个 handler：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/49019d736ee149ac987a986d769dd824~tplv-k3u1fbpfcp-watermark.image?)。*

然后重新指定 Middleware 应用的路由：

![图 11](../../assets/nest-ref/f5e04536ca70.png)

*图 11：参考教程中与“然后重新指定 Middleware 应用的路由：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/276af257501a4a19acc5e1a600040d4d~tplv-k3u1fbpfcp-watermark.image?)。*

```ts
import { AaaMiddleware } from './aaa.middleware';
import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';

@Module({
  imports: [],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule implements NestModule{

  configure(consumer: MiddlewareConsumer) {
    consumer.apply(AaaMiddleware).forRoutes({ path: 'hello*', method: RequestMethod.GET });
    consumer.apply(AaaMiddleware).forRoutes({ path: 'world2', method: RequestMethod.GET });
  }
}
```

可以看到，hello、hello2、world2 的路由都调用了这个中间件，而 world1 没有：

![图 12](../../assets/nest-ref/0a18f1c583a1.png)

*图 12：参考教程中与“可以看到，hello、hello2、world2 的路由都调用了这个中间件，…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/86ec746f0d634e9b80ade532f2dc70a2~tplv-k3u1fbpfcp-watermark.image?)。*

这就是 Nest 里 middleware 的用法。

如果只是这样，那和 Express 的 middleware 差别并不大，无非是变成了 class 的方式。

Nest 为什么要把 Middleware 做成 class 呢？

当然是为了依赖注入了！

我们通过 @Inject 注入 AppService 到 middleware 里：

```ts
import { AppService } from './app.service';
import { Inject, Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response } from 'express';

@Injectable()
export class AaaMiddleware implements NestMiddleware {
  @Inject(AppService)
  private readonly appService: AppService;

  use(req: Request, res: Response, next: () => void) {
    console.log('brefore');
    console.log('-------' + this.appService.getHello());
    next();
    console.log('after');
  }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

![图 13](../../assets/nest-ref/e0de5063334b.png)

*图 13：参考教程中与“我们通过 @Inject 注入 AppService 到 middlewar…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e953586b238c4da19a3ee9a10bb6302e~tplv-k3u1fbpfcp-watermark.image?)。*

当然，这里也可以用构造器注入，这样更简洁一点：

![图 14](../../assets/nest-ref/af02c76ec860.png)

*图 14：参考教程中与“当然，这里也可以用构造器注入，这样更简洁一点：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/94124984279d43edbc675a0a9df5e33c~tplv-k3u1fbpfcp-watermark.image?)。*

这时在访问这个路由的时候，就可以看到中间件成功调用了 AppService：

![图 15](../../assets/nest-ref/d269732e0a9a.png)

*图 15：参考教程中与“这时在访问这个路由的时候，就可以看到中间件成功调用了 AppService：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c713f02f65c74fe4aabc3961811847b2~tplv-k3u1fbpfcp-watermark.image?)。*

这就是 Nest 注入的依赖。

如果不注入依赖，那写函数的方式也是可以的。

看这个 apply 方法的类型声明也可以看出来：

![图 16](../../assets/nest-ref/27b619f333c6.png)

*图 16：参考教程中与“看这个 apply 方法的类型声明也可以看出来：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2ff0789b8d9944ad8af2f39cb736b324~tplv-k3u1fbpfcp-watermark.image?)。*

如果不需要注入依赖，那可以写函数形式的 middleware，这时候和 Express 的 middleware 就没啥区别了。

如果需要注入依赖，那就写 class 形式的 middleware，可以用 Nest 的依赖注入能力。

当然，应用实例对象也可以 use 中间件，这个就和 express 那个一样了：

![图 17](../../assets/nest-ref/1bda5831fdf1.png)

*图 17：参考教程中与“当然，应用实例对象也可以 use 中间件，这个就和 express 那个一样…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/55e411f449d44284b05ddd28af32e2d5~tplv-k3u1fbpfcp-watermark.image?)。*

不过这种形式不能注入依赖，而且也不能配置应用到什么路由，不建议用。

app.use 等同于在 AppModule 的 configure 方法里的 forRoutes('\*')

![图 18](../../assets/nest-ref/6754527f78c5.png)

*图 18：参考教程中与“app.use 等同于在 AppModule 的 configure 方法里…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8f4e084a33784f64b792fd9bafb8a7b4~tplv-k3u1fbpfcp-watermark.image?)。*

此外，middleware 里有个 next 参数，而 Nest 还有个 @Next 装饰器，这俩的区别是什么呢？

middleware 的 next 参数就是调用下一个 middleware 的，这个很好理解。

而 @Next 装饰器是调用下一个 handler 的：

![图 19](../../assets/nest-ref/e86fb3c4fb05.png)

*图 19：参考教程中与“而 @Next 装饰器是调用下一个 handler 的：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4109a967aac045079f337e77dc94b59c~tplv-k3u1fbpfcp-watermark.image?)。*

但如果是这样一个 handler，它就不返回值了：

![图 20](../../assets/nest-ref/3793b067bb05.png)

*图 20：参考教程中与“但如果是这样一个 handler，它就不返回值了：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/97f959fee86440b4832b34c4bda341fc~tplv-k3u1fbpfcp-watermark.image?)。*

这个和加上 @Response 装饰器的时候的效果一样。

因为 Nest 认为你会自己返回响应或者调用下个 handler，就不会处理返回值了。

如果依然想让 Nest 把函数返回值作为响应，可以这样写：

![图 21](../../assets/nest-ref/adc294c5063e.png)

*图 21：参考教程中与“如果依然想让 Nest 把函数返回值作为响应，可以这样写：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d080ce7f3a4e4e3193476ba78f938a21~tplv-k3u1fbpfcp-watermark.image?)。*

这个上节讲过。

当然，传入 Next 参数的时候，一般是不需要在这里响应的，一般是调用下个 handler 来响应：

![图 22](../../assets/nest-ref/782c18dc8eaf.png)

*图 22：参考教程中与“当然，传入 Next 参数的时候，一般是不需要在这里响应的，一般是调用下个 …”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9313211d72a44cf7a1dc899932eda3f4~tplv-k3u1fbpfcp-watermark.image?)。*

![图 23](../../assets/nest-ref/31c6600f5dbc.png)

*图 23：参考教程中与“当然，传入 Next 参数的时候，一般是不需要在这里响应的，一般是调用下个 …”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/66f4e6a9470f427b8181e983cb1b8894~tplv-k3u1fbpfcp-watermark.image?)。*

不过一般也不需要这样写，直接写在一个 handler 里就行。

有的同学可能会问：Nest 的 middleware 和 interceptor 都是在请求前后加入一些逻辑的，这俩区别是啥呢？

区别有两点：

![图 24](../../assets/nest-ref/0eb4b74f17bd.png)

*图 24：参考教程中与“区别有两点：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/013d75fb98f045ecb06aee78c6689ad6~tplv-k3u1fbpfcp-watermark.image?)。*

interceptor 是能从 ExecutionContext 里拿到目标 class 和 handler，进而通过 reflector 拿到它的 metadata 等信息的，这些 middleware 就不可以。

再就是 interceptor 里是可以用 rxjs 的操作符来组织响应处理流程的：

![图 25](../../assets/nest-ref/e586bf8c4093.png)

*图 25：参考教程中与“再就是 interceptor 里是可以用 rxjs 的操作符来组织响应处理…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2b5826ac6aec4c0ea2ebb3fba0d69424~tplv-k3u1fbpfcp-watermark.image?)。*

middleware 里也不可以。

它们都是 Nest AOP 思想的实现，但是 interceptor 更适合处理与具体业务相关的逻辑，而 middleware 适合更通用的处理逻辑。

案例代码在[小册仓库](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/midleware-test)。

## 本章小结

你现在能写出一个 `NestMiddleware`，并把它挂到指定控制器或路径上。

中间件读取原始请求，适合请求编号、响应头和访问日志。

它早于守卫执行，不能拿来做登录和权限判断。

下一节用守卫把“是否登录”和“角色是否足够”拆成两个检查。

## 参考链接

- [NestJS Middleware](https://docs.nestjs.com/middleware)
- [NestJS Execution context](https://docs.nestjs.com/fundamentals/execution-context)
