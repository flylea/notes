# 01.05 依赖注入：对象由谁创建

`providers` 是模块里登记提供者的数组。提供者是由容器创建和注入的对象，Service、Repository 都算。

把 `UserRepository` 从 `UsersModule.providers` 里删掉，再启动：

```bash
pnpm start:dev
```

【预期输出】

```text
Nest can't resolve dependencies of the UserService (?).
Please make sure that the argument UserRepository at index [0]
is available in the UsersModule module.
```

这段报错在说：容器想创建 `UserService`，但构造器第一个位置需要的 `UserRepository`，在 `UsersModule` 里找不到。

一句话：**IoC 把“对象由谁创建、创建几份、什么时候创建”从业务类手里拿走，交给容器统一管理。依赖注入是实现方式，模块是查找范围。**

## 自己 new 的问题

最直觉的写法，是在类里自己造依赖：

```ts
export class UserService {
  private readonly users = new UserRepository();

  findById(id: number) {
    return this.users.findById(id);
  }
}
```

小项目能跑，代价有四个。换实现要改这个类；测试时塞不进假仓库；每个模块各 new 一次，内存缓存和连接池会有多份；初始化逻辑只能往构造器里塞。

换实现的场景很常见。内存仓库换成 PostgreSQL 仓库，业务逻辑一行没变，却要改 `UserService` 的源码。测试时更麻烦，类一创建就连数据库，根本没法单独跑。

把创建挪到入口，变成手工装配，问题只会换一种形式。对象一多，谁先建、谁后建全靠人记；漏传一个参数，运行时才报 `undefined`。

手工装配还有一个隐形成本：改一个构造器，所有装配点都要跟着改。五个对象时还能接受，五十个对象时，入口文件会变成一张没人敢动的网。容器就是把这网收起来，让每个类只声明自己需要什么。

容器启动时做一条链：从根模块开始扫描，收集控制器和 Provider，读构造器参数类型，递归解析依赖，自底向上实例化，最后注册路由并监听端口。依赖没齐，进程就起不来，不会等到第一个请求才炸。

## 容器做了什么

IoC 是 Inversion of Control，控制反转。对象不主动创建依赖，创建权交给外部。DI 是 Dependency Injection，依赖注入，负责把依赖送进来。容器是真正干活的运行时组件，读元数据、建依赖图、按顺序实例化、缓存实例。

用餐厅打比方。你点菜，不用知道后厨谁炒、用什么锅。DI 是服务员把菜端上桌。IoC 容器是后厨加点菜系统，记菜单、排顺序、保证同一道菜不重复做。类比的边界在这里：餐厅不会替你决定菜品，容器也不会替你决定业务边界。

控制权反转的落点是依赖倒置。高层模块依赖抽象，不依赖具体实现。`UserService` 不该知道仓库是内存还是 PostgreSQL，它只需要一个能按 id 查用户的对象。换实现时，改的是模块里的 Provider 配置，不是业务类。

区别可以用一行代码说明。自己 new 时，创建发生在使用的那一刻；注入时，创建发生在应用启动时。前者把依赖藏进方法体，后者把依赖摆到签名上。

一个注入单元由三样东西组成：

| 角色 | 写法 | 作用 |
| --- | --- | --- |
| Token | 类本身、字符串、`Symbol` | 容器里的唯一标识 |
| Provider | `@Injectable()` 类，或 `{ provide, useClass, useValue, useFactory, useExisting }` | 告诉容器这个 token 怎么创建 |
| Consumer | 构造器参数 `private readonly users: UserService` | 声明我需要这个 token |

![图 01.05-1 依赖注入把对象图集中到容器](../../assets/0105-1-ioc-graph.svg)

> **图 01.05-1** 控制器、服务、仓库的依赖链，以及容器按顺序创建对象的过程。

改完之后的类只声明需求：

```ts
@Injectable()
export class UserService {
  constructor(private readonly users: UserRepository) {}

  findById(id: number) {
    return this.users.findById(id);
  }
}
```

依赖关系写在构造器签名里。看构造函数就知道这个类需要什么，不用翻方法体。容器默认按单例管理，一个 token 在应用生命周期内只创建一次。

Provider 不只有类。需要现成配置时用 `useValue`，需要每次调用工厂时用 `useFactory`，需要换实现时用 `useClass`，需要复用已有实例时用 `useExisting`。四种写法解决的是“这个 token 怎么造”，消费者完全不用知道。

```ts
@Module({
  providers: [
    {
      provide: 'DATABASE_URL',
      useFactory: () => process.env.DATABASE_URL ?? '',
    },
  ],
})
export class DatabaseModule {}
```

## 模块是作用域

Provider 默认只在注册它的模块内可见。别的模块想用，提供方要 `exports`，使用方要 `imports`：

```ts
@Module({
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
```

```ts
@Module({
  imports: [UsersModule],
  controllers: [BookingsController],
})
export class BookingsModule {}
```

少一步，就是开头那句 `Nest can't resolve dependencies`。这条限制换来可读的依赖方向：看 `imports` 知道依赖谁，看 `exports` 知道承诺了什么。

排查这条报错有固定顺序。先看 Provider 有没有写进 `providers`，再看提供方有没有 `exports`，然后看使用方有没有 `imports`，最后看 token 是否一致。类名拼错、字符串 token 写错，也会得到同一句报错。

全局模块是例外。`@Global()` 让模块只注册一次，其他模块不用 `imports`。它适合配置、数据库连接这类基础设施，不适合业务服务。用多了，依赖方向会重新消失。

模块的 `imports` 也有顺序。依赖的模块先加载，被依赖的后加载。顺序错了通常不致命，但初始化钩子可能看到空值。把基础设施模块放前面，业务模块放后面。

Provider 的 token 要稳定。用字符串时，集中定义常量，不要在两边各写一个字面量。拼错一个字母，报错信息和没注册完全一样，更难查。

拆模块按业务能力拆。`UsersModule` 里放控制器、服务、仓库，改用户需求只动一个目录。拆成 `ControllersModule`、`ServicesModule`、`RepositoriesModule`，每次都要跨三层改。

功能模块可以有多个控制器。用户列表、用户详情、用户设置都放在 `UsersModule` 里，共享同一个 `UsersService`。模块的边界是业务能力，不是 URL 前缀，也不是文件类型。

## 单例的边界

单例是进程内单例。部署三个副本就是三份实例，各自的内存缓存互不可见。把全局计数器、本地缓存放在单例里，多副本下立刻失真。需要跨进程共享的状态，放 Redis 或数据库。

计数器是最容易踩的例子。本地单例加一，三个副本各自加到三，用户看到的总数只有三分之一。日志、限流、购物车都有同样的问题。先问状态要不要跨进程，再决定放哪。

请求作用域会让每个请求新建实例，依赖链上的对象都跟着降级。用之前先问：这个状态真的需要按请求隔离吗？多数时候，把状态作为参数传下去更便宜。

作用域有三种：单例、请求、瞬态。单例全应用一份，请求是每个请求一份，瞬态是每个消费者一份。作用域会沿着依赖链传播，链上有一个请求作用域，上游都会跟着变。选作用域前先想清楚状态的生命周期，不要为了“安全”全部改成请求作用域。

默认用单例。只有确实需要按请求隔离的数据，才改成请求作用域。改之前先量一下实例创建成本，别让一个日志字段把整条链拖慢。

## 循环依赖

`UserService` 需要 `AuthService` 校验密码，`AuthService` 又需要 `UserService` 查用户。手工 new 会无限递归，容器会直接报循环依赖。

```ts
@Injectable()
export class UserService {
  constructor(
    @Inject(forwardRef(() => AuthService))
    private readonly auth: AuthService,
  ) {}
}
```

`forwardRef` 能让容器延迟解析，但它只是止血。循环依赖通常说明职责切错了，先想办法把共用部分抽成第三个服务，再考虑 `forwardRef`。

循环依赖还有另一种形态：模块之间互相 `imports`。两个模块都导出服务给对方，启动时同样会报错。处理方式和类之间一样，先抽公共模块，再用 `forwardRef` 兜底。

## 四条边界

容器不校验业务规则。它只管对象怎么创建，不管订单能不能取消、会议室有没有被占。

单例不等于全局唯一。多进程、多副本、Serverless 冷启动，都会产生多份实例。

请求作用域会沿着依赖链传播。链上有一个请求作用域的 Provider，上游都会跟着变成请求作用域。

动态模块解决的是配置注入，不解决分层。`forRoot`、`forFeature` 只是把参数带进模块，业务边界仍然要自己划。

容器也不是越大越好。把所有东西都塞进全局模块，依赖方向会重新变得不可读。模块边界是给人看的，不是给容器看的。

容器的价值在启动期。依赖缺失、导出遗漏、循环引用，都会在监听端口之前暴露。运行期它只负责取实例，不再做解析。把错误提前到启动，是它最实际的好处。

## 这一节要记住什么

IoC 把创建权交给容器，DI 把依赖从构造器送进来，模块决定谁能看见谁。报 `can't resolve dependencies` 时，先查 Provider 有没有注册，再查 `exports` 和 `imports` 是否成对。模块负责范围，容器负责顺序。记住这三句话，排错就够了。先模块，再 Provider，最后 token，很快就能定位。多查几次，就顺手了。真的。就是这样。

下一节把这些对象跑起来，看断点为什么有时打不中。

<!-- chapter-nav:start -->
---

← [01.04 第一个接口与5种数据入口](04-第一个接口与5种数据入口.md) · [本章目录](README.md) · [01.06 调试：断点为什么打不中](06-如何调试Nest项目.md) →
<!-- chapter-nav:end -->
