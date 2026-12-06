# 02.01 Provider 的 token 与四种写法

同一个“支付客户端”，本地要用假的，测试要用内存的，线上要用真的。控制器不应该知道当前用的是哪一个，只声明“我需要支付客户端”。

Provider 就是容器里可被注入的对象。容器是 Nest 启动时用来创建和保存对象的地方。容器需要一个名字找到它，这个名字叫 token。

![图 02.01-1 模块登记 Provider，容器创建实例，控制器按 token 取用](../../assets/0201-1-provider-map.svg)

> **图 02.01-1** 模块只写登记表，容器负责创建和缓存实例，控制器通过构造器拿到已经创建好的对象。

## token 是 Provider 的查找键

默认情况下，类自己就是 token：


```ts
@Injectable()
export class PaymentService {}

@Injectable()
export class BookingService {
  constructor(private readonly payment: PaymentService) {}
}
```

`BookingService` 的参数类型是 `PaymentService`，容器就按这个类去找实例。`token` 是这次查找的键，`provider` 是这个键对应的创建方式。这条规则依赖运行时元数据。

接口编译后会被擦掉，不能当 token：


```ts
interface PaymentClient {
  pay(amount: number): Promise<void>;
}
```

运行时没有 `PaymentClient` 这个值，容器找不到它。用一个字符串或 `Symbol` 代替：


```ts
export const PAYMENT_CLIENT = Symbol('PAYMENT_CLIENT');

@Injectable()
export class BookingService {
  constructor(
    @Inject(PAYMENT_CLIENT)
    private readonly payment: PaymentClient,
  ) {}
}
```

`Symbol` 比字符串更安全。字符串容易撞名，`Symbol` 不会。跨模块共享时，把 token 放在单独文件里，两个模块导入同一个值。

## 四种配方

Provider 不只能写一个类。Nest 提供四种常见写法。

![图 02.01-2 一个 token 只对应一种配方](../../assets/0201-2-provider-recipes.svg)

> **图 02.01-2** 同一个 token 只能选一种配方；`useExisting` 只增加一个查找键，不复制实例。

`useClass`：按类创建实例。适合实现类由配置决定的情况。


```ts
{
  provide: PAYMENT_CLIENT,
  useClass: process.env.NODE_ENV === 'production'
    ? StripeClient
    : FakePaymentClient,
}
```

`useValue`：直接给一个现成对象。适合配置、常量、测试替身。


```ts
{
  provide: 'APP_CONFIG',
  useValue: { currency: 'CNY', timeoutMs: 3_000 },
}
```

`useFactory`：调用一个函数，返回值作为实例。适合需要异步初始化、读取配置、组合依赖的对象。


```ts
{
  provide: PAYMENT_CLIENT,
  useFactory: (config: ConfigService) => {
    return new StripeClient(config.getOrThrow('STRIPE_KEY'));
  },
  inject: [ConfigService],
}
```

`useExisting`：给已有 Provider 起别名，不会创建第二份实例。


```ts
{
  provide: PAYMENT_CLIENT,
  useExisting: StripeClient,
}
```

如果这里误写成 `useClass: StripeClient`，容器会再创建一个实例。连接池、缓存和内部状态都会多一份。

## 放进模块

Provider 要登记到模块的 `providers` 里：


```ts
@Module({
  providers: [
    BookingService,
    StripeClient,
    {
      provide: PAYMENT_CLIENT,
      useExisting: StripeClient,
    },
  ],
})
export class BookingModule {}
```

别的模块想注入 `PAYMENT_CLIENT`，提供它的模块还要把它写进 `exports`。

## 排错时先看 token

报错 `Nest can't resolve dependencies of ...` 时，先看缺的是哪个 token。常见原因有三个：Provider 没登记、模块没导入、接口被当成 token。

token 对上了，再看作用域。一个请求级 Provider 被单例注入，单例也会被提升为请求级，开销会变大。作用域只会从被依赖方传给消费者，不会向下游自动缩小。

## 你现在能做什么

- 用类和自定义 token 找到 Provider
- 区分 `useClass`、`useValue`、`useFactory` 和 `useExisting`
- 判断什么时候该用别名，什么时候该新建实例
- 看到依赖解析错误时先查 token

下一节看 Provider 在启动时和关闭时按什么顺序创建、销毁。

<!-- chapter-nav:start -->
---

← [01.09 调试 Nest 项目](../01-导学与CLI/09-调试Nest项目.md) · [本章目录](README.md) · [02.02 全局模块与生命周期](02-全局模块与生命周期.md) →
<!-- chapter-nav:end -->
