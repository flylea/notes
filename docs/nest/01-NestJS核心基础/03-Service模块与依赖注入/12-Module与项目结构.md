# 第 12 章 Module 与项目结构

同一个 `RoomsService` 可以被预订模块调用吗，Redis 连接应该只在一个地方创建吗，数据库地址能从业务文件里直接读 `process.env` 吗。这些问题都落在模块边界和配置管理上。

模块是 NestJS 组织依赖的作用域。一个模块中的 Provider 默认只在该模块内部可见；其他模块要使用它，必须由原模块 `exports` 出去，并在使用方模块 `imports` 进来。这个限制看起来增加了几行配置，却让依赖方向和数据所有权变得明确。

## Module 怎样登记和连接对象

在 `src/rooms.module.ts` 创建模块：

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

模块把相关的控制器和 Provider 放在同一个边界内。`providers` 中的类可以注入同一个模块里的其他 Provider，也可以注入该模块 `imports` 中模块导出的 Provider。

在 `src/app.module.ts` 中导入它：

```ts
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { RoomsModule } from './rooms.module.js';

@Module({
  imports: [RoomsModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

![Provider 在模块中的登记与注入关系](../../assets/03-provider-map.png)

*图 1：模块登记 Provider，控制器通过构造函数取得依赖；模块之间的依赖由 imports 和 exports 连接。*

## 生成模块文件

在项目根目录执行：

```bash
pnpm exec nest generate module rooms --no-spec
pnpm exec nest generate service rooms --no-spec
pnpm exec nest generate controller rooms --no-spec
```

此时目录应类似：

```text
src/rooms/
  rooms.module.ts
  rooms.controller.ts
  rooms.service.ts
```

`RoomsModule` 把控制器和 Service 登记到同一作用域。

`RoomsController` 依赖 `RoomsService`，但自己不知道 Service 是怎样构造的。

`RoomsService` 标记为 `@Injectable()`，容器才能读取构造器依赖并在需要时创建它。

生成的 Service 默认只有一个空构造器。

把上一章内存数组的增删改查移动到 Service 后，Controller 只保留路由入口。

### 为什么 Service 不接收 HTTP 字段

下面这个签名把技术细节带进了业务层：

```ts
create(req: Request, query: Record<string, unknown>) {
  // 不推荐
}
```

它让 Service 必须知道请求头和请求体的形状。

正确方式是先定义业务输入：

```ts
export interface CreateRoomInput {
  name: string;
  capacity: number;
  location: string;
  status: 'available' | 'maintenance';
}
```

Controller 从请求中取出这些值并传进来。

后面换成 Zod Schema 后，`CreateRoomInput` 可以直接由 `z.infer` 得到。

Service 仍然只看到已经校验过的普通对象。

## 模块负责登记和导出

```ts
@Module({
  controllers: [BookingsController],
  providers: [BookingsService],
  exports: [BookingsService],
})
export class BookingsModule {}
```

`providers` 回答“这个模块能创建哪些对象”。

`controllers` 回答“这个模块暴露哪些 HTTP 入口”。

`exports` 回答“其他模块可以注入哪些 Provider”。

模块之外不要凭空使用内部 Provider。

如果 `BookingsService` 需要被 `StatsModule` 调用，就由 `BookingsModule` 导出。

跨模块调用要 `imports: [RoomsModule]` 导入提供方模块。只在 Controller 里 `new RoomsService()` 会绕过容器，无法共享配置和连接池，也会让生命周期钩子失效。

## 模块是边界，不只是清单

一个功能模块通常包含 Controller、Service、DTO/Schema 和可选的基础设施 Provider。

`RoomsModule` 拥有房间的读取和修改规则。

`BookingsModule` 拥有预订规则。

`StatsModule` 只通过公开的 `BookingsService` 或查询接口拿统计。

它不直接操作别人的表。

`controllers` 负责 HTTP 入口，`providers` 负责可被容器创建的业务对象。

`exports` 明确哪些服务是其他模块的合法依赖。

把 `exports` 当成“全部导出”会让模块边界失效。

内部实现一改，所有模块都被迫跟着改。

`@Global()` 只适合配置、数据库连接、日志等真正的基础设施模块。

它让模块无需在每个业务模块重复 import，但也隐藏了依赖关系。

业务 Service 不要因为 `@Global()` 就随意全局访问所有 Provider。

优先显式 import。

只有“所有模块都必须使用且只存在一个实例”的基础能力才适合全局模块。

共享模块应导出公共 Service 或 token，而不是让每个模块各自 `new` 一份连接。

## 导入与导出决定可见范围

假设 `BookingsService` 需要查询会议室。`RoomsModule` 只导出 `RoomsService`：

```ts
@Module({
  controllers: [RoomsController],
  providers: [RoomsService],
  exports: [RoomsService],
})
export class RoomsModule {}
```

这段代码把 `RoomsService` 登记为 Provider，并通过 `exports` 暴露给导入本模块的其他模块。

预订模块导入它：

```ts
@Module({
  imports: [RoomsModule],
  controllers: [BookingsController],
  providers: [BookingsService],
})
export class BookingsModule {}
```

此后 `BookingsService` 的构造函数可以注入 `RoomsService`。没有 `exports` 时，即使 `RoomsModule` 已经被导入，其他模块也拿不到它内部的服务。没有 `imports` 时，模块更不知道这个服务属于哪个作用域。

![模块作用域、导入与导出的边界](../../assets/04-module-scope.png)

*图 1：Provider 只在声明它的模块内可见；需要跨模块使用时，由原模块导出，使用方模块导入。*

共享模块可以集中导出多个模块共同需要的能力。例如数据库模块只负责提供 Prisma 客户端，Redis 模块只负责提供缓存客户端。像 `ConfigModule` 这种几乎每个模块都要读配置的基础模块，NestJS 允许标记为全局：

```ts
ConfigModule.forRoot({
  isGlobal: true,
  envFilePath: ['.env.local', '.env'],
});
```

`isGlobal` 会让模块的导出对全应用可见，适合配置、日志和数据库连接这类基础设施。业务模块之间应尽量显式导入，避免把全局模块当作隐藏依赖的垃圾桶。

## 模块边界首先是依赖方向

一个业务模块对外提供什么，应该由调用方需求决定。

`RoomsModule` 可以被 `BookingsModule` 依赖，因为它拥有会议室事实和查询规则。

`RoomsService` 可以暴露 `findById()`、`setMaintenanceStatus()` 这样的具体能力。

它不应该把内部 Prisma 客户端、数据库表对象和所有私有辅助方法一起导出。

```ts
@Module({
  controllers: [RoomsController],
  providers: [RoomsService, RoomPolicy],
  exports: [RoomsService],
})
export class RoomsModule {}
```

这里 `RoomPolicy` 仍然是模块内部 Provider。

它可以被 `RoomsModule` 内部使用，但其他模块没有直接依赖它。

当 `BookingsModule` 需要检查房间是否可预订时：

```ts
@Module({
  imports: [RoomsModule],
  controllers: [BookingsController],
  providers: [BookingsService, BookingPolicy],
})
export class BookingsModule {}
```

`BookingsService` 只注入 `RoomsService`。

它不知道 `RoomsModule` 内部怎样保存数据，也不知道是否用了缓存。

如果预订模块开始直接访问 `rooms` 表，两个模块的写入边界就会交错。

房间状态和会议时间冲突都应该由各自拥有者负责。

![两个模块之间只通过 exports 暴露窄接口，内部 Provider 保持不可见](../../assets/0106-1-module-scope.svg)

*图 01.06-2：导入模块只能使用对方导出的 Provider；内部实现和私有 Provider 不会自动进入消费者作用域。*

## 全局模块的适用条件

有些基础设施几乎所有模块都要使用。

配置、数据库客户端、结构化日志器最典型。

可以把它标记成全局模块：

```ts
import { Global, Module } from '@nestjs/common';
import { PRISMA } from './database.constants.js';
import { db } from './prisma.js';

@Global()
@Module({
  providers: [{ provide: PRISMA, useValue: db }],
  exports: [PRISMA],
})
export class DatabaseModule {}
```

登记一次后，业务模块不必逐个 `imports: [DatabaseModule]`。

全局模块仍然需要在根模块导入一次：

```ts
@Module({
  imports: [DatabaseModule, RoomsModule, BookingsModule],
})
export class AppModule {}
```

`@Global()` 只改变可见性，不会把数据库模块自动加入应用。

全局模块只适合以下条件：

- 整个应用确实只需一份实例；
- 模块只提供基础设施，不包含具体业务规则；
- 隐藏 import 不会妨碍理解依赖方向；
- 生命周期关闭由该模块集中负责。

不要把 `UsersModule` 或 `BookingsModule` 标成全局。

那样会让所有业务模块都隐式依赖它们，拆模块时无法判断谁真正使用了谁。

## 模块边界检查清单

新增 Provider 前先回答四个问题：

1. 哪个模块拥有它；
2. 它依赖哪些模块导出的对象；
3. 其他模块到底需不需要它；
4. 如果需要，暴露的方法是否足够窄。

新增动态模块前再回答：

5. 配置是静态传参还是来自其他 Provider；
6. 是否需要等待异步初始化；
7. 是否真的需要全局可见；
8. 需要销毁时由谁调用关闭逻辑。

这些问题的答案会直接决定模块图。

先画关系，再写装饰器，比先生成大量模块再互相 import 更清晰。

## 细讲：01.06 装进模块

打开 `meeting-api/src/app.module.ts`：

```ts
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { RoomsService } from './rooms.service.js';

@Module({
  controllers: [AppController],
  providers: [AppService, RoomsService],
})
export class AppModule {}
```

上面这段代码把入口和会议室放在一起。

现在只有会议室一个功能，这个文件还算短。
再加预订、登录、审批，`controllers` 和 `providers` 会变成一张清单。

这一节把会议室装进自己的模块，再让预订模块来用它。

### 把会议室搬进 rooms 目录

新建目录 `meeting-api/src/rooms/`。
把 `app.controller.ts` 里的会议室方法搬进 `rooms.controller.ts`：

`meeting-api/src/rooms/rooms.controller.ts`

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
  Put,
  Query,
} from '@nestjs/common';
import { RoomsService } from './rooms.service.js';

@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get()
  findAll(@Query('floor') floor?: string) {
    return this.roomsService.findAll(floor);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.roomsService.findOne(id);
  }

  @Post()
  create(@Body() body: { name: string; floor: number }) {
    return this.roomsService.create(body);
  }

  @Put(':id')
  replace(
    @Param('id') id: string,
    @Body() body: { name: string; floor: number },
  ) {
    return this.roomsService.replace(id, body);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() body: { name?: string; floor?: number },
  ) {
    return this.roomsService.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string) {
    return this.roomsService.remove(id);
  }
}
```

`@Controller('rooms')` 把 `/rooms` 提成了控制器前缀。
方法上只写剩下的路径，`@Get()` 就是 `GET /rooms`，`@Get(':id')` 就是 `GET /rooms/:id`。

把 `rooms.service.ts` 移到 `meeting-api/src/rooms/rooms.service.ts`。
再新建模块文件：

`meeting-api/src/rooms/rooms.module.ts`

```ts
import { Module } from '@nestjs/common';
import { RoomsController } from './rooms.controller.js';
import { RoomsService } from './rooms.service.js';

@Module({
  controllers: [RoomsController],
  providers: [RoomsService],
  exports: [RoomsService],
})
export class RoomsModule {}
```

上面这个模块里，`controllers` 登记控制器，`providers` 登记服务。
`exports` 把 `RoomsService` 开放给别的模块。

模块之间的可见范围，可以先用一张图记住：

![](../../assets/p1-006-01.png)

只有写在 `exports` 里的 provider，别的模块才拿得到。
控制器和服务都登记在模块内部，模块是它们对外的边界。

### 入口模块变成汇总

`app.controller.ts` 只保留根路径：

`meeting-api/src/app.controller.ts`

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

上面这段代码只保留了根路径。

`app.module.ts` 用 `imports` 接入会议室模块：

`meeting-api/src/app.module.ts`

```ts
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { RoomsModule } from './rooms/rooms.module.js';

@Module({
  imports: [RoomsModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

保存后访问 `/rooms`，结果和之前一样。

`AppModule` 现在只负责汇总，不再关心会议室内部有哪几个类。

### 预订模块要查会议室

下一步加预订。
创建预订之前，得先确认会议室存在。

新建 `meeting-api/src/bookings/bookings.service.ts`：

```ts
import { Injectable } from '@nestjs/common';
import { RoomsService } from '../rooms/rooms.service.js';

@Injectable()
export class BookingsService {
  constructor(private readonly roomsService: RoomsService) {}

  create(input: { roomId: string; title: string }) {
    const room = this.roomsService.findOne(input.roomId);
    return {
      id: 'booking-1',
      roomId: room.id,
      title: input.title,
    };
  }
}
```

上面这个服务注入了 `RoomsService`。
但只在构造器里写类型还不够，模块之间也要建立关系。

新建控制器：

`meeting-api/src/bookings/bookings.controller.ts`

```ts
import { Body, Controller, Post } from '@nestjs/common';
import { BookingsService } from './bookings.service.js';

@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post()
  create(@Body() body: { roomId: string; title: string }) {
    return this.bookingsService.create(body);
  }
}
```

上面这个控制器只负责接请求。

新建模块，先不写 `imports`：

`meeting-api/src/bookings/bookings.module.ts`

```ts
import { Module } from '@nestjs/common';
import { BookingsController } from './bookings.controller.js';
import { BookingsService } from './bookings.service.js';

@Module({
  controllers: [BookingsController],
  providers: [BookingsService],
})
export class BookingsModule {}
```

上面这个模块里没有 `imports`。
使用方要在自己的模块里写 `imports`，如图：

![](../../assets/p1-006-02.png)

`imports` 写在模块元数据里，不是写在服务的构造器里。
构造器只声明“我需要谁”，`imports` 负责“从哪里拿”。

把它接进入口模块：

`meeting-api/src/app.module.ts`

```ts
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { BookingsModule } from './bookings/bookings.module.js';
import { RoomsModule } from './rooms/rooms.module.js';

@Module({
  imports: [RoomsModule, BookingsModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

上面这段代码把预订模块接进来了。

保存后，应用起不来：


```text
Nest can't resolve dependencies of the BookingsService (?).
Please make sure that the argument RoomsService at index [0]
is available in the BookingsModule module.
```

报错说得很直接：`BookingsModule` 里找不到 `RoomsService`。

补上 `imports`：

`meeting-api/src/bookings/bookings.module.ts`

```ts
import { Module } from '@nestjs/common';
import { RoomsModule } from '../rooms/rooms.module.js';
import { BookingsController } from './bookings.controller.js';
import { BookingsService } from './bookings.service.js';

@Module({
  imports: [RoomsModule],
  controllers: [BookingsController],
  providers: [BookingsService],
})
export class BookingsModule {}
```

这次补上了 `imports`。

再启动，创建一条预订：

```js
await (await fetch('http://localhost:3000/bookings', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ roomId: 'a101', title: '周会' }),
})).json();
```

这段请求创建一个预订。


```json
{"id":"booking-1","roomId":"a101","title":"周会"}
```

结果跨模块调用成功。

注入成功时，`BookingsService` 的构造器里拿到的就是 `RoomsModule` 导出的那个实例：

![](../../assets/p1-006-03.png)

这也是模块拆分后的正常状态：控制器只接请求，服务只处理业务，模块负责把两者接起来。

请求一个不存在的会议室：

```js
await (await fetch('http://localhost:3000/bookings', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ roomId: 'zzz', title: '周会' }),
})).json();
```

这段请求用一个不存在的会议室编号。


```json
{"message":"会议室 zzz 不存在","error":"Not Found","statusCode":404}
```

结果错误从 `RoomsService` 抛出来，一路传回客户端。

### 模块的可见范围

模块默认把自己的提供者藏起来。
别的模块想用，需要两个动作：

- 提供方写 `exports`
- 使用方写 `imports`

把 `RoomsModule` 的 `exports` 删掉，`BookingsService` 立刻找不到 `RoomsService`。
报错和前面一样，只是这次原因在提供方。

前端也有 `export` 和 `import`，但作用不一样。

`web/src/api/rooms.ts`

```ts
export async function getRooms() {
  const res = await fetch('/api/rooms');
  return res.json();
}
```

上面这个文件用 `export` 开放 `getRooms`。

组件里 `import { getRooms }` 就能用。
前端在构建时把模块依赖打包进产物，路径写错，构建直接失败。

Nest 在启动时解析 `imports`，再按提供者登记名查找实例。
前端报错发生在构建阶段，后端报错发生在启动阶段。

两边都叫 `import`，一个管代码文件，一个管运行时的对象可见范围。

![](../../assets/0106-1-module-scope.svg)


会议室功能装进了 `RoomsModule`。
预订功能装进了 `BookingsModule`，通过 `imports` 拿到 `RoomsService`。

模块把同一组功能的控制器和服务放在一起。
`exports` 决定谁能用，`imports` 声明我要用谁。

下一节处理另一个问题：两个模块都要记日志，难道每个模块都抄一遍 `imports`？

## 本章小结

本章围绕“Module 与项目结构”展开，依次讲清：Module 怎样登记和连接对象、生成模块文件、模块负责登记和导出、模块是边界，不只是清单、导入与导出决定可见范围、模块边界首先是依赖方向、全局模块的适用条件、模块边界检查清单。

## 参考链接

- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Modules](https://docs.nestjs.com/modules)
- [NestJS Dependency Injection](https://docs.nestjs.com/fundamentals/dependency-injection)
- [NestJS Custom Providers](https://docs.nestjs.com/fundamentals/custom-providers)
- [NestJS Module Reference](https://docs.nestjs.com/fundamentals/module-ref)
- [NestJS Configuration](https://docs.nestjs.com/techniques/configuration)
- [Zod Documentation](https://zod.dev/)
- [Nest 模块](https://docs.nestjs.com/modules)：`imports`、`controllers`、`providers` 和 `exports` 的分工。
- [MDN JavaScript 模块](https://developer.mozilla.org/zh-CN/docs/Web/JavaScript/Guide/Modules)：前端的 `import` 和 `export`。

---

← [第 11 章 Controller 与 Service](11-Controller与Service.md) · [返回教程目录](../../README.md) · [第 13 章 共享模块、exports、再导出与 @Global](13-共享模块exports再导出与Global.md) →
