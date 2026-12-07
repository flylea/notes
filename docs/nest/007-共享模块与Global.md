# 01.07 共享模块与 @Global

上一节把会议室装进了 `RoomsModule`。

现在加一个预订模块。

两个模块都要打日志。

如果每个模块都写一份日志服务，代码会重复。

这一节把日志服务抽成共享模块，再用 `@Global()` 省掉重复导入。

## 先抽一个日志模块

`meeting-api/src/common/logger.service.ts`

```ts
import { Injectable } from '@nestjs/common';

@Injectable()
export class LoggerService {
  log(message: string) {
    console.log(`[meeting-api] ${message}`);
  }
}
```

这段代码只有一个 `log()` 方法。

前缀先写死，后面讲配置时再拆出去。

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

这段里，`providers` 负责创建。

`exports` 负责开放。

只写 `providers`，别的模块看不到这个服务。

在 `RoomsService` 里注入它：

`meeting-api/src/rooms/rooms.service.ts`

```diff
 import { Injectable } from '@nestjs/common';
+import { LoggerService } from '../common/logger.service.js';

 @Injectable()
 export class RoomsService {
+  constructor(private readonly logger: LoggerService) {}
+
   findAll(): Room[] {
+    this.logger.log('查询会议室');
     return this.rooms;
   }
 }
```

## 两个模块各自导入

`meeting-api/src/rooms/rooms.module.ts`

```ts
import { Module } from '@nestjs/common';
import { LoggerModule } from '../common/logger.module.js';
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

`meeting-api/src/bookings/bookings.module.ts`

```ts
import { Module } from '@nestjs/common';
import { LoggerModule } from '../common/logger.module.js';
import { BookingsController } from './bookings.controller.js';
import { BookingsService } from './bookings.service.js';

@Module({
  imports: [LoggerModule],
  controllers: [BookingsController],
  providers: [BookingsService],
})
export class BookingsModule {}
```

上面两个模块都写了 `imports: [LoggerModule]`。

现在还能接受。

再加审批、通知、统计，每个模块都要补一行。

## 改成全局模块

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

`@Global()` 把模块标成全局。

它导出的 provider 在任何模块里都能注入。

原文里的做法是在模块类上加一行 `@Global()`：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a24dd6994bfc47ffabe70bbc8f88ce39~tplv-k3u1fbpfcp-watermark.image?)

`RoomsModule` 和 `BookingsModule` 可以删掉 `imports: [LoggerModule]`：

```diff
 @Module({
-  imports: [LoggerModule],
   controllers: [RoomsController],
   providers: [RoomsService],
   exports: [RoomsService],
 })
 export class RoomsModule {}
```

`AppModule` 仍要导入一次 `LoggerModule`。

全局模块要先被加载，后面的模块才能用。

## @Global 不替代 exports

把 `exports` 删掉，只留 `@Global()`：

```ts
@Global()
@Module({
  providers: [LoggerService],
})
export class LoggerModule {}
```

这段模块删掉 `exports` 后，在 `RoomsService` 里注入 `LoggerService` 会报错：

【预期输出】

```text
Nest can't resolve dependencies of the RoomsService (?).
Please make sure that the argument LoggerService at index [0]
is available in the RoomsModule module.
```

`@Global()` 只是省掉 `imports`。

它不会把没导出的 provider 变出来。

`exports` 仍然是必须的。

## 什么时候用，什么时候不用

适合用 `@Global()` 的对象很少：

- 日志
- 配置
- 数据库连接
- 全局过滤器依赖的工具

这些对象全项目都要用，重复导入没有意义。

业务服务不要设成全局。

`RoomsService` 被 `BookingsService` 使用，应该明确写 `imports`。

这样能看出模块之间的依赖方向。

全局模块用多了，某个服务从哪来会变得难查。

## 和前端的全局 Provider 对照

React 里可以把一个 Provider 放在根节点：

`web/src/main.tsx`

```tsx
<AuthProvider>
  <App />
</AuthProvider>
```

下面的组件都能通过 `useContext` 拿到它。

`@Global()` 类似：模块只在根模块导入一次，其他模块直接用。

类比的边界：React Context 传的是组件树里的值，Nest 全局模块传的是容器里的对象。

## 生命周期放在下一节

模块和 provider 还有创建、销毁的回调。

那部分内容单独放在 02.02，避免这一节同时讲两件事。

## 你现在能做什么

你能把重复使用的服务抽成模块，并用 `@Global()` 省掉重复导入。

你也知道 `@Global()` 不能替代 `exports`。

下一节看容器到底怎么创建对象，以及 provider 的几种写法。

## 参考链接

- [Nest Modules](https://docs.nestjs.com/modules)：模块导入、导出和全局模块。
- [Nest Lifecycle Events](https://docs.nestjs.com/fundamentals/lifecycle-events)：生命周期回调，下一节会用到。

<!-- chapter-nav:start -->
---

← [01.06 装进模块](./006-装进模块.md) · [返回教程目录](./README.md) · [01.08 对象是谁创建的](./008-依赖注入与单例.md) →
<!-- chapter-nav:end -->
