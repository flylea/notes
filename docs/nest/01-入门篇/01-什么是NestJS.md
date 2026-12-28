# 什么是 NestJS

NestJS 是运行在 Node.js 上的后端应用框架。

它用 TypeScript 编写，用类、装饰器和模块组织代码，再通过依赖注入容器把对象连接起来。

后端服务要做的事情可以分成三块：接收网络连接，按规则把请求交给代码，执行会议室和用户相关的业务。

浏览器或手机 App 发来的请求叫 HTTP 请求，服务端处理完成返回的结果叫 HTTP 响应。

客户端、服务端、API、HTTP、进程和端口这些后端概念，下一章会完整展开。

这一章先回答三个问题：NestJS 在 Node.js 上站在什么位置，它替开发者做了什么，以及为什么 NestJS 代码里到处都是 `@` 开头的装饰器。

读懂这一章只需要认识 TypeScript 的类、构造器和 `import`。

不熟悉类时，可以先看 [Class 类型](../../typescript/08-Class类型.md)。

不熟悉导入和导出时，可以先看 [TypeScript 模块系统](../../typescript/22-模块系统.md)。

没有写过后端也没关系，下面先从一段能看懂的 NestJS 代码开始。

## NestJS 在 Node.js 上的位置

![NestJS 在 Node.js 后端中的位置](../assets/0101-1-nest-layers.svg)

*图 1：Node.js 提供运行环境和底层 HTTP 能力；NestJS 在其上组织控制器、服务和请求处理组件。*

图中的最下层是 Node.js。

它负责启动进程、监听端口，并把网络连接转换成 HTTP 请求。

NestJS 位于 Node.js 和业务代码之间。

它接收适配器交来的请求，找出需要执行的控制器方法，再把返回值或异常转换回 HTTP 响应。

接入底层 HTTP 服务的组件叫 HTTP 适配器。

本教程使用 `@nestjs/platform-node` 提供的 `NodeAdapter`。

换成其他适配器时，底层的请求对象和响应对象会变化，控制器中的路由、服务和业务规则保持不变。

一个最小的 NestJS 启动入口通常只有几行：

```ts
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
await app.listen(Number(process.env.PORT ?? 3000));
```

这段代码调用 `NestFactory.create()` 读取根模块 `AppModule`，再创建应用对象。

`app.listen()` 让 Node.js 监听 3000 端口。

端口开始监听以后，发给这个端口的请求才会进入 NestJS。

第一行的 `import 'reflect-metadata'` 让后面的装饰器可以把声明写进元数据。

`AppModule`、`NestFactory` 和 `NodeAdapter` 现在只需要先认位置。

创建项目的章节会逐行解释它们，配置和数据请求会在后面的章节继续使用。

## 一条会议室接口在 NestJS 中是什么样

假设客户端请求 `GET /rooms/r1`，想读取编号为 `r1` 的会议室。

在 NestJS 中，这个入口可以写成一个控制器：

```ts
import {
  Controller,
  Get,
  NotFoundException,
  Param,
} from '@nestjs/common';

@Controller('rooms')
export class RoomsController {
  private readonly rooms = new Map([
    ['r1', { id: 'r1', name: '青松厅', capacity: 8 }],
  ]);

  @Get(':id')
  findOne(@Param('id') id: string) {
    const room = this.rooms.get(id);

    if (!room) {
      throw new NotFoundException('会议室不存在');
    }

    return room;
  }
}
```

上面这段代码中，`RoomsController` 是一个普通的 TypeScript 类。

类上方的 `@Controller('rooms')` 声明：这个类负责 `rooms` 路径下的请求。

方法上方的 `@Get(':id')` 声明：`findOne()` 处理 `GET /rooms/:id`。

`:id` 是一段可变路径。

客户端请求 `/rooms/r1` 时，`:id` 对应的值就是 `r1`。

参数前的 `@Param('id')` 告诉 NestJS：从路径参数中取出 `id`，再传给 `findOne()`。

这种以 `@` 开头、写在类、方法或参数前面的函数叫装饰器。

装饰器在类定义时执行一次，把一个声明写到目标对象上。

它不直接查询数据，也不直接发送响应。

例如 `@Controller('rooms')` 记下“这个类处理 rooms”，`@Get(':id')` 记下“这个方法处理 GET”，`@Param('id')` 记下“这个参数来自路径”。

应用启动时，NestJS 读取这些声明，建立路由表。

请求到达时，NestJS 把 `r1` 传给方法，再把返回的普通对象序列化成 JSON。

把对象转成 JSON 文本叫序列化，JSON 的格式和用途会在下一章讲清。

找不到会议室时，方法抛出 `NotFoundException`。

NestJS 识别这个异常，把它转换成 404 响应。

404 是 HTTP 状态码，表示服务端没有找到请求的资源，状态码的完整分类也在下一章展开。

整个过程可以画成一条请求主线：

![一条请求从 Node.js 进入控制器再返回](../assets/01-request-mainline.png)

*图 2：请求先经过 Node.js 和 NestJS 的路由匹配，再进入控制器；返回对象或异常会转成 HTTP 响应；来源：本教程整理。*

图中最先要分清三个对象。

Node.js 负责接收连接和发送字节。

NestJS 负责按声明找到方法，并把参数、返回值和异常接进 HTTP 流程。

你的代码负责声明路由和执行会议室相关的业务。

这三层分开以后，控制器里就不需要手写 JSON 序列化、响应头和 404 格式。

## 为什么还需要 Service、Module 和依赖注入

查询一间会议室时，把数据放在控制器里还能运行。

增加创建预订、检查时间冲突、限制用户身份和打印耗时以后，控制器会同时承担几类工作。

HTTP 参数属于接口层，会议室冲突属于业务规则，日志属于多个接口共用的处理。

把这些规则放进另一个类，就得到 Service：

```ts
import { Injectable, NotFoundException } from '@nestjs/common';

@Injectable()
export class RoomsService {
  private readonly rooms = new Map([
    ['r1', { id: 'r1', name: '青松厅', capacity: 8 }],
  ]);

  findOne(id: string) {
    const room = this.rooms.get(id);

    if (!room) {
      throw new NotFoundException('会议室不存在');
    }

    return room;
  }
}
```

上面的 `RoomsService` 是一个集中提供业务操作的普通类。

它保存会议室数据，接收已经解析好的普通值，返回对象或抛出业务异常。

控制器拿到 Service 对象的方式也很特别：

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

这段构造器没有写 `new RoomsService()`。

它只声明：`RoomsController` 需要一个 `RoomsService`。

应用启动时，NestJS 的依赖注入容器创建 Service 实例，再把它传给控制器构造器。

对象声明自己需要的依赖，创建和传递交给容器，这种方式叫依赖注入。

依赖注入的英文是 Dependency Injection，简称 DI。

把创建对象的控制权从业务代码交给容器，也叫控制反转。

控制反转的英文是 Inversion of Control，简称 IoC。

容器还需要知道当前应用有哪些 Controller 和 Provider。

这由 Module 登记：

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

上面的 `RoomsModule` 定义了一组相关对象的组织边界。

`controllers` 登记 HTTP 入口，`providers` 登记可以由容器创建和注入的对象。

根模块再把 `RoomsModule` 放进 `imports`，应用启动时才会扫描它。

图 3 展示了 Controller、Service 和容器之间的关系：

![Provider 把 Service、Controller 和配置对象连接起来](../assets/03-provider-map.png)

*图 3：Controller 依赖 Service，Module 登记这些对象，容器负责创建和注入；来源：本教程整理。*

这里可以把容器想成一个对象仓库。

类比能帮助理解“先登记再取用”的过程，但容器不理解业务，也不会自动决定会议室是否存在。

业务规则仍然要由 Service 写清楚，容器只负责把对象创建好并送到需要的位置。

## 装饰器、元数据与反射：NestJS 的三大基础

类和方法只是写在文件里的一段代码。

它们能响应 HTTP 请求，依赖装饰器、元数据和启动时扫描。

TypeScript 官方手册把装饰器定义为附着在类声明和类成员上的特殊声明。

写法是 `@expression`，这个表达式在运行时必须求值为一个函数。

这个函数在类定义时被调用，拿到类、方法或参数所在的位置，可以修改目标对象，也可以登记信息。

装饰器执行时，会把类、方法或参数上的描述写进元数据。

元数据是附着在对象上的键值记录，程序运行时可以读取。

它不会成为业务对象的普通字段，也不会出现在 JSON 响应里。

例如，`@Controller('rooms')` 写入路径描述，`@Get(':id')` 写入请求方法和路径描述。

编译是把 TypeScript 转成可执行 JavaScript 的过程。

运行时是编译后的程序在 Node.js 中真正处理数据的时刻。

TypeScript 编译以后，类型标注、接口和泛型参数通常会被擦除。

`reflect-metadata` 给任意对象补上了读写元数据的方法，例如 `Reflect.defineMetadata()` 和 `Reflect.getMetadata()`。

项目开启 `emitDecoratorMetadata` 以后，编译器还会把一部分类型信息写成 `design:paramtypes` 等元数据。

接口编译后只剩 `Object`，泛型参数也会丢失，所以接口依赖需要显式 token，例如 `@Inject(PRISMA)`。

NestJS 启动时读取这些描述，得到路由表和构造器依赖关系。

这一步用到的能力叫反射。

反射就是程序在运行时查看对象保存的类型或元数据。

![装饰器在类定义时执行，Nest 启动时读取它们写下的元数据](../assets/0502-1-decorator-timeline.svg)

*图 4：模块导入时装饰器执行一次并写入元数据；Nest 启动时读取元数据，请求到达时只执行控制器方法。*

现在不需要自己调用反射相关函数。

先记住三个动作就够：装饰器写声明，元数据保存声明，NestJS 启动时读取声明。

请求进入 handler 时，NestJS 使用启动时建立好的路由和依赖，不会为每个请求重新执行装饰器。

NestJS 当前使用旧版实验装饰器规则，需要在 `tsconfig.json` 中开启 `experimentalDecorators` 和 `emitDecoratorMetadata`。

TypeScript 5.0 起还支持一套新的标准装饰器，但标准装饰器不支持参数装饰器，也不支持 `emitDecoratorMetadata`。

两套规则的区别、装饰器的完整签名、`reflect-metadata` 的 API 和手写依赖注入容器，放在深入篇：

- [TypeScript 类、接口与运行时类型擦除](../03-深入篇/01-TypeScript类、接口与运行时类型擦除.md)
- [TypeScript 装饰器的执行时机与签名](../03-深入篇/02-TypeScript装饰器的执行时机与签名.md)
- [元数据与 reflect-metadata](../03-深入篇/03-元数据与reflect-metadata.md)
- [emitDecoratorMetadata 与 design 类型元数据](../03-深入篇/04-emitDecoratorMetadata与design类型元数据.md)
- [反射：手写最小依赖注入容器](../03-深入篇/05-反射：手写最小依赖注入容器.md)

## 对比没有框架时的工作

NestJS 省略了哪些工作，可以用原生 Node.js 的 HTTP 服务对照。

下面只保留方法和路径判断，用来观察路由需要自己维护：

```ts
import { createServer } from 'node:http';

const rooms = new Map([
  ['r1', { id: 'r1', name: '青松厅', capacity: 8 }],
]);

createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const match = url.pathname.match(/^\/rooms\/([^/]+)$/);

  if (request.method !== 'GET' || !match) {
    response.writeHead(404, {
      'content-type': 'application/json; charset=utf-8',
    });
    response.end(JSON.stringify({ message: '路由不存在' }));
    return;
  }

  const room = rooms.get(decodeURIComponent(match[1]));

  if (!room) {
    response.writeHead(404, {
      'content-type': 'application/json; charset=utf-8',
    });
    response.end(JSON.stringify({ message: '会议室不存在' }));
    return;
  }

  response.writeHead(200, {
    'content-type': 'application/json; charset=utf-8',
  });
  response.end(JSON.stringify(room));
}).listen(3000);
```

这段代码完成了同一件事。

它使用 `createServer()` 创建 HTTP 服务，从 `request.method` 读取请求方法，从 `url.pathname` 读取路径。

正则表达式取出编号，`rooms` 中找不到记录时返回 404，找到时返回 200 和 JSON。

换成 NestJS 写法以后，路径匹配、参数提取、JSON 输出和异常转换由框架完成。

应用仍然要自己决定业务规则，仍然要检查会议室是否存在。

框架减少的是重复的连接工作，不会替代业务判断。

项目继续增加接口时，原生写法还要手动安排中间件、身份检查、输入校验和错误格式。

NestJS 为这些通用步骤预留了固定位置：守卫判断请求能否继续，管道转换和校验参数，拦截器处理执行前后，异常过滤器统一错误响应。

这些组件怎样配合，会在第 3 章展开。

## 这一章建立了什么认识

现在可以说清 NestJS 的三层关系。

Node.js 负责运行环境和 HTTP 连接。

NestJS 负责路由、对象装配、请求流程和响应转换。

业务代码负责会议室规则、用户数据和预订逻辑。

装饰器声明路由和依赖，Module 登记一组对象，容器创建并注入对象。

装饰器负责写声明，元数据负责保存声明，反射负责在运行时读取声明。

Controller 接收 HTTP 输入，Service 处理业务。

下一章补齐客户端、服务端、HTTP、JSON、DTO、ORM、MVC 和认证等后端基础，再回到 NestJS 看一条请求如何经过这些对象。

## 参考链接

- [NestJS Introduction](https://docs.nestjs.com/)
- [NestJS First steps](https://docs.nestjs.com/first-steps)
- [NestJS Controllers](https://docs.nestjs.com/controllers)
- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Modules](https://docs.nestjs.com/modules)
- [TypeScript Handbook: Decorators](https://www.typescriptlang.org/docs/handbook/decorators.html)
- [TypeScript 5.0 Release Notes: Decorators](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-0.html#decorators)
- [TypeScript 5.2 Release Notes: Decorator Metadata](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-2.html#decorator-metadata)
- [TypeScript tsconfig: experimentalDecorators](https://www.typescriptlang.org/tsconfig/#experimentalDecorators)
- [TypeScript tsconfig: emitDecoratorMetadata](https://www.typescriptlang.org/tsconfig/#emitDecoratorMetadata)
- [reflect-metadata](https://github.com/rbuckton/reflect-metadata)
- [Node.js HTTP servers](https://nodejs.org/api/http.html#class-httpserver)
