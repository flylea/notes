# 第 1 章 什么是 NestJS

一个 Express 接口最初通常只有几行：

```ts
app.get('/rooms', (req, res) => {
  res.json([{ id: 'r1', name: '青松厅' }]);
});
```

项目加入登录、权限、参数校验、日志和数据库后，路由函数会越来越长。Express 提供请求、响应和中间件，却没有规定业务代码放在哪里、依赖由谁创建、权限和错误处理怎样统一。NestJS 解决的是这部分应用结构问题。

## NestJS 是什么

NestJS 是运行在 Node.js 上的服务端应用框架。它用模块、控制器、Provider 和依赖注入组织代码，再把 HTTP 解析交给适配器完成。底层仍然可以运行 Express，也可以使用本章采用的 `NodeAdapter`。

因此，你已有的 JavaScript、TypeScript、异步编程和 HTTP 知识继续有效。NestJS 负责的是这些知识之间的组织方式：

- 哪个类接收哪条路由；
- 业务规则放在哪个类；
- 一个类需要的数据库、配置和日志由谁提供；
- 多个接口怎样共用校验、认证、日志和异常处理。

数据库、SQL、ORM、Docker 和 Nginx 都在 NestJS 之外。NestJS 能调用它们，但不会替你决定表结构、事务边界或部署方式。

![NestJS 与 HTTP 适配器、数据库和部署工具的位置关系](../../assets/01-positioning.png)

> **图 01.01-1**：NestJS 位于 HTTP 适配器之上，负责组织应用；PostgreSQL、Prisma 8、Docker 和 Nginx 是独立层次。

## 一次请求经过哪些类

生成项目里的 `src/app.controller.ts` 负责接收请求：

```ts
import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }
}
```

`@Controller()` 把类标记为 HTTP 控制器，`@Get()` 把 `getHello()` 映射到 `GET /`。方法体没有直接写字符串，它调用注入进来的 `AppService`。

`src/app.service.ts` 放着可复用的业务方法：

```ts
import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getHello(): string {
    return 'Hello World!';
  }
}
```

把返回值改成 `Hello NestJS!`，保存后刷新请求，会看到新的文本。控制器不需要修改，因为它只负责把请求交给服务。

![一次最小 NestJS 请求从 Controller 到 Service 的主线](../../assets/01-request-mainline.png)

> **图 01.01-2**：先记住 Controller 接收请求、Service 处理逻辑这条主线，完整的守卫、拦截器、管道和过滤器会在后面的请求处理链章节展开。

## 容器怎样把对象交给控制器

`AppController` 的构造函数只声明了一件事：它需要一个 `AppService`。这里没有 `new AppService()`。创建对象并传入构造函数的角色，是 NestJS 的依赖注入容器。

依赖注入可以理解为“先登记，再按构造函数的声明提供对象”。类把自己的依赖写进构造函数，容器在启动时检查依赖能不能满足，再创建对象。控制器因此可以专注于请求与响应的转换。

这些可被容器创建和注入的对象统称为 Provider。Service 是最常见的一种 Provider，后面还会遇到工厂 Provider、配置 Provider 和策略类。

## Module 怎样登记一组功能

容器怎么知道 `AppController` 和 `AppService` 存在。答案在 `src/app.module.ts`：

```ts
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

@Module({
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

`@Module()` 的 `controllers` 登记 HTTP 入口，`providers` 登记可以注入的对象。`AppModule` 是应用根模块，NestJS 从它开始读取整个应用。

一个模块通常对应一块业务能力，例如会议室模块、预订模块和用户模块。模块可以导入其他模块，也可以只导出指定 Provider。这样，一个功能需要的类和它对外提供的能力都有明确边界。

## 什么时候需要 NestJS

一个只有两三条公开接口的小服务，用 Express 直接写更短。接口开始增加认证、权限、输入校验、统一错误、数据库访问和后台任务时，NestJS 的模块边界、依赖注入和处理流程会减少重复代码。

它没有消除复杂度。你仍然要理解 HTTP 状态码、SQL、事务、密码存储、缓存一致性和容器网络。NestJS 提供固定的组织方式，让这些能力有稳定的落点。

## 为什么函数参数需要装饰器

HTTP 请求里同时存在路径、查询字符串、请求头和 JSON 请求体。

仅凭方法参数名字，NestJS 无法知道 `id` 来自路径还是来自 JSON。

参数装饰器把这个来源写明：

```ts
@Get(':id')
findOne(@Param('id') id: string) {
  return { id };
}
```

`@Param('id')` 表示从路由占位符 `:id` 取值。

如果改成 `@Query('id')`，请求就必须写成 `/rooms?id=r1`。

如果改成 `@Body('id')`，值就会从 JSON 请求体中读取。

装饰器不在运行时“读心”，它只是把取值的元数据写下来，NestJS 再按元数据执行。

理解这一点，后面遇到参数为空、类型不对或校验没有运行时，就能先检查参数来源和装饰器，而不是先怀疑 TypeScript。

## NestJS 与 Express 的关系

Express 的中间件和请求处理函数仍然可以在 Node.js 上工作。

NestJS 提供的是应用层组织：模块、控制器、Provider、依赖注入和可替换的 HTTP 适配器。

控制器类不会阻止你继续理解 HTTP。

它只把“解析请求、组织业务、返回响应”拆成多个明确角色。

数据库驱动也不会因为使用了 NestJS 就消失。

Service 仍然要执行 SQL、处理事务和把约束错误转换成业务异常。

NestJS 让这些代码有固定入口，并不把 PostgreSQL 和 Prisma 隐藏掉。

当接口只有两三条，Express 直接写函数可能更短。

当项目要长期维护，NestJS 的模块边界和依赖注入能让新增功能的落点更稳定。

选择框架不会替你省掉后端知识，只会改变代码的组织方式。

## 本章小结

本章围绕“什么是 NestJS”展开，依次讲清：NestJS 是什么、一次请求经过哪些类、容器怎样把对象交给控制器、Module 怎样登记一组功能、什么时候需要 NestJS、为什么函数参数需要装饰器、NestJS 与 Express 的关系。

## 参考链接

- [NestJS Documentation](https://docs.nestjs.com/)
- [NestJS First Steps](https://docs.nestjs.com/first-steps)
- [NestJS Controllers](https://docs.nestjs.com/controllers)
- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Modules](https://docs.nestjs.com/modules)
- [NestJS CLI Usages](https://docs.nestjs.com/cli/usages)
- [NestJS Standalone Applications](https://docs.nestjs.com/standalone-applications)
- [@nestjs/platform-node](https://github.com/nestjs/nest/tree/master/packages/platform-node)

---

← 上一章：无 · [返回教程目录](../../README.md) · [第 2 章 创建第一个 NestJS 项目](02-创建第一个NestJS项目.md) →
