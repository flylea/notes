# 第 14 章 依赖注入：容器、token 与依赖图

Controller 需要 Service，Service 可能需要数据库客户端、配置对象或另一个 Service。如果每个类都在内部 `new` 依赖，替换实现、共享实例和测试配置都会变困难。NestJS 用 Module 登记一组对象，用依赖注入把对象交给需要它的类。

![Provider 的登记与注入关系](../../assets/0201-1-provider-map.svg)

*图 1：Provider 在 Module 中登记，NestJS 容器按照构造器参数解析依赖并注入。*

## 容器如何解析依赖

NestJS 启动时会建立一张依赖关系图。它读取每个类的构造函数参数类型，在所属模块的 Provider 中找到对应 token，递归创建依赖对象，最后把实例传给构造函数。这个过程由容器完成，业务代码不需要写服务定位器。

默认作用域下，一个 Provider 在应用内只有一个实例，作用域为单例。它适合保存数据库客户端、配置和日志器这类共享对象。不要把某个用户的登录态或一次请求的临时数据放进单例 Service；那会让请求之间互相覆盖。请求级状态放在方法参数或请求上下文里，单例 Service 只保存共享依赖。

当某个 Provider 没有登记，启动日志会给出类似错误：

```text
Nest can't resolve dependencies of the RoomsController (?). Please make sure that the argument RoomsService at index [0] is available in the RoomsModule context.
```

恢复办法是检查 `RoomsModule` 的 `providers` 是否包含 `RoomsService`，或者检查 Controller 是否误放进了没有导入该 Provider 的另一个模块。改了模块文件后重启开发进程，确认依赖图重新生成。

依赖注入也支持显式 token。接口在 TypeScript 编译后会消失，不能作为运行时 token；当 Provider 不是具体类时，可以用字符串或 `Symbol`：

```ts
import { Inject, Injectable } from '@nestjs/common';

export const ROOM_REPOSITORY = Symbol('ROOM_REPOSITORY');

@Injectable()
export class RoomsService {
  constructor(@Inject(ROOM_REPOSITORY) private readonly repository: RoomRepository) {}
}
```

模块里用 `{ provide: ROOM_REPOSITORY, useClass: MemoryRoomRepository }` 注册。这样 Service 依赖的是“能读写会议室的对象”，切换实现时不需要改业务方法。第 93 章会用同样的办法注入 Prisma 8 客户端。

## 依赖注入发生在哪一步

`RoomsController` 的构造器只有一行：

```ts
constructor(private readonly roomsService: RoomsService) {}
```

TypeScript 会生成构造器参数类型元数据。

NestJS 读取参数类型 `RoomsService`，把它当作依赖 token。

容器在 `RoomsModule` 的 `providers` 里找到 `RoomsService`，先创建它，再调用 `new RoomsController(service)`。

因此你不应该写：

```ts
private readonly roomsService = new RoomsService();
```

手工创建会得到一个新的 Service 实例，与容器里的单例不是同一个。

它也不会读取 Service 自己声明的数据库、配置或日志依赖。

如果确实需要由工厂函数创建，使用自定义 Provider，而不是在构造字段里偷偷 `new`。

![控制器通过构造函数取得服务，服务和控制器都在模块作用域内登记](../../assets/03-provider-map.png)

*图 01.04-2：构造器参数声明依赖，Module 的 providers 提供实例；跨模块使用还要经过 exports 与 imports。*

## Provider 是什么

`@Injectable()` 标记的类、`useValue` 提供的普通对象、`useFactory` 创建的实例，在 NestJS 里都叫 Provider。Provider 由容器创建和管理，类默认是单例：同一个模块上下文里，多次注入得到同一个实例。

```ts
@Injectable()
export class BookingsService {
  constructor(private readonly roomsService: RoomsService) {}
}
```

构造器参数 `private readonly roomsService: RoomsService` 同时完成了两件事。

它声明依赖，并把实例保存为字段。

TypeScript 的类型信息在编译后消失。

NestJS 依赖 `emitDecoratorMetadata` 或显式 `@Inject()` 找到运行时 token。

因此 `tsconfig` 里必须保留装饰器元数据。

## 用 token 选择 Provider

类本身可以作为 token，但接口在运行时不存在。数据库客户端、第三方 SDK 或测试替身适合使用字符串或 `Symbol`：

```ts
export const ROOM_REPOSITORY = Symbol('ROOM_REPOSITORY');

@Injectable()
export class RoomsService {
  constructor(@Inject(ROOM_REPOSITORY) private readonly repository: RoomRepository) {}
}
```

模块里用 `{ provide: ROOM_REPOSITORY, useClass: PrismaRoomRepository }` 或 `useFactory` 绑定真实实现。

`useClass` 适合可替换的实现。

`useFactory` 适合需要读取配置并创建客户端的对象。

`useValue` 适合配置常量或已经存在的实例。

## 依赖图与失败边界

启动时 NestJS 会构建依赖图。

某个 Provider 没登记、模块没导入、token 写错，应用会直接启动失败。

启动日志会打印需要解析的依赖名。

循环依赖会让依赖图无法排序。

应优先把公共逻辑抽到第三个模块，而不是滥用 `forwardRef()`。

Provider 默认单例，不要在单例里保存请求级数据。

当前用户、requestId、事务对象属于一次请求或一次事务。

它们应通过参数传递，或使用 `AsyncLocalStorage` 这类请求作用域机制。

## `@Module()` 的四个核心字段

一个模块装饰器可以接收四类主要配置：

```ts
@Module({
  imports: [DatabaseModule],
  controllers: [RoomsController],
  providers: [RoomsService, RoomPolicy],
  exports: [RoomsService],
})
export class RoomsModule {}
```

`imports` 列出当前模块需要使用的其他模块。

`controllers` 列出当前模块拥有的 HTTP 入口。

`providers` 列出当前模块能够创建和注入的对象。

`exports` 列出当前模块愿意给其他模块使用的 Provider。

四个字段各自有明确方向，不要互相替代。

只在 `providers` 中登记不会让其他模块自动看见。

只在 `exports` 中写类名而不在 `providers` 中登记，也不会凭空创建实例。

只有在 `controllers` 中登记，HTTP 路由才会成为应用的一部分。

### 模块边界示意

假设 `BookingsModule` 要调用 `RoomsService` 检查会议室状态：

```text
BookingsModule
  imports: RoomsModule
  providers: BookingsService
             |
             v
        RoomsModule
          providers: RoomsService
          exports:   RoomsService
```

依赖方向从使用方指向提供方。

`RoomsModule` 不需要知道 `BookingsModule` 的存在。

如果两边互相 import，依赖图就出现了环。

先把模块关系画成有向图，再决定是否抽公共模块，比启动失败后再猜更省时间。

## 为什么接口要用 token

下面的 Service 看起来依赖一个接口：

```ts
interface RoomRepository {
  findById(id: string): Promise<Room | null>;
}

@Injectable()
export class RoomsService {
  constructor(private readonly repository: RoomRepository) {}
}
```

这段代码在 TypeScript 层可以编译。

但接口在 JavaScript 运行时被完全擦除。

NestJS 只能看到构造函数参数没有可用的运行时类型，启动时会无法解析。

解决方案有三种：

1. 使用抽象类作为 token；
2. 使用字符串或 `Symbol` 并配合 `@Inject()`；
3. 直接依赖具体类，由具体类承担接口职责。

抽象类方案：

```ts
export abstract class RoomRepository {
  abstract findById(id: string): Promise<Room | null>;
}
```

在 TypeScript 中抽象类既描述形状，又保留运行时构造函数。

它因此可以直接作为 token。

Symbol 方案可以避免两个包使用相同字符串造成冲突：

```ts
export const ROOM_REPOSITORY = Symbol('ROOM_REPOSITORY');

constructor(
  @Inject(ROOM_REPOSITORY)
  private readonly repository: RoomRepository,
) {}
```

`@Inject()` 里的 token 必须与 `provide` 完全相同。

两个文件名都写了 `Symbol('ROOM_REPOSITORY')` 也不相等。

Symbol 描述虽然相同，实例仍不同。

所以要导出并复用同一个常量。

## 从启动错误反推依赖图

如果日志提示：

```text
BookingsService can't resolve dependencies of RoomsService
```

按下面顺序检查：

1. `RoomsService` 是否真的登记在某个模块的 `providers`；
2. 它所在的模块是否出现在 `BookingsModule` 的 `imports`；
3. `RoomsModule` 是否在 `exports` 中包含 `RoomsService`；
4. 是否存在循环依赖；
5. 是否写错了自定义 token；
6. 是否把 Provider 只放进了另一个无关模块。

模块依赖图是静态结构。

应用还没开始接受请求，容器就已经知道谁依赖谁。

因此“接口偶尔 500”和“应用根本启动不了”是两类不同层次的问题。

前者通常是运行时业务或外部服务失败。

后者往往是模块、Provider 或配置装配失败。

先分清这两类，再看日志位置，能少走很多弯路。

## 一个模块的解析顺序

容器解析依赖时遵循“先满足依赖，再创建使用者”的顺序。

假设 `BookingsModule` 导入 `RoomsModule`，`BookingsService` 注入 `RoomsService`：

```text
AppModule
  -> BookingsModule
       imports: RoomsModule
       providers: BookingsService
                    |
                    v
                  RoomsModule
                    providers: RoomsService
                    exports: RoomsService
```

解析过程可以按下面理解：

1. 读取 `AppModule.imports`，建立模块图；
2. 进入 `BookingsModule`，发现它依赖 `RoomsModule`；
3. 先解析 `RoomsModule` 导出的 `RoomsService`；
4. 创建 `BookingsService` 时把 `RoomsService` 实例传进构造器；
5. 所有模块装配成功后，才开始注册路由并监听端口。

这就是依赖问题会在启动阶段暴露的原因。

模块文件里的 `import` 语句只是让 JavaScript 能引用类定义。

容器是否需要这个类，由 `@Module()` 元数据决定。

只写了 `import { RoomsService } from ...`，但没有放进 `imports`、`providers` 或 `exports`，容器不会自动扫描并登记它。

反过来，Node.js 能运行文件也不代表依赖图完整。

模块图的错误要在启动时修，运行时的业务异常则留给 Service。

## 本章小结

读完并跑过本章示例后，你应该能读懂 Provider token、依赖图和容器解析错误。

需要记住的边界是：构造函数参数名不会自动成为注入 token。

## 参考链接

- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Modules](https://docs.nestjs.com/modules)
- [NestJS Dependency Injection](https://docs.nestjs.com/fundamentals/dependency-injection)
- [NestJS Custom Providers](https://docs.nestjs.com/fundamentals/custom-providers)
- [NestJS Module Reference](https://docs.nestjs.com/fundamentals/module-ref)
- [Dependency injection](https://docs.nestjs.com/fundamentals/dependency-injection)：构造器注入、属性注入，以及 `useClass`、`useValue`、`useFactory`、`useExisting`。
- [Injection scopes](https://docs.nestjs.com/fundamentals/provider-scopes)：单例、请求作用域和瞬态作用域。
