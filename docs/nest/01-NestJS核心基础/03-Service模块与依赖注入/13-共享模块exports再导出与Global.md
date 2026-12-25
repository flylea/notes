# 第 13 章 共享模块、exports、再导出与 @Global

## 配置对象与导出边界

配置应通过 `ConfigService` 或专用配置对象注入，不要在业务类里到处读取 `process.env`。

环境变量在应用启动时读取并校验，缺失或格式错误应尽早失败。

不同环境的数据库地址、Redis 地址、JWT 密钥只通过配置模块提供。

配置模块可以 `isGlobal: true`。

业务代码仍只依赖它需要的配置键或强类型配置对象，不把整个环境对象传来传去。

导出 Provider 时要考虑生命周期。

数据库和 Redis 客户端应在所属模块中实现关闭钩子。

业务模块不要直接持有连接或自己创建连接。

应用收到 SIGTERM 时，容器会调用销毁钩子。

连接池和 Redis 才能正确关闭。

理解模块、Provider、依赖注入和生命周期四者的关系。

后面的 Guard、Pipe、Interceptor 也由同一个容器管理。

## 导入模块后能拿到什么

导入另一个模块不会自动拿到它的全部 Provider。

只能拿到对方 `exports` 中的 token。

```ts
@Module({
  providers: [RoomsService, PrivateHelper],
  exports: [RoomsService],
})
export class RoomsModule {}
```

其他模块导入后只能注入 `RoomsService`。

`PrivateHelper` 仍然只在 `RoomsModule` 内部可见。

模块也可以重新导出自己导入的模块：

```ts
@Module({
  imports: [DatabaseModule],
  exports: [DatabaseModule],
})
export class PersistenceModule {}
```

这表示“使用 `PersistenceModule` 的模块也可以继续使用 `DatabaseModule` 导出的 Provider”。

再导出一层会让依赖方向变模糊。

如果多个业务模块都需要同一个底层能力，可以建立明确的共享模块。

![模块重新导出导入模块时，对外公开的是原模块的导出集合](../../assets/0204-1-reexport.svg)

*图 01.05-3：导出的是 token 的可见性；一个模块可以转交其他模块已经导出的能力，但不能扩大原模块未导出的范围。*

## 细讲：01.07 共享模块与 @Global

上一节把会议室装进了 `RoomsModule`。

现在加一个预订模块。

两个模块都要打日志。

如果每个模块都写一份日志服务，代码会重复。

这一节把日志服务抽成共享模块，再用 `@Global()` 省掉重复导入。

### 先抽一个日志模块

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

### 两个模块各自导入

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

### 改成全局模块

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

![](../../assets/p1-007-01.png)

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

### @Global 不替代 exports

把 `exports` 删掉，只留 `@Global()`：

```ts
@Global()
@Module({
  providers: [LoggerService],
})
export class LoggerModule {}
```

这段模块删掉 `exports` 后，在 `RoomsService` 里注入 `LoggerService` 会报错：


```text
Nest can't resolve dependencies of the RoomsService (?).
Please make sure that the argument LoggerService at index [0]
is available in the RoomsModule module.
```

`@Global()` 只是省掉 `imports`。

它不会把没导出的 provider 变出来。

`exports` 仍然是必须的。

### 什么时候用，什么时候不用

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

### 和前端的全局 Provider 对照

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

### 生命周期放在下一节

模块和 provider 还有创建、销毁的回调。

那部分内容单独放在 02.02，避免这一节同时讲两件事。


你能把重复使用的服务抽成模块，并用 `@Global()` 省掉重复导入。

你也知道 `@Global()` 不能替代 `exports`。

下一节看容器到底怎么创建对象，以及 provider 的几种写法。

## 细讲：02.04 模块再导出：exports 能不能转发

01.06 讲过：模块用 `exports` 开放 Provider。
`RoomsModule` 导出 `RoomsService`，`BookingsModule` 才能注入。

那模块本身能不能被导出？
如果 A 导入 B，B 又导入了 C，A 能不能顺带用到 C 的东西？

这一节用一个接口验证这件事。

![](../../assets/0204-1-reexport.svg)

先看普通模块导出的样子：

![](../../assets/p1-006-01.png)

`exports` 里写的是 provider。
导入方只要写对这个模块，就能拿到它。

### 先加一个用到 RoomsService 的接口

`meeting-api/src/app.controller.ts`

```ts
import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service.js';
import { RoomsService } from './rooms/rooms.service.js';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly rooms: RoomsService,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('health')
  health() {
    return { ok: true, roomCount: this.rooms.findAll().length };
  }
}
```

上面这个控制器多注入了一个 `RoomsService`。
`/health` 只读会议室数量。

### 只导入 BookingsModule

`meeting-api/src/app.module.ts`

```diff
 @Module({
-  imports: [
-    LoggerModule.forRoot({ prefix: '[meeting-api]' }),
-    RoomsModule,
-    BookingsModule,
-  ],
+  imports: [
+    LoggerModule.forRoot({ prefix: '[meeting-api]' }),
+    BookingsModule,
+  ],
   controllers: [AppController],
   providers: [AppService],
 })
```

`AppModule` 现在只认识 `BookingsModule`。
`BookingsModule` 自己导入过 `RoomsModule`。

启动看看。

`meeting-api/src/dev/inspect.ts`

```ts
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { AppController } from '../app.controller.js';

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: false,
});
console.log(app.get(AppController).health());
await app.close();
```

上面这个脚本直接调用控制器方法，不经过 HTTP。

执行：

```bash
pnpm build
node dist/dev/inspect.js
```

上面这两条命令先编译，再运行脚本。


```text
Nest can't resolve dependencies of the AppController (AppService, ?).
Please make sure that the argument RoomsService at index [1]
is available in the AppModule module.
```

上面这段报错说明：`BookingsModule` 导入的东西，不会自动传给 `AppModule`。

`BookingsModule` 确实 import 了 `RoomsModule`：

![](../../assets/p1-006-02.png)

但导入只对当前模块生效。
`AppModule` 站在外面，看不到这层关系。

### 让 BookingsModule 转发

`meeting-api/src/bookings/bookings.module.ts`

```diff
 @Module({
   imports: [RoomsModule],
   controllers: [BookingsController],
   providers: [BookingsService],
+  exports: [RoomsModule],
 })
```

`exports` 里可以写模块。
写进去以后，导入 `BookingsModule` 的一方，也能看到 `RoomsModule` 导出的 Provider。

再跑一次：

```bash
pnpm build
node dist/dev/inspect.js
```

上面这两条命令重新编译，再跑一次。


```text
{ ok: true, roomCount: 2 }
```

上面这行输出说明转发成功。

转发后，`AppModule` 不写 `RoomsModule` 也能注入：

![](../../assets/p1-006-03.png)

对象确实拿到了，但依赖链多了一跳。
看 `AppModule` 的文件，已经看不出 `RoomsService` 来自哪里。

### 转发的代价

看 `AppModule` 的 `imports`，只能看到 `BookingsModule`。
`RoomsService` 从哪来，要多跳一层才知道。

这和 `@Global()` 是同一类问题。
少写一行 `imports`，多一层看不见的依赖。

规则可以简单记：

- 基础设施模块可以转发，比如日志、配置
- 业务模块直接 import，关系写在当前文件里

验证完，把 `RoomsModule` 加回 `AppModule` 的 `imports`。
再删掉 `BookingsModule` 的 `exports`。
项目回到直接依赖的状态。


只导入 `BookingsModule` 时，`RoomsService` 解析不到。
在 `BookingsModule` 里写 `exports: [RoomsModule]`，依赖就能转发。
模块再导出和 `@Global()` 都会让依赖关系变模糊，业务模块优先把依赖写清楚。

下一节处理循环依赖：两个模块互相导入时，启动会报什么错。

## 本章小结

本章围绕“共享模块、exports、再导出与 @Global”展开，依次讲清：配置对象与导出边界、导入模块后能拿到什么。

## 参考链接

- [NestJS Modules](https://docs.nestjs.com/modules)
- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Custom Providers](https://docs.nestjs.com/fundamentals/custom-providers)
- [NestJS Module Reference](https://docs.nestjs.com/fundamentals/module-ref)
- [Nest Modules](https://docs.nestjs.com/modules)：模块导入、导出和全局模块。
- [Nest Lifecycle Events](https://docs.nestjs.com/fundamentals/lifecycle-events)：生命周期回调，下一节会用到。
- [Nest 模块](https://docs.nestjs.com/modules)：`exports` 和模块再导出。

---

← [第 12 章 Module 与项目结构](12-Module与项目结构.md) · [返回教程目录](../../README.md) · [第 14 章 依赖注入：容器、token 与依赖图](14-依赖注入容器token与依赖图.md) →
