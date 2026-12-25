# 第 11 章 Controller 与 Service

前面几章里的 `RoomsController` 同时保存数组、查找记录、处理“不存在”和修改字段。接口增加后，这段逻辑既难复用，也很难放进其他模块。把业务操作集中到 Service，再把 Service 和 Controller 登记到 Module，是 NestJS 最基本的分工。

## 把业务操作放进 Service

在 `src/rooms.service.ts` 创建服务：

```ts
import { Injectable, NotFoundException } from '@nestjs/common';

export interface Room {
  id: string;
  name: string;
  capacity: number;
  status: 'available' | 'maintenance';
}

@Injectable()
export class RoomsService {
  private readonly rooms: Room[] = [
    { id: 'r1', name: '青松厅', capacity: 8, status: 'available' },
    { id: 'r2', name: '海风厅', capacity: 12, status: 'available' },
  ];

  list(status?: string): Room[] {
    return status ? this.rooms.filter((room) => room.status === status) : this.rooms;
  }

  findOne(id: string): Room {
    const room = this.rooms.find((item) => item.id === id);
    if (!room) {
      throw new NotFoundException('会议室不存在');
    }
    return room;
  }

  create(input: Omit<Room, 'id'>): Room {
    const room: Room = { id: `r${this.rooms.length + 1}`, ...input };
    this.rooms.push(room);
    return room;
  }

  update(id: string, input: Partial<Omit<Room, 'id'>>): Room {
    const room = this.findOne(id);
    Object.assign(room, input);
    return room;
  }

  remove(id: string): void {
    const index = this.rooms.findIndex((room) => room.id === id);
    if (index === -1) {
      throw new NotFoundException('会议室不存在');
    }
    this.rooms.splice(index, 1);
  }
}
```

`@Injectable()` 表示这个类可以由 NestJS 创建，并参与依赖注入。服务不处理 `@Query`、`@Param` 和 HTTP 状态码以外的响应包装，它只接收普通参数，返回普通对象或抛出业务异常。

控制器随之变薄：

```ts
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { RoomsService, type Room } from './rooms.service.js';

@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get()
  list(@Query('status') status?: string): Room[] {
    return this.roomsService.list(status);
  }

  @Get('available')
  available(): Room[] {
    return this.roomsService.list('available');
  }

  @Get(':id')
  findOne(@Param('id') id: string): Room {
    return this.roomsService.findOne(id);
  }

  @Post()
  create(@Body() body: Omit<Room, 'id'>): Room {
    return this.roomsService.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: Partial<Omit<Room, 'id'>>): Room {
    return this.roomsService.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string): void {
    this.roomsService.remove(id);
  }
}
```

这里出现了依赖注入。`RoomsController` 的构造函数声明需要 `RoomsService`，NestJS 在启动时先准备服务实例，再把它传给控制器。业务规则放进 Service 后，未来可以换掉内存数组，而控制器不需要知道数据来自数组、数据库还是缓存。

## 什么应该留在 Controller

Controller 适合做请求层工作：读取参数、调用 Service、返回结果。Service 适合承载业务规则：检查资源是否存在、判断状态是否允许、计算时间冲突、组织事务。一个方法同时处理 SQL、HTTP 头和响应格式化，后续很难复用。

如果 Service 觉得需要知道当前 URL 或响应对象，先检查它是否承担了 HTTP 职责。把 HTTP 细节留在 Controller，把业务结果和异常交给全局层处理，模块边界会更清楚。

现在房间里已经有清晰的 Service 和 Module。下一章会把这些模块放进更大的应用，并处理环境配置、共享依赖和模块可见性。

## 先决定每一层负责什么

“Controller 薄、Service 厚”只是结果，不是职责定义。

写代码前先把每件事放进对应层：

| 工作 | Controller | Service | 后面的数据库层 |
| --- | --- | --- | --- |
| 读取路径、查询和请求体 | 是 | 否 | 否 |
| 声明权限要求 | 是 | 可补充资源级判断 | 否 |
| 格式、范围、必填校验 | 入口 Schema | 不重复字段格式 | 数据库约束兜底 |
| 资源是否存在 | 不直接查 | 是 | 返回空结果 |
| 状态迁移是否合法 | 不判断 | 是 | 事务保证原子性 |
| 生成 HTTP 状态码 | 装饰器或异常 | 只抛业务异常 | 不关心 HTTP |
| 组织 SQL、事务和锁 | 否 | 通过数据访问对象 | 是 |
| 组装账号、密码字段等响应 | 不拼接敏感字段 | 返回安全结果 | 不控制展示 |
| 统一响应外壳 | 全局拦截器 | 不包装 | 不关心 |

Controller 的职责是把一种协议输入变成 Service 能理解的方法调用。

Service 的职责是回答“这次业务动作是否允许、结果是什么”。

数据库层负责持久化和并发约束。

如果 Controller 直接写 Prisma 查询，换一个后台任务调用相同规则时还得复制一遍。

如果 Service 直接读 `Request`，它就被绑死在 HTTP 上，也难判断一次操作真正需要哪些业务参数。

## 把修改操作拆成明确用例

内存版 Service 可以保持完整 CRUD，展示职责边界：

```ts
import { Injectable, NotFoundException } from '@nestjs/common';

export interface Room {
  id: string;
  name: string;
  capacity: number;
  location: string;
  status: 'available' | 'maintenance';
}

export interface CreateRoomInput {
  name: string;
  capacity: number;
  location: string;
  status?: 'available' | 'maintenance';
}

@Injectable()
export class RoomsService {
  private readonly rooms: Room[] = [];

  async list(status?: string): Promise<Room[]> {
    return status
      ? this.rooms.filter((room) => room.status === status)
      : [...this.rooms];
  }

  async findOne(id: string): Promise<Room> {
    const room = this.rooms.find((room) => room.id === id);
    if (!room) {
      throw new NotFoundException('会议室不存在');
    }
    return room;
  }

  async create(input: CreateRoomInput): Promise<Room> {
    const room: Room = {
      id: `r${this.rooms.length + 1}`,
      name: input.name,
      capacity: input.capacity,
      location: input.location,
      status: input.status ?? 'available',
    };
    this.rooms.push(room);
    return room;
  }

  async update(
    id: string,
    input: Partial<Omit<Room, 'id'>>,
  ): Promise<Room> {
    const room = await this.findOne(id);
    if (input.name !== undefined) room.name = input.name;
    if (input.capacity !== undefined) room.capacity = input.capacity;
    if (input.location !== undefined) room.location = input.location;
    if (input.status !== undefined) room.status = input.status;
    return room;
  }

  async remove(id: string): Promise<void> {
    const index = this.rooms.findIndex((room) => room.id === id);
    if (index === -1) {
      throw new NotFoundException('会议室不存在');
    }
    this.rooms.splice(index, 1);
  }
}
```

`create` 使用显式的 `CreateRoomInput`，而不是 `Partial<Room>`。

客户端不能靠类型声明决定 `id` 由自己生成。

`update` 逐个判断字段是否为 `undefined`。

这样 `capacity: 0` 仍会被处理，而不会因为 JavaScript 假值判断被忽略。

未来变成数据库更新时，这段逐个挑选字段的代码可以转成明确的更新对象。

## Controller 只做适配

对应 Controller 可以写成：

```ts
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  RoomsService,
  type CreateRoomInput,
  type Room,
} from './rooms.service.js';

@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get()
  list(@Query('status') status?: string): Promise<Room[]> {
    return this.roomsService.list(status);
  }

  @Get(':id')
  findOne(@Param('id') id: string): Promise<Room> {
    return this.roomsService.findOne(id);
  }

  @Post()
  create(@Body() input: CreateRoomInput): Promise<Room> {
    return this.roomsService.create(input);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() input: Partial<Omit<Room, 'id'>>,
  ): Promise<Room> {
    return this.roomsService.update(id, input);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id') id: string): Promise<void> {
    await this.roomsService.remove(id);
  }
}
```

Controller 的每个方法只做三件事：

1. 从 HTTP 请求指定位置取值；
2. 调用一个 Service 方法；
3. 返回 Promise 或显式等待业务动作结束。

它没有 `rooms.find(...)`、没有 `rooms.push(...)`，也没有自己拼响应状态对象。

这里 `@Body()` 只是 TypeScript 类型提示，并不执行运行时校验。

第 33 章会给 `@Body` 增加 `schema`。

## Service 方法怎样组织事务边界

一个用例可能需要读取房间、检查状态、插入预订和写审计记录。

这些动作必须属于同一个业务方法。

不要让 Controller 依次调用四个 Service 方法，再假设它们自动处于同一个事务。

Service 方法名应描述完整业务结果：

```text
createBooking
approveBooking
cancelBooking
```

不要只暴露大量“设置某个字段”的碎片方法，让调用者自己拼业务规则。

事务应该放在完整用例入口。

数据库事务、行锁、冲突约束将在 SQL 和 Prisma 部分实现。

本章只需要记住边界：Controller 发起一个用例，Service 决定该用例内部需要哪些原子操作。

## 常见错误定位

### 启动时报无法解析依赖

检查 `RoomsModule` 的 `providers` 是否包含 `RoomsService`。

再检查 `RoomsController` 是否登记到了同一个模块。

如果 Service 依赖另一个模块的 Provider，确认提供方已经 `exports`，使用方已经 `imports`。

### Controller 能创建，但 Service 是另一份数据

检查是否在某处写了 `new RoomsService()`。

手工构造的对象不归容器管理。

### 抛出 404 但返回 200

检查是否在 Controller 捕获了异常并返回了普通对象。

移除 `try/catch`，让异常继续上抛给过滤器。

### 返回数据包含敏感字段

Service 返回了完整数据库实体。

在数据访问边界只选择需要的列，再由响应 Schema 或序列化层确认字段。

不要把“前端不展示”当成安全措施。

## 本章职责边界已经完整

现在 `RoomsController` 只接收请求并调用方法。

`RoomsService` 保存数据与业务规则。

`RoomsModule` 把两者放进同一作用域并交给容器创建。

下一章会进一步解释模块的导入、导出、Provider token 和依赖图。

这些知识决定了 Service 如何跨模块复用，也决定了应用启动时为什么会出现依赖解析错误。

![Controller、Service 和 Module 位于同一业务边界，容器根据构造器声明完成装配](../../assets/0101-1-nest-layers.svg)

*图 01.04-3：模块是装配边界，控制器是 HTTP 入口，Service 是可复用的业务对象；三者分工而不是互相替代。*

## 细讲：01.05 拆出服务

现在的 `RoomsController` 直接返回两条数据。

接口一多，控制器里会塞满查询、校验和拼装。

这一节把数据逻辑挪到 `RoomsService`。

控制器只负责接请求，服务负责取数据。

### 先看现在的问题

`meeting-api/src/rooms.controller.ts`

```ts
@Controller('rooms')
export class RoomsController {
  @Get()
  findAll() {
    return [
      { id: '1', name: 'A101', floor: 1 },
      { id: '2', name: 'B201', floor: 2 },
    ];
  }
}
```

这段代码把“路由”和“数据”写在一起。

再加 `findOne`、`create`、`remove`，每个方法都会重复这段数组。

### 把数据搬到服务里

`meeting-api/src/rooms.service.ts`

```ts
import { Injectable } from '@nestjs/common';

export type Room = {
  id: string;
  name: string;
  floor: number;
};

@Injectable()
export class RoomsService {
  private readonly rooms: Room[] = [
    { id: '1', name: 'A101', floor: 1 },
    { id: '2', name: 'B201', floor: 2 },
  ];

  findAll(): Room[] {
    return this.rooms;
  }
}
```

这段代码把数组放进 `RoomsService`。

`@Injectable()` 告诉 Nest：这个类可以交给容器创建。

`findAll()` 只做一件事，返回会议室列表。

### 让控制器依赖服务

`meeting-api/src/rooms.controller.ts`

```ts
import { Controller, Get } from '@nestjs/common';
import { RoomsService } from './rooms.service.js';

@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get()
  findAll() {
    return this.roomsService.findAll();
  }
}
```

这段代码没有再写数组。

构造器参数声明了“我需要 `RoomsService`”。

Nest 创建 `RoomsController` 时，会先创建 `RoomsService`，再把它传进来。

这个过程叫依赖注入（Dependency Injection，DI）。

把依赖声明在类上，容器负责创建和组装：

![](../../assets/p1-005-01.png)

控制器只声明“我需要谁”，不关心对象怎么 new：

![](../../assets/p1-005-02.png)

### 把服务登记进模块

`meeting-api/src/app.module.ts`

```ts
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { RoomsController } from './rooms.controller.js';
import { RoomsService } from './rooms.service.js';

@Module({
  controllers: [AppController, RoomsController],
  providers: [AppService, RoomsService],
})
export class AppModule {}
```

这段里，`providers` 是提供者（Provider）的登记表。

`RoomsService` 写进去，容器才会创建它。

保存后访问 `http://localhost:3000/rooms`，返回结果和之前一样。

### 这行写法是 useClass 的简写

`providers: [RoomsService]` 不是完整写法。

它等价于：

```ts
providers: [
  {
    provide: RoomsService,
    useClass: RoomsService,
  },
],
```

这段里，`provide` 是查找用的 token。

`useClass` 指定用哪个类创建对象。

只写类名时，token 和实现类都是 `RoomsService`，所以可以省掉这两个字段。

前端可以对照 `import { roomsService } from './rooms.service'`。

导入名和实现名一样时，写一个名字就够了。

类比的边界：前端导入的是模块，Nest 登记的是“对象怎么创建”。

### 默认只创建一个实例

在 `RoomsService` 的构造器里加一行日志：

`meeting-api/src/rooms.service.ts`

```diff
 @Injectable()
 export class RoomsService {
   private readonly rooms: Room[] = [
     { id: '1', name: 'A101', floor: 1 },
     { id: '2', name: 'B201', floor: 2 },
   ];

+  constructor() {
+    console.log('[rooms] service created');
+  }

   findAll(): Room[] {
     return this.rooms;
   }
 }
```

重启后连续访问两次 `/rooms`。


```text
[rooms] service created
```

这行只打印一次。

默认情况下，Nest 的 provider 是单例。

整个应用共用同一个 `RoomsService` 实例。

所以不要把“当前用户”这类请求数据存到服务的属性里。

请求之间会互相覆盖。

### 缺登记时的报错

把 `RoomsService` 从 `providers` 里删掉，再启动。


```text
Nest can't resolve dependencies of the RoomsController (?).
Please make sure that the argument RoomsService at index [0]
is available in the AppModule module.
```

报错已经指出三件事：

- 谁缺依赖：`RoomsController`
- 缺哪个类：`RoomsService`
- 在哪个模块找过：`AppModule`

把 `RoomsService` 补回 `providers`，报错就消失。


你能把控制器里的数据逻辑拆到服务，并通过构造器注入使用它。

你也知道 `providers: [RoomsService]` 是 `useClass` 的简写。

下一节把控制器和服务搬进 `rooms/` 目录，组成一个独立模块。

## 本章小结

本章围绕“Controller 与 Service”展开，依次讲清：把业务操作放进 Service、什么应该留在 Controller、先决定每一层负责什么、把修改操作拆成明确用例、Controller 只做适配、Service 方法怎样组织事务边界、常见错误定位、本章职责边界已经完整。


Service 承载业务方法，Controller 负责 HTTP 输入输出。Provider 通过模块的 `providers` 登记，依赖由构造函数声明，容器负责创建和注入。默认单例适合共享依赖，请求数据不能放进单例。遇到无法解析依赖时，先检查 Provider 登记和模块导入关系。

## 参考链接

- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Modules](https://docs.nestjs.com/modules)
- [NestJS Dependency Injection](https://docs.nestjs.com/fundamentals/dependency-injection)
- [NestJS Custom Providers](https://docs.nestjs.com/fundamentals/custom-providers)
- [Nest Providers](https://docs.nestjs.com/fundamentals/dependency-injection)：服务、依赖注入、provider 登记和 `useClass` 的完整写法。
- [Nest Modules](https://docs.nestjs.com/modules)：`providers` 与模块边界。

---

← [第 10 章 路由前缀、API 版本与内容协商](../02-HTTP与请求/10-路由前缀API版本与内容协商.md) · [返回教程目录](../../README.md) · [第 12 章 Module 与项目结构](12-Module与项目结构.md) →
