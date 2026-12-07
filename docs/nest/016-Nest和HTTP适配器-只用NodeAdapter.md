# 03.01 先让一个请求跑通

前端代码里写一行：

浏览器控制台（Console）

```js
const response = await fetch('http://localhost:3101/health');
console.log(await response.json());
```

这段前端代码只做两件事：发出 `GET` 请求，读取 JSON。
后端收到请求，最后返回一段 JSON。

这一节先跑通这次请求。
然后看清它在 Nest 里经过哪些层。

Nest 内部按 MVC 分工，请求先到控制器，再由控制器调用服务：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/580375b654ac445cb2cd07784824104c~tplv-k3u1fbpfcp-watermark.image?)

控制器只负责接请求。
服务负责业务逻辑。
更底层的数据访问再交给仓储或数据库客户端。

一次真实调用会把这三层串起来：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/109025024af543febb44ca2a70ca9f92~tplv-k3u1fbpfcp-watermark.image?)

这一节只跑到控制器和服务。
后面的章节再把守卫、管道、拦截器和过滤器插进这条链路。

## 先启动 meeting-api

`meeting-api/src/main.ts`

```ts
import { NestFactory } from '@nestjs/core';
import {
  NestNodeApplication,
  NodeAdapter,
} from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create<NestNodeApplication>(
    AppModule,
    new NodeAdapter(),
  );
  app.enableCors();
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
```

这段启动代码把 `NodeAdapter` 交给 Nest。
`NestFactory.create()` 的第二个参数是 `new NodeAdapter()`。
它告诉 Nest：底层 HTTP 请求交给 NodeAdapter 处理。

执行：

```bash
PORT=3101 pnpm start
```

这里用 3101，避免和常见的 3000 端口冲突。
如果你本机的 3000 空闲，也可以不写 `PORT=3101`。

【实测】启动日志的关键两行：

```text
Mapped {/health, GET} route
Nest application successfully started
```

第一行说明路由已经登记。
第二行说明服务开始监听端口。

## 发一次真实请求

另开一个终端，执行：

```bash
curl -i http://localhost:3101/health
```

这里会看到三部分：状态行、响应头、JSON 响应体。

【实测】

```text
HTTP/1.1 200 OK
Access-Control-Allow-Origin: *
Content-Type: application/json; charset=utf-8
Content-Length: 25

{"ok":true,"roomCount":2}
```

`200` 表示请求成功。
`Content-Type: application/json` 表示响应是 JSON。
最后一行就是 `AppController.health()` 返回的对象。

`meeting-api/src/app.controller.ts`

```ts
import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service.js';
import { RoomsService } from './rooms/rooms.service.js';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly rooms: RoomsService,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('health')
  health() {
    return { ok: true, roomCount: this.rooms.findAll().length };
  }
}
```

这段控制器代码把 `/health` 交给 `health()` 方法。
`@Get('health')` 把 `/health` 和 `health()` 绑定起来。
方法返回普通对象。
Nest 把对象序列化成 JSON，再交给 NodeAdapter 写出响应。

代码里没有 `JSON.stringify()`，也没有 `res.end()`。
这两步由 Nest 和适配器完成。

## 这次请求经过哪些层

![](./assets/0301-1-adapter-layers.svg)

按执行顺序看：

| 顺序 | 位置 | 这一层解决什么 |
| --- | --- | --- |
| 1 | NodeAdapter | 收发 HTTP 字节，补 `req`、`res` 助手 |
| 2 | 中间件 | 处理请求 ID、访问日志、CORS |
| 3 | 守卫 | 判断请求能不能进入 handler |
| 4 | 拦截器前半段 | 记录开始时间，准备包装返回值 |
| 5 | 管道 | 转换和校验参数 |
| 6 | Controller / Service | 执行真正的业务 |
| 7 | 拦截器后半段 | 修改返回值，记录结束时间 |
| 8 | 异常过滤器 | 某一步抛错时，统一写错误响应 |

前七层是正常路径。
第八层只在出错时接管。

这次 `/health` 请求还没有加中间件、守卫、拦截器和管道。
它只走了 NodeAdapter、路由、Controller、Service 和默认响应处理。

## 前端里的同一条思路

如果你写过后台管理页面，这些位置并不陌生。

- React Router 的 `loader` 能在渲染页面前重定向，作用像守卫
- axios 的请求、响应拦截器像拦截器
- 表单校验像管道
- React 的 Error Boundary 像异常过滤器

边界是：这些前端代码跑在浏览器里。
Nest 的这些层跑在服务端，每次 HTTP 请求都会经过一次。

## NodeAdapter 的边界

NodeAdapter 跑在 Node 自带的 `node:http` 上。
它给原生请求和响应补了一组常用方法。

它不会实现 Express 的全部助手。
用到 `res.download()`、`res.format()`、`req.accepts()` 这类能力时，先查 `@nestjs/platform-node` 的类型定义。

业务代码优先使用 Nest 的装饰器和返回值。
只有确实要读请求头、写响应头时，才直接碰 `req` 和 `res`。

## 你现在能做什么

`PORT=3101 pnpm start` 启动后，`curl` 能拿到 `/health` 的 JSON。
请求从 `NodeAdapter` 进来，依次经过中间件、守卫、拦截器、管道和 handler。
最后从响应或过滤器返回。

下一节先看装饰器。
`@Get('health')` 只是把路由信息记在控制器上，真正的请求处理还没开始。

## 参考链接

- [HTTP 适配器](https://docs.nestjs.com/http/performance)：Nest 平台适配器的职责和替换方式。
- [Node HTTP](https://nodejs.org/api/http.html)：底层 `IncomingMessage` 和 `ServerResponse` 对象。

<!-- chapter-nav:start -->
---

← [02.05 循环依赖：先拆设计，再 forwardRef](./015-循环依赖.md) · [返回教程目录](./README.md) · [03.02 装饰器基础](./017-装饰器基础.md) →
<!-- chapter-nav:end -->
