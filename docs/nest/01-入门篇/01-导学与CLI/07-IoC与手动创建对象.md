# 01.07 IoC 与手动创建对象的区别

先看一个控制器自己创建服务的版本：


```ts
@Controller('bookings')
export class BookingController {
  private readonly bookings = new BookingService(
    new DatabaseService(),
    new LoggerService(),
  );

  @Get()
  findAll() {
    return this.bookings.findAll();
  }
}
```

这段代码能跑。问题是它把依赖写死了：控制器知道 `BookingService` 需要数据库和日志，还要自己创建它们。数据库连接配置一变，测试替身一换，控制器也要跟着改。

依赖注入（Dependency Injection，DI）解决的就是这件事。对象不再自己创建依赖，由容器创建好，再从构造器送进来。

![图 01.07-1 依赖注入把对象之间的创建关系集中到容器](../../assets/0107-1-ioc-graph.svg)

> **图 01.07-1** 控制器只声明需要哪个服务，容器按构造器参数递归创建依赖，并缓存实例。

## 把创建权交出去

控制器只声明自己需要什么：


```ts
@Controller('bookings')
export class BookingController {
  constructor(private readonly bookings: BookingService) {}

  @Get()
  findAll() {
    return this.bookings.findAll();
  }
}
```

`BookingService` 从哪里来、它又依赖谁，控制器不再关心。Nest 启动时扫描模块，创建对象，再按构造器参数注入。

服务用 `@Injectable()` 标记：


```ts
@Injectable()
export class BookingService {
  constructor(private readonly db: PrismaService) {}

  findAll() {
    return this.db.orm.public.Booking.all();
  }
}
```

模块负责登记：


```ts
@Module({
  controllers: [BookingController],
  providers: [BookingService, DatabaseService, LoggerService],
})
export class BookingModule {}
```

现在依赖关系集中在模块里。改数据库实现，只换 `DatabaseService` 的 Provider；测试控制器，可以注入一个假的 `BookingService`。

## 容器到底做了什么

容器做的事不神秘：

1. 读模块里的 `providers`
2. 为每个 Provider 创建一个实例
3. 看构造器参数需要谁
4. 把已经创建好的实例传进去
5. 缓存实例，后续复用

在同一个模块作用域内，Provider 默认只创建一次，后续注入和请求都复用这个实例。注意，“单例”的范围是模块，不是整个应用：同一个类登记到两个模块，会得到两个实例。所以不要在 Service 的实例属性里存“当前用户”这类请求级数据，否则下一个请求会读到上一个请求的值。

需要请求级数据时，从方法参数传进去，或者使用请求作用域。请求作用域会带来额外的对象创建开销，后面第 2 章会展开。

## 什么时候可以手工 new

纯函数、值对象、一次性工具，不需要容器管理。比如一个只做日期格式化的函数，直接调用即可。

需要连接数据库、读取配置、被多个控制器共享、需要替换实现的对象，交给容器。判断线是：这个对象有没有外部依赖，是否需要统一配置和复用。

## 依赖解析失败时怎么恢复

最常见的报错是 `Nest can't resolve dependencies of the BookingController (?)`。它表示容器在创建 `BookingController` 时，找不到构造器里的某个 token。

先看问号附近的类型名，再按顺序查三处：这个 Provider 有没有写进当前模块的 `providers`；提供它的模块有没有 `exports`；消费它的模块有没有 `imports`。三处都对上，再检查类型是不是只存在于 TypeScript 里，例如接口被当成 token。

如果报错里出现循环依赖，不要先加 `forwardRef()`。先判断两个对象是不是真的互相需要，能拆掉依赖就拆；确实拆不掉，再按 02.09 的写法延迟注入。加完以后重启应用，确认启动日志不再停在 `InstanceLoader`。

## 你现在能做什么

- 看出一段代码为什么不该在控制器里 `new` 服务
- 用构造器注入声明依赖
- 在模块里登记 Provider
- 判断什么时候可以手工创建对象

下一节看模块如何划定作用域，以及单例在什么情况下会变成共享状态。

<!-- chapter-nav:start -->
---

← [01.06 第一个接口：请求数据的五个位置](06-第一个接口与请求数据的五个位置.md) · [本章目录](README.md) · [01.08 模块作用域、单例与循环依赖](08-模块作用域与循环依赖.md) →
<!-- chapter-nav:end -->
