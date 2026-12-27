# 共享模块、exports、再导出与 Global

入门篇的会议室接口已经能完成增删改查。

现在给项目加一个预订模块。

`RoomsService` 和 `BookingsService` 都要记录操作日志。

如果两个类各自建一个日志器，前缀和输出方式会慢慢分叉。

你希望它们使用同一个 `LoggerService`。

把 `LoggerService` 写进两个模块的 `providers` 会产生两个实例。

把它放到 `AppModule` 里也不行，因为子模块只能使用自己导入的 Provider。

这一章从这个问题出发，先建立共享模块，再解释 `exports`、模块再导出和 `@Global()` 各自改变了什么。

![LoggerModule 向两个业务模块提供同一个实例](../../assets/0201-1-module-visibility.svg)

*图 1-1：`exports` 把 Provider 开放给导入方，`imports` 把共享模块接入当前模块；两者缺一不可。来源：本教程自绘。*

## 把日志能力收进独立模块

先创建日志服务。

`meeting-api/src/common/logger.service.ts`

```ts
import { Injectable } from '@nestjs/common';

@Injectable()
export class LoggerService {
  log(message: string): void {
    console.log(`[meeting-api] ${message}`);
  }
}
```

这段代码只定义了一个 `log()` 方法。

它暂时把前缀写死，下一章再把前缀改成可注入的配置。

接着创建日志模块。

`meeting-api/src/common/logger.module.ts`

```ts
import { Module } from '@nestjs/common';
import { LoggerService } from './logger.service.js';

@Module({
  providers: [LoggerService],
  exports: [LoggerService],
})
export class LoggerModule {}
```

模块里的 `providers` 表示“由这个模块登记并创建实例”。

`exports` 表示“允许导入这个模块的其他模块使用哪些 Provider”。

只写 `providers` 时，实例仍会被创建，但只有 `LoggerModule` 自己能用。

把日志模块接到会议室模块。

`meeting-api/src/modules/rooms/rooms.module.ts`

```diff
 import { Module } from '@nestjs/common';
+import { LoggerModule } from '../../common/logger.module.js';
 import { RoomsController } from './rooms.controller.js';
 import { ROOMS_OPTIONS, RoomsService } from './rooms.service.js';

 @Module({
+  imports: [LoggerModule],
   controllers: [RoomsController],
   providers: [
     RoomsService,
     {
       provide: ROOMS_OPTIONS,
       useValue: { maxCapacity: 50 },
     },
   ],
   exports: [RoomsService],
 })
 export class RoomsModule {}
```

然后在 `RoomsService` 的构造器里声明这个依赖。

`meeting-api/src/modules/rooms/rooms.service.ts`

```diff
 import {
   BadRequestException,
   ConflictException,
   Inject,
   Injectable,
   NotFoundException,
 } from '@nestjs/common';
+import { LoggerService } from '../../common/logger.service.js';

 @Injectable()
 export class RoomsService {
   constructor(
     @Inject(ROOMS_OPTIONS) private readonly options: RoomsOptions,
+    private readonly logger: LoggerService,
   ) {}

   list(): Room[] {
+    this.logger.log('查询会议室');
     return this.rooms;
   }
 }
```

构造器参数没有 `@Inject()`。

`LoggerService` 是真实的类，TypeScript 编译时会把类引用写进 `design:paramtypes` 元数据。

Nest 读到这个类，就去当前模块可见的 Provider 中查找同名 token。

现在再多建一个预订模块。

`meeting-api/src/modules/bookings/bookings.service.ts`

```ts
import { Injectable } from '@nestjs/common';
import { LoggerService } from '../../common/logger.service.js';

@Injectable()
export class BookingsService {
  constructor(private readonly logger: LoggerService) {}

  list(): [] {
    this.logger.log('查询预订');
    return [];
  }
}
```

上面这段预订服务把日志行为留给 `LoggerService`，自己只负责调用 `log()`。

`meeting-api/src/modules/bookings/bookings.module.ts`

```ts
import { Module } from '@nestjs/common';
import { LoggerModule } from '../../common/logger.module.js';
import { BookingsService } from './bookings.service.js';

@Module({
  imports: [LoggerModule],
  providers: [BookingsService],
  exports: [BookingsService],
})
export class BookingsModule {}
```

上面这段模块声明了 `imports: [LoggerModule]`，因此预订服务能解析日志依赖。

两个业务模块都写了 `imports: [LoggerModule]`。

`LoggerModule` 虽然在两个地方导入，但 Nest 会按模块上下文复用它的单例实例。

如果后续加入审批、通知和统计模块，每一处都需要一行显式导入。

重复变多以后，才需要判断这个模块是否属于全应用共用的基础设施。

## exports 与 @Global 的边界

有些模块不想每次都写 `imports`，可以在模块类上添加 `@Global()`。

`meeting-api/src/common/logger.module.ts`

```diff
-import { Module } from '@nestjs/common';
+import { Global, Module } from '@nestjs/common';
 import { LoggerService } from './logger.service.js';

+@Global()
 @Module({
   providers: [LoggerService],
   exports: [LoggerService],
 })
 export class LoggerModule {}
```

现在把两个业务模块里的 `imports: [LoggerModule]` 删掉，应用仍能启动。

根模块必须导入一次 `LoggerModule`。

`meeting-api/src/app.module.ts`

```diff
 @Module({
   imports: [
+    LoggerModule,
     RoomsModule,
     BookingsModule,
   ],
 })
 export class AppModule {}
```

全局模块不会因为写了 `@Global()` 就自动出现。

它必须先被根模块加载，之后其他模块才能直接注入它导出的 Provider。

如果你把 `LoggerModule` 从根模块的 `imports` 里删掉，启动会再次报：

```text
Nest can't resolve dependencies of the RoomsService
```

报错会继续指出 `LoggerService` 在 `RoomsModule` 中不可用。

恢复方法是把 `LoggerModule` 加回根模块，或者恢复业务模块自己的 `imports`。

另一个常见误解是“加了 `@Global()` 就不用 `exports`”。

把 `exports: [LoggerService]` 删掉，再启动应用：

```text
Nest can't resolve dependencies of the RoomsService
```

`@Global()` 只让模块无需逐处导入。

它不会把未导出的 Provider 暴露出去。

`exports` 仍然是共享的前提。

全局模块适合日志器、配置对象、数据库连接池这类全应用共用的基础设施。

业务服务不应随意设为全局。

`BookingsService` 使用 `RoomsService` 时，业务模块之间的依赖关系更重要。

在 `BookingsModule` 里明写出 `imports: [RoomsModule]`，读代码的人能直接看到业务依赖。

本例最终保留 `@Global()`，并恢复根模块对 `LoggerModule` 的那一次导入。

## 模块再导出为什么危险

`exports` 里除了 Provider，也可以写另一个模块。

这叫作模块再导出。

假设新增一个报表模块，它只导入 `BookingsModule`，却要注入 `RoomsService`。

`meeting-api/src/modules/reports/reports.service.ts`

```ts
import { Injectable } from '@nestjs/common';
import { RoomsService } from '../rooms/rooms.service.js';

@Injectable()
export class ReportsService {
  constructor(private readonly rooms: RoomsService) {}

  roomCount(): number {
    return this.rooms.list().length;
  }
}
```

上面这段报表服务只依赖 `RoomsService`，没有创建会议室数组。

`meeting-api/src/modules/reports/reports.module.ts`

```ts
import { Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/bookings.module.js';
import { ReportsService } from './reports.service.js';

@Module({
  imports: [BookingsModule],
  providers: [ReportsService],
})
export class ReportsModule {}
```

启动后，Nest 会报告 `ReportsService` 无法解析 `RoomsService`。

原因不是 `BookingsModule` 内部有没有 `RoomsModule`。

原因是 `BookingsModule` 没有把 `RoomsModule` 再导出给它的导入方。

如果给 `BookingsModule` 增加一行：

```diff
 @Module({
   imports: [RoomsModule],
   providers: [BookingsService],
   exports: [BookingsService, RoomsModule],
 })
 export class BookingsModule {}
```

启动通过，`ReportsService` 也能拿到 `RoomsService`。

![BookingsModule 将 RoomsModule 再导出给 AppModule](../../assets/0204-1-reexport.svg)

*图 1-2：再导出会把下一层模块的 Provider 继续传出去；`ReportsModule` 不必直接写 `RoomsModule` 也能解析。来源：本教程自绘。*

这样写能少一行导入，却把真实依赖藏起来了。

打开 `ReportsModule` 时，你只看到 `BookingsModule`。

你必须继续追到 `BookingsModule`，才能发现 `RoomsService` 来自旁边的 `RoomsModule`。

再导出只适合封装基础设施的组合模块。

例如一个 `PersistenceModule` 统一导出数据库与事务管理器。

业务模块之间应直接写出自己使用的模块。

本例最后删除 `exports` 里的 `RoomsModule`。

在 `ReportsModule` 中补上 `imports: [BookingsModule, RoomsModule]`。

依赖关系重新变得可读。

## 本章小结

你现在可以把共用能力收进独立模块，并通过 `exports` 开放给需要的模块。

`@Global()` 只省掉重复的 `imports`，`exports` 仍不可少。

模块再导出可以把下一层能力继续传给导入方，但也会隐藏依赖来源。

下一章处理同一个问题：日志器怎样按环境切换控制台实现和文件实现。

## 参考链接

- [NestJS Modules](https://docs.nestjs.com/modules)
