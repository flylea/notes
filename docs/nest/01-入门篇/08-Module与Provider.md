# Module 与 Provider

Nest 实现了 IoC 容器，会从入口模块开始扫描，分析 Module 之间的引用关系、对象之间的依赖关系，自动把 provider 注入到目标对象。
上一章用 `@Injectable` 的 class 做了演示，这一章把 provider 的其他写法看全。

## 一个 Provider 的完整写法

我们创建一个演示项目：

```bash
pnpm dlx @nestjs/cli@12.1.0 new custom-provider --package-manager pnpm
```

![](../assets/nest-ref/4a01e33f3722.png)

*图 1：创建 custom-provider 项目。*

可以看到 `AppService` 是被 `@Injectable` 修饰的 class：

![](../assets/nest-ref/5312214238f9.png)

*图 2：`@Injectable` 声明的 AppService。*

在 Module 的 `providers` 里声明：

![](../assets/nest-ref/bedfb6f7b14c.png)

*图 3：在 providers 数组里登记 AppService。*

这就是 provider。
其实这是一种简写，完整的写法是这样的：

![](../assets/nest-ref/753f55473143.png)

*图 4：provider 的完整写法。*

```javascript
{
  provide: AppService,
  useClass: AppService
}
```

上面的写法通过 `provide` 指定 token，通过 `useClass` 指定对象的类，Nest 会自动对它做实例化后用来注入。
在 `AppController` 的构造器参数里声明了 `AppService` 的依赖，就会自动注入：

![](../assets/nest-ref/ea4205dd21a7.png)

*图 5：构造器注入 AppService。*

如果不想用构造器注入，也可以属性注入：

![](../assets/nest-ref/d0647765e866.png)

*图 6：属性注入的写法。*

```javascript
@Inject(AppService)
private readonly appService: AppService;
```

这段代码通过 `@Inject` 指定注入的 provider 的 token 即可。
有的同学说，在构造器参数里指定 `AppService` 的依赖的时候也没指定 token 啊？
那是因为 `AppService` 这个 class 本身就是 token。

## 用字符串做 Token

当然，这个 token 也可以是字符串：

![](../assets/nest-ref/c96c7780f0d6.png)

*图 7：token 用字符串的写法。*

```javascript
{
    provide: 'app_service',
    useClass: AppService
}
```

上面的 provider 把 token 换成了字符串 `'app_service'`。
如果 token 是字符串的话，注入的时候就要用 `@Inject` 手动指定注入对象的 token 了：

![](../assets/nest-ref/9ce51f0fc3ac.png)

*图 8：字符串 token 要用 `@Inject` 指定。*

```javascript
@Inject('app_service') private readonly appService: AppService
```

这段代码里 `@Inject('app_service')` 告诉 Nest：这个参数要注入 token 为 `'app_service'` 的那个 provider。
也就是说，用字符串或者 class 做 token 的 provider，都可以正确被注入到目标对象。
相比之下，用 class 做 token 可以省去 `@Inject`，比较简便。

## useValue：直接指定一个值

除了指定 class 外，还可以直接指定一个值，让 IoC 容器来注入。

![](../assets/nest-ref/53d8d277ce5c.png)

*图 9：useValue 的写法。*

```javascript
{
    provide: 'person',
    useValue: {
        name: 'aaa',
        age: 20
    }
}
```

上面的代码使用 `provide` 指定 token，使用 `useValue` 指定要注入的值。
然后在对象里注入它：

![](../assets/nest-ref/743499cf91ea.png)

*图 10：注入 `person` 这个 token。*

```javascript
@Inject('person') private readonly person: {name: string, age: number}
```

上面的 `@Inject('person')` 拿到的就是 `useValue` 里写的那个对象。

## useFactory：动态创建对象

provider 的值可能是动态产生的，Nest 也同样支持：

```javascript
{
    provide: 'person2',
    useFactory() {
        return {
            name: 'bbb',
            desc: 'cccc'
        }
    }
}
```

上面的代码使用 `useFactory` 来动态创建一个对象。
在对象里注入：

![](../assets/nest-ref/d0164336de3e.png)

*图 11：注入 factory 创建的 person2。*

```javascript
@Inject('person2') private readonly person2: {name: string, desc: string}
```

这段代码拿到的是 `useFactory` 返回的对象。
这个 `useFactory` 支持通过参数注入别的 provider：

![](../assets/nest-ref/67d7e37ec880.png)

*图 12：useFactory 的参数和 inject。*

```javascript
{
  provide: 'person3',
  useFactory(person: { name: string }, appService: AppService) {
    return {
      name: person.name,
      desc: appService.getHello()
    }
  },
  inject: ['person', AppService]
}
```

上面的写法通过 `inject` 声明了两个 token，一个是字符串 token 的 `person`，一个是 class token 的 `AppService`。
也就是注入这两个 provider：

![](../assets/nest-ref/9aac5c6a7928.png)

*图 13：注入 person3 时拿到工厂的返回值。*

`useFactory` 支持异步：

![](../assets/nest-ref/dcb500d34984.png)

*图 14：异步的 useFactory。*

```javascript
{
  provide: 'person5',
  async useFactory() {
    await new Promise((resolve) => {
      setTimeout(resolve, 3000);
    });
    return {
      name: 'bbb',
      desc: 'cccc'
    }
  },
},
```

上面的异步 factory 在返回之前会等 3 秒。
Nest 会等拿到异步方法的结果之后再注入，这样就可以更灵活地创建注入对象。

## useExisting：给已有 Provider 起别名

此外，provider 还可以通过 `useExisting` 来指定别名：

![](../assets/nest-ref/8d55f77b12ed.png)

*图 15：useExisting 的写法。*

```javascript
{
  provide: 'person4',
  useExisting: 'person2'
}
```

上面的写法给 `person2` 的 token 的 provider 起个新的 token 叫做 `person4`。
然后就可以用新 token 来注入了：

![](../assets/nest-ref/f2141e2a3b57.png)

*图 16：用新 token 注入到同一个实例。*

这些自定义 provider 的方式里，最常用的是 `useClass`，不过我们一般会用简写，也就是直接指定 class。
`useClass` 的方式由 IoC 容器负责实例化，我们也可以用 `useValue`、`useFactory` 直接指定对象。
`useExisting` 只是用来起别名的，有的场景下会用到。

## 全局模块

模块导出 provider，另一个模块需要 imports 它才能用这些 provider。
但如果这个模块被很多模块依赖了，那每次都要 imports 就很麻烦，能不能设置成全局的，它导出的 provider 直接可用呢？

在 Module 上加一个 `@Global` 的装饰器，然后在其他模块里把对应的 imports 去掉：

```ts
import { Global, Module } from '@nestjs/common';

@Global()
@Module({
  providers: [ConfigService],
  exports: [ConfigService],
})
export class ConfigModule {}
```

上面的 `@Global()` 让 `ConfigModule` 导出的 provider 在其他模块里可以直接注入。
不过全局模块还是尽量少用，不然注入的很多 provider 都不知道来源，会降低代码的可维护性。

## 放回 meeting-api：用 useValue 提供配置

会议室规则里有一条容量上限 50。
把它写死在 Service 里，以后调整上限就要改业务代码；用 `useValue` 把它做成 provider 更合适：

```ts
export const ROOM_LIMITS = Symbol('ROOM_LIMITS');

export type RoomLimits = {
  maxCapacity: number;
};
```

```ts
@Module({
  controllers: [RoomsController],
  providers: [
    RoomsService,
    {
      provide: ROOM_LIMITS,
      useValue: { maxCapacity: 50 } satisfies RoomLimits,
    },
  ],
})
export class RoomsModule {}
```

上面的 `ROOM_LIMITS` 是一个 Symbol token，用 `useValue` 把 `{ maxCapacity: 50 }` 注册进容器。
Service 里通过 `@Inject(ROOM_LIMITS)` 拿到它，容量规则就不再散落在业务代码里。

## 注入失败时怎样恢复

启动时报 `Nest can't resolve dependencies of the RoomsService (?)`，先检查 `@Inject(ROOM_LIMITS)` 里的 token 和 `providers` 里的 `provide` 是不是同一个。
如果一个是字符串 `'ROOM_LIMITS'`，另一个是 `Symbol('ROOM_LIMITS')`，即使名字一样也匹配不上。

统一成同一个常量再重启，报错就会消失。

## 总结

一般情况下，provider 是通过 `@Injectable` 声明，然后在 `@Module` 的 `providers` 数组里注册的 class。
默认的 token 就是 class，这样不用使用 `@Inject` 来指定注入的 token。
但也可以用字符串或 Symbol 类型的 token，不过注入的时候要用 `@Inject` 单独指定。

除了可以用 `useClass` 指定注入的 class，还可以用 `useValue` 直接指定注入的对象。
如果想动态生成对象，可以使用 `useFactory`，它的参数也注入 IoC 容器中的对象，然后动态返回 provider 的对象。
如果想起别名，可以用 `useExisting` 给已有的 token 指定一个新 token。

灵活运用这些 provider 类型，就可以利用 Nest 的 IoC 容器中注入任何对象。

下一章在请求进入 handler 之前加一道 Guard，做身份和权限检查。
