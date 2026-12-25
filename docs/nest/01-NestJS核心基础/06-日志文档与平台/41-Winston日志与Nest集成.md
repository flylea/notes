# 第 41 章 Winston 日志与 Nest 集成

## 细讲：04.07 为什么 Node 里要用 Winston 打印日志

Node 里怎么打印日志？

有同学说，用 `console.log` 就行。

服务端一般不用 `console.log` 处理正式日志。

`console.log` 默认写到标准输出。日志能不能保留、能保留多久，要看终端、容器或日志采集程序。

排查问题时，我们还要搜索日志、按级别过滤、按时间归档。`console.log` 没有这些能力。

所以服务端通常会用专门的日志框架，比如 Winston。

Winston 是 Node 里常用的日志框架。它的 npm 页面可以看到每周千万级下载量：

![](../../assets/p1-040-01.png)

Winston 能做什么？怎么用？

先建一个项目试试。

终端

```bash
mkdir winston-test
cd winston-test
npm init -y
```


![](../../assets/p1-040-02.png)

安装 Winston：

终端

```bash
npm install --save winston
```


然后写 `index.js`：

`winston-test/index.js`

```js
import winston from 'winston';

const logger = winston.createLogger({
  level: 'debug',
  format: winston.format.simple(),
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({
      dirname: 'log',
      filename: 'test.log',
    }),
  ],
});

logger.info('光光光光光光光光光');
logger.error('东东东东东东东东');
logger.debug(66666666);
```

`createLogger` 创建一个 logger 实例。这里主要配置三个字段。

- `level`：日志级别。低于这个级别的日志不会输出。
- `format`：日志长什么样。
- `transports`：日志送到哪里。

这段代码配置了 `Console` 和 `File` 两个 transport。日志会同时进入终端和 `log/test.log`。

项目要用 ESM，才能直接写 `import`。用 npm 命令给 `package.json` 加上 `"type": "module"`：

终端

```bash
npm pkg set type=module
```


没有这一项，Node 会按 CommonJS 解析 `.js` 文件，`import winston from 'winston'` 会报语法错误。

![](../../assets/p1-040-03.png)

运行：

终端

```bash
node index.js
```


![](../../assets/p1-040-04.png)

再跑一遍：

终端

```bash
node index.js
```


![](../../assets/p1-040-05.png)

### 日志文件太大怎么办

所有日志都写一个文件，文件会越来越大。

`File` transport 支持按大小切分：

`winston-test/index.js`

```js
import winston from 'winston';

const logger = winston.createLogger({
  level: 'debug',
  format: winston.format.simple(),
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({
      dirname: 'log',
      filename: 'test.log',
      maxsize: 1024,
    }),
  ],
});

logger.info('光光光光光光光光光');
logger.error('东东东东东东东东');
logger.debug(66666666);
```

`maxsize` 的单位是字节。这里的 `1024` 等于 1 KB。

![](../../assets/p1-040-06.png)

多运行几次：

终端

```bash
for i in {1..12}; do node index.js; done
```


![](../../assets/p1-040-07.png)

大约跑十次，第二个文件出现了：

![](../../assets/p1-040-08.png)

这时第一个文件刚好是 1 KB：

![](../../assets/p1-040-09.png)

这就是按大小切分日志。

### 按日期滚动日志

更常见的管理方式是按日期切分。

今天的日志写一个文件，明天的日志写另一个文件。

Winston 文档列出了多种 transport：

![](../../assets/p1-040-10.png)

`Console`、`File`、`Http`、`Stream` 是内置 transport。

社区还提供 MongoDB、每日滚动文件等 transport。

按日期滚动要用 `winston-daily-rotate-file`：

终端

```bash
npm install --save winston-daily-rotate-file
```


改 `index.js`：

`winston-test/index.js`

```js
import winston from 'winston';
import 'winston-daily-rotate-file';

const logger = winston.createLogger({
  level: 'debug',
  format: winston.format.simple(),
  transports: [
    new winston.transports.Console(),
    new winston.transports.DailyRotateFile({
      level: 'info',
      dirname: 'log2',
      filename: 'test-%DATE%.log',
      datePattern: 'YYYY-MM-DD-HH-mm',
      maxSize: '1k',
    }),
  ],
});

logger.info('光光光光光光光光光');
logger.error('东东东东东东东东');
logger.debug(66666666);
```

`DailyRotateFile` 用文件名里的 `%DATE%` 接收日期。`datePattern` 决定日期的粒度。

这里精确到分钟。不同分钟运行的日志，会进入不同文件。

![](../../assets/p1-040-11.png)

运行后，`log2/` 里会按分钟生成日志文件。

终端

```bash
node index.js
ls log2
```


### 把日志发到 Nest 服务

`Http` transport 可以把日志发到另一个服务。

先创建接收日志的 Nest 服务：

终端

```bash
pnpm dlx @nestjs/cli@12 new winston-log-server \
  --package-manager pnpm \
  --skip-tests \
  --no-observe \
  --skills none
```


![](../../assets/p1-040-12.png)

添加一个接收路由：

![](../../assets/p1-040-13.png)

`winston-log-server/src/app.controller.ts`

```ts
import { Body, Controller, Post } from '@nestjs/common';

type LogEntry = Record<string, unknown>;

@Controller()
export class AppController {
  @Post('log')
  log(@Body() body: LogEntry): LogEntry {
    console.log(body);
    return body;
  }
}
```

这个路由接收 JSON，把请求体打印到终端，再原样返回。

`winston-log-server/src/main.ts`

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
await app.listen(process.env.PORT ?? 3000);
```

入口使用 Nest 12 的 `NodeAdapter`。服务监听 3000 端口。

启动：

终端

```bash
cd winston-log-server
pnpm start:dev
```


![](../../assets/p1-040-14.png)

回到 `winston-test`，改 `index.js`：

`winston-test/index.js`

```js
import winston from 'winston';

const logger = winston.createLogger({
  level: 'debug',
  format: winston.format.simple(),
  transports: [
    new winston.transports.Console(),
    new winston.transports.Http({
      host: 'localhost',
      port: 3000,
      path: '/log',
    }),
  ],
});

logger.info('光光光光光光光光光');
logger.error('东东东东东东东东');
logger.debug(66666666);
```

`Http` transport 把日志作为 JSON 发到 `http://localhost:3000/log`。

运行：

终端

```bash
node index.js
```


![](../../assets/p1-040-15.png)

![](../../assets/p1-040-16.png)

内置和社区 transport 基本够用。日志要发到别的服务，或者写进数据库，都可以换对应 transport。

### 动态增删 transport

transport 可以用 `add`、`remove` 动态增删。

`winston-test/index.js`

```js
import winston from 'winston';

const consoleTransport = new winston.transports.Console();
const fileTransport = new winston.transports.File({
  filename: 'test.log',
});

const logger = winston.createLogger({
  level: 'debug',
  format: winston.format.simple(),
});

logger.clear();
logger.add(consoleTransport);
logger.remove(consoleTransport);
logger.add(fileTransport);

logger.info('光光光光光光光光光');
logger.error('东东东东东东东东');
logger.debug(66666666);
```

这段代码先清空 transport。再添加 Console，又移除 Console，最后只留下 File。

所以这次只有 `test.log` 会有日志，终端不会出现这三条。

![](../../assets/p1-040-17.png)

运行：

终端

```bash
node index.js
```


### 日志级别

Winston 有 6 种常用级别：

![](../../assets/p1-040-18.png)

从上往下，重要程度依次降低。

指定 `level: 'info'` 时，`error`、`warn`、`info` 会输出。`http`、`debug`、`silly` 不会输出。

`winston-test/index.js`

```js
import winston from 'winston';

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.simple(),
  transports: [new winston.transports.Console()],
});

logger.error('error');
logger.warn('warn');
logger.info('info');
logger.http('http');
logger.debug('debug');
logger.silly('silly');
```

这段代码把阈值设成 `info`。前三条会通过，后三条被过滤。

![](../../assets/p1-040-19.png)

![](../../assets/p1-040-20.png)

运行：

终端

```bash
node index.js
```


### 日志格式

`format` 决定每条日志的形状。

`simple` 是最简单的文本格式：

![](../../assets/p1-040-21.png)

`json` 把日志写成 JSON：

![](../../assets/p1-040-22.png)

`prettyPrint` 比 `json` 多一些空格，适合人看：

![](../../assets/p1-040-23.png)

用 `combine` 可以组合多个格式。下面给日志加上时间戳，再输出 JSON：

![](../../assets/p1-040-24.png)

再加一个 `label`，按业务模块搜索日志会方便很多：

![](../../assets/p1-040-25.png)

需要颜色时加 `colorize`：

![](../../assets/p1-040-26.png)

下面这段把时间戳、标签、颜色和 JSON 组合起来：

`winston-test/index.js`

```js
import winston from 'winston';

const logger = winston.createLogger({
  level: 'debug',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.label({ label: 'order' }),
    winston.format.colorize(),
    winston.format.json(),
  ),
  transports: [new winston.transports.Console()],
});

logger.info('订单已创建', { orderId: 'o_1001' });
```

`combine` 按顺序执行。时间戳和标签先写进日志对象，`json()` 再把它序列化。

运行：

终端

```bash
node index.js
```


不同 transport 也可以使用不同格式。

`winston-test/index.js`

```js
import winston from 'winston';

const logger = winston.createLogger({
  level: 'debug',
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple(),
      ),
    }),
    new winston.transports.File({
      dirname: 'log3',
      filename: 'test.log',
      format: winston.format.json(),
    }),
  ],
});

logger.info('光光光光光光光光光');
logger.error('东东东东东东东东');
logger.debug(66666666);
```

Console 用彩色文本，File 用 JSON。两种格式互不影响。

![](../../assets/p1-040-27.png)

![](../../assets/p1-040-28.png)

运行：

终端

```bash
node index.js
```


### 多个 logger 实例

有的日志只进 Console，有的日志只进 File，配置也完全不同。

这时可以创建多个 logger 实例：

`winston-test/index.js`

```js
import winston from 'winston';

winston.loggers.add('console', {
  format: winston.format.combine(
    winston.format.colorize(),
    winston.format.simple(),
  ),
  transports: [new winston.transports.Console()],
});

winston.loggers.add('file', {
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json(),
  ),
  transports: [
    new winston.transports.File({
      dirname: 'log4',
      filename: 'test.log',
      format: winston.format.json(),
    }),
  ],
});

const consoleLogger = winston.loggers.get('console');
consoleLogger.info('aaaaa');
consoleLogger.error('bbbbb');

const fileLogger = winston.loggers.get('file');
fileLogger.info('xxxx');
fileLogger.info('yyyy');
```

`winston.loggers.add()` 注册一个有名字的 logger。`get()` 按名字取出同一个实例。

两个 logger 各有自己的 format 和 transport。`consoleLogger` 只写终端，`fileLogger` 只写文件。

![](../../assets/p1-040-29.png)

![](../../assets/p1-040-30.png)

运行：

终端

```bash
node index.js
```


### 未捕获异常

Winston 可以接管未捕获异常。

`winston-test/index.js`

```js
import winston from 'winston';

const logger = winston.createLogger({
  level: 'debug',
  format: winston.format.simple(),
  transports: [new winston.transports.Console()],
  exceptionHandlers: [
    new winston.transports.File({
      filename: 'error.log',
    }),
  ],
});

throw new Error('xxx');

logger.info('光光光光光光光光光');
logger.error('东东东东东东东东');
logger.debug(66666666);
```

`exceptionHandlers` 处理同步异常。`throw` 之后的代码不会执行。

运行：

终端

```bash
node index.js
```


![](../../assets/p1-040-31.png)

Promise 的未捕获异常用 `rejectionHandlers`：

`winston-test/index.js`

```js
import winston from 'winston';

const logger = winston.createLogger({
  level: 'debug',
  format: winston.format.simple(),
  transports: [new winston.transports.Console()],
  rejectionHandlers: [
    new winston.transports.File({
      filename: 'rejection.log',
    }),
  ],
});

Promise.reject(new Error('yyy'));

logger.info('光光光光光光光光光');
logger.error('东东东东东东东东');
logger.debug(66666666);
```

`Promise.reject()` 产生一个未处理的失败 Promise。`rejectionHandlers` 把它写进 `rejection.log`。

运行：

终端

```bash
node index.js
```


![](../../assets/p1-040-32.png)

## 细讲：04.08 Nest 集成日志框架 Winston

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


![](../../assets/p1-041-01.png)

### 先自定义 Logger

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

![](../../assets/p1-041-02.png)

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


![](../../assets/p1-041-03.png)

现在的 Logger 已经换成我们自己的实现了。

在 `AppController` 里加一条业务日志：

![](../../assets/p1-041-04.png)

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

![](../../assets/p1-041-05.png)

![](../../assets/p1-041-06.png)

到这里，Nest 的日志入口已经换成自定义实现。

下一步只要把 `console.log` 换成 Winston。

### 换成 Winston

安装 Winston：

终端

```bash
pnpm add winston
```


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


![](../../assets/p1-041-07.png)

现在的格式和 Nest 默认格式差得比较远。

可以自己写一个接近 Nest 的格式。

### 模仿 Nest 的日志格式

安装 dayjs 处理日期：

终端

```bash
pnpm add dayjs
```


安装 chalk 4 处理颜色：

终端

```bash
pnpm add chalk@4
```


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

![](../../assets/p1-041-08.png)

运行：

终端

```bash
pnpm start:dev
```


再加一个 File transport：

![](../../assets/p1-041-09.png)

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

![](../../assets/p1-041-10.png)

文件里是 JSON：

![](../../assets/p1-041-11.png)

运行：

终端

```bash
pnpm start:dev
```


到这里，Nest 和 Winston 已经接上了。

### 封装动态模块

每次启动都 `new MyLogger()`，配置也不好复用。

可以把它封装成动态模块：

![](../../assets/p1-041-12.png)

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

![](../../assets/p1-041-13.png)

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

![](../../assets/p1-041-14.png)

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

![](../../assets/p1-041-15.png)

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

![](../../assets/p1-041-16.png)

运行：

终端

```bash
pnpm start:dev
```


### 注入同一个实例

业务代码里不要再 `new MyLogger()`。

改成注入：

![](../../assets/p1-041-17.png)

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


每次访问只走同一个 Winston logger。不会因为控制器重新加载，多创建一套 transport。

社区已经有封装好的 `nest-winston`：

![](../../assets/p1-041-18.png)

它的接法和这里差不多。自己实现能看清 Nest 和 Winston 之间怎么传配置、怎么注入。

## 本章小结

本章围绕“Winston 日志与 Nest 集成”逐步操作并解释关键边界。

## 参考链接

- [Winston 官网文档](https://github.com/winstonjs/winston)
- [Winston transport 文档](https://github.com/winstonjs/winston/blob/HEAD/docs/transports.md)
- [winston-daily-rotate-file](https://github.com/winstonjs/winston-daily-rotate-file)
- [Nest Logger](https://docs.nestjs.com/application/logger)
- [Nest 动态模块](https://docs.nestjs.com/fundamentals/dynamic-modules)
- [nest-winston](https://www.npmjs.com/package/nest-winston)

---

← [第 40 章 日志与请求追踪](40-日志与请求追踪.md) · [返回教程目录](../../README.md) · [第 42 章 OpenAPI 与 Swagger 接口文档](42-OpenAPI与Swagger接口文档.md) →
