# 04.08 Nest 集成日志框架 Winston

前面学了 Nest 如何自定义 Logger，也学了 Winston 怎么用。

那怎么在 Nest 里集成 Winston？

这节把两边接起来。

终端

```bash
pnpm dlx @nestjs/cli@12 new nest-winston-test \
  --package-manager pnpm \
  --skip-tests \
  --no-observe \
  --skills none
```

【预期输出】终端出现 `Successfully created project nest-winston-test`。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2a6ddf416f7847b4a12d9fc2732a0307~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1044&h=734&s=179723&e=png&b=020202)

## 先自定义 Logger

在 `src` 里添加一个 `my-logger.ts`：

`nest-winston-test/src/my-logger.ts`

```ts
import { LoggerService } from '@nestjs/common';

export class MyLogger implements LoggerService {
  log(message: unknown, context?: string): void {
    console.log(`---log---[${context ?? 'App'}]---`, message);
  }

  error(message: unknown, stack?: string, context?: string): void {
    console.log(
      `---error---[${context ?? 'App'}]---`,
      message,
      stack ?? '',
    );
  }

  warn(message: unknown, context?: string): void {
    console.log(`---warn---[${context ?? 'App'}]---`, message);
  }
}
```

`LoggerService` 是 Nest 对日志实现的约定。这里先实现三个必需方法：`log`、`error`、`warn`。

每个方法都在日志前加上级别和 context，方便看出这条日志从哪里来。

打开 `main.ts`，把默认 Logger 换掉：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/832f3c922d9a42ec9c72f4f3e6ae1e15~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=898&h=454&s=93386&e=png&b=1f1f1f)

`nest-winston-test/src/main.ts`

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';
import { MyLogger } from './my-logger.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
app.useLogger(new MyLogger());
await app.listen(process.env.PORT ?? 3000);
```

`app.useLogger()` 换掉 Nest 门面背后的日志实现。启动日志和业务日志都会走 `MyLogger`。

启动服务：

终端

```bash
cd nest-winston-test
pnpm start:dev
```

【预期输出】终端出现 `Nest application successfully started`。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/63a4ccef41024896984cc364a8ddae11~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1234&h=292&s=71857&e=png&b=181818)

现在的 Logger 已经换成我们自己的实现了。

在 `AppController` 里加一条业务日志：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7f85411fb623487294b99ea259f8f329~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1126&h=592&s=124574&e=png&b=1f1f1f)

`nest-winston-test/src/app.controller.ts`

```ts
import { Controller, Get, Logger } from '@nestjs/common';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  private readonly logger = new Logger(AppController.name);

  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    this.logger.log('收到请求', AppController.name);
    return this.appService.getHello();
  }
}
```

`new Logger(AppController.name)` 设置 context。调用 `log()` 时，Nest 会把消息交给 `MyLogger`。

浏览器访问 `http://localhost:3000`：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6a60d5d558794fe7b448267881887987~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=622&h=208&s=18157&e=png&b=ffffff)

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/139cd0a1b1dd4178b250a24b12e85164~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=998&h=368&s=72573&e=png&b=181818)

到这里，Nest 的日志入口已经换成自定义实现。

下一步只要把 `console.log` 换成 Winston。

## 换成 Winston

安装 Winston：

终端

```bash
pnpm add winston
```

【预期输出】依赖安装完成，`package.json` 出现 `winston`。

改 `my-logger.ts`：

`nest-winston-test/src/my-logger.ts`

```ts
import { LoggerService } from '@nestjs/common';
import { createLogger, format, transports, type Logger } from 'winston';

export class MyLogger implements LoggerService {
  private readonly logger: Logger;

  constructor() {
    this.logger = createLogger({
      level: 'debug',
      format: format.combine(
        format.colorize(),
        format.simple(),
      ),
      transports: [new transports.Console()],
    });
  }

  log(message: unknown, context?: string): void {
    this.logger.info(`[${context ?? 'App'}] ${this.toText(message)}`);
  }

  error(message: unknown, stack?: string, context?: string): void {
    const text = this.toText(message);
    this.logger.error(
      `[${context ?? 'App'}] ${stack ? `${text}\n${stack}` : text}`,
    );
  }

  warn(message: unknown, context?: string): void {
    this.logger.warn(`[${context ?? 'App'}] ${this.toText(message)}`);
  }

  private toText(message: unknown): string {
    if (message instanceof Error) {
      return message.stack ?? message.message;
    }
    if (typeof message === 'string') {
      return message;
    }
    const text = JSON.stringify(message);
    return text ?? String(message);
  }
}
```

构造函数创建一个 Winston logger。`log`、`error`、`warn` 分别调用 Winston 的 `info`、`error`、`warn`。

`error` 的第二个参数是堆栈。Nest 抛异常时会把它传进来。

`toText()` 把字符串、Error 和普通对象统一转成文本。Error 保留堆栈，不会变成空对象。

再跑一次：

终端

```bash
pnpm start:dev
```

【预期输出】终端出现 Winston 格式的日志。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a6d7b41086534c52984e9b820425b72d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1040&h=420&s=97595&e=png&b=191919)

现在的格式和 Nest 默认格式差得比较远。

可以自己写一个接近 Nest 的格式。

## 模仿 Nest 的日志格式

安装 dayjs 处理日期：

终端

```bash
pnpm add dayjs
```

【预期输出】依赖安装完成，`package.json` 出现 `dayjs`。

安装 chalk 4 处理颜色：

终端

```bash
pnpm add chalk@4
```

【预期输出】依赖安装完成，`package.json` 出现 `chalk`。

这节固定使用 chalk 4.x。

`nest-winston-test/src/my-logger.ts`

```ts
import { LoggerService } from '@nestjs/common';
import chalk from 'chalk';
import dayjs from 'dayjs';
import { createLogger, format, transports, type Logger } from 'winston';

export class MyLogger implements LoggerService {
  private readonly logger: Logger;

  constructor() {
    this.logger = createLogger({
      level: 'debug',
      transports: [
        new transports.Console({
          format: format.combine(
            format.colorize(),
            format.printf((info) => {
              const app = chalk.green('[NEST]');
              const context = chalk.yellow(`[${String(info.context ?? 'App')}]`);
              const time = String(info.time ?? '');

              return `${app} ${time} ${info.level} ${context} ${String(info.message)}`;
            }),
          ),
        }),
      ],
    });
  }

  log(message: unknown, context?: string): void {
    this.write('info', message, context);
  }

  error(message: unknown, stack?: string, context?: string): void {
    this.write('error', message, context, stack);
  }

  warn(message: unknown, context?: string): void {
    this.write('warn', message, context);
  }

  private write(
    level: 'info' | 'error' | 'warn',
    message: unknown,
    context?: string,
    stack?: string,
  ): void {
    const time = dayjs().format('YYYY-MM-DD HH:mm:ss');
    const text = this.toText(message);
    const body = stack ? `${text}\n${stack}` : text;
    this.logger.log(level, body, { context, time });
  }

  private toText(message: unknown): string {
    if (message instanceof Error) {
      return message.stack ?? message.message;
    }
    if (typeof message === 'string') {
      return message;
    }
    const text = JSON.stringify(message);
    return text ?? String(message);
  }
}
```

`format.printf()` 接收一条日志对象，返回最终文本。

chalk 给 `[NEST]` 和 context 上色。dayjs 生成时间，再放进 Winston 的 `meta`。

效果和 Nest 默认日志已经很接近：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5586d8f5b4cd4305bea2797bf2e459de~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1338&h=392&s=126132&e=png&b=181818)

运行：

终端

```bash
pnpm start:dev
```

【预期输出】日志带 `[NEST]`、时间、级别和彩色 context。

再加一个 File transport：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9db123bf4e974ca7a6e3cb0cf3ce8056~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1378&h=952&s=184712&e=png&b=1f1f1f)

文件输出用 JSON，并加时间戳：

`nest-winston-test/src/my-logger.ts`

```ts
import { LoggerService } from '@nestjs/common';
import chalk from 'chalk';
import dayjs from 'dayjs';
import { createLogger, format, transports, type Logger } from 'winston';

export class MyLogger implements LoggerService {
  private readonly logger: Logger;

  constructor() {
    this.logger = createLogger({
      level: 'debug',
      transports: [
        new transports.Console({
          format: format.combine(
            format.colorize(),
            format.printf((info) => {
              const app = chalk.green('[NEST]');
              const context = chalk.yellow(`[${String(info.context ?? 'App')}]`);
              const time = String(info.time ?? '');

              return `${app} ${time} ${info.level} ${context} ${String(info.message)}`;
            }),
          ),
        }),
        new transports.File({
          format: format.combine(
            format.timestamp(),
            format.json(),
          ),
          filename: 'app.log',
          dirname: 'log',
        }),
      ],
    });
  }

  log(message: unknown, context?: string): void {
    this.write('info', message, context);
  }

  error(message: unknown, stack?: string, context?: string): void {
    this.write('error', message, context, stack);
  }

  warn(message: unknown, context?: string): void {
    this.write('warn', message, context);
  }

  private write(
    level: 'info' | 'error' | 'warn',
    message: unknown,
    context?: string,
    stack?: string,
  ): void {
    const time = dayjs().format('YYYY-MM-DD HH:mm:ss');
    const text = this.toText(message);
    const body = stack ? `${text}\n${stack}` : text;
    this.logger.log(level, body, { context, time });
  }

  private toText(message: unknown): string {
    if (message instanceof Error) {
      return message.stack ?? message.message;
    }
    if (typeof message === 'string') {
      return message;
    }
    const text = JSON.stringify(message);
    return text ?? String(message);
  }
}
```

Console transport 和 File transport 各有自己的 format。终端保留颜色，文件写成 JSON。

Console 的日志还是人看的格式：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f5a4bb470c244503ac0a6d9cd4cc6dc6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1292&h=372&s=126240&e=png&b=191919)

文件里是 JSON：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ecb310931904490f8569e929cd5334fe~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2032&h=274&s=107610&e=png&b=1f1f1f)

运行：

终端

```bash
pnpm start:dev
```

【预期输出】终端有彩色日志，`log/app.log` 出现 JSON。

到这里，Nest 和 Winston 已经接上了。

## 封装动态模块

每次启动都 `new MyLogger()`，配置也不好复用。

可以把它封装成动态模块：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6e3b134ef6834e20af7011c1ddb674f2~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=722&h=110&s=28520&e=png&b=191919)

`nest-winston-test/src/winston/winston.module.ts`

```ts
import { DynamicModule, Global, Module } from '@nestjs/common';
import type { LoggerOptions } from 'winston';
import { MyLogger } from '../my-logger.js';

export const WINSTON_LOGGER_TOKEN = 'WINSTON_LOGGER';

@Global()
@Module({})
export class WinstonModule {
  static forRoot(options: LoggerOptions): DynamicModule {
    return {
      module: WinstonModule,
      providers: [
        {
          provide: WINSTON_LOGGER_TOKEN,
          useValue: new MyLogger(options),
        },
      ],
      exports: [WINSTON_LOGGER_TOKEN],
    };
  }
}
```

`forRoot()` 接收 Winston 的配置。模块用 `useValue` 创建 `MyLogger`，再把 token 导出。

`@Global()` 让其他模块不用重复导入，就能注入同一个 Logger。

`MyLogger` 的构造函数要改成接收配置：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/064e62df7d7549fab47b1074d919548e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1586&h=700&s=206697&e=png&b=1d1d1d)

`nest-winston-test/src/my-logger.ts`

```ts
import { LoggerService } from '@nestjs/common';
import chalk from 'chalk';
import dayjs from 'dayjs';
import { createLogger, format, transports, type Logger, type LoggerOptions } from 'winston';

export class MyLogger implements LoggerService {
  private readonly logger: Logger;

  constructor(options: LoggerOptions) {
    this.logger = createLogger(options);
  }

  log(message: unknown, context?: string): void {
    this.write('info', message, context);
  }

  error(message: unknown, stack?: string, context?: string): void {
    this.write('error', message, context, stack);
  }

  warn(message: unknown, context?: string): void {
    this.write('warn', message, context);
  }

  private write(
    level: 'info' | 'error' | 'warn',
    message: unknown,
    context?: string,
    stack?: string,
  ): void {
    const time = dayjs().format('YYYY-MM-DD HH:mm:ss');
    const text = this.toText(message);
    const body = stack ? `${text}\n${stack}` : text;
    this.logger.log(level, body, { context, time });
  }

  private toText(message: unknown): string {
    if (message instanceof Error) {
      return message.stack ?? message.message;
    }
    if (typeof message === 'string') {
      return message;
    }
    const text = JSON.stringify(message);
    return text ?? String(message);
  }
}

export function createWinstonOptions(): LoggerOptions {
  return {
    level: 'debug',
    transports: [
      new transports.Console({
        format: format.combine(
          format.colorize(),
          format.printf((info) => {
            const app = chalk.green('[NEST]');
            const context = chalk.yellow(`[${String(info.context ?? 'App')}]`);
            const time = String(info.time ?? '');

            return `${app} ${time} ${info.level} ${context} ${String(info.message)}`;
          }),
        ),
      }),
      new transports.File({
        format: format.combine(
          format.timestamp(),
          format.json(),
        ),
        filename: 'app.log',
        dirname: 'log',
      }),
    ],
  };
}
```

`MyLogger` 不再自己写死配置。`createWinstonOptions()` 负责生成同一份 Winston 配置，`AppModule` 调用它。

在 `AppModule` 里导入：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ad440d150d934da7aa711b62dce8e17d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1562&h=1234&s=251865&e=png&b=1f1f1f)

`nest-winston-test/src/app.module.ts`

```ts
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { createWinstonOptions } from './my-logger.js';
import { WinstonModule } from './winston/winston.module.js';

@Module({
  imports: [
    WinstonModule.forRoot(createWinstonOptions()),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

`imports` 接收 `forRoot()` 返回的动态模块。`MyLogger` 由动态模块按 token 创建，不要把它再放进 `providers`。

`main.ts` 改成从容器里取 Logger：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/42d162c402d144e3b2f7d5f9268ef399~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1092&h=502&s=104732&e=png&b=1f1f1f)

`nest-winston-test/src/main.ts`

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';
import { WINSTON_LOGGER_TOKEN } from './winston/winston.module.js';
import type { MyLogger } from './my-logger.js';

const app = await NestFactory.create(AppModule, new NodeAdapter(), {
  bufferLogs: true,
});
const logger = app.get<MyLogger>(WINSTON_LOGGER_TOKEN);
app.useLogger(logger);
await app.listen(process.env.PORT ?? 3000);
```

`bufferLogs` 先缓存启动日志。等 `useLogger()` 换好实现，再统一输出。

`app.get()` 按 token 取出模块里的 Logger。

启动失败并提示找不到 `WINSTON_LOGGER` 时，先检查 `AppModule` 有没有导入 `WinstonModule.forRoot()`。`app.get()` 只能取到容器里已经注册的 provider。

启动后功能正常：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2241720859204baaaf86b519c85e3273~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1294&h=438&s=129221&e=png&b=181818)

运行：

终端

```bash
pnpm start:dev
```

【预期输出】启动日志和业务日志使用同一份 Winston 配置。

## 注入同一个实例

业务代码里不要再 `new MyLogger()`。

改成注入：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/06cd31d3fde048e199b09f19a550c9f2~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1074&h=728&s=160802&e=png&b=1f1f1f)

`nest-winston-test/src/app.controller.ts`

```ts
import { Controller, Get, Inject } from '@nestjs/common';
import { AppService } from './app.service.js';
import { WINSTON_LOGGER_TOKEN } from './winston/winston.module.js';
import type { MyLogger } from './my-logger.js';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    @Inject(WINSTON_LOGGER_TOKEN)
    private readonly logger: MyLogger,
  ) {}

  @Get()
  getHello(): string {
    this.logger.log('收到请求', AppController.name);
    return this.appService.getHello();
  }
}
```

`@Inject(WINSTON_LOGGER_TOKEN)` 按 token 取依赖。这样每个模块拿到的都是同一个实例。

运行：

终端

```bash
pnpm start:dev
```

【预期输出】访问 `GET /` 时，日志正常输出。

每次访问只走同一个 Winston logger。不会因为控制器重新加载，多创建一套 transport。

社区已经有封装好的 `nest-winston`：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ce857271b4fb44c69c5f7ba521febeb8~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2430&h=1486&s=325020&e=png&b=fefefe)

它的接法和这里差不多。自己实现能看清 Nest 和 Winston 之间怎么传配置、怎么注入。

## 参考链接

- [Nest Logger](https://docs.nestjs.com/application/logger)
- [Winston 官网文档](https://github.com/winstonjs/winston)
- [Nest 动态模块](https://docs.nestjs.com/fundamentals/dynamic-modules)
- [nest-winston](https://www.npmjs.com/package/nest-winston)

<!-- chapter-nav:start -->
---

← [04.07 为什么 Node 里要用 Winston 打印日志](./040-为什么Node里要用Winston打印日志.md) · [返回教程目录](./README.md) · [05.01 镜像、容器、卷与网络的区别](./042-镜像容器卷与网络的区别.md) →
<!-- chapter-nav:end -->
