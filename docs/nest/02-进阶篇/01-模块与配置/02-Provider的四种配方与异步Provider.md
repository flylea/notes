# Provider 的四种配方与异步 Provider

上一章把 `LoggerService` 放进了共享模块。

但 `providers: [LoggerService]` 只告诉容器一件事：需要 `LoggerService` 时创建一个它。

线上想把日志写进文件，本地想输出到终端时，这个写法不够用了。

你需要在不改 `RoomsService` 的前提下替换日志实现，也需要从环境变量读取前缀。

配方就是“一个 token 怎样取得实例”的规则。

Nest 提供了四种常用写法：`useClass`、`useValue`、`useFactory` 和 `useExisting`。

它们看起来都是 provider 对象，真正创建出来的实例却完全不同。

![一个 token 对应一种 Provider 配方](../../assets/0201-2-provider-recipes.svg)

*图 2-1：同一个 token 只能选择一种配方；配方决定容器新建类、使用现成值、调用工厂，还是指向已有 token。来源：本教程自绘。*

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

*图 2-2：异步 `useFactory` 的返回值会先被等待；Promise 失败时，启动过程也会失败。来源：本教程自绘。*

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
同一实例： true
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
同一实例： false
```

`useClass` 按 `LOGGER` 这个 token 又建了一个实例。

两个日志器现在各自保存状态，后续加计数器时就会互相看不到。

要共享同一个对象，使用 `useExisting`。

要一份独立的新对象，使用 `useClass`。

如果忘记登记 `LOGGER_OPTIONS`，启动会报告 `LoggerService` 的构造器依赖无法解析。

恢复方法是把配置 provider 放回同一个模块，并通过 `imports` 引入需要共享的模块。

## 本章小结

你现在能根据实例来源挑选配方：普通类用 `useClass`，固定值用 `useValue`，需要计算或异步准备时用 `useFactory`，共享别名用 `useExisting`。

异步工厂的返回值会被等待，失败会阻止应用启动。

同一个 token 只对应一条创建规则，需要第二个名字时不要重复创建对象。

下一章把缓存模块写成可传参数的动态模块。

## 参考链接

- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Custom Providers](https://docs.nestjs.com/fundamentals/custom-providers)
