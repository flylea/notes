# 01.07 共享模块与 @Global

上一节请求 `zzz`，接口返回了 404。
终端却没有任何记录。

服务端出了错，自己看不见。
这一节先补上这块空白，再处理重复的配置。

## 给会议室服务加日志

`meeting-api/src/common/logger.service.ts`（新文件）

```ts
import { Injectable } from '@nestjs/common';

@Injectable()
export class LoggerService {
  log(message: string) {
    console.log(`[meeting-api] ${message}`);
  }
}
```

上面这个类只做一件事：往终端打印一行字，谁调用它都能留下记录。

打开 `meeting-api/src/rooms/rooms.service.ts`，改两个地方。

先导入 `LoggerService`，再声明构造器：

```diff
 import { Injectable, NotFoundException } from '@nestjs/common';
+import { LoggerService } from '../common/logger.service.js';

 export type Room = {
   id: string;
   name: string;
   floor: number;
 };

 @Injectable()
 export class RoomsService {
+  constructor(private readonly logger: LoggerService) {}
+
   private readonly rooms: Room[] = [
```

再给查询加一行记录：

```diff
   findAll(floor?: string): Room[] {
+    this.logger.log('查询会议室');
     if (!floor) {
```

`meeting-api/src/common/logger.module.ts`（新文件）

```ts
import { Module } from '@nestjs/common';
import { LoggerService } from './logger.service.js';

@Module({
  providers: [LoggerService],
  exports: [LoggerService],
})
export class LoggerModule {}
```

上面这个模块只做一件事：登记 `LoggerService`，再导出给别的模块使用。

`meeting-api/src/rooms/rooms.module.ts` 加两行：

```diff
 import { Module } from '@nestjs/common';
+import { LoggerModule } from '../common/logger.module.js';
 import { RoomsController } from './rooms.controller.js';

 @Module({
+  imports: [LoggerModule],
   controllers: [RoomsController],
```

保存后请求一次 `/rooms`。

【实测】终端多出一行：

```text
[meeting-api] 查询会议室
```

上面这行日志来自 `RoomsService`。

## 第二个模块也要日志

保存预订时，同样想留一条记录。

`meeting-api/src/bookings/bookings.service.ts`

```diff
 import { Injectable } from '@nestjs/common';
+import { LoggerService } from '../common/logger.service.js';
 import { RoomsService } from '../rooms/rooms.service.js';

 @Injectable()
 export class BookingsService {
   constructor(
     private readonly roomsService: RoomsService,
+    private readonly logger: LoggerService,
   ) {}

   create(input: { roomId: string; title: string }) {
+    this.logger.log(`创建预订：${input.roomId}`);
     const room = this.roomsService.findOne(input.roomId);
```

`meeting-api/src/bookings/bookings.module.ts` 也要加：

```diff
 import { Module } from '@nestjs/common';
+import { LoggerModule } from '../common/logger.module.js';
 import { RoomsModule } from '../rooms/rooms.module.js';

 @Module({
-  imports: [RoomsModule],
+  imports: [RoomsModule, LoggerModule],
```

保存后先查一次会议室，再创建一条预订。

【实测】终端两行：

```text
[meeting-api] 查询会议室
[meeting-api] 创建预订：a101
```

两行日志分别来自两个模块。

现在只有两个模块，多抄一行 `imports` 还能接受。
再加法务、审批和上传，每个模块都要抄同一行。

## 把 LoggerModule 标成全局

`meeting-api/src/common/logger.module.ts`

```diff
-import { Module } from '@nestjs/common';
+import { Global, Module } from '@nestjs/common';

+@Global()
 @Module({
```

只多两处：导入 `Global`，加一个装饰器。

`@Global()` 把模块的可见范围放大到整个应用。
两个功能模块里的 `LoggerModule` 可以删掉：

```diff
 // rooms.module.ts
-  imports: [LoggerModule],
```

```diff
 // bookings.module.ts
-  imports: [RoomsModule, LoggerModule],
+  imports: [RoomsModule],
```

保存后再请求一次，日志照常输出。

【实测】

```text
[meeting-api] 查询会议室
```

## 根模块仍需导入一次

`@Global()` 只放大可见范围。
它不会让模块自己进入启动扫描。

`meeting-api/src/app.module.ts` 仍然要导入 `LoggerModule`：

```ts
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { BookingsModule } from './bookings/bookings.module.js';
import { LoggerModule } from './common/logger.module.js';
import { RoomsModule } from './rooms/rooms.module.js';

@Module({
  imports: [LoggerModule, RoomsModule, BookingsModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

上面这段代码在根模块里导入一次 `LoggerModule`。
删掉 `imports` 里的 `LoggerModule`，启动会直接失败：

【实测】

```text
Nest can't resolve dependencies of the RoomsService (?).
Please make sure that the argument LoggerService at index [0]
is available in the RoomsModule module.
```

上面这段报错说明全局模块也要进入根模块的 `imports`。

## 什么时候用 @Global

只给基础设施模块加 `@Global()`，比如日志、配置和数据库连接。
这类模块整个应用都要用，又不承载业务规则。

业务模块不要用。
`RoomsService` 被 `BookingsModule` 使用，关系应该写在 `imports` 里。
写成全局后，删掉 `imports` 也能启动，读代码时看不出依赖从哪来。

![图 01.07-1 全局模块只让基础设施跨模块可见](../../assets/0107-1-global-scope.svg)

> **图 01.07-1** `@Global()` 放大可见范围，根模块仍要 import 一次。

## 检查点

- 两个模块都导入 `LoggerModule` 时，接口能打印日志
- 给 `LoggerModule` 加 `@Global()` 后，删掉功能模块的 `imports`，日志仍然输出
- 删掉 `AppModule` 的 `LoggerModule` 后，启动报 `UnknownDependenciesException`
- 你能说出为什么业务模块不该用 `@Global()`

<!-- chapter-nav:start -->
---

← [01.06 装进模块](06-装进模块.md) · [返回教程目录](../../README.md) · [01.08 对象是谁创建的](08-依赖注入与单例.md) →
<!-- chapter-nav:end -->
