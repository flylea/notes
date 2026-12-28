# 共享模块、exports、再导出与 Global

入门篇的会议室接口已经能完成增删改查。
现在项目里加入预订服务后，`RoomsService` 和 `BookingsService` 都需要记录日志。
如果两个类各自建一个日志器，前缀和输出方式很快会分叉。

我们希望它们使用同一个 `LoggerService`。
把 `LoggerService` 写进两个模块的 `providers` 会产生两个实例。
放到 `AppModule` 的 `providers` 里也不能直接给子模块使用，因为子模块只能看到自己模块和已导入模块导出的 Provider。

## 先把共享能力放进独立模块

模块导出 provider，另一个模块需要 `imports` 它才能用这些 provider。
先创建日志服务和日志模块。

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

`providers` 表示由当前模块登记并创建这个对象。
`exports` 表示允许导入当前模块的其他模块使用哪些 Provider。
只写 `providers` 时，`LoggerService` 仍然会被创建，但只有 `LoggerModule` 自己能注入它。

在 `RoomsModule` 中导入日志模块：

```ts
import { Module } from '@nestjs/common';
import { LoggerModule } from '../../common/logger.module.js';
import { RoomsController } from './rooms.controller.js';
import { RoomsService } from './rooms.service.js';

@Module({
  imports: [LoggerModule],
  controllers: [RoomsController],
  providers: [RoomsService],
  exports: [RoomsService],
})
export class RoomsModule {}
```

接着在 `RoomsService` 的构造器里声明这个依赖：

```ts
@Injectable()
export class RoomsService {
  constructor(private readonly logger: LoggerService) {}

  list() {
    this.logger.log('查询会议室');
    return this.rooms;
  }
}
```

构造器参数没有 `@Inject()`，因为 `LoggerService` 是真实的类。
TypeScript 编译时会把类引用写进 `design:paramtypes` 元数据，Nest 读到这个类后，就能用类本身作为 token 去查找 Provider。

![AaaModule 通过 exports 暴露 provider](../../assets/nest-ref/05e98aa0a4f4.png)

*图 1：`AaaModule` 在 `exports` 里声明要导出的 Provider。*

![BbbModule 通过 imports 接入 AaaModule](../../assets/nest-ref/6ac34b125853.png)

*图 2：另一个模块必须 `imports` 这个模块，才能注入它导出的 Provider。*

![BbbModule 注入 AaaService](../../assets/nest-ref/29344dde6f36.png)

*图 3：接入模块后，`BbbModule` 内的对象就可以注入 `AaaService`。*

现在再创建预订模块，也写一行 `imports: [LoggerModule]`。
Nest 会按模块上下文复用同一个单例实例，不会因为两个模块分别导入就创建两份日志器。
如果后面又增加审批、通知和统计模块，每一处仍然要显式写这行导入。

## 很多模块依赖它时，再考虑全局模块

如果这个日志模块被很多模块依赖，每次都 `imports` 会比较麻烦。
这时可以在模块上添加 `@Global()`：

```ts
import { Global, Module } from '@nestjs/common';
import { LoggerService } from './logger.service.js';

@Global()
@Module({
  providers: [LoggerService],
  exports: [LoggerService],
})
export class LoggerModule {}
```

然后把业务模块里的 `imports: [LoggerModule]` 去掉，应用仍然可以启动。
但根模块必须导入一次 `LoggerModule`：

```ts
@Module({
  imports: [LoggerModule, RoomsModule, BookingsModule],
})
export class AppModule {}
```

![把 AaaModule 声明为全局模块](../../assets/nest-ref/21bf68938517.png)

*图 4：加上 `@Global()` 后，其他模块不再逐个导入它。*

全局模块并不是加上装饰器就自动生效。
它仍然要先被根模块加载，之后其他模块才能直接注入它导出的 Provider。
如果漏掉根模块的 `imports`，启动会报：

```text
Nest can't resolve dependencies of the RoomsService
```

恢复方法是把 `LoggerModule` 加回根模块，或者恢复业务模块自己的 `imports`。
另一个常见误解是“加了 `@Global()` 就不用 `exports`”。
删掉 `exports: [LoggerService]` 后，即使模块是全局的，`RoomsService` 仍然拿不到日志器。
`@Global()` 只改变模块可见范围，不会把未导出的 Provider 暴露出去。

不过全局模块还是尽量少用，不然注入的很多 provider 都不知道来源，会降低代码的可维护性。
日志器、配置对象、数据库连接池这类全应用共用的基础设施适合做成全局模块。
`RoomsService` 和 `BookingsService` 这样的业务依赖应当留在业务模块的 `imports` 中，读代码的人才能直接看见依赖方向。

## 再导出会把依赖继续传出去

`exports` 里除了 Provider，也可以写另一个模块。
这叫作模块再导出。
假设报表模块只导入 `BookingsModule`，却需要注入 `RoomsService`：

```ts
@Module({
  imports: [BookingsModule],
  providers: [ReportsService],
})
export class ReportsModule {}
```

启动时 `ReportsService` 会报找不到 `RoomsService`。
原因不是 `BookingsModule` 内部有没有导入 `RoomsModule`，而是它没有把 `RoomsModule` 再导出给导入方。
给 `BookingsModule` 增加一行：

```ts
@Module({
  imports: [RoomsModule],
  providers: [BookingsService],
  exports: [BookingsService, RoomsModule],
})
export class BookingsModule {}
```

这样 `ReportsModule` 就能通过 `BookingsModule` 间接使用 `RoomsService`。
我不建议把它当成常规写法。
再导出会把下一层依赖继续暴露出去，报表模块的导入列表看起来只依赖预订模块，实际却拿到了会议室模块的 Provider。
一旦 `BookingsModule` 调整导出，`ReportsModule` 会跟着报错。
除非确实要把一组能力作为一个整体对外提供，否则让 `ReportsModule` 直接导入它真正依赖的模块，更容易排查。

日志共享的规则已经清楚了。
下一章继续看 Provider 的完整定义方式，以及 `useValue`、`useFactory` 和 `useExisting` 各自在什么场景下使用。
