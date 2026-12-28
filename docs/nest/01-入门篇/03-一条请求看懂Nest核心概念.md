# 一条请求看懂 Nest 核心概念

上一章补齐了 HTTP、JSON、DTO、ORM 和认证等后端基础。

这一章沿着一条 `GET /rooms/r1` 请求，把 NestJS 自己的对象放到同一条线上。

这次先理解每个对象站在什么位置，不要求马上运行代码。

第 4 章开始创建项目以后，会把这里出现的 Controller、Service、Module 和请求处理组件逐个写出来。

## 把请求交给 Controller 和 handler

请求的方法、URL、请求头和请求体在第 2 章已经讲过。

后端把“某种请求方法加某段路径”对应到一个处理方法的规则，叫路由。

在 NestJS 中，路由写在 Controller 里：

```ts
import { Controller, Get } from '@nestjs/common';

@Controller('rooms')
export class RoomsController {
  @Get()
  findAll() {
    return [];
  }

  @Get(':id')
  findOne() {
    return { id: 'r1', name: '青松厅', capacity: 8 };
  }
}
```

`@Controller('rooms')` 给这个控制器统一加上 `rooms` 前缀。

`@Get()` 表示处理 `GET /rooms`。

`@Get(':id')` 表示处理 `GET /rooms/:id`。

控制器里负责处理路由的方法叫 handler。

下面这张参考图把代码和路由的关系放在了一起：

![参考教程中的 Controller 与路由声明](../assets/nest-ref/a830f1b4f32c.png)

*图 1：Controller 在类上声明统一前缀，在方法上声明具体方法和路径；来源：《Nest 通关秘籍》第 3 章截图。*

请求进来以后，NestJS 根据请求方法和路径找到对应的 handler。

一个 Controller 可以处理同一组 URL 下的多个操作。

会议室的列表和详情可以放在 `RoomsController`，注册和登录可以放在 `AuthController`。

请求里的数据怎样进入 handler？

路径、查询串、请求头和请求体都在 HTTP 请求里，第 2 章已经分别说明。

NestJS 用参数装饰器把它们取出来，交给 handler：

```ts
import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';

export type CreateRoomDto = {
  name: string;
  capacity: number;
};

@Controller('rooms')
export class RoomsController {
  @Get(':id')
  findOne(@Param('id') id: string) {
    return { id };
  }

  @Get()
  findAll(@Query('status') status?: string) {
    return [];
  }

  @Post()
  create(@Body() dto: CreateRoomDto) {
    return dto;
  }
}
```

上面的参数装饰器中，`@Param('id')` 取出路径里的 `r1`。

`@Query('status')` 取出查询字符串中的 `available`。

`@Body()` 取出整个请求体。

这些装饰器让 handler 接收普通值或普通对象，不需要直接操作底层请求对象。

接口边界上字段的约定叫 DTO，第 2 章已经讲过。

在 NestJS 里，`CreateRoomDto` 描述的是请求体能提交的字段，它通常出现在 `@Body()` 参数的类型上。

TypeScript 类型只存在于编译阶段，编译成 JavaScript 以后会被擦除。

只把参数写成 `CreateRoomDto`，不能让服务端拒绝 `{"name":123}` 这样的错误请求。

第 10 章会把字段检查和转换写进 Zod Schema，再用 `z.infer` 从同一份规则推导出 `CreateRoomDto` 类型。

Schema 负责运行时检查，DTO 类型负责代码中的字段提示，这两件事要配合使用。

到这里，Controller 的职责可以收成一句话：接收 HTTP 输入，把处理结果返回给 NestJS。

Controller 负责路由和提取请求参数。

会议室是否重名、容量是否合理、时间是否冲突，这些业务规则不放在 Controller。

## Service 放业务逻辑

查询会议室、创建预订、检查冲突，都要操作业务数据。

这些逻辑放在 Service 中：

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

上面的 `RoomsService` 是实现业务操作的普通类。

在本章的示例里，它保存会议室数据，按编号查找记录，找不到时抛出异常。

以后接入数据库时，查询、事务和约束检查仍然留在 Service 或数据访问对象中。

Controller 只需要调用 Service：

```ts
constructor(private readonly roomsService: RoomsService) {}

@Get(':id')
findOne(@Param('id') id: string) {
  return this.roomsService.findOne(id);
}
```

Service 不读取请求对象，也不负责发送响应。

它接收已经解析好的普通值，返回对象或抛出异常。

这样同一个业务操作以后还能被其他 Controller、定时任务或事件处理器调用。

## Module 组织边界，Provider 让容器创建对象

会议室相关代码和用户相关代码会越来越多。

把同一组 Controller 和 Service 收进一个 Module，可以先建立清晰边界：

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

上面的 `@Module` 声明了一组相关对象的边界。

这里的 Module 是带 `@Module()` 装饰器的类，用来划分 NestJS 应用中的业务边界。

它与 `import` 和 `export` 所说的 TypeScript 文件模块不是同一个概念。

一个 Nest 模块可以包含多个文件，一个文件也可以放多个类。

`controllers` 登记 HTTP 入口。

`providers` 登记可以由依赖注入容器创建的对象。

`exports` 声明哪些 Provider 可以被其他模块使用。

应用启动时，根模块从 `imports` 数组开始找到其他模块。

参考教程也按 Controller 和 Service 的关系展示了模块划分：

![参考教程中的 Module、Controller 与 Service 划分](../assets/nest-ref/6cdcb113812c.png)

*图 2：同一业务的一组 Controller 和 Service 放进同一个 Module；来源：《Nest 通关秘籍》第 3 章截图。*

Service 是最常见的一种 Provider。

配置对象、数据库客户端、工厂返回的对象也可以注册成 Provider。

一个类完成工作需要用到的其他对象，叫它的依赖。

上面的 `RoomsController` 没有写 `new RoomsService()`。

它只在构造器里声明需要 `RoomsService`。

应用启动时，NestJS 的容器会创建 Service 实例，并把实例传进构造器。

这个动作叫依赖注入。

依赖注入的英文是 Dependency Injection，简称 DI。

容器能够创建、缓存和注入的对象叫 Provider。

Provider 在容器里按 token 查找。

默认情况下，类本身就是 token。

所以 `providers: [RoomsService]` 表示用 `RoomsService` 这个类同时作为 token 和实现。

需要注入一个配置值时，可以显式写出 token：

```ts
export const ROOMS_OPTIONS = Symbol('ROOMS_OPTIONS');
```

上面的 token 定义完成后，再在模块里用 `useValue` 提供对应值：

```ts
{
  provide: ROOMS_OPTIONS,
  useValue: { maxCapacity: 50 },
}
```

上面的注册方式会在第 8 章真正写进项目。

容器根据 token 查到 Provider，再把它注入到声明了依赖的构造器参数中。

业务代码只声明需要什么，不用自己决定怎样 new、何时 new、复用哪个实例。

把对象创建的控制权交给容器，叫控制反转。

控制反转的英文是 Inversion of Control，简称 IoC。

依赖注入是 Nest 实现控制反转的具体方式：容器创建依赖，再通过构造器把它交给需要的对象。

可以用仓库来理解容器，但容器不理解业务规则。

它只保存 token、创建对象、解析依赖并传递实例。

![模块登记，容器创建，调用方消费](../assets/0201-1-provider-map.svg)

*图 3：RoomsModule 只写登记表，容器读取模块元数据创建并缓存对象，RoomsController 通过构造器拿到 RoomsService。*

## AOP：把通用逻辑放到固定的五个位置

Controller 和 Service 之外，很多接口还需要共同处理登录、权限、校验、日志和错误格式。

这些要求会被多个接口重复需要，却不属于会议室或用户自己的业务规则。

把这类公共逻辑从业务代码中抽出来，放到请求流程的固定位置执行，叫面向切面编程。

面向切面编程的英文是 Aspect-Oriented Programming，简称 AOP。

被插入的那段公共逻辑叫切面。

NestJS 在请求流程中提供了五个常见位置：

- Middleware：最靠近原始 HTTP，适合记录访问日志、设置响应头或限制请求内容，也可以提前结束请求。
- Guard：决定请求能否进入 handler，例如检查是否登录以及角色是否允许，拒绝时可以返回 401 或 403。
- Interceptor：在 handler 执行前后各包一段逻辑，适合记录耗时、转换返回值或统一包装响应。
- Pipe：在参数进入 handler 前转换和校验当前参数，校验失败时通常返回 400。
- ExceptionFilter：捕获处理流程抛出的异常，决定错误响应的状态码和字段。

这些组件的执行顺序有固定规则：

```text
请求
  → Middleware
  → Guard
  → Interceptor（进入 handler 前）
  → Pipe
  → Controller handler
  → Service
  → Interceptor（handler 返回后）
  → 响应
```

任意一步抛出异常，流程会进入 ExceptionFilter。

![请求管线中的 AOP 扩展点与执行顺序](../assets/0303-1-aop-pipeline.svg)

*图 4：Middleware、Guard、Interceptor、Pipe 和 ExceptionFilter 围绕 Controller handler 工作。*

Middleware 只处理进入 handler 之前的阶段。

ExceptionFilter 只在异常发生时接管错误响应。

Guard 在 Interceptor 和 Pipe 之前执行。

Pipe 只负责当前参数的转换和校验。

Interceptor 能包住 handler 的返回过程，常用于统计时间和统一响应格式。

这些组件只处理通用流程，不能替代业务规则。

会议室是否重名、容量是否超过上限，仍然要由 Service 判断。

这些位置与常见的业务问题一一对应：

| 要解决的问题 | 应放的位置 |
| --- | --- |
| 请求带的是不是合法 JSON | Pipe |
| 用户有没有登录 | Guard |
| 请求耗时多久 | Interceptor |
| 会议室是否存在 | Service |
| 错误返回什么格式 | ExceptionFilter |

先把责任边界分清，后面的章节再写具体实现。

## 应用启动时先发生什么

请求能够进入 handler，前提是应用已经完成启动。

入口文件调用 `NestFactory.create(AppModule)` 以后，NestJS 开始扫描模块。

它先读取根模块的 `imports`，再读取每个模块的 `controllers` 和 `providers`。

接着，依赖注入容器按照构造器参数创建对象。

如果某个 Provider 没有登记，或者模块没有导入对方模块，启动阶段就会报依赖解析失败。

依赖创建完成以后，NestJS 读取 Controller 上的装饰器，把方法注册成路由。

最后，HTTP 适配器监听端口，请求才能进入处理流程。

![Nest 启动时从根模块、容器到 HTTP 适配器的层次关系](../assets/0102-1-startup-flow.svg)

*图 5：启动阶段完成模块扫描、对象创建和路由注册，监听端口后请求才进入运行阶段。*

启动失败和请求失败要分开排查。

启动时提示依赖无法解析，先检查 `providers` 和 `imports`。

应用启动成功但请求得到 404，先检查 URL、请求方法以及 Controller 是否登记。

请求进入 handler 后返回 500，再去检查 Service、参数和异常日志。

## Nest CLI 做什么

前面的代码只是说明对象之间的关系。

真正开始写项目时，需要创建目录、入口文件、根模块和配置文件。

CLI 是 Command Line Interface 的缩写，指在终端里输入命令使用的工具。

`@nestjs/cli` 提供 `nest new`、`nest generate`、`nest start` 和 `nest build` 等命令。

`nest new` 创建整个项目。

`nest generate` 生成 Controller、Service、Module 或完整资源模板。

`nest start --watch` 在开发时编译并监听改动。

`nest build` 输出编译后的代码。

下一章先用 CLI 创建 `meeting-api`，再把这里出现的对象逐步写进项目。

## 用一个失败请求检查概念是否对应

假设应用启动以后，请求 `GET /rooms/r9` 返回了 404。

先查看响应状态和错误体：

```bash
curl -i http://localhost:3000/rooms/r9
```

这里的 404 有两种来源：路由没有匹配，或者 Service 找不到会议室。

看启动日志里有没有这条映射：

```text
Mapped {/rooms/:id, GET} route
```

日志里没有这条映射时，先检查 `@Get(':id')` 和 Controller 登记。

日志里有映射，说明请求已经进入 `findOne()`。

这时再检查 `RoomsService.findOne('r9')` 是否抛出 `NotFoundException`。

如果返回 401 或 403，应该先看 Guard，因为权限判断发生在 handler 之前。

如果返回 400，应该先看 Pipe，因为参数解析和校验发生在 handler 之前。

如果进入 handler 后出现 500，先查看 Service 或日志里的异常堆栈。

这条排查顺序与组件在请求流程中的位置一致。

## 本章小结

Controller 接收 HTTP 请求并返回结果，handler 是处理路由的方法。

参数装饰器从路径、查询、请求头和请求体取值，DTO 约定接口边界的字段，Schema 负责运行时检查。

Service 处理业务规则，Module 组织一组相关对象。

Provider 是容器可以创建并注入的对象，依赖注入负责把对象连接起来。

Middleware、Guard、Interceptor、Pipe 和 ExceptionFilter 分别处理 HTTP 预处理、权限、前后逻辑、参数和错误响应。

启动阶段完成模块扫描、依赖创建和路由注册，运行阶段才处理请求。

下一章创建 `meeting-api`，先让一个最小 NestJS 应用启动起来。

## 参考链接

- [NestJS Introduction](https://docs.nestjs.com/)
- [NestJS Controllers](https://docs.nestjs.com/controllers)
- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Modules](https://docs.nestjs.com/modules)
- [NestJS Middleware](https://docs.nestjs.com/middleware)
- [NestJS Guards](https://docs.nestjs.com/guards)
- [NestJS Interceptors](https://docs.nestjs.com/interceptors)
- [NestJS Pipes](https://docs.nestjs.com/pipes)
- [NestJS Exception filters](https://docs.nestjs.com/exception-filters)
