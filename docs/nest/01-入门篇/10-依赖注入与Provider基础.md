# 依赖注入与 Provider 基础

第 9 章的控制器没有写 `new RoomsService()`。

它只在构造器里声明需要 `RoomsService`，Nest 启动时就把它需要的对象创建并传了进来。

这个机制叫依赖注入。

这一章会拆开构造器注入的过程，再给 `RoomsService` 加入一个自定义配置对象。

## 容器怎样把 Service 传给控制器

当前控制器中的构造器是：

```ts
constructor(private readonly roomsService: RoomsService) {}
```

这段构造器同时完成了依赖声明和字段保存。

TypeScript 会编译成给 `roomsService` 赋值的构造器参数，并配合装饰器元数据保留参数类型。

应用启动时，Nest 的依赖注入容器读取参数类型 `RoomsService`。

容器把这个类当作 token，也就是查找 Provider 的键。

它在当前模块的 `providers` 中找到 `RoomsService`，创建实例并缓存，再把实例传给控制器构造器。

`RoomsModule` 中对应的登记是：

```ts
providers: [RoomsService]
```

上面这种简写表示 token 和实现类都是 `RoomsService`。

控制器拿到的是容器里的实例，不是控制器自己临时创建的对象。

如果代码写成 `private readonly roomsService = new RoomsService()`，构造器注入就不存在了。

手工创建还会绕过容器对依赖的处理，`RoomsService` 构造器需要其他对象时也要由你手动准备。

![模块登记、容器创建并注入 RoomsService](../assets/0201-1-provider-map.svg)

*图 10-1：模块只登记 Provider，容器负责创建和缓存实例，再把 `RoomsService` 注入 `RoomsController`；图中额外的日志服务只用于演示下一层依赖；来源：本教程自绘。*

Provider 默认在同一个模块上下文中共享一个实例。

一次请求里创建会议室，下一次请求马上还能查到，就是因为这两次请求调用了同一个 `RoomsService` 实例。

这个实例会一直存活到应用关闭。

不要把某位用户的登录态或一次请求的临时数据放进单例 Service，否则下一次请求会看到上一次留下的值。

请求自己的数据应通过方法参数传入。

## 为什么配置对象需要一个显式 token

给会议室增加一条业务规则：一间会议室最多容纳 50 人。

上限属于服务配置，不应该写死在控制器里。

先在 `rooms.service.ts` 中定义一个配置类型和一个 Symbol token：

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

这段代码导出了一个 `Symbol` 和一个普通类型。

`Symbol('ROOMS_OPTIONS')` 创建一个运行时唯一的值，适合作为 Provider token。

`RoomsOptions` 是 TypeScript 类型，编译成 JavaScript 后会被擦除。

如果把 `RoomsOptions` 直接写在构造器参数上，Nest 运行时看不到这个类型，无法按它查找 Provider。

所以构造器用 `@Inject()` 显式写出 token：

```ts
export class RoomsService {
  constructor(
    @Inject(ROOMS_OPTIONS) private readonly options: RoomsOptions,
  ) {}

  private readonly rooms: Room[] = [
    { id: 'r1', name: '青松厅', capacity: 8, status: 'available' },
    { id: 'r2', name: '海风厅', capacity: 12, status: 'available' },
    { id: 'r3', name: '远山厅', capacity: 6, status: 'maintenance' },
  ];
```

`@Inject(ROOMS_OPTIONS)` 告诉容器：这个参数要用 `ROOMS_OPTIONS` 对应的 Provider。

`options` 的 TypeScript 类型仍然由 `RoomsOptions` 描述，运行时查找只依赖 Symbol。

再在 `create()` 中检查容量上限：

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

这段创建逻辑把控制器无法知道的业务上限放进了 Service。

输入超过上限时，Service 抛出 400，具体上限来自注入的配置对象。

图里的两条路径对应了目前项目里的两种依赖查找方式：

![类 token 与 Symbol token 的依赖查找](../assets/0110-1-di-token.svg)

*图 10-2：类名默认作为 token；`RoomsOptions` 这类只在 TypeScript 中存在的类型需要显式 `@Inject(ROOMS_OPTIONS)`，再匹配 `provide` 中相同的 Symbol；来源：本教程自绘。*

## 用 useValue 注册配置对象

打开 `src/rooms/rooms.module.ts`，在 `providers` 中登记配置对象：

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

这个配置对象的登记分成两部分。

`provide` 写查找键 `ROOMS_OPTIONS`，`useValue` 直接提供一个已经存在的对象。

容器不会重新创建这个对象，注入给 `RoomsService` 时原样交出。

`RoomsService` 和 `ROOMS_OPTIONS` 必须在同一个模块可见范围内。

控制器不需要知道上限来自哪里，它继续检查单条请求的字段格式，再调用 Service。

## Provider 不只是带 @Injectable 的类

Provider 是容器能根据 token 取得的值的统称。

类可以注册成 Provider，普通对象也可以通过 `useValue` 注册。

目前项目里已经出现两种写法：

```ts
providers: [
  RoomsService,
  {
    provide: ROOMS_OPTIONS,
    useValue: { maxCapacity: 50 },
  },
]
```

上面的 `RoomsService` 是类 Provider 的简写，等价于 `{ provide: RoomsService, useClass: RoomsService }`。

`useValue` 已经提供了一个值，容器不再调用构造函数。

后续如果要把某个类替换成另一个实现，可以使用 `useClass`。

如果对象需要读取配置或经过计算才能创建，可以使用 `useFactory`。

这些写法和 `useExisting`、异步 Provider 会在 [Provider 的四种配方与异步 Provider](../02-进阶篇/01-模块与配置/02-Provider的四种配方与异步Provider.md) 中展开。

## 验证配置注入和业务上限

重新启动开发进程，让模块重新创建服务和配置对象。

创建一间容量为 10 的会议室：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -d '{"name":"星河厅","capacity":10}'
```

结果仍然是 201，新会议室的编号为 `r4`，说明 Service 已经从容器取得配置对象。

创建一间容量为 51 的会议室：

```bash
curl -i -X POST http://localhost:3000/rooms \
  -H 'content-type: application/json' \
  -d '{"name":"巨幕厅","capacity":51}'
```

结果中的状态码和响应体为：

```text
HTTP/1.1 400 Bad Request
Content-Type: application/json; charset=utf-8

{"message":"capacity 不能超过 50","error":"Bad Request","statusCode":400}
```

控制器本身只检查容量是正整数。

51 能通过格式检查，随后在 Service 中触发业务上限。

把请求容量改成不超过 50 的数字，再次发送就能创建成功。

## 依赖找不到时先看 token

删掉 `ROOMS_OPTIONS` 的 `useValue` Provider，再启动应用，会看到：

```text
ERROR [ExceptionHandler] UnknownDependenciesException [Error]:
Nest can't resolve dependencies of the RoomsService (?).
Please make sure that the argument Symbol(ROOMS_OPTIONS) at index [0]
is available in the RoomsModule module.
```

报错中的 `Symbol(ROOMS_OPTIONS)` 是构造器要查找的 token，`RoomsModule` 是查找上下文。

恢复办法是把 `{ provide: ROOMS_OPTIONS, useValue: { maxCapacity: 50 } }` 加回同一个模块的 `providers`。

两个不同文件分别写 `Symbol('ROOMS_OPTIONS')`，打印出来的描述相同，实际值却不相等。

`@Inject()` 和 `provide` 必须引用同一个导出常量，容器才能把两者匹配起来。

容器只在启动阶段检查依赖图。

依赖缺失会阻止应用启动，不需要等到请求到达控制器才暴露问题。

## 本章小结

现在你能解释 `RoomsController` 为什么不用 `new RoomsService()`，以及 `RoomsService` 怎样取得 `ROOMS_OPTIONS` 配置对象。

类名可以直接作为 token，接口和普通类型需要显式 token 与 `@Inject()`。

Provider 默认由容器创建并共享，`useValue` 直接提供一个已有对象。

业务上限已经由 Service 检查，但当前失败响应仍由 Nest 内置异常自动生成。

下一章会继续区分不同失败类型，理解内置 HTTP 异常的结构和作用范围。

## 参考链接

- [NestJS Dependency injection](https://docs.nestjs.com/fundamentals/dependency-injection)
- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Modules](https://docs.nestjs.com/modules)
- [TypeScript Decorators](https://www.typescriptlang.org/docs/handbook/decorators.html)
