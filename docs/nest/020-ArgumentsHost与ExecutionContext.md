# 03.05 守卫拿到的不是 Request

请求 `/context/rooms` 时，守卫打印了五行日志：

【实测】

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

![](./assets/0305-1-context-normalize.svg)

ExecutionContext 是从 ArgumentsHost 扩出来的，多了当前控制器和方法的信息：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6b471adbf830411ca1d354bcefc432e2~tplv-k3u1fbpfcp-watermark.image?)

ArgumentsHost 回答“原始参数在哪”。
ExecutionContext 再回答“当前执行的是哪个类和方法”。

入口不同，取参数的视图也不同：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b12f151047c149cfafaf56008050eaa7~tplv-k3u1fbpfcp-watermark.image?)

HTTP 用 `switchToHttp()`。
RPC 和 WebSocket 各有自己的方法。
先判断类型，再切换视图，代码才不会把 HTTP 请求写死。

## 先看守卫拿到了什么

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

【实测】启动日志的关键三行：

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

【实测】

```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
Content-Length: 17

{"route":"rooms"}
```

控制器只返回 `{ route: 'rooms' }`。
日志里的控制器名、方法名和 URL，都是守卫从执行上下文里读出来的。

## ArgumentsHost 和 ExecutionContext 差在哪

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

【实测】

```text
src/dev/context-bad.guard.ts:6:25 - error TS2339: Property 'getHandler' does not exist on type 'ArgumentsHost'.
```

把参数类型改成 `ExecutionContext`，报错就消失。
需要读方法元数据时，类型不要停在 `ArgumentsHost`。

React Router 的 `loader` 也会收到一个上下文对象，里面有 `request` 和 `params`。
Nest 的执行上下文类似，但它还要覆盖 WebSocket 和微服务入口，所以多了一层 `getType()` 和 `switchTo`。

## 换成 HTTP 之外的入口

主线只走 HTTP。要复用到 WebSocket 或微服务时，先判断入口类型：

【示例，未验证】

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

## 你现在能做什么

守卫拿到的是 `ExecutionContext`，不是裸的 `Request`。
`getArgs()` 在 HTTP 下返回请求、响应和 `next`。
`getClass()` 和 `getHandler()` 能读出控制器和方法；先看 `getType()`，再 `switchToHttp()`。

下一节看方法上的角色标记。
守卫拿到 `getHandler()` 和 `getClass()` 后，才能让 `Reflector` 去读这些标记。

## 参考链接

- [执行上下文](https://docs.nestjs.com/fundamentals/execution-context)：`ArgumentsHost` 和 `ExecutionContext` 的区别。

<!-- chapter-nav:start -->
---

← [03.04 Nest 的 Middleware](./019-Nest的Middleware.md) · [返回教程目录](./README.md) · [03.06 方法上的标记，守卫怎么读](./021-Metadata与Reflector.md) →
<!-- chapter-nav:end -->
