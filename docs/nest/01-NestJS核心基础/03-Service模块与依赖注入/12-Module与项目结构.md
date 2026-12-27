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

## 本章小结

读完并跑过本章示例后，你应该能按业务能力组织模块，并说清一个类为什么属于这个模块。

需要记住的边界是：目录整齐不等于边界清楚，依赖方向才决定边界。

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
