# Module 与 Provider

上一章把所有 Controller 和 Service 都登记在 `AppModule` 中。

会议室功能继续增加以后，根模块会混入用户、预订、日志等对象。

这一章先给会议室建立独立模块，再把容量上限改成一个可注入的配置 Provider。

## 为什么需要 RoomsModule

当前 `src/app.module.ts` 直接登记了 `RoomsController` 和 `RoomsService`。

这两个对象只处理会议室。

把它们放进 `RoomsModule` 以后，根模块只需要知道“应用导入了会议室模块”。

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

上面的模块声明中，`controllers` 登记 HTTP 入口。

`providers` 登记容器可以创建和注入的对象。

`exports` 声明哪些 Provider 可以被其他模块使用。

`RoomsService` 先导出，后面的预订模块需要查询会议室时可以直接注入。

Controller 不放进 `exports`，因为其他模块不应该直接调用 HTTP 控制器。

打开 `src/app.module.ts`，改成：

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

上面的根模块通过 `imports` 引入 `RoomsModule`。

应用启动时，Nest 从 `AppModule` 进入 `RoomsModule`，再读取其中的 Controller 和 Provider。

如果忘记把 `RoomsModule` 放进 `imports`，应用仍然可以启动，但 `/rooms` 会返回 404。

因为路由表里没有扫描到 `RoomsController`。

![参考教程中的 Module 组织方式](../assets/nest-ref/df25a7e6237f.png)

*图 1：Controller、Service 和配置对象按业务收进 Module，根模块通过导入关系找到它们；来源：《Nest 通关秘籍》相关章节示意图。*

## Provider 是 token 与值的对应关系

Provider 是容器可以按 token 查找并注入的对象。

类可以成为 Provider，普通对象和工厂结果也可以。

`RoomsService` 的简写是：

```ts
providers: [RoomsService]
```

上面的简写等价于下面的完整写法：

```ts
providers: [
  {
    provide: RoomsService,
    useClass: RoomsService,
  },
]
```

上面的 Provider 对象中，`provide` 指定查找用的 token。

`useClass` 指定容器要实例化的类。

简写形式把 token 和实现类都设为 `RoomsService`。

Controller 构造器中的参数类型也是 `RoomsService`，所以容器可以直接按类找到它。

除了 `useClass`，常见的还有 `useValue` 和 `useFactory`：

```ts
{
  provide: ROOMS_OPTIONS,
  useValue: { maxCapacity: 50 },
}
```

上面的 `useValue` 直接提供一个已经存在的值，容器不会调用构造函数。

```ts
{
  provide: ROOMS_OPTIONS,
  useFactory: () => ({ maxCapacity: 50 }),
}
```

`useFactory` 调用函数得到值，适合根据环境变量或其他 Provider 计算结果。

当前项目先用 `useValue`。

## 配置对象为什么需要显式 token

会议室容量上限 50 现在写在 `RoomsService.create()` 中。

上限属于服务配置，后续不同环境可能需要调整。

先在 `src/rooms/rooms.service.ts` 中定义配置类型和 token：

```ts
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

export const ROOMS_OPTIONS = Symbol('ROOMS_OPTIONS');

export type RoomsOptions = {
  maxCapacity: number;
};
```

上面的 `Symbol('ROOMS_OPTIONS')` 每次调用都会创建一个唯一值。

因此它适合作为 token，也避免和其他字符串名称冲突。

`RoomsOptions` 是 TypeScript 类型。

TypeScript 编译成 JavaScript 后，类型会被擦除。

容器运行时看不到 `RoomsOptions`，所以不能把类型本身当作查找键。

在 `RoomsService` 构造器中显式写出 token：

```ts
@Injectable()
export class RoomsService {
  constructor(
    @Inject(ROOMS_OPTIONS) private readonly options: RoomsOptions,
  ) {}

  private readonly rooms: Room[] = [
    { id: 'r1', name: '青松厅', capacity: 8, status: 'available' },
    { id: 'r2', name: '海风厅', capacity: 12, status: 'available' },
    { id: 'r3', name: '远山厅', capacity: 6, status: 'maintenance' },
  ];
  private nextId = 4;
```

`@Inject(ROOMS_OPTIONS)` 告诉容器：这个参数使用 `ROOMS_OPTIONS` 对应的 Provider。

属性的 TypeScript 类型仍然是 `RoomsOptions`，用于帮助代码检查。

运行时查找只依赖 Symbol token。

再把 `create()` 中写死的 50 换成配置值：

```ts
  create(input: CreateRoomInput): Room {
    if (input.capacity > this.options.maxCapacity) {
      throw new BadRequestException(
        `capacity 不能超过 ${this.options.maxCapacity}`,
      );
    }

    const room: Room = {
      id: `r${this.nextId++}`,
      name: input.name,
      capacity: input.capacity,
      status: 'available',
    };
    this.rooms.push(room);
    return room;
  }
```

上面的 Service 现在从注入的配置对象读取上限。

Controller 不需要知道上限来自哪里。

![类 token 与 Symbol token 的依赖查找](../assets/0110-1-di-token.svg)

*图 2：类名默认作为 token；只在 TypeScript 中存在的类型需要显式 token，`@Inject()` 与 `provide` 必须匹配。*

## 用 useValue 提供配置对象

回到 `src/rooms/rooms.module.ts`，在 `providers` 中登记配置：

```ts
import { Module } from '@nestjs/common';
import { RoomsController } from './rooms.controller.js';
import { ROOMS_OPTIONS, RoomsService } from './rooms.service.js';

@Module({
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

上面的配置对象分成两部分。

`provide` 是查找键 `ROOMS_OPTIONS`。

`useValue` 是实际注入给 Service 的对象。

容器收到 `useValue` 后直接保存这个对象，不重新构造它。

`RoomsService` 和 `ROOMS_OPTIONS` 必须在同一模块的可见范围内。

`RoomsService` 现在同时依赖类 Provider 和 Symbol Provider。

## 模块怎样控制可见范围

一个模块的 Provider 默认只在自己的模块内可见。

其他模块想在构造器中注入 `RoomsService`，需要满足两个条件。

第一，`RoomsModule` 在 `exports` 中导出 `RoomsService`。

第二，使用它的模块在 `imports` 中导入 `RoomsModule`。

只在 `RoomsModule` 的 `providers` 中登记，不会自动变成全局 Provider。

后面编写会议室预订模块时，会通过导入 `RoomsModule` 来使用 `RoomsService`。

`exports` 只影响 Provider 的可见性，不会导出 Controller 的路由。

路由仍由当前应用扫描到的所有 Controller 共同组成。

## 验证配置注入和业务上限

重新启动开发进程，让模块重新创建 Service 和配置对象。

创建容量为 10 的会议室：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -d '{"name":"星河厅","capacity":10}'
```

返回 201 和新会议室对象，说明 Service 已经从容器取得配置。

容量为 51 时：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -d '{"name":"巨幕厅","capacity":51}'
```

上面的请求通过 Controller 的格式检查。

Service 抛出 `BadRequestException`，响应为：

```text
HTTP/1.1 400 Bad Request
Content-Type: application/json; charset=utf-8

{"message":"capacity 不能超过 50","error":"Bad Request","statusCode":400}
```

把配置对象中的 50 改成 40，保存并等待应用重启。

同一请求返回的错误信息会变成 40。

这说明 Controller 没有写死上限，业务规则来自注入的配置。

## 模块或 Provider 缺失时怎样恢复

删掉 `ROOMS_OPTIONS` 的 Provider，再启动应用，会出现：

```text
ERROR [ExceptionHandler] UnknownDependenciesException [Error]:
Nest can't resolve dependencies of the RoomsService (?).
Please make sure that the argument Symbol(ROOMS_OPTIONS) at index [0]
is available in the RoomsModule module.
```

报错中的 `Symbol(ROOMS_OPTIONS)` 是构造器要查找的 token。

`RoomsModule` 是查找上下文。

恢复办法是在同一个模块的 `providers` 中加入：

```ts
{
  provide: ROOMS_OPTIONS,
  useValue: { maxCapacity: 50 },
}
```

两个文件分别写 `Symbol('ROOMS_OPTIONS')`，打印出来的描述相同，实际值却不相等。

`@Inject()` 和 `provide` 必须引用同一个导出常量。

应用启动成功但请求 `/rooms` 返回 404 时，检查根模块的 `imports` 是否包含 `RoomsModule`。

模块没有导入根模块，Controller 就不会进入当前应用的路由表。

## Provider 和 Module 现在分别负责什么

Provider 回答“容器怎样取得一个可注入的值”。

Module 回答“哪些 Controller 和 Provider 属于同一组，以及哪些 Provider 对其他模块可见”。

构造器注入把 Provider 和消费者连接起来。

依赖缺失会在启动阶段暴露，不需要等到请求到来才发现。

当前会议室模块已经拥有 Controller、Service 和配置对象。

业务对象可以独立测试和复用，模块边界也已经建立。

下一章开始在请求进入 Controller 前检查访问资格。

## 本章小结

现在会议室相关对象都收进 `RoomsModule`，根模块只负责导入它。

`controllers` 登记路由，`providers` 登记容器对象，`exports` 控制其他模块能否使用 Provider。

类名可以直接作为 token。

配置值使用显式 Symbol token，通过 `@Inject()` 和 `useValue` 连接。

模块漏导入时请求返回 404，Provider 漏登记时应用启动失败。

下一章加入 Guard，决定请求能不能进入 Controller handler。

## 参考链接

- [NestJS Modules](https://docs.nestjs.com/modules)
- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Custom providers](https://docs.nestjs.com/fundamentals/custom-providers)
- [NestJS Dependency injection](https://docs.nestjs.com/fundamentals/dependency-injection)
