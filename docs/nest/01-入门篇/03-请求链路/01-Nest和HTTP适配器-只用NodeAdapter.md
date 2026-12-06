# 03.01 Nest 和 HTTP 适配器：只用 NodeAdapter

这一节先跑通一个请求，再看 `NodeAdapter` 接在什么位置、哪些能力有边界。后面的中间件、文件上传和异常过滤器，都按它提供的 `NodeRequest` 和 `NodeResponse` 来写。

## 先跑一个健康检查

示例工程的入口在 `apps/nest_example/src/main.ts`，启动代码的关键部分是这样：

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
app.setGlobalPrefix('api');
await app.listen(3000);
```

上面这段启动代码把 `NodeAdapter` 作为第二个参数传给 `NestFactory.create()`。`setGlobalPrefix('api')` 给所有路由加上 `/api` 前缀。

启动后请求健康检查接口：

```bash
pnpm start:dev
curl -i http://localhost:3000/api/health
```

这段命令先启动服务，再请求健康检查。`pnpm start:dev` 会占用当前终端，实际运行时可以另开一个终端执行 `curl`。

```text
HTTP/1.1 200 OK
content-type: application/json; charset=utf-8

{"data":{"status":"ok","timestamp":"2026-12-06T08:00:00.000Z","uptime":12}}
```

上面是预期输出。实际的 `timestamp` 和 `uptime` 每次都会变，只要 `data.status` 是 `ok`，就说明请求已经穿过 Nest 的模块、控制器和响应拦截器。

这里先记住一句结论：Nest 核心不直接处理 socket 和 HTTP 报文。它把收包、监听端口和写响应交给 HTTP 适配器，适配器再调用 Node 的 `node:http`。

## 适配器接在什么位置

**HTTP 适配器（HTTP adapter）**是 Nest 与底层 HTTP 运行时之间的一层封装。Nest 只调用它提供的固定方法：监听端口、注册路由、发送响应、设置响应头、读取客户端地址。

请求进来后，顺序是：`node:http` 收到字节，适配器把请求交给 Nest，Nest 再依次执行中间件、守卫、拦截器前半段、管道、handler、拦截器后半段和异常过滤器。适配器在整条管线的入口，业务代码通常感觉不到它。

![图 03.01-1 请求从 node:http 经适配器进入 Nest 管线](../../assets/0301-1-adapter-layers.svg)

> **图 03.01-1** 业务代码只依赖 Nest 抽象，适配器负责落到具体 HTTP 运行时。

这层封装带来两个结果。控制器、守卫、管道这些写法只依赖 Nest 的抽象，不用关心 HTTP 细节；代价是底层运行时的独有能力不会自动出现，绕开 Nest 直接摸 `req` 和 `res` 的代码，最先出问题。

## 为什么这份记录用 NodeAdapter

`NodeAdapter` 来自 `@nestjs/platform-node`，直接跑在 Node 自带的 `node:http` 上。它不额外安装 HTTP 框架，只多一个 Nest 官方包：

```bash
pnpm add @nestjs/platform-node@^12.6.3
```

这份记录统一用它。后面的中间件、文件上传和异常过滤器都按同一套对象类型写：`NodeRequest` 和 `NodeResponse`，两者都从 `@nestjs/platform-node` 导入。控制器、守卫和过滤器只使用这两个类型，避免同一个请求在类型上出现两种描述。

它在原生 `IncomingMessage` 和 `ServerResponse` 上补了一组常用助手，下面这个中间件可以直接挂：

```ts
// src/common/middleware/request-id.middleware.ts
import { randomUUID } from 'node:crypto';
import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';

export const requestIdMiddleware = (
  req: NodeRequest,
  res: NodeResponse,
  next: () => void,
): void => {
  const incoming = req.get('x-request-id');
  const requestId =
    typeof incoming === 'string' && incoming.length > 0
      ? incoming
      : randomUUID();

  res.setHeader('x-request-id', requestId);
  next();
};
```

在 `main.ts` 里用 `app.use(requestIdMiddleware)` 挂上，所有请求都会带一个 `x-request-id`。`req.get()`、`res.setHeader()` 这些方法由 `NodeAdapter` 提供，底层仍然是原生的请求和响应对象。

它的边界也要提前知道。`NodeAdapter` 只实现了常用响应 API，`res.download()`、`res.format()`、`req.accepts()` 这类方法没有同名实现；handler 直接返回字符串时，默认按 `text/plain` 发送，不会自动变成 HTML。用到这些能力时，先查 `@nestjs/platform-node` 的类型定义。

### 碰底层对象时要注意什么

只写控制器和 Service 时，适配器看起来是透明的。真正需要小心的是直接拿 `req`、`res` 的代码。

比如重定向。用 Nest 的 `@Redirect()`，状态码和 `Location` 头由适配器统一写：

```ts
import { Controller, Get, Redirect } from '@nestjs/common';

@Controller('legacy')
export class LegacyController {
  @Get('bookings')
  @Redirect('/api/v1/bookings', 302)
  redirectToBookings(): void {
    // 返回值会被 @Redirect 忽略
  }
}
```

中间件也是同样的道理。`NodeAdapter` 传进来的是 `NodeRequest` 和 `NodeResponse`，它们继承自 Node 原生的请求和响应对象，再补上 `get()`、`status()`、`json()`、`sendFile()` 等助手。写成 `req.get('x-request-id')` 可以跑；写成 `req.accepts()`，在 `NodeAdapter` 上就没有。

### 跑一遍确认身份

启动服务后，用三条命令确认请求真的走了 `NodeAdapter`：

```bash
pnpm start:dev

curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/health
# 【预期输出】200

curl -s http://localhost:3000/api/health
# 【预期输出】{"data":{"status":"ok",...}}

curl -s -D - -o /dev/null http://localhost:3000/api/health \
  | grep -i 'x-powered-by' || echo 'no x-powered-by'
# 【预期输出】no x-powered-by
```

第三条最省事。如果打出 `x-powered-by`，说明入口没有用 `NodeAdapter`，或者进程还在跑旧代码。先查 `main.ts` 的第二个参数，再重启服务。

检查点：健康检查返回 200，响应体里的 `data.status` 是 `ok`，响应头里没有 `x-powered-by`。任何一条不符，先看 `main.ts` 的第二个参数，再看 `app.listen` 有没有被别的启动文件覆盖。

### 常见坑

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `Cannot find module '@nestjs/platform-node'` | 没装 NodeAdapter 的包 | `pnpm add @nestjs/platform-node@^12.6.3` |
| 响应头出现 `x-powered-by` | 入口不是 `NodeAdapter`，或进程没重启 | 显式传 `new NodeAdapter()` |
| `res.download is not a function` | NodeAdapter 没有这个助手 | 改用 `res.sendFile()` |
| handler 返回字符串，浏览器显示成源码 | 字符串默认按 `text/plain` 发送 | 先设 `Content-Type`，或返回对象 |
| `@Res()` 里的 `Response` 类型报错 | 导入的响应类型和 `NodeAdapter` 不一致 | 改用 `NodeRequest` / `NodeResponse` |
| 中间件里 `req.accepts` 未定义 | `NodeRequest` 只实现了常用子集 | 读 `req.headers`，或改用 Nest 的适配器 API |
| 容器外访问不到 | `listen` 显式绑了 `localhost` | 监听 `0.0.0.0`，或只传端口 |

到这里，Nest 和 HTTP 运行时的关系就清楚了：Nest 提供模块、依赖注入和请求管线，适配器负责把这些落到具体的 HTTP 实现上。这份记录统一用 `NodeAdapter`。

下一节顺着请求往里走。进入 Nest 管线之前，最先碰到的是中间件。它拿得到原始的 `req` 和 `res`，却不知道最终哪个 handler 会被调用。


<!-- chapter-nav:start -->
---

← [02.13 DTO、Entity、PO 与 VO 的区别](../02-核心概念/13-DTO-Entity-PO与VO的区别.md) · [返回教程目录](../../README.md) · [03.02 Nest 的 Middleware](02-Nest的Middleware.md) →
<!-- chapter-nav:end -->
