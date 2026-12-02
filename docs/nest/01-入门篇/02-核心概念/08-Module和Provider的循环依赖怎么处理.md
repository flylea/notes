# 02.08 循环依赖：三层报错，三种修法

`RoomsService` 要统计房间占用，构造器注入了 `BookingsService`；`BookingsService` 创建预订时要校验房间，又注入 `RoomsService`。`pnpm start:dev` 起不来，依次出现三种报错：

```text
Nest can't resolve dependencies of the RoomsService (?)
Nest cannot create the module instance
ReferenceError: Cannot access 'BookingsService' before initialization
```

第一反应通常是加个 `forwardRef`。但三个报错分属三层：模块可见性、Nest 模块图、ESM 求值顺序。修法不一样，只改一处，另外两层照旧炸。

一句话：循环依赖先定位卡在哪一层，再决定是拆设计、换令牌，还是用 `forwardRef` 打欠条。

## 三层环，三种报错

Nest 启动时会把应用画成一张依赖图。图上的点有两种：模块和 Provider。线表示“谁需要谁”。图必须能排出先后顺序，一旦出现 `A → B → A`，容器就排不出来。

第一层是看不看得见。`BookingsService` 在 `BookingsModule` 里，`RoomsModule` 没 import 它，容器不允许注入。这还不算环，补一行 `imports` 能解决。

补完之后，两个模块互相 import，才真的成环。容器实例化模块时发现 A 等 B、B 等 A，谁也无法先完成，于是抛 `Nest cannot create the module instance`。

第三层发生在 Nest 之前。两个 `.ts` 文件互相 `import`，Node 执行 ESM 时按依赖顺序求值。`rooms.service.ts` 开始执行时，`bookings.service.ts` 里的类还处在暂时性死区，声明已经提升，但还没初始化。`emitDecoratorMetadata` 想读构造参数类型，读到未初始化绑定，直接 `ReferenceError`。

三层里只有第二层是 Nest 的循环依赖，另外两层是模块可见性和 JavaScript 求值顺序。这也是为什么同一个 `forwardRef` 有时有效、有时完全没用：它只作用于 Nest 的解析过程，管不了 ESM 的加载顺序。把它们混成一句“加 forwardRef”，就会出现改了这里、那里又炸的局面。排错时先看错误文本：`can't resolve dependencies` 查 imports 和 exports，`cannot create the module instance` 查模块环，`Cannot access` 查 ESM。

![图 02.08-1 循环依赖的三层报错](../../assets/0208-1-circular-layers.svg)

> **图 02.08-1** 可见性、模块图、ESM 求值分属三层，报错文本和修法都不同。

## Module 是盒子，Provider 是盒子里的工具

模块是 Nest 的边界单位。一个类加上 `@Module()`，声明四件事：`imports`、`controllers`、`providers`、`exports`。模块管的是谁能看见谁，像公司里的部门。

Provider 是交给容器托管的任何实例，不限于 Service。Repository、Guard、拦截器、`{ provide: 'DB', useValue: db }` 这样的值，都算。模块是盒子，Provider 是盒子里的工具。

所以循环依赖有两层是 Nest 能管的：两个 Service 的构造参数互相要对方，或者两个 Module 的 `imports` 互相指向对方。再加上 ESM 求值，一共三层。

这两层的解法也不同。Provider 层要处理“构造参数立即求值”，Module 层要处理“模块图不能有环”。同一个 `forwardRef`，写的位置不一样，作用范围也不一样。

## forwardRef 是欠条，不是拆环

`forwardRef` 接收一个返回类的函数：

```ts
forwardRef(() => RoomsService)
```

它不返回 `RoomsService`，返回的是一张欠条。容器先把欠条收下，等所有类都完成定义，再回调箭头函数，把真正的类取出来。环没有被删掉，只是从“立刻要”变成“等会儿要”，像取号排队，先拿号，叫到了再办事。

这就解释了为什么必须两边都写。只包一侧，另一侧解析构造参数时仍然立即求值，欠条还没到兑现的时候。也解释了模块和 Provider 用的不是同一个位置：

- Provider 构造参数：`@Inject(forwardRef(() => RoomsService))`
- Module 的 imports：`forwardRef(() => RoomsModule)`

一个写在参数装饰器里，一个写在模块元数据里。只改一处，另一层照旧报错。排查时把这两处都搜一遍，别只看 Service。

时序上还有一处容易忽略：`RoomsService` 的构造函数执行时，注入的 `BookingsService` 还没装配完。在构造函数里调用对方的方法，拿到的东西可能不完整。跨服务调用放业务方法里，最早放到 `onModuleInit` 之后。官方文档也提醒过，循环依赖下的实例化顺序不确定，不要写“A 一定先于 B”的代码。

## ESM 下要同时做两件事

欠条只在 Nest 容器里有效。ESM 在 Nest 启动之前就要求值模块，`forwardRef` 还没被容器调用，帮不上忙。

所以 ESM 项目要同时做两件事：让 Nest 的依赖图可以延迟解析，让 ESM 的模块图不存在运行时环。前者靠 `forwardRef`，后者靠 `import type` 和注入令牌。

先放一个两边都能 import 的令牌文件。它不依赖任何服务，所以不会参与环：

```ts
// src/contracts/tokens.ts
export const ROOMS_SERVICE = 'ROOMS_SERVICE';
export const BOOKINGS_SERVICE = 'BOOKINGS_SERVICE';
```

令牌代表能力，不绑定具体类。`BookingsService` 只认令牌，不认 `RoomsService` 这个类，ESM 就不需要为了构造参数去求值对方的模块。令牌用字符串还是 `Symbol` 都行，字符串在日志和报错里更好认。

服务侧，类引用只放在类型位置：

```ts
// src/bookings/bookings.service.ts（节选）
import { forwardRef, Inject, Injectable } from '@nestjs/common';
import type { RoomsService } from '../rooms/rooms.service.js';
import { ROOMS_SERVICE } from '../contracts/tokens.js';

@Injectable()
export class BookingsService {
  constructor(
    @Inject(forwardRef(() => ROOMS_SERVICE))
    private readonly roomsService: RoomsService,
  ) {}

  create(input: CreateBookingInput): Booking {
    this.roomsService.findOne(input.roomId);
    const booking = { id: randomUUID(), ...input };
    this.bookings.push(booking);
    return booking;
  }

  countActiveByRoom(roomId: string): number {
    return this.bookings.filter((item) => item.roomId === roomId).length;
  }
}
```

`RoomsService` 是镜面写法，`@Inject(forwardRef(() => BOOKINGS_SERVICE))`，少一个都不行。`import type` 只保留类型，编译后不会留下 `import` 语句，ESM 也就不会为了这个类型去加载对方模块。

模块层要额外做一次“令牌到实例”的映射：

```ts
@Module({
  imports: [forwardRef(() => RoomsModule)],
  controllers: [BookingsController],
  providers: [
    BookingsService,
    { provide: BOOKINGS_SERVICE, useExisting: BookingsService },
  ],
  exports: [BookingsService, BOOKINGS_SERVICE],
})
export class BookingsModule {}
```

`useExisting` 不造第二个实例，只把令牌指向容器里已经存在的 `BookingsService`。所以直接注入类和注入令牌的消费方共享同一份状态，不会出现两个服务各记一份。

`exports` 经常被漏。现在要 export 两样：类给类型和直接注入用，令牌给 `@Inject(TOKEN)` 用。`imports` 决定我能用什么，`exports` 决定别人能用我什么。两个模块都 export，对方的构造参数才解析得到。

## 两个方向都跑一遍

```bash
curl -s -X POST http://localhost:3000/api/v1/bookings \
  -H 'content-type: application/json' \
  -d '{"roomId":"room_404","userId":"usr_1"}'

curl -s http://localhost:3000/api/v1/rooms/room_9/occupancy
```

【预期输出】

```text
{"message":"Room room_404 not found","error":"Not Found","statusCode":404}
{"roomId":"room_9","activeBookings":2}
```

第一条 404 是 `RoomsService.findOne` 抛的，说明 `BookingsService` 确实拿到了房间服务。第二条从初始的 1 变成 2，说明两边持有同一个 `BookingsService` 实例。

现在做反向实验：随便删掉一侧的 `forwardRef`，再启动。失败发生在启动阶段，不是第一次请求。循环依赖总在依赖图构建期暴露；如果服务能正常启动、第一次调用才 500，那通常是构造函数里用了还没装配完的对象，和环无关。

## ModuleRef 拆一条边

如果 `RoomsService` 只有 `occupancy` 一个地方需要预订数据，这个环不必对称。可以让它到调用时再从容器里取：

```ts
const bookingsService = this.moduleRef.get<BookingsService>(
  BOOKINGS_SERVICE,
  { strict: false },
);
```

配套要改四处：`RoomsService` 的构造参数换成 `ModuleRef`；`RoomsModule` 删掉对 `BookingsModule` 的 imports；`BookingsModule` 的 imports 改回普通 `[RoomsModule]`，去掉 `forwardRef`；`BookingsService` 的 `@Inject(forwardRef(...))` 改成普通 `@Inject(ROOMS_SERVICE)`。这样依赖图只剩 `Bookings → Rooms` 一条边。

`{ strict: false }` 不是可选项。`ModuleRef.get()` 默认只在当前模块的容器里查，`BOOKINGS_SERVICE` 由 `BookingsModule` 提供，不在 `RoomsModule` 的范围内，会抛 `UnknownElementException`。传了 `strict: false` 才去全局容器找。

这招的代价是依赖从构造函数里消失了。只读 `RoomsService` 的构造函数，你看不出它依赖 `BookingsService`，编译期也检查不到。它适合个别方法偶尔用一下，不适合当常规解耦手段。作用域也要注意，`get()` 取不到 request-scoped 或 transient 的 Provider，那种场景要用 `resolve()` 加 `contextId`。

## 先判断这个环该不该留

| 策略 | 做法 | 适合 | 代价 |
| --- | --- | --- | --- |
| 重构 | 抽出第三个服务、发领域事件 | 绝大多数业务环 | 要改设计 |
| 令牌加 `forwardRef` | 类型用 `import type`，两端 `@Inject` 包 `forwardRef` | ESM 下确实双向 | 多一层令牌和别名 |
| `ModuleRef` | 一端改成调用时取 | 只有个别方法需要对方 | 依赖从构造函数里消失 |
| `forwardRef` | 两端都包 | 只维护 CJS 项目 | ESM 下救不了 `ReferenceError` |

拿这次的需求举例：`RoomsService` 真的需要 `BookingsService` 的全部能力吗？它只要一个“这个房间有几条有效预订”的数字。把这部分抽成 `BookingStatsService`，只依赖预订数据，两个原服务都依赖它，环就没了：

```ts
@Injectable()
export class BookingStatsService {
  private readonly counts = new Map<string, number>();

  increase(roomId: string): void {
    this.counts.set(roomId, (this.counts.get(roomId) ?? 0) + 1);
  }

  activeByRoom(roomId: string): number {
    return this.counts.get(roomId) ?? 0;
  }
}
```

模块依赖变成 `Bookings → Stats ← Rooms`，没有环，也不需要 `forwardRef`。多出来的这个类把“统计”这个变化原因单独关了起来，以后占用率算法要改，只动它一个文件。

`forwardRef` 和 `ModuleRef` 是止血工具，不是设计目标。先问一句“这个环是不是设计问题”，能省掉后面很多解释成本。

## 排错表

| 现象 | 真正原因 | 处理 |
| --- | --- | --- |
| `Nest can't resolve dependencies ... available in the XModule context` | 模块没 import，或对方没 export | 补 imports 和 exports |
| `A circular dependency has been detected` | 至少一侧的 Provider 没包 forwardRef | 两个构造参数都加 |
| `Nest cannot create the module instance` | 模块互相 imports，没有 forwardRef | 两侧 imports 都包 |
| 只改一侧，启动仍然失败 | 环的另一侧还在立即求值 | Provider、Module 两层分别检查 |
| `Cannot access 'X' before initialization` | ESM 循环导入，类尚未初始化 | 类型改 import type，运行时用令牌 |
| 启动正常，第一次请求 500 | 构造函数里调用了对方的方法 | 调用移到业务方法 |
| `moduleRef.get()` 抛 `UnknownElementException` | 默认只查当前模块 | 传 `{ strict: false }` |

修完之后再做一次反向验证：把两端的 `forwardRef` 都删掉，确认启动会失败；再加回来，确认成功。只验证成功路径，很容易把“碰巧能跑”当成“已经修好”。最后一条经验跟语法无关：项目里只要有一个 `index.ts` 把模块和 Provider 全量 re-export，循环导入就会以最难查的方式出现。让模块直接引具体文件，比背 `forwardRef` 的用法更省时间。

循环依赖不是洪水猛兽，它只是一个信号：这两块代码的边界需要重新看一眼。多数循环依赖都在提醒你边界划错了。创建预订需要房间信息，房间占用率需要预订统计，前者是校验，后者是统计，完全可以抽一个只读查询服务，让两边都依赖它，环自然消失。

<!-- chapter-nav:start -->
---

← [02.07 Metadata和Reflector](07-Metadata和Reflector.md) · [本章目录](README.md) · [02.09 如何创建动态模块](09-如何创建动态模块.md) →
<!-- chapter-nav:end -->
