# 02.01 Provider：对象由谁创建、怎么创建

`PaymentService` 要用支付客户端。第一版直接在类里 new：

```ts
@Injectable()
export class PaymentService {
  private readonly client = new PaymentClient(process.env.PAY_KEY);
}
```

小项目能跑。换沙箱要改这个类，测试塞不进假客户端，结算和退款各 new 一份，连接池也会有两份。

把创建挪出去，业务类只声明自己要什么：

```ts
@Injectable()
export class PaymentService {
  constructor(private readonly client: PaymentClient) {}
}
```

启动：

```bash
pnpm start:dev
```

【预期输出】

```text
Nest can't resolve dependencies of the PaymentService (?).
Please make sure that the argument PaymentClient at index [0]
is available in the PaymentsModule module.
```

Nest 的容器（负责创建和注入对象的运行时）想创建 `PaymentService`，发现构造器第一个位置需要 `PaymentClient`，但 `PaymentsModule` 这个模块没登记它。解决方式是在模块的 `providers` 里写清楚“这个客户端怎么创建”。

这里 `PaymentClient` 是类；如果写成接口，报错里的 `PaymentClient` 会变成 `Object`，原因在后面的 token 一节。

一句话：**对象不在业务类里 new；模块登记，容器创建，构造器注入。**

## 先把六个词说清楚

| 词 | 一句话 | 在本节里的角色 |
| --- | --- | --- |
| 模块 Module | 用 `@Module()` 声明的边界和登记表 | 列出 `controllers`、`providers`、`exports` |
| 控制器 Controller | HTTP 入口，把请求交给业务对象 | 消费者，默认不通过 `providers` 注册 |
| 服务 Service | 放业务逻辑的类 | 最常见的一种提供者 |
| 提供者 Provider | 由容器创建和注入的对象，以及创建它的登记项 | 本节主角 |
| 容器 Container | 读模块元数据，创建、缓存、注入 | 真正干活的运行时 |
| 消费者 Consumer | 构造器参数里声明“我需要什么” | 控制器和服务都可能是消费者 |

用公司打比方。模块是部门编制表，写清这个部门有哪些岗位、能对外提供什么。提供者是能干活的人或设备，容器是人事调度，负责招人、分配工位、把人和岗位对上。消费者是提出用工需求的岗位。类比的边界在这里：编制表不决定业务怎么做，容器也不决定模块边界。

有一句话要单独说：控制器是入口和消费者，默认不通过 `providers` 注册，也不作为依赖注入给别人。它可以向容器要服务，服务不能反过来要控制器。

![图 02.01-1 模块登记、容器创建、控制器消费](../../assets/0201-1-provider-map.svg)

> **图 02.01-1** 模块只登记，容器负责创建和注入；控制器是入口和消费者，服务与客户端是提供者。

## token 是取件码

容器不认“这个类很重要”这种说法。它按 token 查：你报一个码，它把对应的东西递给你。类名是最常用的 token，所以平时感觉不到它的存在。

| 角色 | 写法 | 作用 |
| --- | --- | --- |
| token | 类、抽象类、`Symbol` | 容器里的唯一标识 |
| provider | `{ provide, useClass, useValue, useFactory, useExisting }` | 这个标识对应什么 |
| consumer | 构造器参数 | 声明我需要哪个标识 |

类做 token 时可以简写。下面两行等价：

```ts
providers: [PaymentService]
providers: [{ provide: PaymentService, useClass: PaymentService }]
```

简写只适用于“token 是类，创建方式就是 new 这个类”。一旦要换实现、给现成对象，或者异步创建，就得写完整的 provider 对象。

分工清楚之后，剩下的问题是：容器可以用哪些方式创建对象。

## 四种配方

| 配方 | 典型场景 | 是否新建实例 | 能否注入依赖 |
| --- | --- | --- | --- |
| `useClass` | 同一个接口换实现 | 是 | 是 |
| `useValue` | 配置、常量、已建好的客户端 | 否 | 否 |
| `useFactory` | 要计算、异步、按条件选实现 | 用返回值 | 是，通过 `inject` |
| `useExisting` | 给已有实例起别名 | 否 | 否 |

`useClass` 适合面向抽象编程。比如 `PaymentGateway` 是抽象类，沙箱环境注册 `SandboxGateway`，生产注册 `StripeGateway`，业务服务只注入 `PaymentGateway`。切换环境时改模块配置，服务代码不动。

`useValue` 适合启动时就已经确定的配置。把 `process.env` 读出来、校验完、冻结，再注册成 token。它不适合需要连接、需要重试、需要异步初始化的对象，因为容器不会等你。

`useFactory` 适合需要计算的场景。读环境变量决定用哪个实现，连一次数据库拿客户端，或者把两个依赖拼成一个对象。工厂可以 async，也可以根据配置抛错，让应用在启动阶段失败。

`useExisting` 适合兼容旧代码或收敛实例。两个 token 指向同一份对象，任何一边改了状态，另一边都能看见。它也能把具体类藏到抽象类后面，消费者只认抽象类。

`useClass` 和 `useExisting` 最容易混。前者按 token 新建一份，后者指向已经注册的实例，只多一个取件码。用错不会报错，只会悄悄多出一个实例，等缓存或连接池对不上时才暴露。

`useValue` 不经过容器实例化。你在值里塞一个类实例，它的构造器参数不会被注入。`useFactory` 的返回值也不会被二次加工，需要什么依赖，在 `inject` 数组里按顺序列出来。

## token 别用 interface

TypeScript 的 `interface` 编译后会被抹掉，运行时没有这个值。容器读构造器参数的类型元数据时看到的是 `Object`，自然找不到。

三种可用的非类 token：

```ts
export abstract class Clock { abstract now(): Date; }
export const PAYMENT_OPTIONS = Symbol('PAYMENT_OPTIONS');
export const PAYMENT_CLIENT = Symbol('PAYMENT_CLIENT');
```

抽象类编译后仍然是函数，可以当 token。字符串也能用，但两个库都写 `'CONFIG'` 时会互相覆盖，拼错也不报编译错。`Symbol` 在模块加载时创建，天然唯一，把定义集中在一个文件里导出即可。

非类 token 必须显式注入：

```ts
constructor(
  @Inject(PAYMENT_OPTIONS) private readonly options: PaymentOptions,
) {}
```

`@Inject` 做的是覆盖默认推断。省略它，Nest 只会看到 `Object`，报错和开头一样。

类型元数据来自 `emitDecoratorMetadata`。Nest CLI、tsc、SWC 会生成 `design:paramtypes`，把构造器参数的类型写进去。`interface` 没有运行时值，写进去的就是 `Object`。用 `import type` 引入一个类，编译后导入被抹掉，元数据也可能退化成 `Object`，症状一样。

判断用哪种 token，看这个依赖要不要被替换。只有一个实现、也不打算替换，直接用类名。要面向接口，用抽象类或 `Symbol`。要在一处集中管理，用 `Symbol` 常量文件。

## 放进一个模块

下面这个模块同时用上四种配方。配置用 `useValue`，客户端用异步 `useFactory`，时钟用抽象类别名，读接口用 `useExisting` 指向支付服务。

```ts
// src/payments/payment.constants.ts
export const PAYMENT_OPTIONS = Symbol('PAYMENT_OPTIONS');
export const PAYMENT_CLIENT = Symbol('PAYMENT_CLIENT');
export const PAYMENT_READER = Symbol('PAYMENT_READER');

export interface PaymentOptions { mode: 'sandbox' | 'live'; currency: string }
export interface PaymentClient { charge(amount: number): Promise<string> }
export interface PaymentReader { lastReceipt(): string | null }
```

```ts
// src/payments/payments.module.ts
const createClient = async (options: PaymentOptions): Promise<PaymentClient> => ({
  charge: async (amount) => `${options.mode}:${amount}:${Date.now()}`,
});

@Module({
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    { provide: PAYMENT_OPTIONS, useValue: Object.freeze<PaymentOptions>({ mode: 'sandbox', currency: 'CNY' }) },
    {
      provide: PAYMENT_CLIENT,
      useFactory: (options: PaymentOptions) => createClient(options),
      inject: [PAYMENT_OPTIONS],
    },
    { provide: PAYMENT_READER, useExisting: PaymentsService },
  ],
  exports: [PAYMENT_CLIENT, PAYMENT_OPTIONS],
})
export class PaymentsModule {}
```

`inject` 的顺序就是工厂参数的顺序。写反了类型检查不一定救得了你，运行时按位置传，可能把配置传给另一个参数。

`inject` 里列的是 token，不是类型。工厂参数写 `PaymentOptions` 只是给 TypeScript 看的，运行时 Nest 按数组位置把实例递进来。参数多了，宁可拆成两个小工厂，也别让顺序变成隐式约定。

工厂可以返回 Promise。Nest 会等它 resolve 后再继续启动，连数据库、拉远程配置、初始化 SDK 都适用。代价是启动变慢，失败会让应用直接起不来，所以超时和重试要写在工厂里，不能无限等。

这个模块只导出 `PAYMENT_CLIENT` 和 `PAYMENT_OPTIONS`。别的模块能拿到客户端和配置，拿不到 `PaymentsService`，也看不到 `PAYMENT_READER`。导出列表就是模块对外的承诺，越小越好。控制器和内部服务留在模块里，改实现时不容易影响外部。若一个 token 既要给内部用，又要给外部用，先想清楚谁该看见它；导出范围一旦扩大，后面很难收回。

消费者只声明自己要什么：

```ts
@Injectable()
export class PaymentsService implements PaymentReader {
  private receipt: string | null = null;

  constructor(
    @Inject(PAYMENT_CLIENT) private readonly client: PaymentClient,
    @Inject(PAYMENT_OPTIONS) private readonly options: PaymentOptions,
  ) {}

  async pay(amount: number) {
    this.receipt = await this.client.charge(amount);
    return { receipt: this.receipt, currency: this.options.currency };
  }

  lastReceipt() { return this.receipt; }
}
```

控制器再注入一次 `PAYMENT_READER`，用来确认别名和原 token 是不是同一个对象：

```ts
@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    @Inject(PAYMENT_READER) private readonly reader: PaymentReader,
    @Inject(PAYMENT_OPTIONS) private readonly options: PaymentOptions,
  ) {}

  @Get('_meta')
  meta() {
    return { same: Object.is(this.payments, this.reader), mode: this.options.mode };
  }
}
```

## 验证：别名有没有多建一份

```bash
curl -s http://localhost:3000/payments/_meta
```

【预期输出】

```json
{"same":true,"mode":"sandbox"}
```

把 `PAYMENT_READER` 的配方从 `useExisting` 改成 `useClass: PaymentsService`，重启再请求，`same` 会变成 `false`。两个 token 各自持有一份 `PaymentsService`，`receipt` 也各记各的。业务暂时看不出差异，等它里面放了缓存、计数器或连接，问题才会以“数据偶尔不对”的形式出现。

也可以把 `PAYMENT_OPTIONS` 注入到两个服务里，各改一次 `currency`，观察另一个服务读到的值。`useValue` 共享同一个引用，改动会立刻传播；这正是配置要冻结的原因。

![图 02.01-2 token 与四种 provider 配方的对应关系](../../assets/0201-2-provider-recipes.svg)

> **图 02.01-2** 左侧是 token，中间是配方，右侧是最终实例；`useExisting` 指向已有实例，`useClass` 会新建。

## 边界与排错

`useValue` 不复制对象。所有消费者拿到同一个引用，一个人改了配置，其他人立刻看到脏数据。配置对象用 `Object.freeze` 冻住，或者只读约定。

`useExisting` 的目标必须已经注册。别名只改指向，不负责创建。目标不在 `providers` 里，启动就会报找不到依赖。

跨模块使用时，提供方要导出 token，不能只导出类。B 模块想注入 `PAYMENT_OPTIONS`，A 模块的 `exports` 里就得有 `PAYMENT_OPTIONS`。

`providers` 数组的顺序不影响解析。容器先收集全部登记项，再按依赖关系实例化。把 `PAYMENT_CLIENT` 写在 `PAYMENT_OPTIONS` 前面也能跑。

Provider 默认是单例，工厂只在启动时跑一次。把“当前用户”塞进工厂，等于把第一个请求的用户发给所有人。需要按请求隔离，再考虑请求作用域，并接受它沿依赖链传播的代价。

Nest 有三种作用域。默认单例，整个应用一份；请求作用域每个请求新建一份；瞬态作用域每个消费者新建一份。作用域会沿依赖链传播，链上有一个请求作用域，上游都会跟着变。多数业务服务用单例就够，只有确实要按请求隔离的数据才改。

可选依赖可以用 `@Optional()`，或者在 `inject` 里写 `{ token: METRICS, optional: true }`。没注册时注入 `undefined`，消费方必须判空。

测试时替换 Provider 也是同一套机制。把真实客户端换成 `useValue` 的假对象，业务服务不用改。前提是业务代码依赖 token，而不是自己 new。这条规则在写第一个服务时就该定下来。

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `can't resolve dependencies ... (?)` | 非类 token 忘了 `@Inject` | 参数上加 `@Inject(TOKEN)` |
| 注入参数错位 | `inject` 顺序和工厂参数不一致 | 按参数顺序排列 |
| 启动卡住或注入 `undefined` | 异步工厂没 resolve，或忘了 `return` | 加超时，明确返回值 |
| 两个消费者状态不一致 | `useClass` 多建了一份 | 改 `useExisting` |
| `useExisting` 启动报错 | 目标 token 没注册 | 先注册目标，再起别名 |
| 跨模块注入 Symbol 失败 | 只导出了类 | `exports` 补上 token |

## 收束

Provider 解决的是“对象怎么来”。先定 token，再选配方：现成对象用 `useValue`，要计算或异步用 `useFactory`，换实现用 `useClass`，复用已有实例用 `useExisting`。报依赖找不到时，按 token、注册、导出、导入的顺序查一遍，通常一两分钟就能定位。

下一节看对象创建之后的事：模块什么时候全局可用，五个生命周期钩子又按什么顺序执行。

<!-- chapter-nav:start -->
---

← [01.06 调试：断点为什么打不中](../01-导学与CLI/06-如何调试Nest项目.md) · [本章目录](README.md) · [02.02 全局模块与关闭钩子](02-全局模块和生命周期.md) →
<!-- chapter-nav:end -->
