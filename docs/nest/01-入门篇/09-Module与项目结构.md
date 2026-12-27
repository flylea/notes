# Module 与项目结构

第 8 章把会议室业务放进了 `RoomsService`。

根模块此时直接列出了 `RoomsController` 和 `RoomsService`。

如果继续加入预订、用户和附件，所有控制器和服务都会堆在同一个 `AppModule` 中。

这一章创建 `RoomsModule`，把同一业务相关的对象放进一个功能边界。

## 模块负责登记和组织一组对象

模块是一个带 `@Module()` 装饰器的类。

它用一个声明对象告诉 Nest：当前模块包含哪些控制器、可以创建哪些 Provider、依赖哪些模块、愿意导出哪些 Provider。

`@Module()` 目前会用到四个字段：

`controllers` 登记 HTTP 入口。

`providers` 登记容器可以创建和注入的对象。

`imports` 列出当前模块需要使用的其他模块。

`exports` 列出允许其他模块使用的 Provider。

根模块 `AppModule` 是应用的装配入口。

它不负责某一块业务规则，只把各个功能模块连接成一个完整应用。

功能模块负责一类业务，例如会议室、预订或用户。

## 把会议室相关对象收进 RoomsModule

新建 `src/rooms/rooms.module.ts`：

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

这段 `RoomsModule` 把会议室控制器和服务登记在同一个模块上下文中。

`controllers` 里的 `RoomsController` 继续暴露 `/rooms` 开头的 HTTP 路由。

`providers` 里的 `RoomsService` 负责创建服务实例，并可注入给这个模块内的控制器。

`exports` 把 `RoomsService` 暴露给以后导入 `RoomsModule` 的其他模块。

当前只有控制器在使用服务。

提前导出服务不会创建第二份实例，它只是声明这个服务可以作为其他模块的依赖。

打开 `src/app.module.ts`，把原来的会议室控制器和服务换成 `RoomsModule`：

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

上面的根模块通过 `imports` 导入 `RoomsModule`，不再直接列出会议室控制器和服务。

应用启动时，Nest 从 `AppModule` 进入 `RoomsModule`，再扫描其中的控制器、Provider 和导出项。

启动日志会同时出现两个模块的初始化记录：

```text
[InstanceLoader] AppModule dependencies initialized
[InstanceLoader] RoomsModule dependencies initialized
[RoutesResolver] RoomsController {/rooms}
[RouterExplorer] Mapped {/rooms, GET} route
```

`RoomsModule dependencies initialized` 说明会议室模块已经进入应用，后面的路由记录来自它内部的 `RoomsController`。

重新请求列表：

```bash
curl -i http://localhost:3000/rooms
```

响应仍然是三间会议室的数组，说明把登记位置从根模块移到功能模块以后，外部接口没有变化。

![入口文件、根模块与功能模块的层级关系](../assets/0103-1-entry-module.svg)

*图 9-1：入口文件读取根模块，根模块导入功能模块，功能模块再登记自己的控制器和 Provider；来源：本教程自绘。*

## 模块边界决定其他模块能用到什么

模块内的 Provider 默认只在这个模块可见。

`RoomsController` 能注入 `RoomsService`，因为它们都在 `RoomsModule` 中。

另一个模块以后想检查会议室是否存在，需要声明两件事。

提供方模块必须在 `exports` 中导出 `RoomsService`。

使用方模块必须在 `imports` 中导入 `RoomsModule`。

只写 `exports` 不写 `imports`，使用方不知道服务属于哪个模块。

只写 `imports` 不写 `exports`，使用方看不到被导入模块的内部 Provider。

![模块通过 exports 暴露能力，使用方通过 imports 取得依赖](../assets/0106-1-module-scope.svg)

*图 9-2：`RoomsModule` 只导出需要共享的 `RoomsService`；后续的预订模块通过 `imports` 取得它，内部其他 Provider 仍然保持不可见；来源：本教程自绘。*

图中的 `BookingsModule` 是后续预订业务会出现的模块。

预订服务需要检查会议室是否存在时，应调用 `RoomsService`，不要自己复制一份会议室数组。

模块边界也决定谁负责修改数据。

会议室信息由 `RoomsModule` 维护，预订模块只调用它公开的方法。

如果两个模块都直接修改同一份内部数据，业务规则就会分散，排查问题时很难判断哪一处改了记录。

## 项目目录按业务功能组织

现在 `src/` 的结构是：

```text
src/
  app.controller.ts
  app.module.ts
  app.service.ts
  main.ts
  rooms/
    rooms.controller.ts
    rooms.module.ts
    rooms.service.ts
```

根目录保留应用入口、根模块和根路径问候接口。

`rooms/` 目录集中存放会议室的模块、控制器和服务。

以后增加预订功能时，再创建 `bookings/` 目录。

这种划分按业务功能归类，不按 `controllers/`、`services/` 这样的技术类型平铺。

按业务放置可以让新增一种功能时，相关文件集中在同一个目录。

当两个业务都要使用同一份对象时，再抽成共享模块，并通过 `imports` 和 `exports` 连接。

不需要提前为每个文件建空目录。

项目规模变大后的完整目录划分会在进阶篇继续展开。

可以先参考 [共享模块、exports、再导出与 Global](../02-进阶篇/01-模块与配置/01-共享模块、exports、再导出与Global.md) 了解模块复用方式。

## 漏写导入或登记时怎样恢复

创建了 `RoomsModule`，却忘记在 `AppModule` 中写 `imports: [RoomsModule]`，请求 `/rooms` 会得到 404。

启动日志中也不会出现 `RoomsModule dependencies initialized` 和会议室路由映射。

恢复办法是把 `RoomsModule` 放回根模块的 `imports`，保存后等待重新编译。

把 `RoomsController` 移进 `RoomsModule` 后，忘记在 `providers` 中登记 `RoomsService`：

```text
ERROR [ExceptionHandler] UnknownDependenciesException [Error]:
Nest can't resolve dependencies of the RoomsController (?).
Please make sure that the argument RoomsService at index [0]
is available in the RoomsModule module.
```

报错中的上下文已经变成 `RoomsModule`，先检查的是这个模块的 `providers`，不再先看根模块。

把 `RoomsService` 加进 `RoomsModule.providers` 后重启即可恢复。

以后其他模块需要 `RoomsService` 却注入失败时，按顺序检查三处：

- 提供方模块是否在 `providers` 中登记了服务；
- 提供方模块是否在 `exports` 中导出了服务；
- 使用方模块是否在 `imports` 中导入了提供方模块。

## 本章小结

现在会议室控制器和服务属于 `RoomsModule`，根模块通过 `imports` 把功能模块组合起来。

模块用 `controllers`、`providers`、`imports` 和 `exports` 分别表达 HTTP 入口、可创建对象、依赖关系和对外能力。

`src/rooms/` 已经是按业务组织的第一个功能目录。

`RoomsController` 通过构造器拿到 `RoomsService`，但还没有解释容器怎样找到构造器参数、Provider 有哪些创建方式，以及自定义 token 怎样使用。

下一章会围绕依赖注入和 Provider 展开。

## 参考链接

- [NestJS Modules](https://docs.nestjs.com/modules)
- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Dependency injection](https://docs.nestjs.com/fundamentals/dependency-injection)
