# 01.01 什么是 NestJS

先看一个已经跑起来的接口：

```bash
$ curl -i http://localhost:3000/health
HTTP/1.1 200 OK
content-type: application/json; charset=utf-8

{"status":"ok"}
```

请求发给 Node 进程，最后返回一段 JSON。中间把 URL 对应到函数、把返回值转成响应的那层代码，就是 NestJS 负责的部分。

一句话说，NestJS 是运行在 Node.js 上的应用框架。它接住 HTTP 请求，找到对应的控制器方法，再管理这些方法依赖的对象。

控制器只负责接住请求。它依赖的对象叫提供者（Provider），创建和保存这些提供者的运行时区域叫容器。控制器和提供者都要登记到模块里，模块再交给容器装配。后面会逐个展开，这里先知道三者各管什么。

![图 01.01-1 NestJS、NodeAdapter 与 Node.js 的分工](../../assets/0101-1-nest-layers.svg)

> **图 01.01-1** 业务代码只写控制器、服务和模块；Nest 负责组装对象和执行请求链路；NodeAdapter 负责和 Node 的请求、响应对象打交道。

## 先看没有框架时怎么做

用 Node 自带的 `node:http` 也能写出同样的接口：


```ts
import { createServer } from 'node:http';

createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok' }));
    return;
  }

  res.writeHead(404);
  res.end();
}).listen(3000);
```

这段代码只做了两件事：判断请求是不是 `GET /health`，然后写回 JSON。接口少的时候够用。接口一多，路由、参数解析、错误处理、依赖创建都会堆进同一个回调。

Nest 没有替代 Node。它仍然运行在 Node 上，只是把“找路由、调方法、管对象”这些重复工作收进框架。这份记录统一使用 Nest 12 的 `NodeAdapter`。

## 同一个接口在 Nest 里长什么样

控制器只描述“哪个请求交给哪个方法”：


```ts
import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  @Get()
  check() {
    return { status: 'ok' };
  }
}
```

`@Controller('health')` 给这一组路由加上 `/health` 前缀，`@Get()` 表示 GET 请求。`check()` 返回普通对象，Nest 负责把它序列化成 JSON。

控制器要被应用发现，还得注册到模块里：


```ts
import { Module } from '@nestjs/common';

@Module({
  controllers: [HealthController],
})
export class AppModule {}
```

现在再回头看开头那条 `curl`。请求先进入 Node，Nest 根据方法和路径找到 `HealthController.check()`，拿到返回值，再写成 HTTP 响应。

## 路径写错时看什么

把 `@Controller('health')` 写成 `@Controller('health-check')`，再请求原来的地址：

【预期输出】

```text
HTTP/1.1 404 Not Found
```

先核对三处：

1. 控制器前缀和请求路径是否一致
2. 控制器有没有注册进当前模块
3. 应用有没有设置全局前缀，例如 `/api`

这三处任意一处不一致，Nest 都找不到 handler，返回 404。先看路由，不要先怀疑 JSON 序列化。

## 你现在能做什么

- 说清 Nest 和 Node 的分工
- 看懂一个最小控制器
- 知道控制器要注册进模块才会生效
- 遇到 404 时先核对路由、模块注册和全局前缀

下一节看一个接口里为什么很快会混进参数校验、登录判断、日志和错误处理。那时才会明白 Nest 为什么还要引入模块、服务和请求链路。

<!-- chapter-nav:start -->
---

[本章目录](README.md) · [01.02 NestJS 在应用架构中的位置](02-NestJS在应用架构中的位置.md) →
<!-- chapter-nav:end -->
