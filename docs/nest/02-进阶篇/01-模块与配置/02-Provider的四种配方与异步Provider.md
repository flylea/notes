# Provider 的四种配方与异步 Provider

Nest 实现了 IoC 容器，会从入口模块开始扫描，分析 Module 之间的引用关系，以及对象之间的依赖关系。
扫描完成后，容器会把 Provider 注入到目标对象。
这个 Provider 不只有 `@Injectable()` 类这一种写法，它还有几种完整配方。

## 默认写法和完整写法是同一件事

入门篇里，`RoomsService` 被 `@Injectable()` 修饰，然后在模块的 `providers` 里声明：

```ts
@Module({
  providers: [RoomsService],
})
export class RoomsModule {}
```

这其实是一种简写，完整写法是：

```ts
{
  provide: RoomsService,
  useClass: RoomsService,
}
```

通过 `provide` 指定 token，通过 `useClass` 指定对象的类。
Nest 会用这个类创建实例，再把它注入给依赖它的对象。

![默认 Provider 的声明方式](../../assets/nest-ref/bedfb6f7b14c.png)

*图 1：`providers` 数组里的类写法，等价于一条完整的 `useClass` 配方。*

![完整 useClass Provider 写法](../../assets/nest-ref/753f55473143.png)

*图 2：`provide` 指定 token，`useClass` 指定由哪个类创建实例。*

`RoomsService` 的构造器里可以直接写参数类型：

```ts
constructor(private readonly roomsService: RoomsService) {}
```

这里没有写 `@Inject()`，因为 `RoomsService` 这个类本身就是 token。
如果换成字符串 token，就必须手动指定：

```ts
@Module({
  providers: [
    {
      provide: 'rooms_service',
      useClass: RoomsService,
    },
  ],
})
export class RoomsModule {}
```

```ts
constructor(
  @Inject('rooms_service')
  private readonly roomsService: RoomsService,
) {}
```

如果只写了字符串 token，注入时却漏掉 `@Inject('rooms_service')`，启动会报 `Nest can't resolve dependencies`。
Nest 猜不出参数类型和字符串 token 的对应关系。
恢复方法是补上 `@Inject()`，或者直接恢复成类 token。

## useValue、useFactory 和 useExisting

除了指定 class，还可以直接指定一个现成值。
会议室容量上限已经在第 12 章抽成了 `ROOM_LIMITS`：

```ts
{
  provide: ROOM_LIMITS,
  useValue: { maxCapacity: 50 },
}
```

`provide` 指定 token，`useValue` 指定值。
对象在应用启动前就已经存在，容器只需要把它保存起来。

![用 useValue 注入一个现成对象](../../assets/nest-ref/53d8d277ce5c.png)

*图 3：`useValue` 直接提供一个已经创建好的对象。*

有些值无法提前写死，需要在运行时计算。
比如会议室规则要从配置服务读取，这时可用 `useFactory`：

```ts
{
  provide: ROOM_POLICY,
  useFactory(config: ConfigService) {
    return {
      maxCapacity: config.getOrThrow<number>('ROOM_MAX_CAPACITY'),
      allowWeekend: config.get<boolean>('ROOM_ALLOW_WEEKEND') ?? true,
    };
  },
  inject: [ConfigService],
}
```

`useFactory` 通过 `inject` 声明它依赖哪些 Provider。
Nest 会先解析 `inject` 里的对象，再调用工厂函数。
工厂函数的返回值就是最终注入到业务对象里的值。

![useFactory 动态创建对象](../../assets/nest-ref/438f494f0bef.png)

*图 4：`useFactory` 在容器启动期间执行，并把返回值注册成 Provider。*

工厂函数支持异步：

```ts
{
  provide: ROOM_POLICY,
  async useFactory(config: ConfigService) {
    const remote = await loadPolicyFromConfigCenter();
    return {
      maxCapacity: config.getOrThrow<number>('ROOM_MAX_CAPACITY'),
      allowWeekend: remote.allowWeekend,
    };
  },
  inject: [ConfigService],
}
```

![异步 useFactory 会在结果返回后继续注入](../../assets/nest-ref/8d55f77b12ed.png)

*图 5：异步工厂返回 Promise，Nest 会等 Promise 完成后再创建依赖它的对象。*

如果工厂函数里抛出异常，应用启动就会失败。
这通常比等到第一个请求进来才失败更容易排查。
比如配置中心连接失败时，日志会指向 `useFactory` 里的调用；修复网络或配置后重启应用即可。

`useExisting` 用来给已有 token 起一个别名：

```ts
{
  provide: ROOMS_READER,
  useExisting: RoomsService,
}
```

它不会重新创建一份 `RoomsService`，只是让 `ROOMS_READER` 指向已有实例。
这一点和 `useClass` 不同，后者会再实例化一次。
如果两个 token 必须共享同一份状态，应当用 `useExisting`，不要重复写 `useClass`。

## 工厂的依赖和参数

`useFactory` 支持通过参数注入别的 Provider：

```ts
{
  provide: ROOM_POLICY,
  useFactory(config: ConfigService, rooms: RoomsService) {
    return {
      maxCapacity: config.getOrThrow<number>('ROOM_MAX_CAPACITY'),
      roomCount: rooms.list().length,
    };
  },
  inject: [ConfigService, RoomsService],
}
```

`inject` 数组里的顺序，和工厂函数参数的顺序一一对应。
第一个参数拿到 `ConfigService`，第二个参数拿到 `RoomsService`。
如果顺序写反，类型检查可能发现不了，因为运行时是按位置传值。
所以这里不要把 `inject` 写成一组没有对应关系的 token。

![useFactory 通过 inject 声明依赖](../../assets/nest-ref/67d7e37ec880.png)

*图 6：工厂函数可以依赖其他 Provider，`inject` 决定传进来的对象及顺序。*

常见 Provider 配方到这里就齐了。
默认的类写法最常用，因为它不需要手写 token。
`useValue` 适合配置和常量，`useFactory` 适合需要计算或异步获取的对象，`useExisting` 只负责别名。
下一章看模块能不能也像 Provider 一样，在导入时接收参数并动态生成。
