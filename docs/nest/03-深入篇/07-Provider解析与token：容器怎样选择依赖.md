# Provider 解析与 token：容器怎样选择依赖

`RoomsService` 的构造器里写的是 `@Inject(PRISMA) private readonly db: Database`。

`PRISMA` 只是一个 `Symbol('PRISMA')`，容器却能凭它找到一个数据库客户端。

同一个项目里，`LoggerService` 既能按类名注入，也能通过 `LOGGER` 这个别名注入。

容器不是按变量名或类型声明猜的，它每一步都拿着 token 在登记表里查。

这一章看 token 有哪些种类、容器去哪里查、查到之后按什么配方创建对象。

![AppModule 导入 RoomsModule 与 DatabaseModule，PRISMA 通过 exports 对其他模块可见](../assets/0507-1-token-visibility.svg)

*图 1：Provider 登记在模块作用域里，只有 exports 里的 token 才能被导入它的模块使用。*

## token 是登记和查找共用的键

每个 Provider 在容器里都有一条记录，记录的主键叫 token。

token 可以是类构造函数、字符串或 Symbol。

Nest 的源码把这几类值统一定义成 `InjectionToken` 类型。

```ts
export type InjectionToken<T = any> =
  | string
  | symbol
  | Type<T>
  | Abstract<T>
  | Function;
```

上面这个类型只约束写法，运行时不会创建任何叫 `InjectionToken` 的对象。

写成 `@Injectable() class RoomsService {}` 并放进 `providers` 时，token 就是 `RoomsService` 这个类。

写成 `{ provide: PRISMA, useValue: db }` 时，token 是 Symbol 值 `PRISMA`。

写成 `{ provide: 'APP_CONFIG', useFactory: loadConfig }` 时，token 是字符串 `'APP_CONFIG'`。

模块扫描阶段登记的是 token，实例化阶段查找的也是 token，两边必须完全相等。

## 容器去哪里查找依赖

`RoomsService` 声明在 `RoomsModule` 里，容器先在当前模块的作用域中找 `PRISMA`。

`RoomsModule` 的 `providers` 只有 `RoomsService` 和 `RoomPolicy`，没有 `PRISMA`。

接着容器检查 `RoomsModule` 导入的模块，看它们的 `exports` 里有没有 `PRISMA`。

`DatabaseModule` 导入了数据库客户端并写了 `exports: [PRISMA]`，同时被 `@Global()` 标记，查找成功。

`DatabaseModule` 的真实代码很短，完整展示了自定义 Provider 的登记方式。

```ts
@Global()
@Module({
  providers: [{ provide: PRISMA, useValue: db }],
  exports: [PRISMA],
})
export class DatabaseModule {}
```

上面这段代码把 `db` 这个代理对象登记在 `PRISMA` 名下，并导出给所有模块。

`useValue` 表示值已经存在，容器只负责保存和返回，不调用构造函数。

如果去掉 `exports: [PRISMA]`，即使模块标了 `@Global()`，其他模块的构造器也拿不到它。

恢复办法是把要共享的 token 写进 `exports`，再重启应用。

`RoomsModule` 并没有在 `imports` 里写 `DatabaseModule`，它仍然能注入成功，因为 `@Global()` 让导出项全局可见。

非全局模块必须显式导入才能使用对方的导出项，这一点决定了模块之间的可见范围。

## 四种 Provider 配方解析时的差别

同一个 token 可以用不同方式提供值，容器解析时执行的动作不同。

![useValue、useClass、useFactory、useExisting 四种配方解析后的结果](../assets/0507-2-provider-recipes.svg)

*图 2：`useValue` 返回现成值，`useClass` 创建新实例，`useFactory` 调用工厂，`useExisting` 复用已有实例。*

`useValue` 直接返回写好的值。

```ts
{ provide: PRISMA, useValue: db }
```

这段配置每次解析 `PRISMA` 都得到同一个 `db` 对象，适合连接池和配置常量。

`useClass` 让容器创建指定类的实例。

```ts
{ provide: LoggerService, useClass: LoggerService }
```

上面这条配置与直接把 `LoggerService` 写进 `providers` 等价，容器仍会读取它的构造器参数。

把 `useClass` 换成另一个类，就能在不改业务代码的情况下替换实现。

`useFactory` 把创建逻辑交给一个函数，参数由 `inject` 数组声明。

```ts
{
  provide: 'APP_CONFIG',
  useFactory: (config: ConfigService) => ({
    port: config.getOrThrow<number>('port'),
    corsOrigins: config.getOrThrow<string[]>('corsOrigins'),
  }),
  inject: [ConfigService],
}
```

上面的工厂函数接收已经解析好的 `ConfigService`，返回一个普通对象作为 `'APP_CONFIG'` 的值。

`inject` 数组的第 0 项对应工厂函数的第 0 个参数，后面的参数依次对齐。

`useExisting` 只建立别名，不创建新实例。

```ts
{
  provide: 'LOGGER',
  useExisting: LoggerService,
}
```

上面这条配置让 `@Inject('LOGGER')` 和 `@Inject(LoggerService)` 拿到同一个对象。

用 `app.get('LOGGER') === app.get(LoggerService)` 比较，结果应该是 `true`。

把 `useExisting` 写成 `useClass`，两个 token 各建一个实例，比较结果变成 `false`。

## 异步工厂与启动顺序

工厂函数可以是 `async`，返回 Promise。

```ts
{
  provide: 'REDIS_CONNECTION',
  useFactory: async (config: ConfigService) => {
    const client = createRedisClient(config.getOrThrow<string>('redis.url'));
    await client.ping();
    return client;
  },
  inject: [ConfigService],
}
```

这段工厂函数在返回客户端之前先执行 `ping`，连接失败时抛出异常。

容器会等待 Promise 完成后再创建依赖它的业务对象，所以 `RoomsService` 构造器拿到的已经是可用连接。

如果 `ping` 失败，异常会让整个应用启动失败，端口不会打开。

这比先启动、等第一个请求进来才报连接错误更容易发现，也更适合配置必填依赖。

工厂里的异常信息要写清是哪一个 token 初始化失败，否则只看到连接超时很难定位。

## 解析结果怎样验证

不用发请求也能检查某个 token 解析成什么对象。

在启动脚本或 `src/dev` 的练习文件里，可以从应用容器直接取出实例。

```ts
const app = await NestFactory.createApplicationContext(AppModule);
const rooms = app.get(RoomsService);
const db = app.get<Database>(PRISMA);
console.log(rooms instanceof RoomsService, typeof db.orm);
await app.close();
```

上面这段代码没有启动 HTTP 服务，只初始化容器并验证解析结果。

`app.get(token)` 在当前应用上下文里按与构造器注入相同的规则查找 token。

查不到时会抛出 `Nest could not find ... element (this provider does not exist in the current context)`。

用完调用 `app.close()`，让已经创建的资源正常释放。

## 常见失败与恢复

启动时报 `Nest can't resolve dependencies of the RoomsService (?)`，先确认 `PRISMA` 在模块里注册过。

再检查导出和导入：`DatabaseModule` 的 `exports` 有没有 `PRISMA`，非全局模块有没有被当前模块 `imports`。

如果报错位置是字符串或 Symbol token，检查声明方和注入方是不是同一个变量。

`Symbol('PRISMA')` 每次调用都会得到新值，两个同名 Symbol 并不相等，必须导出同一个常量。

使用 `useExisting` 时报找不到目标，通常是被别名指向的 token 根本没有登记。

先在同一个模块里登记 `LoggerService`，再写 `useExisting: LoggerService`。

使用 `app.get(token)` 验证时，记得 `app.close()`，否则进程可能因为连接池或定时器没有释放而不退出。

## 用最小模块复现无法解析依赖

下面这段模块缺少 `RoomsService` 的 Provider，启动时会解析失败。

```ts
import { Module } from '@nestjs/common';
import { RoomsController } from './rooms.controller.js';

@Module({
  controllers: [RoomsController],
})
export class RoomsModule {}
```

如果 `RoomsController` 的构造器需要 `RoomsService`，启动日志会指出 `RoomsController` 的某个依赖无法解析。

先检查 `RoomsService` 是否在同一个模块的 `providers` 中，或者是否由被 `imports` 的模块 `exports` 出来。

再看构造器参数上的 token 是否一致，字符串 token 要同时在 `provide` 和 `@Inject()` 中使用同一个值。

恢复后重新启动，观察启动日志是否继续报依赖错误，不要只凭接口能访问来判断。

## 用 Symbol 避免字符串 token 冲突

字符串 token 容易在不同模块里不小心重名，导出时可以使用一个共享的 Symbol。

```ts
export const ROOMS_OPTIONS = Symbol('ROOMS_OPTIONS');
```

模块 A 和模块 B 都导入这个常量后，`provide: ROOMS_OPTIONS` 和 `@Inject(ROOMS_OPTIONS)` 才是同一个 token。

如果两个文件各自写 `Symbol('ROOMS_OPTIONS')`，它们不是同一个值，容器仍然找不到 Provider。

## 本章小结

token 是 Provider 登记的键，可以是类、字符串或 Symbol，读写双方必须引用同一个值。

容器按模块作用域查找，先本地再导入模块的导出项，`@Global()` 让导出项全局可用。

`useValue` 返回现值，`useClass` 创建实例，`useFactory` 调用函数，`useExisting` 建立别名。

异步工厂在启动阶段完成，失败会让应用拒绝启动，下一篇沿着一次请求看这些实例怎样被调用。

## 参考链接

- [NestJS: Providers](https://docs.nestjs.com/providers)
- [NestJS: Custom providers](https://docs.nestjs.com/fundamentals/custom-providers)
- [NestJS: Modules](https://docs.nestjs.com/modules)
- [NestJS: Injection scopes](https://docs.nestjs.com/fundamentals/injection-scopes)
