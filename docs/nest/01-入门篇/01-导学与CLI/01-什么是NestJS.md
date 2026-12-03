# 01.01 什么是 NestJS

[Nest 官网](https://nestjs.com/)首页第一行写着：

> More than just a Node framework.

下面一句是：

> Nest is a modern framework for scalable backends, from one file to enterprise scale.

官方文档的[开篇](https://docs.nestjs.com/)给了更完整的定义：Nest 用来构建高效、可扩展的 Node.js 服务端应用。小到一个文件里的 API，大到多团队维护的企业系统，都可以用同一套结构。

先把几个词各放一个位置：模块是边界和登记表；控制器是 HTTP 入口；服务放业务逻辑；提供者（Provider）是由容器创建和注入的对象；容器负责创建、缓存和注入；装饰器是贴在类或方法上的函数，用来写元数据；依赖注入是把依赖从构造器送进来，不在类里 new。后面各节再逐个展开。

一句话：**Node.js 负责运行 JavaScript，Express 或 Fastify 负责处理 HTTP，Nest 负责组织模块、对象和请求流程。**

## 官方定义里的两个关键词

第一个词是 framework（框架）。框架和库的差别在调用方向。你引入一个库，是在需要时调用它。你使用一个框架，是框架在启动和请求到达时调用你写的类和方法。

Express 也能组织代码，但它默认把方向盘交给你。Nest 先规定入口、模块和装配方式，再在这些位置调用你的代码。

第二个词是 progressive（渐进式）。它的意思是可以从一个小项目开始，需要时再拆模块、加数据库、加队列。官方提供了单文件模式：

```bash
npx @nestjs/cli new demo --minimal
```

这条命令生成的项目只有一个 `src/main.ts`。等代码变长，再把这个文件拆成模块、控制器和服务。项目规模和目录结构一起长大，不需要在中间换框架。

官方的成长路径写得很清楚。一个文件能跑时，就用一个文件。出现第二个业务时，用 `nest generate` 拆出模块。团队要共享代码时，再切到 monorepo。三种形态共用同一套模块和依赖注入模型，迁移时改的是目录，不是编程模型。

官方还强调 TypeScript-first。Nest 用 TypeScript 编写，也完整支持 TypeScript。纯 JavaScript 同样能写，只是需要 Babel 提供装饰器和元数据支持。

元数据是这里的关键。装饰器负责标记类，容器还要知道构造器每个参数是什么类型。TypeScript 在编译时把类型写进 `design:paramtypes`，Nest 启动时才能按类型查找 Provider。没有这层信息，容器只看到 `Object`，注入就无从下手。脚手架默认开启 `experimentalDecorators` 和 `emitDecoratorMetadata`，原因就在这里。

## Node、Express、Nest 的分工

这几个名字经常混着说，先把各自负责的事摆正。

| 名字 | 是什么 | 负责什么 | 不负责什么 |
| --- | --- | --- | --- |
| Node.js | JavaScript 运行时 | 执行代码、监听端口、收发字节 | 不规定项目怎么分层 |
| Express | Node 的 HTTP 库 | 路由、中间件（路由匹配前执行的函数）、请求和响应对象 | 不规定模块边界和依赖关系 |
| Fastify | Node 的 HTTP 库 | 路由、插件体系和更高的吞吐 | 同样不管大型项目的组织方式 |
| NestJS | Node 后端框架 | 模块、依赖注入、请求流水线、生态整合 | 不替你写业务，也不保证架构合理 |

![图 01.01-1 NestJS 在 Node 后端里的位置](../../assets/0101-1-nest-layers.svg)

> **图 01.01-1** 业务代码、Nest 运行时和 HTTP 适配器各自负责的事情。

运行时是真正执行代码的环境。Node.js 认识 JavaScript，负责让你的文件跑起来。TypeScript 多一层编译，最后由 Node 执行编译后的 JavaScript。

用 Express 写一个健康检查，十行就够：

```ts
import express from 'express';

const app = express();
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.listen(3000);
```

同样的事情，用 Nest 的单文件模式写，会多出几个装饰器和一层启动函数：

```ts
import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

@Injectable()
class HealthService {
  check() {
    return { ok: true };
  }
}

@Controller('health')
class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  check() {
    return this.health.check();
  }
}

@Module({
  controllers: [HealthController],
  providers: [HealthService],
})
class AppModule {}

const app = await NestFactory.create(AppModule);
await app.listen(3000);
```

代码变长了，多出来的部分在做三件事。`@Controller('health')` 说明这个类接哪个路径。`@Injectable()` 告诉容器这个类可以被创建和注入。`@Module()` 把控制器和服务登记到同一个模块。

现在看只是多了几行。等项目长到几十个接口，这几行就是目录和装配说明。

启动后可以用 `curl` 验证：

```bash
curl -i http://localhost:3000/health
```

```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"ok":true}
```

路径来自 `@Controller('health')`，返回值由 Nest 序列化成 JSON。Express 也能做到同样的事。差别在对象怎么创建、模块怎么边界、请求经过哪些阶段，这些都由 Nest 的运行时接管。

## 默认 Express，也能换 Fastify

Nest 在 Express 之上加了一层组织方式。请求进来后，Express 先接住原始的 `req` 和 `res`，Nest 再包装成自己的执行上下文，交给控制器、管道（转换和校验参数）、守卫（决定请求能不能进）和拦截器（在 handler，也就是处理请求的方法，前后加逻辑）。官方文档说，Nest 提供抽象，同时把底层 API 直接暴露给开发者。

默认平台是 Express。想换 Fastify，只改启动文件：

```ts
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';

const app = await NestFactory.create<NestFastifyApplication>(
  AppModule,
  new FastifyAdapter(),
);

await app.listen(3000);
```

从 v12.3 起，官方给出的首选是第三种：直接跑在 Node 自带的 `node:http` 上，也就是 `NodeAdapter`（`@nestjs/platform-node`）。官方性能文档的基准里，它是三个适配器中最快的：比 `ExpressAdapter` 多约 50% 的每秒请求数，比 `FastifyAdapter` 多约 5%，并计划在 v13 成为默认。

新项目想少一层依赖，又需要 Express 风格的 `req.get()`、`res.json()` 助手时，可以选它。只依赖 `(req, res, next)` 的中间件通常能继续用；依赖 Express 私有 API 的，接入前要在 NodeAdapter 上逐个验证。

## Nest 补的是架构

官方文档的 Philosophy 一节说得很直接：Node.js 生态不缺优秀的库和工具，缺的是一套应用架构。

架构落到日常，是几个具体问题。参数校验写在哪里，登录判断写在哪里，错误怎么统一成一种响应，两个模块怎么共用同一个服务，测试时怎么替换真实数据库。Express 把这些问题留给开发者，每个项目都能自己发明一套。项目小时是自由，人和模块一多就变成猜测。

Nest 的答案是提供一套开箱即用的结构。官方说这套结构深受 Angular 启发，核心是模块、依赖注入和固定的请求流水线。GitHub 仓库的 [README](https://github.com/nestjs/nest#description) 补了一句：让项目在变大时仍然保持形状。

固定位置有实际含义。参数校验放在 Pipe，登录判断放在 Guard，统一响应和计时放在 Interceptor，错误格式放在 Exception Filter。每个位置只处理一类横切逻辑，业务代码不用到处复制 `try/catch` 和权限判断。第 3 章会按请求经过的顺序逐个展开。

保持形状的意思是，新增业务时有固定动作。官方 CLI 可以直接生成骨架：

```bash
npx @nestjs/cli generate module users
npx @nestjs/cli generate controller users
npx @nestjs/cli generate service users
```

生成的文件会登记到模块里：

```ts
import { Module } from '@nestjs/common';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

@Module({
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
```

控制器只接请求，业务放在服务里：

```ts
import { Controller, Get, Param } from '@nestjs/common';
import { UsersService } from './users.service.js';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.users.findById(id);
  }
}
```

服务需要什么，就在构造器里声明，由容器送进来。代码从“谁想调谁就 new 谁”，变成一张能看懂的依赖图。01.05 会专门讲这张图怎么建。

## 起源与使用量

Nest 由 Kamil Myśliwiec 创建。GitHub 仓库创建于 2017 年 2 月 4 日，使用 MIT 许可证。它把前端框架已经验证过的组织方式带到 Node 后端，所以明显带有 Angular 风格。

Angular 的影响落在三处。用模块划分边界，用装饰器声明元数据，用依赖注入管理对象。Nest 把这三件事搬到服务端，同时保留 Express 的请求和响应对象。熟悉 Angular 的人会觉得结构眼熟，没写过 Angular 也不影响使用。

下面这些数字可以核对，注意日期和来源：

| 指标 | 数值 | 截止日期 | 来源 |
| --- | --- | --- | --- |
| GitHub Star | 77,265 | 2026-12-02 | GitHub API |
| 仓库创建时间 | 2017-02-04 |  | GitHub API |
| `@nestjs/core` 近 30 天下载量 | 106,221,943 | 2026-11-02 至 2026-12-01 | npm downloads API |
| 当前大版本 | 12.x（2026 年 8 月发布） | 2026-12-02 | 官方版本文档 |

这些数字说明 Nest 被广泛使用，不能说明它适合你的项目。下载量高，可能是模板默认带了它。Star 多，也不代表它没有学习成本。

## 什么时候不该用 Nest

官方在 [Nest vs Fastify, Express and Hono](https://docs.nestjs.com/faq/nest-vs-fastify-express-hono) 里给了选型表。翻成大白话：

- 只有几个路由的代理、Webhook 接收器，Fastify 或 Hono 更轻。
- 要跑在 Cloudflare Workers 这类边缘运行时，Hono 更合适。
- 已经有一个能工作的 Express 项目，可以一个路由一个路由地迁移。
- 团队不愿意接受装饰器和依赖注入，强行上 Nest 会把成本推到维护阶段。
- 只追求极简路由的极限吞吐，纯 Fastify 仍然略快。

迁移已有项目时，可以先用 Nest 承载新路由，旧路由挂回底层实例，再逐步搬。这样不用一次重写，也不用停业务。官方专门写了 [从 Express 迁移](https://docs.nestjs.com/migrating/express) 的步骤。

Nest 适合会长大的后端。模块会增多，开发者会变多，要接数据库和后台任务，希望这些部分有统一位置。用一句话判断：**几个接口选轻量库，多人长期维护再考虑 Nest。**

可以把 Nest 想成一套带标准接口的装修系统。它规定了墙板、线槽和接头怎么接，不保证你隔出来的房间一定合理。模块划分错了，业务边界糊了，框架救不了。

## 这一节要记住什么

Nest 是 Node 之上的后端框架。底层仍然是 Node 和 HTTP 适配器，上层补的是模块、依赖注入、请求流水线和常用能力。它出现的理由很简单：Express 不负责项目变大后的结构。

框架只提供结构。业务边界、模块划分和数据模型仍然要你自己设计。结构对了，代码才容易改；结构错了，换框架也救不回来。

下一节把这个理由拆开，看 Nest 用哪几个固定位置解决多人协作的问题。

<!-- chapter-nav:start -->
---

[本章目录](README.md) · [01.02 NestJS解决了什么问题](02-NestJS解决了什么问题.md) →
<!-- chapter-nav:end -->
