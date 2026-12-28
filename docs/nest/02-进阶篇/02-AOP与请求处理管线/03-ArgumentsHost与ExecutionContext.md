# ArgumentsHost 与 ExecutionContext

守卫、拦截器、管道和异常过滤器都不只处理一个固定方法。

同一个守卫可能保护 HTTP 接口，也可能保护 WebSocket 消息。

HTTP 处理器收到的参数是请求和响应。

WebSocket 处理器收到的是客户端连接和消息数据。

如果守卫直接假设第一个参数是 `request`，换一种通信方式就会失效。

Nest 提供 `ArgumentsHost` 统一保存当前处理过程的原始参数。

`ExecutionContext` 在 `ArgumentsHost` 上增加了当前控制器和方法的信息。

这两类对象让通用组件不必提前知道具体的传输方式。

## 先从统一参数里取出 HTTP 请求

HTTP 请求最常通过 `switchToHttp()` 读取。

下面的探针守卫会打印当前路由和请求地址。

```ts
import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import type { NodeRequest } from '@nestjs/platform-node';

@Injectable()
export class ContextProbeGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const type = context.getType();
    const controller = context.getClass().name;
    const handler = context.getHandler().name;
    const request = context
      .switchToHttp()
      .getRequest<NodeRequest>();

    console.log({
      type,
      controller,
      handler,
      url: request.url,
      method: request.method,
    });

    return true;
  }
}
```

上面的守卫处理普通 HTTP 请求时，`getType()` 返回 `'http'`。

`getClass()` 返回当前控制器构造函数。

`getHandler()` 返回当前处理方法函数。

`switchToHttp()` 返回 HTTP 适配对象。

再调用 `getRequest()` 和 `getResponse()` 就能拿到当前请求与响应。

这个守卫必须注册后才能执行。

可以临时挂在会议室控制器上观察日志。

```ts
import { Controller, Get, UseGuards } from '@nestjs/common';
import { ContextProbeGuard } from '../common/context-probe.guard.js';

@Controller('rooms')
@UseGuards(ContextProbeGuard)
export class RoomsController {
  @Get()
  findAll() {
    return [];
  }
}
```

上面的请求 `GET /api/rooms` 执行后，日志里会出现控制器名和方法名。

调用完成后，这个 `context` 只属于本次请求。

不能把它保存在全局单例的字段里，否则下一次请求会覆盖它。

## ArgumentsHost 保存了什么

`ArgumentsHost` 最底层提供 `getArgs()`。

它返回本次处理器收到的原始参数数组。

在 HTTP 场景中，这个数组通常包含请求和响应对象。

在 WebSocket 场景中，参数结构取决于消息处理器。

不同传输层的参数结构不同，直接使用下标很难维护。

所以 Nest 提供三个切换方法。

`switchToHttp()` 返回 HTTP 请求和响应。

`switchToWs()` 返回 WebSocket 客户端和数据。

`switchToRpc()` 返回消息通道的上下文和数据。

在执行 `switchToHttp()` 前先检查 `getType()`，可以避免在错误的传输层上取值。

常见类型包括 `'http'`、`'ws'` 和 `'rpc'`。

![ArgumentsHost 把不同入口的参数统一成可查询接口](../../assets/0305-1-context-normalize.svg)

*图 3-1：HTTP、WebSocket 和其他传输层都通过 ArgumentsHost 查询原始参数。*

![执行上下文在请求管线中的位置](../../assets/0303-1-aop-pipeline.svg)

*图 3-2：守卫、拦截器、管道和过滤器都通过 ExecutionContext 访问当前请求。*

## ExecutionContext 比 ArgumentsHost 多了什么

`ExecutionContext` 继承自 `ArgumentsHost`。

异常过滤器只用于写响应，通常接收 `ArgumentsHost`。

守卫、拦截器和管道需要知道当前类和当前方法，因此接收 `ExecutionContext`。

`getClass()` 和 `getHandler()` 的价值在于读取元数据。

角色守卫先通过 `getHandler()` 取得方法函数，再交给 `Reflector` 读取 `@Can()`。

日志拦截器通过 `getClass()` 和 `getHandler()` 记录“哪个接口执行了多久”。

异常过滤器也能用 `getHandler()` 判断错误来自哪个接口。

这些信息在启动时就已确定，请求到来时只负责选出当前值。

## 在 WebSocket 守卫里切换上下文

假设同一个认证守卫同时处理 HTTP 请求和 WebSocket 消息。

它需要先根据入口类型分支。

```ts
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { NodeRequest } from '@nestjs/platform-node';
import type { Socket } from 'socket.io';

interface SocketWithUser extends Socket {
  data: {
    user?: { id: string };
  };
}

@Injectable()
export class DualAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (context.getType() === 'http') {
      const request = context
        .switchToHttp()
        .getRequest<NodeRequest & { user?: { id: string } }>();

      if (!request.user) {
        throw new UnauthorizedException('请先登录');
      }

      return true;
    }

    if (context.getType() === 'ws') {
      const client = context
        .switchToWs()
        .getClient<SocketWithUser>();

      if (!client.data.user) {
        throw new UnauthorizedException('连接尚未认证');
      }

      return true;
    }

    return false;
  }
}
```

上面的守卫在 HTTP 入口读取 `request.user`。

在 WebSocket 入口读取 `client.data.user`。

两种入口分别调用对应的 `switchTo...()`。

不认识的入口直接返回 `false`，Nest 会拒绝请求。

## 管道里的上下文为什么更简单

管道不接收 `ExecutionContext`，它接收 `ArgumentMetadata`。

因为管道只处理某个参数，不需要知道整个传输层。

守卫和拦截器的工作跨越多个参数，所以需要更完整的上下文。

异常过滤器可能需要请求 URL 和响应对象，因此接收 `ArgumentsHost`。

各组件拿到的对象越多，能做的事情越多，也越容易越界。

让管道只校验参数，让守卫只判断权限，可以减少误用。

## 上下文对象不能跨请求保存

`ExecutionContext` 里包含当前请求对象。

把整个对象存进单例 Service 时，并发请求会互相覆盖。

例如，请求 A 保存了 `contextA`。

请求 B 在同一时刻覆盖了同一个字段。

请求 A 的后续异步代码再读取这个字段，会得到请求 B 的上下文。

这类问题在单次请求里看不出来，在并发时才会暴露。

需要长期保存请求信息时，只提取必要值，例如 `requestId`。

需要跨异步调用关联日志时，使用 `AsyncLocalStorage`。

不要把 `ExecutionContext` 本身存进全局变量。

## 常见失败与恢复

错误地调用 `switchToHttp()` 读取 WebSocket 连接信息时，返回对象的结构不符合预期。

继续读取 `headers` 可能得到 `undefined`。

恢复办法是先检查 `getType()`，再调用匹配的切换方法。

过滤器里拿不到响应对象时，先检查过滤器是否用于 HTTP 请求。

`host.switchToHttp().getResponse()` 只能在 HTTP 入口使用。

如果控制器方法名在日志里显示为 `undefined`，检查传入的是不是 `context.getHandler()`。

`getHandler()` 返回函数本身，取名称需要访问 `.name`。

如果元数据总是读不到，检查是否把 `context.getClass()` 和 `context.getHandler()` 传反了。

类装饰器写在构造函数上，方法装饰器写在方法函数上，两者不能混用。

## 参考拆解：ExecutionContext 切换不同上下文

下面保留参考教程的步骤、代码和截图，用来对照理解概念。示例里出现的 Express、`@nestjs/platform-express`、`@nestjs/swagger`、`class-validator`、cookie-parser 或 Redis 依赖属于参考项目背景；当前主线按 NestJS 12、NodeAdapter、Zod 4、Prisma 8 与官方认证包编写，新项目不要直接照抄这些依赖组合。

Nest 支持创建多种类型的服务：

包括 HTTP 服务、WebSocket 服务，还有基于 TCP 通信的微服务。

这三种服务都会支持 Guard、Interceptor、Exception Filter 功能。

那么问题来了：

不同类型的服务它能拿到的参数是不同的，比如 http 服务可以拿到 request、response 对象，而 websocket 服务就没有。

也就是说你不能在 Guard、Interceptor、Exception Filter 里直接操作 request、response，不然就没法复用了，因为 websocket 没有这些。

那如何让同一个 Guard、Interceptor、Exception Filter 在不同类型的服务里复用呢？

Nest 的解决方法是 ArgumentHost 这个类。

我们来看一下：

创建个项目：
```bash
nest new argument-host
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 4](../../assets/nest-ref/e285785ff35a.png)

*图 4：参考教程中与“创建个项目：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6b471adbf830411ca1d354bcefc432e2~tplv-k3u1fbpfcp-watermark.image?)。*

然后创建一个 filter：
```bash
nest g filter aaa --flat --no-spec
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 5](../../assets/nest-ref/70be07e43ace.png)

*图 5：参考教程中与“然后创建一个 filter：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b12f151047c149cfafaf56008050eaa7~tplv-k3u1fbpfcp-watermark.image?)。*

![图 6](../../assets/nest-ref/238514f6a1fb.png)

*图 6：参考教程中与“然后创建一个 filter：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/688c6a8866094f4fb3c856388f55afad~tplv-k3u1fbpfcp-watermark.image?)。*

Nest 会 catch 所有未捕获异常，如果是 Exception Filter 声明的异常，那就会调用 filter 来处理。

那 filter 怎么声明捕获什么异常的呢？

我们创建一个自定义的异常类：

![图 7](../../assets/nest-ref/175654fa5995.png)

*图 7：参考教程中与“我们创建一个自定义的异常类：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8e06805576cf454cb1c7bbeaf32d6071~tplv-k3u1fbpfcp-watermark.image?)。*

```ts
export class AaaException {
    constructor(public aaa: string, public bbb: string) {

    }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

在 @Catch 装饰器里声明这个 filter 处理该异常：

![图 8](../../assets/nest-ref/8e111954a9c1.png)

*图 8：参考教程中与“在 @Catch 装饰器里声明这个 filter 处理该异常：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/df934d51ad8a4c28a7fc508aa03b8eb7~tplv-k3u1fbpfcp-watermark.image?)。*

然后需要启用它：

![图 9](../../assets/nest-ref/8e70885eb860.png)

*图 9：参考教程中与“然后需要启用它：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a6b42c9ea42d48c589a94c54b2086692~tplv-k3u1fbpfcp-watermark.image?)。*

路由级别启用 AaaFilter，并且在 handler 里抛了一个 AaaException 类型的异常。

也可以全局启用：

![图 10](../../assets/nest-ref/37234adb1bb6.png)

*图 10：参考教程中与“也可以全局启用：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2c9aef7430854839806205caf1d527ba~tplv-k3u1fbpfcp-watermark.image?)。*

```js
app.useGlobalFilters(new AaaFilter());
```

访问 <http://localhost:3000> 就可以看到 filter 被调用了。

![图 11](../../assets/nest-ref/95f7a194c689.png)

*图 11：参考教程中与“访问 <http://localhost:3000> 就可以看到 filte…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1b2a85e711034ecc9cae601116e9c6de~tplv-k3u1fbpfcp-watermark.image?)。*

filter 的第一个参数就是异常对象，那第二个参数呢？

可以看到，它有这些方法：

![图 12](../../assets/nest-ref/bdf84bfdd2fc.png)

*图 12：参考教程中与“可以看到，它有这些方法：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6eb7cc19228e43eaae03c74224247c21~tplv-k3u1fbpfcp-watermark.image?)。*

我们用调试的方式跑一下：

点击 create launch.json file 创建一个调试配置文件：

![图 13](../../assets/nest-ref/6e00c07e69aa.png)

*图 13：参考教程中与“点击 create launch.json file 创建一个调试配置文件：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e241308c2aec4d089b1e37952c1d4266~tplv-k3u1fbpfcp-watermark.image?)。*

在 .vscode/launch.json 添加这样的调试配置：

```json
{
    "type": "pwa-node",
    "request": "launch",
    "name": "debug nest",
    "runtimeExecutable": "npm",
    "args": [
        "run",
        "start:dev",
    ],
    "skipFiles": [
        "<node_internals>/**"
    ],
    "console": "integratedTerminal",
}
```

这段配置或请求示例说明了当前步骤使用的数据形状和字段含义。

点击调试启动：

![图 14](../../assets/nest-ref/e75821b4f065.gif)

*图 14：参考教程中与“点击调试启动：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4804c8349c1c479490bbb7858c89e5cf~tplv-k3u1fbpfcp-watermark.image?)。*

打个断点：

![图 15](../../assets/nest-ref/fe6cda9bc643.png)

*图 15：参考教程中与“打个断点：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3ff48d4d155f4093955a5530a9bd5735~tplv-k3u1fbpfcp-watermark.image?)。*

浏览器访问 <http://localhost:3000> 就可以看到它断住了：

![图 16](../../assets/nest-ref/7cae13caf303.png)

*图 16：参考教程中与“浏览器访问 <http://localhost:3000> 就可以看到它断住…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5eaf214cf7f14265b83e75706d3b10ca~tplv-k3u1fbpfcp-watermark.image?)。*

我们分别调用下这些方法试试：

在 debug console 输入 host，可以看到它有这些属性方法：

![图 17](../../assets/nest-ref/1a449a678471.png)

*图 17：参考教程中与“在 debug console 输入 host，可以看到它有这些属性方法：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/89e79c3bd5c34093abdfee81d444b356~tplv-k3u1fbpfcp-watermark.image?)。*

host.getArgs 方法就是取出当前上下文的 reqeust、response、next 参数。

因为当前上下文是 http 服务，如果是 WebSocket 服务，这里拿到的就是别的东西了。

host.getArgByIndex 方法是根据下标取参数：

![图 18](../../assets/nest-ref/9de0d611fce1.png)

*图 18：参考教程中与“host.getArgByIndex 方法是根据下标取参数：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8aa128775aa14c1cb7bcb9d3de8e3944~tplv-k3u1fbpfcp-watermark.image?)。*

当然，一般不会根据 index 来取，而且这样用：

![图 19](../../assets/nest-ref/385c559115d8.png)

*图 19：参考教程中与“当然，一般不会根据 index 来取，而且这样用：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2cc5c684064b433db5786b18c9d31841~tplv-k3u1fbpfcp-watermark.image?)。*

调用 switchToHttp 切换到 http 上下文，然后再调用 getRequest、getResponse 方法。

如果是 websocket、基于 tcp 的微服务等上下文，就分别调用 host.swtichToWs、host.switchToRpc 方法。

这样，就可以在 filter 里处理多个上下文的逻辑，跨上下文复用 filter 了。

加个 if else 判断即可：

```ts
import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import { Response } from 'express';
import { AaaException } from './AaaException';

@Catch(AaaException)
export class AaaFilter implements ExceptionFilter {
  catch(exception: AaaException, host: ArgumentsHost) {
    if(host.getType() === 'http') {
      const ctx = host.switchToHttp();
      const response = ctx.getResponse<Response>();
      const request = ctx.getRequest<Request>();

      response
        .status(500)
        .json({
          aaa: exception.aaa,
          bbb: exception.bbb
        });
    } else if(host.getType() === 'ws') {

    } else if(host.getType() === 'rpc') {

    }
  }
}
```

刷新页面，就可以看到 filter 返回的响应：

![图 20](../../assets/nest-ref/d25e6f575b5f.png)

*图 20：参考教程中与“刷新页面，就可以看到 filter 返回的响应：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/16b17a64564744f4bf483d2684ab2ff2~tplv-k3u1fbpfcp-watermark.image?)。*

![图 21](../../assets/nest-ref/95cc2e6a3e76.png)

*图 21：参考教程中与“刷新页面，就可以看到 filter 返回的响应：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cf77ed4a38a143118ca53d1f0209d86f~tplv-k3u1fbpfcp-watermark.image?)。*

所以说，**ArgumentHost 是用于切换 http、websocket、rpc 等上下文类型的，可以根据上下文类型取到对应的 argument，让 Exception Filter 等在不同的上下文中复用**。

那 guard 和 interceptor 里呢？

我们创建个 guard 试一下：
```bash
nest g guard aaa --no-spec --flat
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 22](../../assets/nest-ref/3d094189c4be.png)

*图 22：参考教程中与“我们创建个 guard 试一下：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c417e73986894a6ea688b65babb67731~tplv-k3u1fbpfcp-watermark.image?)。*

可以看到它传入的是 ExecutionContext：

![图 23](../../assets/nest-ref/5441ca00ac34.png)

*图 23：参考教程中与“可以看到它传入的是 ExecutionContext：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a7339271b8da4772a7cfe62711b7155a~tplv-k3u1fbpfcp-watermark.image?)。*

有这些方法：

![图 24](../../assets/nest-ref/414e5ff5a179.png)

*图 24：参考教程中与“有这些方法：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6037df49c67f4984bcb038a2a7d91cb4~tplv-k3u1fbpfcp-watermark.image?)。*

是不是很眼熟？

没错，ExecutionContext 是 ArgumentHost 的子类，扩展了 getClass、getHandler 方法。

![图 25](../../assets/nest-ref/d310168165e1.png)

*图 25：参考教程中与“没错，ExecutionContext 是 ArgumentHost 的子类…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/70d4b54f55ec4bc188324284367baa79~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=758&h=492&s=47151&e=png&b=ffffff)。*

多加这两个方法是干啥的呢？

我们调试下看看：

路由级别启用 Guard：

![图 26](../../assets/nest-ref/48aa9fa63d35.png)

*图 26：参考教程中与“路由级别启用 Guard：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0cc63d408105453582745a23633c0b3c~tplv-k3u1fbpfcp-watermark.image?)。*

在 Guard 里打个断点：

![图 27](../../assets/nest-ref/48af41703659.png)

*图 27：参考教程中与“在 Guard 里打个断点：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/556eb91f23804c26a7de45b7e36300e4~tplv-k3u1fbpfcp-watermark.image?)。*

调用下 context.getClass 和 getHandler：

![图 28](../../assets/nest-ref/3b96a36e5a4d.png)

*图 28：参考教程中与“调用下 context.getClass 和 getHandler：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/47d6d34aba214e9ea09298244d36c70f~tplv-k3u1fbpfcp-watermark.image?)。*

![图 29](../../assets/nest-ref/06860f22db50.png)

*图 29：参考教程中与“调用下 context.getClass 和 getHandler：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3d152e0fdd124481b98dee5f82993112~tplv-k3u1fbpfcp-watermark.image?)。*

会发现这俩分别是要调用的 controller 的 class 以及要调用的方法。

为什么 ExecutionContext 里需要拿到目标 class 和 handler 呢？

因为 Guard、Interceptor 的逻辑可能要根据目标 class、handler 有没有某些装饰而决定怎么处理。

比如权限验证的时候，我们会先定义几个角色：

![图 30](../../assets/nest-ref/854b3a0ce565.png)

*图 30：参考教程中与“比如权限验证的时候，我们会先定义几个角色：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/926acc6954eb44279599761e1e31eafd~tplv-k3u1fbpfcp-watermark.image?)。*

然后定义这样一个装饰器：

![图 31](../../assets/nest-ref/ab02251ae24c.png)

*图 31：参考教程中与“然后定义这样一个装饰器：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6452d250fba04ffbbc81564bb431761e~tplv-k3u1fbpfcp-watermark.image?)。*

它的作用是往修饰的目标上添加 roles 的 metadata。

然后在 handler 上添加这个装饰器，参数为 admin，也就是给这个 handler 添加了一个 roles 为 admin 的 metadata。

![图 32](../../assets/nest-ref/866961b92d02.png)

*图 32：参考教程中与“然后在 handler 上添加这个装饰器，参数为 admin，也就是给这个 …”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d8220fc247254968bea2fe0c94d1695e~tplv-k3u1fbpfcp-watermark.image?)。*

这样在 Guard 里就可以根据这个 metadata 决定是否放行了：

```ts
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { Role } from './role';

@Injectable()
export class AaaGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(
    context: ExecutionContext,
  ): boolean | Promise<boolean> | Observable<boolean> {

    const requiredRoles = this.reflector.get<Role[]>('roles', context.getHandler());

    if (!requiredRoles) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest();
    return requiredRoles.some((role) => user && user.roles?.includes(role));
  }
}
```

我们在 Guard 里通过 ExecutionContext 的 getHandler 方法拿到了目标 handler 方法。

然后通过 reflector 的 api 拿到它的 metadata。

判断如果没有 roles 的 metadata 就是不需要权限，那就直接放行。

如果有，就是需要权限，从 user 的 roles 中判断下又没有当前 roles，有的话就放行。

刷新页面，可以看到返回的是 403：

![图 33](../../assets/nest-ref/c2a1915df3ff.png)

*图 33：参考教程中与“刷新页面，可以看到返回的是 403：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6fc0c88d1a384b0ba006fced5c2676f7~tplv-k3u1fbpfcp-watermark.image?)。*

这说明 Guard 生效了。

这就是 Guard 里的 ExecutionContext 参数的用法。

同样，在 interceptor 里也有这个：
```bash
nest g interceptor aaa --no-spec --flat
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 34](../../assets/nest-ref/e5ec1699d264.png)

*图 34：参考教程中与“同样，在 interceptor 里也有这个：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cf2342f7ce0c4a58a0660673da273f73~tplv-k3u1fbpfcp-watermark.image?)。*

![图 35](../../assets/nest-ref/13547f4d0e63.png)

*图 35：参考教程中与“同样，在 interceptor 里也有这个：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/988f8f637d1f4328815c6ffb9d9a859b~tplv-k3u1fbpfcp-watermark.image?)。*

同样可以通过 reflector 取出 class 或者 handler 上的 metdadata。

案例代码在[小册仓库](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/argument-host)。

## 本章小结

你现在能用 `ArgumentsHost` 读取当前传输层的原始参数。

也能用 `ExecutionContext` 获取控制器类、处理器方法和自定义元数据。

先检查 `getType()`，再调用对应的切换方法，可以避免跨入口误用。

下一节把请求编号写进中间件，观察它为什么必须在守卫之前生成。

## 参考链接

- [NestJS Execution context](https://docs.nestjs.com/fundamentals/execution-context)
- [NestJS Exception filters](https://docs.nestjs.com/exception-filters)
- [NestJS Guards](https://docs.nestjs.com/guards)
