# Provider 的四种配方与异步 Provider

上一章把 `LoggerService` 放进了共享模块。

但 `providers: [LoggerService]` 只告诉容器一件事：需要 `LoggerService` 时创建一个它。

线上想把日志写进文件，本地想输出到终端时，这个写法不够用了。

你需要在不改 `RoomsService` 的前提下替换日志实现，也需要从环境变量读取前缀。

配方就是“一个 token 怎样取得实例”的规则。

Nest 提供了四种常用写法：`useClass`、`useValue`、`useFactory` 和 `useExisting`。

它们看起来都是 provider 对象，实际创建出来的实例却完全不同。

![一个 token 对应一种 Provider 配方](../../assets/0201-2-provider-recipes.svg)

*图 2-1：同一个 token 只能选择一种配方；配方决定容器新建类、使用现成值、调用工厂，还是指向已有 token。*

## 简写、类配方和值配方

先看最熟悉的写法。

```ts
providers: [RoomsService]
```

它是下面这份登记的简写：

```ts
providers: [
  { provide: RoomsService, useClass: RoomsService },
]
```

上面这份展开写法中，`provide` 是查找键，也就是 token。

`useClass` 是容器实际创建的类。

简写只在 token 与实现类同名时成立。

如果 token 是一个 Symbol，或者实现类换成了子类，就必须写出 `provide`。

给日志配置定义两个 Symbol，避免字符串重名。

`meeting-api/src/common/logger.constants.ts`

```ts
export const DEFAULT_LOGGER_PREFIX = Symbol('DEFAULT_LOGGER_PREFIX');
export const LOGGER_OPTIONS = Symbol('LOGGER_OPTIONS');
export const LOGGER = Symbol('LOGGER');
```

上面这段把三个 token 定义成 Symbol，运行时不会与其他模块的同名键冲突。

日志器现在需要一份配置，而不再把前缀写死。

`meeting-api/src/common/logger.service.ts`

```ts
import { Inject, Injectable } from '@nestjs/common';
import { LOGGER_OPTIONS } from './logger.constants.js';

export type LoggerOptions = {
  prefix: string;
};

@Injectable()
export class LoggerService {
  constructor(
    @Inject(LOGGER_OPTIONS)
    protected readonly options: LoggerOptions,
  ) {}

  log(message: string): void {
    console.log(`${this.options.prefix} ${message}`);
  }
}
```

上面这段构造器通过 `@Inject(LOGGER_OPTIONS)` 声明依赖。

`LOGGER_OPTIONS` 在运行时是一个 Symbol。

参数类型 `LoggerOptions` 在 JavaScript 中已经被擦掉，无法作为注入 token。

所以这里必须用 `@Inject(LOGGER_OPTIONS)` 告诉 Nest 查哪个键。

先准备默认前缀，这是一份固定值，适合 `useValue`。

`meeting-api/src/common/logger.module.ts`

```ts
import { Module } from '@nestjs/common';
import {
  DEFAULT_LOGGER_PREFIX,
  LOGGER,
  LOGGER_OPTIONS,
} from './logger.constants.js';
import { LoggerService, type LoggerOptions } from './logger.service.js';

@Module({
  providers: [
    {
      provide: DEFAULT_LOGGER_PREFIX,
      useValue: '[meeting-api]',
    },
    {
      provide: LOGGER_OPTIONS,
      useFactory: async (defaultPrefix: string): Promise<LoggerOptions> => {
        await Promise.resolve();
        return {
          prefix: process.env.LOG_PREFIX ?? defaultPrefix,
        };
      },
      inject: [DEFAULT_LOGGER_PREFIX],
    },
    {
      provide: LoggerService,
      useClass: LoggerService,
    },
    {
      provide: LOGGER,
      useExisting: LoggerService,
    },
  ],
  exports: [LoggerService, LOGGER],
})
export class LoggerModule {}
```

这段代码把四种配方放在了一起。

`DEFAULT_LOGGER_PREFIX` 使用现成字符串，容器不会调用构造器。

`LOGGER_OPTIONS` 使用异步函数计算前缀，Nest 会等 Promise 完成。

`LoggerService` 使用类配方创建实例，并自动注入它的构造器参数。

`LOGGER` 使用现有对象配方，它只是同一个实例的第二个名字。

工厂函数的参数按 `inject` 数组的顺序传入。

把 `inject` 的顺序改掉，参数类型不会在运行时检查，对象却会传到错误的位置。

`useValue` 也不会复制对象。

后面把同一份配置对象里的 `prefix` 改掉时，引用它的 `LoggerService` 会立刻看到新值。

## 用 useClass 切换日志实现

只在终端打印，无法保留请求高峰时的记录。

新建一个文件日志器。

`meeting-api/src/common/file-logger.service.ts`

```ts
import { Inject, Injectable } from '@nestjs/common';
import { appendFileSync, mkdirSync } from 'node:fs';
import { LOGGER_OPTIONS } from './logger.constants.js';
import {
  LoggerService,
  type LoggerOptions,
} from './logger.service.js';

@Injectable()
export class FileLogger extends LoggerService {
  constructor(
    @Inject(LOGGER_OPTIONS) options: LoggerOptions,
  ) {
    super(options);
  }

  override log(message: string): void {
    mkdirSync('logs', { recursive: true });
    appendFileSync(
      'logs/app.log',
      `${this.options.prefix} ${message}\n`,
    );
  }
}
```

`FileLogger` 继承 `LoggerService`，只覆盖输出动作。

前缀仍来自同一个 `LOGGER_OPTIONS`，不会在子类里再写一份。

让模块按环境变量选择实现。

```diff
 import { LoggerService, type LoggerOptions } from './logger.service.js';
+import { FileLogger } from './file-logger.service.js';

     {
       provide: LoggerService,
-      useClass: LoggerService,
+      useClass:
+        process.env.LOG_TARGET === 'file'
+          ? FileLogger
+          : LoggerService,
     },
```

这里仍然使用类配方。

容器会创建 `useClass` 指定的类，并把 `useClass` 的构造器依赖照常注入。

这也是 `useClass` 和 `useFactory` 的差别。

类配方让容器负责构造，工厂配方由你的函数返回实例。

启动服务并请求会议室列表：

```bash
LOG_TARGET=file LOG_PREFIX='[dev]' pnpm start:dev
curl http://localhost:3000/rooms
```

上面两条命令让日志器写入文件，再请求一次会议室列表。

终端不再出现查询日志。

文件 `logs/app.log` 里出现一行：

```text
[dev] 查询会议室
```

再把 `LOG_TARGET` 改成 `console`，重启服务。

`RoomsService` 一行都没改，日志却回到了终端。

这说明调用方只依赖 `LoggerService` 这个 token。

## 用 useFactory 等待异步配置

工厂配方适合那些不能直接 `new` 出来的对象。

例如日志目标要从远程配置服务读取。

读取是异步的，模块文件加载时还没有结果。

把 `LOGGER_OPTIONS` 的工厂改成异步函数：

```ts
{
  provide: LOGGER_OPTIONS,
  useFactory: async (defaultPrefix: string): Promise<LoggerOptions> => {
    const configured = await loadLogPrefix();
    if (configured === '') {
      throw new Error('日志前缀不能为空');
    }
    return {
      prefix: configured ?? defaultPrefix,
    };
  },
  inject: [DEFAULT_LOGGER_PREFIX],
}

async function loadLogPrefix(): Promise<string | undefined> {
  await new Promise((resolve) => setTimeout(resolve, 10));
  return process.env.LOG_PREFIX;
}
```

上面这段工厂函数先等待 `loadLogPrefix()`，得到字符串后再组装配置。

容器先执行工厂函数。

它拿到 Promise 后不会立刻把“半个配置”交给日志器。

只有 Promise 兑现，Nest 才创建依赖 `LOGGER_OPTIONS` 的 `LoggerService`。

![异步工厂完成后才继续创建依赖它的对象](../../assets/0202-1-async-provider.svg)

*图 2-2：异步 `useFactory` 的返回值会先被等待；Promise 失败时，启动过程也会失败。*

工厂里抛错时，应用不会开始监听端口。

终端会显示 `日志前缀不能为空`，并终止启动。

恢复办法是设置非空的 `LOG_PREFIX`，或者删掉对应环境变量，让默认前缀生效。

如果工厂只是返回一个尚未完成的 Promise，类型检查不会报错。

Nest 会等待最终值，这个时间会计入应用启动时间。

把远程请求放在每次业务调用里，会让每个请求都变慢。

只在启动阶段读取一次配置，符合大多数配置的使用方式。

## useExisting 只是别名

现在把日志器从类 token 改成 Symbol token，同时保留类 token。

```diff
 -import { LoggerService } from '../../common/logger.service.js';
+import { LOGGER } from '../../common/logger.constants.js';
+import { LoggerService } from '../../common/logger.service.js';

 @Injectable()
 export class RoomsService {
   constructor(
     @Inject(ROOMS_OPTIONS) private readonly options: RoomsOptions,
-    private readonly logger: LoggerService,
+    @Inject(LOGGER) private readonly logger: LoggerService,
   ) {}
 }
```

调用方把 `LOGGER` 当作 token。

模块里 `useExisting: LoggerService` 把两个 token 指向同一个实例。

为了确认没有创建两份，临时运行一个脚本。

`meeting-api/src/dev/inspect-logger.ts`

```ts
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { LOGGER } from '../common/logger.constants.js';
import { LoggerService } from '../common/logger.service.js';

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: false,
});

console.log(
  '同一实例：',
  app.get(LOGGER) === app.get(LoggerService),
);

await app.close();
```

上面这段脚本只创建应用上下文，用 `===` 比较两个 token 拿到的对象。

执行：

```bash
pnpm tsx src/dev/inspect-logger.ts
```

输出是：

```text
同一实例：true
```

把 `useExisting` 临时换成 `useClass: LoggerService`，再执行一次。

```diff
     {
       provide: LOGGER,
-      useExisting: LoggerService,
+      useClass: LoggerService,
     },
```

输出会变成：

```text
同一实例：false
```

`useClass` 按 `LOGGER` 这个 token 又建了一个实例。

两个日志器现在各自保存状态，后续加计数器时就会互相看不到。

要共享同一个对象，使用 `useExisting`。

要一份独立的新对象，使用 `useClass`。

如果忘记登记 `LOGGER_OPTIONS`，启动会报告 `LoggerService` 的构造器依赖无法解析。

恢复方法是把配置 provider 放回同一个模块，并通过 `imports` 引入需要共享的模块。

## 参考拆解：useValue、useFactory 与异步 Provider

下面保留参考教程的完整步骤、代码和截图，用来把概念和实际操作对应起来。

代码里出现的 TypeORM、MySQL、class-validator、Passport、@nestjs/jwt、Swagger 或 Express 写法属于参考项目背景；当前项目按 NestJS 12、NodeAdapter、Zod 4 与官方认证包编写，读到旧写法时只对照思路，不直接照抄进新项目。

除了指定 class 外，还可以直接指定一个值，让 IoC 容器来注入。

![图 3](../../assets/nest-ref/53d8d277ce5c.png)

*图 3：参考教程中与“除了指定 class 外，还可以直接指定一个值，让 IoC 容器来注入。”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/572363326c364b05ac54a72b0c84b2b7~tplv-k3u1fbpfcp-watermark.image?)。*

```ts
{
    provide: 'person',
    useValue: {
        name: 'aaa',
        age: 20
    }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

使用 provide 指定 token，使用 useValue 指定值。

然后在对象里注入它：

![图 4](../../assets/nest-ref/743499cf91ea.png)

*图 4：参考教程中与“然后在对象里注入它：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/861e16c386de4bc783d0c617414afc1d~tplv-k3u1fbpfcp-watermark.image?)。*

```ts
@Inject('person') private readonly person: {name: string, age: number}
```

调试一下可以看到，确实是注入了：

![图 5](../../assets/nest-ref/30faf34f948f.png)

*图 5：参考教程中与“调试一下可以看到，确实是注入了：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4111c661544e43e8b84cd55aa64a3891~tplv-k3u1fbpfcp-watermark.image?)。*

provider 的值可能是动态产生的，Nest 也同样支持：

```ts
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

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

我们可以使用 useFactory 来动态创建一个对象。

在对象里注入：

![图 6](../../assets/nest-ref/d0164336de3e.png)

*图 6：参考教程中与“在对象里注入：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d1533e1b359f48268f04a15849242849~tplv-k3u1fbpfcp-watermark.image?)。*

```ts
@Inject('person2') private readonly person2: {name: string, desc: string}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

类型是 {name: string, age: number} 。

调试下，也是可以拿到创建出的对象的：

![图 7](../../assets/nest-ref/438f494f0bef.png)

*图 7：参考教程中与“调试下，也是可以拿到创建出的对象的：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d3700565f2434399a4debd44cd7890fe~tplv-k3u1fbpfcp-watermark.image?)。*

这个 useFactory 支持通过参数注入别的 provider：

![图 8](../../assets/nest-ref/67d7e37ec880.png)

*图 8：参考教程中与“这个 useFactory 支持通过参数注入别的 provider：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e6f2d3acc1144107bd8c20e8f0c6a1dc~tplv-k3u1fbpfcp-watermark.image?)。*

```ts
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

通过 inject 声明了两个 token，一个是字符串 token 的 person，一个是 class token 的 AppService。

也就是注入这两个 provider：

![图 9](../../assets/nest-ref/9aac5c6a7928.png)

*图 9：参考教程中与“也就是注入这两个 provider：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b16f838981da41838058d98c46ed28b2~tplv-k3u1fbpfcp-watermark.image?)。*

在 return 那里打个断点。

可以看到，在调用 useFactory 方法的时候，Nest 就会注入这两个对象：

![图 10](../../assets/nest-ref/b6994ae26847.png)

*图 10：参考教程中与“可以看到，在调用 useFactory 方法的时候，Nest 就会注入这两个…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/98d5adad4b3243c0938373a8ec7fc614~tplv-k3u1fbpfcp-watermark.image?)。*

useFactory 支持异步：

![图 11](../../assets/nest-ref/dcb500d34984.png)

*图 11：参考教程中与“useFactory 支持异步：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/395855d591fa4170a3b6cf22c5b6e16e~tplv-k3u1fbpfcp-watermark.image?)。*

```ts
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

Nest 会等拿到异步方法的结果之后再注入：

![图 12](../../assets/nest-ref/69860111a6c1.png)

*图 12：参考教程中与“Nest 会等拿到异步方法的结果之后再注入：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/feec815403a24b4a876edebc9d766786~tplv-k3u1fbpfcp-watermark.image?)。*

这样就可以更灵活的创建注入对象。

此外，provider 还可以通过 useExisting 来指定别名：

![图 13](../../assets/nest-ref/8d55f77b12ed.png)

*图 13：参考教程中与“此外，provider 还可以通过 useExisting 来指定别名：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2b7c4ae6ba8a49fdbea47270b7745c01~tplv-k3u1fbpfcp-watermark.image?)。*

```ts
{
  provide: 'person4',
  useExisting: 'person2'
}
```

这里就是给 person2 的 token 的 provider 起个新的 token 叫做 person4。

然后就可以用新 token 来注入了：

![图 14](../../assets/nest-ref/f2141e2a3b57.png)

*图 14：参考教程中与“然后就可以用新 token 来注入了：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/84b3884c85434ee78f9ec36c4584798d~tplv-k3u1fbpfcp-watermark.image?)。*

这些自定义 provider 的方式里，最常用的是 useClass，不过我们一般会用简写，也就是直接指定 class。

useClass 的方式由 IoC 容器负责实例化，我们也可以用 useValue、useFactory 直接指定对象。

useExisting 只是用来起别名的，有的场景下会用到。

比如 @nestjs/typeorm 里就用到了 useValue、useFactory、useExisting：

它用 useValue 来[注入一段字符串](https://github.com/nestjs/typeorm/blob/153da09a384fdbf797b66e4500b69a72a7a47b78/lib/typeorm-core.module.ts#L113-L116)：

![图 15](../../assets/nest-ref/bfe8ceffd5b2.png)

*图 15：参考教程中与“它用 useValue 来注入一段字符串：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/15215da691aa4fb5b52e38c20b7cdaa7~tplv-k3u1fbpfcp-watermark.image?)。*

用 useFactory 根据传入的 options [动态创建数据库连接对象](https://github.com/nestjs/typeorm/blob/153da09a384fdbf797b66e4500b69a72a7a47b78/lib/typeorm-core.module.ts#L83-L101)：

![图 16](../../assets/nest-ref/4edf83958abf.png)

*图 16：参考教程中与“用 useFactory 根据传入的 options 动态创建数据库连接对象…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5cbc4ddcecee4f8e89f089af85fa77a1~tplv-k3u1fbpfcp-watermark.image?)。*

用 useExisting 给 DataSource 起了一个 Connection 的[别名](https://github.com/nestjs/typeorm/blob/153da09a384fdbf797b66e4500b69a72a7a47b78/lib/typeorm-core.module.ts#L68-L71)：

![图 17](../../assets/nest-ref/df881df4edc1.png)

*图 17：参考教程中与“用 useExisting 给 DataSource 起了一个 Connec…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f45fa90bb49943e18db58300fc5cf8ad~tplv-k3u1fbpfcp-watermark.image?)。*

这里是一个版本用了 Connection，一个版本用了 DataSource，通过 useExisting 起别名就可以兼容两者。

此外，如果觉得构造器注入写起来不方便，可以使用属性注入，效果一样：

![图 18](../../assets/nest-ref/1172a29d7066.png)

*图 18：参考教程中与“此外，如果觉得构造器注入写起来不方便，可以使用属性注入，效果一样：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a058deb301c0444fa650bd68cde366fb~tplv-k3u1fbpfcp-watermark.image?)。*

![图 19](../../assets/nest-ref/9c40823e57ed.png)

*图 19：参考教程中与“此外，如果觉得构造器注入写起来不方便，可以使用属性注入，效果一样：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1754ddc10e9144efbd79921cfb62ea05~tplv-k3u1fbpfcp-watermark.image?)。*

案例代码在[小册仓库](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/custom-provider)。

## 本章小结

你现在能根据实例来源挑选配方：普通类用 `useClass`，固定值用 `useValue`，需要计算或异步准备时用 `useFactory`，共享别名用 `useExisting`。

异步工厂的返回值会被等待，失败会阻止应用启动。

同一个 token 只对应一条创建规则，需要第二个名字时不要重复创建对象。

下一章把缓存模块写成可传参数的动态模块。

## 参考链接

- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Custom Providers](https://docs.nestjs.com/fundamentals/custom-providers)
