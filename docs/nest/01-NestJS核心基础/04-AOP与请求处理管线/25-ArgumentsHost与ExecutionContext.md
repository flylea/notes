# 第 25 章 ArgumentsHost 与 ExecutionContext

## `ExecutionContext` 与 `ArgumentsHost` 的区别

守卫和拦截器拿到的是 `ExecutionContext`。

异常过滤器拿到的是 `ArgumentsHost`。

`ExecutionContext` 继承自 `ArgumentsHost`，并且多出当前处理器的信息：

| 方法 | 返回什么 | 典型用途 |
| --- | --- | --- |
| `getType()` | `'http'`、`'rpc'`、`'ws'` 等 | 同一组件跨多个执行上下文时分支 |
| `getArgs()` | 当前上下文的原始参数数组 | 底层适配器或第三方集成 |
| `getHandler()` | 当前路由方法函数 | 读取方法级装饰器元数据 |
| `getClass()` | 当前控制器类 | 读取类级装饰器元数据 |
| `switchToHttp()` | HTTP 专属上下文 | 取得请求、响应和 next |

过滤器只处理错误出口，通常只需要请求和响应。

它不读取 `getHandler()` 或 `getClass()` 来做路由判断。

错误发生在哪个控制器，由异常对象和请求上下文表达。

`switchToHttp()` 返回的是适配器无关的 HTTP 上下文。

本教程固定使用 `NodeAdapter`，所以可以写成：

```ts
import type { ExecutionContext } from '@nestjs/common';
import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';

export function readRequestId(context: ExecutionContext): string | undefined {
  const http = context.switchToHttp();
  const request = http.getRequest<NodeRequest & { id?: string }>();
  return request.id;
}
```

如果以后换成另一种适配器，请求和响应的具体类型要跟着替换。

`getRequest<T>()` 和 `getResponse<T>()` 的泛型只影响 TypeScript 提示。

它们不会在运行时自动给对象增加字段。

中间件和 `@Res()` 参数拿到的是底层对象，不经过 `ExecutionContext` 包装。

中间件适合处理原始请求，所以通常直接使用 `NodeRequest` 和 `NodeResponse`。

守卫和拦截器适合处理应用语义，并且经常需要 `getHandler()` 和 `getClass()` 查找装饰器。

理解这两个入口，才能判断一个横切逻辑应该放中间件还是放守卫、拦截器。

## `ArgumentsHost`：把不同传输层归一化

守卫、拦截器和异常过滤器拿到的上下文参数统一叫 `host`。

它的类型是 `ArgumentsHost`，提供以下方法：

| 方法 | 作用 |
| --- | --- |
| `getType()` | 返回 `'http'`、`'rpc'` 或 `'ws'`，GraphQL 会返回 `'graphql'` |
| `getArgs()` | 返回处理器的参数数组 |
| `getArgByIndex(i)` | 按索引取一个参数 |
| `switchToHttp()` | 切到 HTTP 视图 |
| `switchToRpc()` | 切到微服务视图 |
| `switchToWs()` | 切到 WebSocket 视图 |

HTTP 的 `getArgs()` 通常是 `[req, res, next]`。

GraphQL 的 `getArgs()` 是 `[root, args, context, info]`。

不建议直接按下标取参数，这样代码会绑定在某个具体传输层上。

应该使用对应的 `switchToXxx()` 方法。

```ts
import type { ArgumentsHost } from '@nestjs/common';
import type {
  NodeRequest,
  NodeResponse,
} from '@nestjs/platform-node';

export function readHttp(host: ArgumentsHost) {
  const ctx = host.switchToHttp();
  const request = ctx.getRequest<NodeRequest>();
  const response = ctx.getResponse<NodeResponse>();
  return { request, response };
}
```

`switchToHttp()` 返回 `HttpArgumentsHost`。

它提供 `getRequest<T>()`、`getResponse<T>()` 和 `getNext<T>()`。

微服务视图 `RpcArgumentsHost` 提供 `getData<T>()` 和 `getContext<T>()`。

WebSocket 视图 `WsArgumentsHost` 提供 `getClient<T>()` 和 `getData<T>()`。

三种视图的长相不同，但守卫、拦截器和过滤器可以只写一份通用逻辑。

![HTTP、WebSocket 与微服务请求通过 switchTo 视图收敛成同一个 ExecutionContext](../../assets/0305-1-context-normalize.svg)

*图 01.08-2：不同传输层的参数被 `ArgumentsHost` 的视图方法收窄；`switchToHttp()` 只做类型断言，调用前要先确认 `getType()`。*

`switchToHttp()` 不会在运行时检查当前真的是 HTTP。

如果在 WebSocket 处理链里调用它，拿到的 request 字段会是 `undefined`。

所以在写通用组件时，先用 `host.getType()` 分支：

```ts
import type { ArgumentsHost } from '@nestjs/common';

export function isHttp(host: ArgumentsHost): boolean {
  return host.getType() === 'http';
}
```

## `ExecutionContext`：多拿到类和方法

`ExecutionContext` 继承自 `ArgumentsHost`，多出两个方法：

```ts
interface ExecutionContext {
  getClass<T>(): Type<T>;
  getHandler(): Function;
}
```

`getClass()` 返回当前处理器所属的 Controller 类，不是实例。

`getHandler()` 返回即将执行的方法函数引用。

在守卫里可以这样记录：

```ts
import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';

@Injectable()
export class AuditGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const controller = context.getClass().name;
    const handler = context.getHandler().name;
    console.log(`${controller}.${handler}`);
    return true;
  }
}
```

对一个 `POST /bookings` 请求，输出分别是 `BookingsController` 和 `create`。

这两个引用是 `Reflector` 能按方法或类查元数据的前提。

没有它们，就只能写死“当前是哪个控制器”。

## 细讲：03.05 守卫拿到的不是 Request

请求 `/context/rooms` 时，守卫打印了五行日志：


```text
[context] type: http
[context] args: 3
[context] controller: ContextController
[context] handler: rooms
[context] url: /context/rooms
```

守卫没有直接接收 `Request`。
它拿到的是一个执行上下文（execution context）。
执行上下文描述当前这次调用：从哪种入口来、执行哪个控制器和方法、原始参数是什么。

![](../../assets/0305-1-context-normalize.svg)

ExecutionContext 是从 ArgumentsHost 扩出来的，多了当前控制器和方法的信息：

![](../../assets/p1-020-01.png)

ArgumentsHost 回答“原始参数在哪”。
ExecutionContext 再回答“当前执行的是哪个类和方法”。

入口不同，取参数的视图也不同：

![](../../assets/p1-020-02.png)

HTTP 用 `switchToHttp()`。
RPC 和 WebSocket 各有自己的方法。
先判断类型，再切换视图，代码才不会把 HTTP 请求写死。

### 先看守卫拿到了什么

`meeting-api/src/dev/context.guard.ts`

```ts
import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import type { NodeRequest } from '@nestjs/platform-node';

@Injectable()
export class ContextGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<NodeRequest>();
    console.log('[context] type:', context.getType());
    console.log('[context] args:', context.getArgs().length);
    console.log('[context] controller:', context.getClass().name);
    console.log('[context] handler:', context.getHandler().name);
    console.log('[context] url:', request.url);
    return true;
  }
}
```

`canActivate()` 的参数类型是 `ExecutionContext`。
`switchToHttp()` 表示按 HTTP 的方式取参数。
`getRequest()` 拿到 NodeAdapter 的请求对象。

`getType()` 返回 `http`。
`getArgs()` 返回三个参数：`[req, res, next]`。
`getClass()` 和 `getHandler()` 返回当前控制器和当前方法。

启动这个临时服务：

`meeting-api/src/dev/context-demo.ts`

```ts
import { Controller, Get, Module, UseGuards } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  NestNodeApplication,
  NodeAdapter,
} from '@nestjs/platform-node';
import { ContextGuard } from './context.guard.js';

@Controller('context')
@UseGuards(ContextGuard)
class ContextController {
  @Get('rooms')
  rooms() {
    return { route: 'rooms' };
  }

  @Get('bookings')
  bookings() {
    return { route: 'bookings' };
  }
}

@Module({ controllers: [ContextController] })
class DemoModule {}

async function bootstrap() {
  const app = await NestFactory.create<NestNodeApplication>(
    DemoModule,
    new NodeAdapter(),
  );
  await app.listen(3105);
}
await bootstrap();
```

这段模块代码把守卫挂在控制器上。
同一个守卫会处理 `/context/rooms` 和 `/context/bookings`。

执行：

```bash
pnpm build
node dist/dev/context-demo.js
```

这段命令先编译，再启动上下文示例。


```text
Mapped {/context/rooms, GET} route
Mapped {/context/bookings, GET} route
Nest application successfully started
```

请求一次：

```bash
curl -i http://localhost:3105/context/rooms
```

这次请求的结果如下。


```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
Content-Length: 17

{"route":"rooms"}
```

控制器只返回 `{ route: 'rooms' }`。
日志里的控制器名、方法名和 URL，都是守卫从执行上下文里读出来的。

### ArgumentsHost 和 ExecutionContext 差在哪

`ExecutionContext` 继承自 `ArgumentsHost`。

`ArgumentsHost` 只负责“当前这组参数从哪种入口来”。
它提供 `getType()`、`getArgs()` 和 `switchToHttp()` 这些方法。

`ExecutionContext` 在此基础上多了 `getClass()` 和 `getHandler()`。
它不仅能取原始参数，还能知道当前执行哪个控制器、哪个方法。

| 对象 | 能拿到什么 | 什么时候用 |
| --- | --- | --- |
| `ArgumentsHost` | 入口类型、原始参数、各入口的视图 | 只处理请求和响应 |
| `ExecutionContext` | 以上全部，加当前控制器和方法 | 需要读控制器或方法元数据 |

把守卫参数写成 `ArgumentsHost`，再调用 `getHandler()`，编译会报错。

`meeting-api/src/dev/context-bad.guard.ts`（错误示例）

```ts
import { ArgumentsHost, CanActivate, Injectable } from '@nestjs/common';

@Injectable()
export class BadContextGuard implements CanActivate {
  canActivate(context: ArgumentsHost): boolean {
    console.log(context.getHandler());
    return true;
  }
}
```

这段代码把参数类型写窄了。


```text
src/dev/context-bad.guard.ts:6:25 - error TS2339: Property 'getHandler' does not exist on type 'ArgumentsHost'.
```

把参数类型改成 `ExecutionContext`，报错就消失。
需要读方法元数据时，类型不要停在 `ArgumentsHost`。

React Router 的 `loader` 也会收到一个上下文对象，里面有 `request` 和 `params`。
Nest 的执行上下文类似，但它还要覆盖 WebSocket 和微服务入口，所以多了一层 `getType()` 和 `switchTo`。

### 换成 HTTP 之外的入口

主线只走 HTTP。要复用到 WebSocket 或微服务时，先判断入口类型：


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

上面这段没有在当前环境运行。
项目里还没有 WebSocket 网关，先把 HTTP 分支写对。

`switchToHttp()` 只做类型断言，不检查运行时类型。
在 WebSocket 环境里调用它，拿到的对象可能是 `undefined`。
先看 `getType()`，再选对应的 `switchTo`。


守卫拿到的是 `ExecutionContext`，不是裸的 `Request`。
`getArgs()` 在 HTTP 下返回请求、响应和 `next`。
`getClass()` 和 `getHandler()` 能读出控制器和方法；先看 `getType()`，再 `switchToHttp()`。

下一节看方法上的角色标记。
守卫拿到 `getHandler()` 和 `getClass()` 后，才能让 `Reflector` 去读这些标记。

## 本章小结

本章围绕“ArgumentsHost 与 ExecutionContext”展开，依次讲清：`ExecutionContext` 与 `ArgumentsHost` 的区别、`ArgumentsHost`：把不同传输层归一化、`ExecutionContext`：多拿到类和方法。

## 参考链接

- [NestJS Middleware](https://docs.nestjs.com/middleware)
- [NestJS Guards](https://docs.nestjs.com/guards)
- [NestJS Interceptors](https://docs.nestjs.com/interceptors)
- [NestJS Pipes](https://docs.nestjs.com/pipes)
- [NestJS Exception Filters](https://docs.nestjs.com/exception-filters)
- [NestJS Execution Context](https://docs.nestjs.com/fundamentals/execution-context)
- [NestJS Request Lifecycle](https://docs.nestjs.com/faq/request-lifecycle)
- [NestJS Custom decorators](https://docs.nestjs.com/custom-decorators)
- [NestJS Execution context](https://docs.nestjs.com/fundamentals/execution-context)
- [NestJS Discovery service](https://docs.nestjs.com/fundamentals/discovery-service)
- [执行上下文](https://docs.nestjs.com/fundamentals/execution-context)：`ArgumentsHost` 和 `ExecutionContext` 的区别。

---

← [第 24 章 Middleware](24-Middleware.md) · [返回教程目录](../../README.md) · [第 26 章 Metadata 与 Reflector](26-Metadata与Reflector.md) →
