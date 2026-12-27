# 第 1 章 什么是 NestJS

一个查询会议室的接口可以先写成几行：

```ts
const rooms = [{ id: 'r1', name: '青松厅' }];

app.get('/rooms', (_request, response) => {
  response.json(rooms);
});
```

这时看不出框架有多重要，因为只有一条路由。

继续加入创建预订、登录、角色判断、参数校验和请求日志后，同一个函数会同时知道数据库、当前用户、响应格式和错误处理方式。

NestJS 主要解决应用变大后的组织问题。

它规定控制器接收请求，服务保存业务规则，模块声明一组功能依赖什么、向外提供什么，再由依赖注入容器创建这些对象。

HTTP 解析仍然交给 Node.js 适配器完成。
本教程使用 `@nestjs/platform-node` 提供的 `NodeAdapter`。

![NestJS 在 Node 后端中的位置](../../assets/0101-1-nest-layers.svg)

*图 1-1：Node.js 执行代码并监听端口，`NodeAdapter` 处理 HTTP 对象，NestJS 在两者之上组织模块、对象和请求处理流程。*

## 先把一个请求放进 NestJS

在已有的练习项目里，控制器类可以写成下面这样：

```ts
import { Controller, Get, Param } from '@nestjs/common';

@Controller('rooms')
export class RoomsController {
  @Get()
  list() {
    return [{ id: 'r1', name: '青松厅' }];
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return { id, name: '青松厅' };
  }
}
```

`@Controller('rooms')` 给这个类一个共同的路由前缀。
`@Get()` 把 `list()` 映射到 `GET /rooms`。
`@Get(':id')` 把 `findOne()` 映射到 `GET /rooms/:id`。

请求 `GET /rooms/r1` 时，`:id` 对应路径里的 `r1`。
`@Param('id')` 把这个值取出，作为参数传给 `findOne()`。

控制器方法返回普通对象。
NestJS 会把它序列化成 JSON，并发送 HTTP 响应。

![请求进入控制器再交给服务](../../assets/01-request-mainline.png)

*图 1-2：控制器负责把 HTTP 输入转成方法参数，业务逻辑由服务完成。*

接口一旦不止返回假数据，控制器就会开始承担过多责任。
下一节先看清楚，为什么同一个对象不应该把所有事情都做完。

## 一次请求里究竟有谁在工作

把查找会议室的逻辑放进服务：

```ts
import { Injectable, NotFoundException } from '@nestjs/common';

export type Room = {
  id: string;
  name: string;
};

@Injectable()
export class RoomsService {
  private readonly rooms: Room[] = [
    { id: 'r1', name: '青松厅' },
    { id: 'r2', name: '海风厅' },
  ];

  findOne(id: string): Room {
    const room = this.rooms.find((item) => item.id === id);

    if (!room) {
      throw new NotFoundException('会议室不存在');
    }

    return room;
  }
}
```

`@Injectable()` 表示这个类可以由容器创建。
它不读取请求，也不调用 `response.json()`。
输入和输出都是普通值，失败通过异常表达。

控制器改为依赖这个服务：

```ts
import { Controller, Get, Param } from '@nestjs/common';
import { RoomsService } from './rooms.service.js';

@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.roomsService.findOne(id);
  }
}
```

构造函数声明了控制器需要 `RoomsService`。
控制器没有执行 `new RoomsService()`。
创建对象并传入构造函数的角色是依赖注入容器。

依赖注入可以先理解为“对象声明需要谁，容器负责提供”。
构造函数列出依赖后，容器启动应用时会检查它们能否创建，再把实例传进来。

因此，请求来到 `findOne()` 时，它已经拿到了可用的 `roomsService`。
这段代码只做两件事：取得路径参数，把查找工作交给服务。

## 容器怎样知道有哪些对象

Controller 和 Service 都需要登记到模块中：

```ts
import { Module } from '@nestjs/common';
import { RoomsController } from './rooms.controller.js';
import { RoomsService } from './rooms.service.js';

@Module({
  controllers: [RoomsController],
  providers: [RoomsService],
})
export class RoomsModule {}
```

`controllers` 登记 HTTP 入口。
`providers` 登记容器可以创建和注入的对象。

最后把模块交给入口文件：

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { RoomsModule } from './rooms/rooms.module.js';

const app = await NestFactory.create(RoomsModule, new NodeAdapter());
await app.listen(3000);
```

应用启动后，容器读取 `RoomsModule`，创建 `RoomsService`，再创建 `RoomsController`。
只有 `app.listen()` 成功，进程才会等待网络请求。

现在运行请求：

```bash
curl http://localhost:3000/rooms/r1
```

终端返回一份 JSON：

```json
{"id":"r1","name":"青松厅"}
```

把路径改成 `/rooms/r9`，服务找不到对象，抛出 `NotFoundException`。
客户端收到 404，而不是 `findOne()` 自己拼出一段错误响应。

异常怎样变成 JSON，会在异常过滤器章节展开；这里先注意：业务方法只描述结果，协议转换由 NestJS 处理。

## Module 是功能边界

会议室功能以后还会依赖预订模块、数据库模块和配置模块。
模块并不只是一个文件清单，它决定了哪些对象属于同一组功能，以及哪些对象能被其他模块使用。

如果 `RoomsModule` 导出一个服务，其他模块才能导入并注入它。
没有导出的服务仍然是模块内部实现。

这条规则让依赖方向可以被检查。
当预订模块调用会议室服务时，代码和模块声明都能看出来；它不会悄悄拿到整个应用里的任意对象。

模块也可能导出控制器或导入其他模块，但学习初期先记住最基本的一组关系：

- Controller 接收某类请求；
- Provider 创建对象，Service 是最常见的 Provider；
- Module 登记并隔离一组对象；
- 容器按构造函数声明把 Provider 交给需要它的类。

项目结构、模块导出和依赖图会在第 12～14 章逐步实现。

## NestJS 与 Express 的关系

Express 是 Node.js 的 Web 框架，提供路由、请求、响应和中间件机制。
NestJS 可以运行在底层 HTTP 适配器上，也可以换用其他适配器处理 WebSocket 或微服务消息。

选择 NestJS 后，仍然需要理解 HTTP 方法、状态码、请求体和响应头。
数据库、SQL、事务、密码存储、缓存和容器也不会因为用了 NestJS 就消失。

NestJS 固定的是应用内部的组织方式：请求入口、业务服务、模块边界、共享逻辑和依赖创建。
这些规则在只有一个接口时显得多余，在接口和服务增多后能避免每个文件各自决定结构。

如果只是一个短期演示接口，直接用 Node.js 或 Express 也可以。
本教程选择 NestJS，是因为后续要持续加入校验、认证、数据库和后台任务。

## 常见失败先查什么

访问 `/rooms/r1` 得到 404 时，先确认启动日志里的路由前缀。
控制器前缀和方法路径会拼成 `/rooms/:id`，大小写和末尾斜杠都要对上。

启动时出现 `Nest can't resolve dependencies of the RoomsController`，说明构造函数需要的 `RoomsService` 没有出现在可注入的作用域里。
先检查 `RoomsService` 是否登记在 `providers`，再检查 `RoomsController` 所在的模块是否能访问它。

如果代码修改后浏览器仍返回旧结果，确认开发进程已经重新编译。
不要通过刷新猜测服务状态，先看终端有没有编译错误和监听地址。

## 本章小结

一个请求从适配器进入 NestJS，先按方法和路径找到控制器，再由控制器调用服务。
模块登记对象，依赖注入容器创建对象，业务规则留在服务中。

NestJS 解决代码怎样组织，不替代 HTTP、数据库和部署知识。
下一章创建完整项目，并实际启动第一个接口。

## 参考链接

- [NestJS First Steps](https://docs.nestjs.com/first-steps)
- [NestJS Controllers](https://docs.nestjs.com/controllers)
- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Modules](https://docs.nestjs.com/modules)
- [@nestjs/platform-node](https://github.com/nestjs/nest/tree/master/packages/platform-node)
