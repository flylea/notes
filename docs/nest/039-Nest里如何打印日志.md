# 04.06 Nest 里如何打印日志

前面一直用 `console.log` 打日志。

它没有级别，不能按开关过滤，也不会自动带时间、进程号和来源。应用一启动，Nest 自己的日志已经比它完整：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/749f82a9fc894ac6859f9827b7845c34~tplv-k3u1fbpfcp-watermark.image?)

Nest 提供了自己的 `Logger`。业务代码用它，格式和级别就能和框架日志统一。

## 先用 Logger 打五条

创建项目：

```bash
pnpm dlx @nestjs/cli@12 new logger-demo \
  --package-manager pnpm \
  --skip-tests \
  --no-observe \
  --skills none
```

这条命令创建 Nest 12 项目。

在 `AppController` 里创建一个 `Logger`：

`logger-demo/src/app.controller.ts`

```ts
import { Controller, Get, Logger } from '@nestjs/common';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  private readonly logger = new Logger(AppController.name);

  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    this.logger.debug('debug message', AppController.name);
    this.logger.error('error message', AppController.name);
    this.logger.log('log message', AppController.name);
    this.logger.verbose('verbose message', AppController.name);
    this.logger.warn('warn message', AppController.name);

    return this.appService.getHello();
  }
}
```

`new Logger(AppController.name)` 给这个实例设置了上下文。后面每条日志都会自动带 `[AppController]`，不用每行重复写类名。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4f669d2514084ef7894f35bfe92e9439~tplv-k3u1fbpfcp-watermark.image?)

启动服务：

```bash
cd logger-demo
pnpm start:dev
```

终端出现 `Nest application successfully started` 后，浏览器访问 `http://localhost:3000`：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6c24ac2a4e1540fa88fdb51e8b11123d~tplv-k3u1fbpfcp-watermark.image?)

终端里的输出是这样：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7ead7a4c67254e3aa20ffe4bd84f1266~tplv-k3u1fbpfcp-watermark.image?)

方括号里的 `[AppController]` 是 context，后面的文字才是 message。`error` 还会带调用位置，排查时能直接跳到代码行。

## 关掉日志，或者只留一部分

创建应用时可以传 `logger` 选项。

`logger: false` 会关闭全部日志：

`logger-demo/src/main.ts`

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter(), {
  logger: false,
});
await app.listen(process.env.PORT ?? 3000);
```

这段配置让 Nest 不再打印启动日志，业务里的 `Logger` 也不会输出。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/17ec845196684061a38da9f7daa4e2a6~tplv-k3u1fbpfcp-watermark.image?)

也可以只开指定级别：

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter(), {
  logger: ['error', 'warn', 'log'],
});
await app.listen(process.env.PORT ?? 3000);
```

这个数组只保留 `error`、`warn` 和 `log`。`debug`、`verbose` 被过滤掉，适合生产环境减少日志量。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/aaea63a9c9e04a52854e6a58a5b0bd92~tplv-k3u1fbpfcp-watermark.image?)

日志级别从高到低是 `fatal`、`error`、`warn`、`log`、`debug`、`verbose`。数组按最严重的级别级联，传 `['log']` 时，`warn` 和 `error` 也会一起打开。

## 自定义 LoggerService

想换输出格式，可以写一个类实现 `LoggerService`：

`logger-demo/src/my-logger.ts`

```ts
import { LoggerService } from '@nestjs/common';

export class MyLogger implements LoggerService {
  log(message: unknown, context?: string) {
    console.log(`---log---[${context ?? 'App'}]---`, message);
  }

  error(message: unknown, context?: string) {
    console.log(`---error---[${context ?? 'App'}]---`, message);
  }

  warn(message: unknown, context?: string) {
    console.log(`---warn---[${context ?? 'App'}]---`, message);
  }
}
```

`LoggerService` 只强制要求 `log`、`error`、`warn` 三个方法。这个实现把级别和 context 拼成固定前缀，但格式比较粗糙。

把它挂到应用上：

`logger-demo/src/main.ts`

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';
import { MyLogger } from './my-logger.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
app.useLogger(new MyLogger());
await app.listen(process.env.PORT ?? 3000);
```

`app.useLogger()` 会换掉 Nest 启动日志和业务日志背后的实现。启动后，框架日志也走这个格式。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8ee54307de014b418c708cd3bf0013e5~tplv-k3u1fbpfcp-watermark.image?)

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ac42f8d90a4f4192b95823d5e5d9c18f~tplv-k3u1fbpfcp-watermark.image?)

启动后，Nest 自己的日志也变成这种格式：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7079be45489d46c4a3306e4444c77460~tplv-k3u1fbpfcp-watermark.image?)

刷新页面，业务日志也变了：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/31f90826822f4a70be7c1c477f8c9a69~tplv-k3u1fbpfcp-watermark.image?)

不想重写全部方法，可以继承 `ConsoleLogger`：

`logger-demo/src/my-logger.ts`

```ts
import { ConsoleLogger } from '@nestjs/common';

export class MyLogger extends ConsoleLogger {
  override log(message: unknown, context?: string) {
    console.log(`[${context ?? this.context}]`, message);
  }
}
```

`ConsoleLogger` 已经实现了 `LoggerService`。这里只覆盖 `log`，`warn` 和 `error` 仍然沿用默认实现。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e5a89634bcb6430dab1b772e1787d4d0~tplv-k3u1fbpfcp-watermark.image?)

没覆盖的方法保持原样：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9f46ab655eca441b8bd02bbab812ff86~tplv-k3u1fbpfcp-watermark.image?)

创建应用时的 `logger` 有三种常见取值：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b8720102246e465a8b0dcfcc22ac2028~tplv-k3u1fbpfcp-watermark.image?)

## Logger 里注入依赖

直接 `new MyLogger()` 的对象在 Nest 容器外面，拿不到 `AppService` 这类 provider。

把 Logger 做成 provider：

`logger-demo/src/my-logger.ts`

```ts
import {
  ConsoleLogger,
  Injectable,
} from '@nestjs/common';
import { AppService } from './app.service.js';

@Injectable()
export class MyLogger extends ConsoleLogger {
  constructor(private readonly appService: AppService) {
    super();
  }

  override log(message: unknown, context?: string) {
    console.log(this.appService.getHello());
    console.log(`[${context ?? this.context}]`, message);
    console.log('--------------');
  }
}
```

`@Injectable()` 让这个类进入依赖注入容器。构造器可以直接注入 `AppService`，日志里也能用到业务服务。

启动时先缓冲日志，再从容器里取实例：

`logger-demo/src/main.ts`

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';
import { MyLogger } from './my-logger.js';

const app = await NestFactory.create(AppModule, new NodeAdapter(), {
  bufferLogs: true,
});
app.useLogger(app.get(MyLogger));
await app.listen(process.env.PORT ?? 3000);
```

`bufferLogs: true` 先把启动日志放进缓冲区，等 `useLogger` 换好实现再一起输出。这样第一行启动日志也会走自定义格式。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3142d31e9ba74b2ba22691b302ed6c87~tplv-k3u1fbpfcp-watermark.image?)

在 `AppModule` 里把 `MyLogger` 注册成 provider：

`logger-demo/src/app.module.ts`

```ts
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { MyLogger } from './my-logger.js';

@Module({
  controllers: [AppController],
  providers: [AppService, MyLogger],
})
export class AppModule {}
```

`providers` 里的类可以被注入，也可以被 `app.get()` 取出来。`useLogger` 拿到的就是这个实例。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/060b4c8ba5d94b02a072f6cb4d138f47~tplv-k3u1fbpfcp-watermark.image?)

自定义 Logger 注入 `AppService` 后，日志里会多一行 `AppService` 的返回值：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f10ef3733c2c40649386dc2c89b7adba~tplv-k3u1fbpfcp-watermark.image?)

## 放进全局模块

多个模块都要注入同一个 Logger，可以建一个 `LoggerModule`：

```bash
nest g module logger
```

这条命令生成 `logger.module.ts`。把它设成全局模块：

`logger-demo/src/logger/logger.module.ts`

```ts
import { Global, Module } from '@nestjs/common';
import { MyLogger } from '../my-logger.js';

@Global()
@Module({
  providers: [MyLogger],
  exports: [MyLogger],
})
export class LoggerModule {}
```

`@Global()` 让这个模块只导入一次，其他模块不用重复 `imports` 就能注入 `MyLogger`。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/637c9632df204d3fa73be21165d5f3f6~tplv-k3u1fbpfcp-watermark.image?)

新建一个业务模块：

```bash
nest g resource aaa
```

这个命令生成 controller、service 和 module。在它的 service 里直接注入 `MyLogger`：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e4611d105de248558d7c2505d9e80066~tplv-k3u1fbpfcp-watermark.image?)

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0044702b569b4409a84bd4332d329cbc~tplv-k3u1fbpfcp-watermark.image?)

启动后，业务模块的日志同样走全局 Logger：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d298f6fe65d5497d9be34c896d01a95b~tplv-k3u1fbpfcp-watermark.image?)

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ef03de64216c400c872a9e737d25e668~tplv-k3u1fbpfcp-watermark.image?)

## 用动态模块传配置

不同环境要不同日志级别时，可以写动态模块：

`logger-demo/src/logger/logger.module.ts`

```ts
import { DynamicModule, Global, Module } from '@nestjs/common';
import { MyLogger } from '../my-logger.js';

export const LOGGER_OPTIONS = 'LOGGER_OPTIONS';

@Global()
@Module({})
export class LoggerModule {
  static register(options: { prefix: string }): DynamicModule {
    return {
      module: LoggerModule,
      providers: [
        MyLogger,
        { provide: LOGGER_OPTIONS, useValue: options },
      ],
      exports: [MyLogger, LOGGER_OPTIONS],
    };
  }
}
```

`register()` 每次导入时都能接收一份配置。`LOGGER_OPTIONS` 作为 provider 传给 Logger。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b8a3106dfb784d0ab969682dab783ae2~tplv-k3u1fbpfcp-watermark.image?)

在 Logger 里注入这份配置：

`logger-demo/src/my-logger.ts`

```ts
import {
  ConsoleLogger,
  Inject,
  Injectable,
} from '@nestjs/common';
import { LOGGER_OPTIONS } from './logger/logger.module.js';

@Injectable()
export class MyLogger extends ConsoleLogger {
  constructor(
    @Inject(LOGGER_OPTIONS)
    private readonly loggerOptions: { prefix: string },
  ) {
    super();
  }

  override log(message: unknown, context?: string) {
    console.log(
      `${this.loggerOptions.prefix} [${context ?? this.context}]`,
      message,
    );
  }
}
```

`@Inject(LOGGER_OPTIONS)` 按 token 取配置。前缀由导入模块的人决定，Logger 不用改代码。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/64739b1d8eb84b85b541eb12e6c60422~tplv-k3u1fbpfcp-watermark.image?)

在 `AppModule` 里传入配置：

`logger-demo/src/app.module.ts`

```ts
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { LoggerModule } from './logger/logger.module.js';

@Module({
  imports: [LoggerModule.register({ prefix: '[API]' })],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

`LoggerModule.register()` 返回一个动态模块，`imports` 可以直接接收。改前缀只改这一处。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/efbe72168bec42788f75c7bbc53fcd01~tplv-k3u1fbpfcp-watermark.image?)

业务代码注入 `MyLogger` 后，输出了 `[API]` 前缀：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6ffe39b3413d4d07b4d770a0cf5678eb~tplv-k3u1fbpfcp-watermark.image?)

一般情况下，直接用 `new Logger('ServiceName')` 就够了。需要统一格式、注入依赖或按环境传配置时，再换自定义实现。

下一节看 Winston。它解决的是“日志出了进程以后怎么保存和分流”。

## 参考链接

- [Nest Logger](https://docs.nestjs.com/application/logger)
- [Nest 动态模块](https://docs.nestjs.com/fundamentals/dynamic-modules)
- [Nest 全局模块](https://docs.nestjs.com/modules#global-modules)

<!-- chapter-nav:start -->
---

← [04.05 大文件怎么流式下载](./038-大文件流式下载.md) · [返回教程目录](./README.md) · [04.07 为什么 Node 里要用 Winston 打印日志](./040-为什么Node里要用Winston打印日志.md) →
<!-- chapter-nav:end -->
