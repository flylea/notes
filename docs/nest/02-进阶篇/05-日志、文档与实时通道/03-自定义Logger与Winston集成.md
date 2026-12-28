# 自定义 Logger 与 Winston 集成

会议室 API 的生产日志需要按级别过滤，并可能送到文件、采集平台或远程服务。

Nest 的 `Logger` 是业务代码调用的入口，底部可以由内置 `ConsoleLogger` 或第三方日志库实现。

Winston 提供日志级别、格式、transport 和异常处理，适合作为 Nest 的应用日志适配器。

![Nest Logger 把业务调用转交给 Winston transport 和外部采集系统](../../assets/0343-1-logger-adapter.svg)

*图 1：业务类只依赖 Nest Logger 接口，Winston 决定格式与输出位置，采集系统负责保存和搜索。*

## 先确认是否真的需要自定义适配器

NestJS 12 的 `ConsoleLogger` 已经支持 JSON、级别过滤和字段脱敏。

如果只是把 JSON 写到标准输出，直接使用内置实现更简单。

```ts
import { ConsoleLogger } from '@nestjs/common';

const app = await NestFactory.create(AppModule, new NodeAdapter(), {
  logger: new ConsoleLogger({
    json: true,
    logLevels: ['error', 'warn', 'log'],
    structuredParams: true,
    redact: ['password', 'accessToken', 'refreshToken'],
  }),
});
```

上面的配置把 Nest 日志输出成一行 JSON，并按字段名屏蔽敏感参数。

`redact` 只处理结构化对象里的字段名，自由文本中的秘密不会被自动识别。

只有需要特殊 transport、第三方 SDK 或统一格式时才实现 `LoggerService`。

Winston 的层次正好适合这件事：Nest 负责接收业务日志，Winston 负责把它写到哪里。

## 用 Winston 实现 LoggerService

项目固定使用 `winston@3.19.0`。

把 Nest 的级别映射成 Winston 级别，再把结构化字段放进 meta。

```ts
import type { LoggerService } from '@nestjs/common';
import { createLogger, format, transports } from 'winston';

export class WinstonLogger implements LoggerService {
  private readonly logger = createLogger({
    level: 'info',
    format: format.combine(format.timestamp(), format.json()),
    transports: [new transports.Console()],
  });

  log(message: unknown, context?: string): void {
    this.logger.info(message, { context });
  }

  error(message: unknown, stack?: string, context?: string): void {
    this.logger.error(message, { context, stack });
  }

  warn(message: unknown, context?: string): void {
    this.logger.warn(message, { context });
  }

  debug(message: unknown, context?: string): void {
    this.logger.debug(message, { context });
  }

  verbose(message: unknown, context?: string): void {
    this.logger.verbose(message, { context });
  }
}
```

这段适配器把 Nest 的 `log`、`warn`、`error`、`debug` 和 `verbose` 转到 Winston。

`context` 作为 meta 字段保留，采集器可以按类名筛选。

`error` 的第二个参数是堆栈，放在结构化字段里比拼进消息文本更容易检索。

业务 Controller 和 Service 不需要导入 Winston，仍使用 Nest 的 `Logger`。

## 在启动入口替换 Logger

`bufferLogs` 会把应用启动阶段的日志先缓存，等 Logger 准备好再统一输出。

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';
import { WinstonLogger } from './common/winston.logger.js';

const app = await NestFactory.create(AppModule, new NodeAdapter(), {
  bufferLogs: true,
});
app.useLogger(new WinstonLogger());
await app.listen(Number(process.env.PORT ?? 3000));
```

这段入口在监听端口前替换成自己的日志实现，启动日志也会经过 Winston。

如果构造 Logger 时需要配置，应先从 `ConfigService` 或启动前环境读取。

不要在这个适配器里注入仍在初始化的业务 Provider，启动期间的错误可能因此看不到。

## 配置 transport、级别与文件

生产环境优先写到标准输出，让容器平台采集。

只有单机练习或明确运行环境要求时，才增加文件 transport。

```ts
const logger = createLogger({
  level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
  format: format.combine(format.timestamp(), format.json()),
  transports: [
    new transports.Console(),
    new transports.File({
      dirname: 'logs',
      filename: 'app.log',
      maxsize: 10 * 1024 * 1024,
      maxFiles: 5,
    }),
  ],
});
```

上面的配置在开发环境保留调试日志，生产环境只保留信息及以上级别。

文件 transport 限制单个文件大小和数量，避免日志无限占用磁盘。

需要按日期切分时再增加 `winston-daily-rotate-file`，并给它单独配置保留天数。

多实例部署不要依赖本机文件作为唯一日志，否则每个实例的日志分散在不同磁盘。

这里按级别选 `info`、`warn`、`error`，Winston 会过滤更低级别。

实际部署要在启动日志和采集平台确认级别与格式一致。

## 让动态模块复用同一个实例

如果多个模块都要写入同一个 Winston 实例，可以创建全局动态模块。

```ts
import { DynamicModule, Global, Module } from '@nestjs/common';
import { WinstonLogger } from './winston.logger.js';

export const WINSTON_LOGGER = Symbol('WINSTON_LOGGER');

@Global()
@Module({})
export class WinstonModule {
  static forRoot(): DynamicModule {
    return {
      module: WinstonModule,
      providers: [
        { provide: WINSTON_LOGGER, useFactory: () => new WinstonLogger() },
      ],
      exports: [WINSTON_LOGGER],
    };
  }
}
```

上面这个模块用 Symbol 作为 token，并把实例导出给全局容器。

需要直接注入 Logger 的模块按同一个 token 获取实例，不要反复 `new WinstonLogger()`。

`app.useLogger()` 可以接收容器中的 logger 实例。

应用启动时先注册动态模块，再在 `main.ts` 中取出来交给 `app.useLogger()`。

这样才能保证 Nest 内部日志和业务注入的日志使用同一套 transport。

![结构化日志从 Nest Logger、Winston transport 进入采集器](../../assets/2104-1-log-pipeline.svg)

*图 2：适配器只负责输出，日志采集、索引和保留由部署环境完成，应用不把日志当成业务数据源。*

## 失败与恢复

日志里出现密码或令牌时，先删除输出点，再检查采集平台是否已保存历史记录。

仅依赖 `redact` 不够，连接串、请求体和错误堆栈也要在设计上避免携带秘密。

日志文件迅速增长时，检查文件 transport 是否配置 `maxsize`、`maxFiles` 和保留策略。

容器日志看不到时，检查进程是否只写文件而没有写标准输出。

不同模块日志格式不一致时，检查它们是否绕过 Nest Logger 直接使用了 `console.log`。

需要排查级别时，先确认业务日志实际调用的级别是否被全局配置过滤。

生产环境不要把默认级别改成 `debug` 或 `verbose`，临时开启要有明确恢复时间。

## 参考拆解：为什么 Node 项目使用 Winston

Node 里怎么打印日志呢？

有同学说，不也是用 console.log 么。

不，服务端打印日志一般不会用 console.log。

因为 console.log 打印完就没了，而服务端的日志经常要用来排查问题，需要搜索、分析日志内容，所以需要写入文件或者数据库里。

而且打印的日志需要分级别，比如有的是错误的日志，有的只是普通日志，需要能够过滤不同级别的日志。

此外，打印的日志需要带上时间戳，所在的代码位置等信息。

这些都是 console.log 没有的功能。

所以我们一般都会用专门的日志框架来做，比如 winston。

它是 Node 最流行的日志框架，[npm 官网](https://www.npmjs.com/package/winston)上可以看到每周千万级的下载量：

![图 3](../../assets/nest-ref/45334cd51643.png)

*图 3：参考教程中与“它是 Node 最流行的日志框架，npm 官网上可以看到每周千万级的下载量：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3a0d65f5b90548bfaa4c5ac12a888697~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=556&h=604&s=47935&e=png&b=fefefe)。*

那 winston 都有什么功能？

怎么用呢？

我们试试看：

```bash
mkdir winston-test
cd winston-test
npm init -y
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 4](../../assets/nest-ref/0f342d41437f.png)

*图 4：参考教程中与“我们试试看：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/642f73bedb39404aaebab2522cd2f7fe~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=812&h=686&s=127944&e=png&b=000000)。*

先创建个项目。

安装 winston：

```bash
npm install --save winston
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

然后写下 index.js

```ts
import winston from 'winston';

const logger = winston.createLogger({
    level: 'debug',
    format: winston.format.simple(),
    transports: [
        new winston.transports.Console(),
        new winston.transports.File({
            dirname: 'log', filename: 'test.log'
        }),
    ]
});

logger.info('光光光光光光光光光');
logger.error('东东东东东东东东');
logger.debug(66666666);
```

用 createLogger 创建了 logger 实例，指定 level、format、tranports。

level：打印的日志级别

format：日志格式

transports：日志的传输方式

我们指定了 Console 和 File 两种传输方式。

在 package.json 里指定 type 为 module，也就是所有代码都是 es module 的：

![图 5](../../assets/nest-ref/4664d6c97dfb.png)

*图 5：参考教程中与“在 package.json 里指定 type 为 module，也就是所有…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6e342e670838498b8f1b1a42dc913bed~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=530&h=402&s=55987&e=png&b=202020)。*

这样代码里就可以直接用 import、export 这些语法了。

用 node 跑一下：

```bash
node index.js
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 6](../../assets/nest-ref/e6d325c8f67f.png)

*图 6：参考教程中与“用 node 跑一下：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5ea61bd0d0cf45e6b0f31ade40551308~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1210&h=564&s=88217&e=png&b=1b1b1b)。*

可以看到控制台和文件里都有了打印的日志。

再跑一遍：

```bash
node index.js
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

会在后面追加：

![图 7](../../assets/nest-ref/ad17d6a0e574.png)

*图 7：参考教程中与“会在后面追加：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/527f2f4f626948e6bc30fb40e6ae038c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=908&h=338&s=56832&e=png&b=1d1d1d)。*

那么问题来了，如果所有日志都写在一个文件里，那这个文件最终会不会特别大？

不用担心，winston 支持按照大小自动分割文件：

![图 8](../../assets/nest-ref/05c699f06357.png)

*图 8：参考教程中与“不用担心，winston 支持按照大小自动分割文件：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a4f8daa3082c4ff3a323e2a9c60ecef1~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1114&h=642&s=119756&e=png&b=1f1f1f)。*

我们指定 maxsize 为 1024 字节，也就是 1kb。

然后再跑几次：

![图 9](../../assets/nest-ref/66618f5dac77.png)

*图 9：参考教程中与“然后再跑几次：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4b0e054204ef45438c81d714c76c0515~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1132&h=1148&s=223224&e=png&b=1a1a1a)。*

大概跑了 10 次左右，出现了第二个文件：

![图 10](../../assets/nest-ref/c7e9191869a0.png)

*图 10：参考教程中与“大概跑了 10 次左右，出现了第二个文件：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d3d388d3363547be863123c531bdba92~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=910&h=332&s=59599&e=png&b=1e1e1e)。*

而这时第一个日志文件刚好是 1kb：

![图 11](../../assets/nest-ref/0f14674d73f7.png)

*图 11：参考教程中与“而这时第一个日志文件刚好是 1kb：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1ec72c1f41154446827eaa063bd5435e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=926&h=596&s=67453&e=png&b=fefefe)。*

这就是根据大小自动分割日志文件的功能。

有同学说，一般日志都是按照日期自动分割的，比如 2023-10-28 的日志文件，2023-10-29 的日志文件，这样之后也好管理。

这个支持么？

当然支持，但是要换别的 Transport 了。

在 [winston 文档](https://github.com/winstonjs/winston/blob/HEAD/docs/transports.md#winston-core)里可以看到有很多 Transport：

![图 12](../../assets/nest-ref/cce3443aecc7.png)

*图 12：参考教程中与“在 winston 文档里可以看到有很多 Transport：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ea5db55345e24f0bb77ddc3c37d37ba3~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=864&h=1016&s=106987&e=png&b=ffffff)。*

Console、File、Http、Stream 这几个 Transport 是内置的。

下面还有很多社区的 Transport，比如 MongoDB 的 Transport，很明显就是把日志写入 mongodb 的。

这里的 DailyRotateFile 就是按照日期滚动存储到日志文件的 Transport。

我们试试看：

```bash
npm install --save winston-daily-rotate-file
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

安装这个 Transport。

然后改下代码：

```ts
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
            maxSize: '1k'
        })
    ]
});

logger.info('光光光光光光光光光');
logger.error('东东东东东东东东');
logger.debug(66666666);
```

这里使用了 DailyRotateFile 的 transport，然后指定了文件名和日期格式。

指定文件名里的日志格式包含分钟，所以不同的分钟打印的日志会写入不同文件里：

![图 13](../../assets/nest-ref/478ccc5ce6ca.png)

*图 13：参考教程中与“指定文件名里的日志格式包含分钟，所以不同的分钟打印的日志会写入不同文件里：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/33f0cb082f31458e988525910787d0fb~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1182&h=322&s=62610&e=png&b=1e1e1e)。*

这就达到了滚动日志的效果。

再来试试 http 的 transport：

先创建个 nest 服务：

```bash
nest new winston-log-server
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 14](../../assets/nest-ref/1d1bfe4d9e17.png)

*图 14：参考教程中与“先创建个 nest 服务：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9d82b3a3bc694cdebed44d65a4a6dcdd~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=942&h=674&s=284602&e=png&b=010101)。*

添加一个路由：

![图 15](../../assets/nest-ref/ee9c5f21cf17.png)

*图 15：参考教程中与“添加一个路由：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b9627e64fdb34e36a2bc0ae411bbb06b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=814&h=666&s=117492&e=png&b=1f1f1f)。*

```ts
@Post('log')
log(@Body() body) {
    console.log(body);
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

把它跑起来：

```bash
npm run start:dev
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 16](../../assets/nest-ref/8ef58a8adfbd.png)

*图 16：参考教程中与“把它跑起来：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a877b312c1e84825b8ab687f52a80866~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1228&h=366&s=122431&e=png&b=181818)。*

然后改下 index.js

```ts
import winston from 'winston';
import 'winston-daily-rotate-file';

const logger = winston.createLogger({
    level: 'debug',
    format: winston.format.simple(),
    transports: [
        new winston.transports.Console(),
        new winston.transports.Http({
            host: 'localhost',
            port: '3000',
            path: '/log'
        })
    ]
});

logger.info('光光光光光光光光光');
logger.error('东东东东东东东东');
logger.debug(66666666);
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

使用 http 的 transport 来传输日志。

跑一下：
```bash
node ./index.js
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 17](../../assets/nest-ref/f7488faf82a3.png)

*图 17：参考教程中与“跑一下：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e78108e221b74dcf81e7551f990e49b4~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=542&h=164&s=23391&e=png&b=191919)。*

![图 18](../../assets/nest-ref/3857b9ca7d98.png)

*图 18：参考教程中与“跑一下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9b39035003c343b7a6d31e89a3a6576c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=830&h=512&s=111820&e=png&b=181818)。*

nest 服务收到了传过来的日志。

基本上，内置的和社区的 transport 就足够用了，不管是想把日志发送到别的服务，还是把日志存到数据库等，都可以用不同 Transport 实现。

这些 transport 可以用 add、remove 方法来动态增删：

```ts
import winston from 'winston';

const console = new winston.transports.Console();
const file = new winston.transports.File({ filename: 'test.log' });

const logger = winston.createLogger({
    level: 'debug',
    format: winston.format.simple()
});

logger.clear();
logger.add(console);
logger.remove(console);
logger.add(file);

logger.info('光光光光光光光光光');
logger.error('东东东东东东东东');
logger.debug(66666666);
```

比如我先 clear，然后动态添加又删除了 console，然后又添加了一个 file 的 transport。

效果就是只有一个 file 的 transport：

![图 19](../../assets/nest-ref/bce478897400.png)

*图 19：参考教程中与“效果就是只有一个 file 的 transport：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4e4a9ad955fb498182bda9231b0dd581~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1082&h=684&s=92309&e=png&b=1c1c1c)。*

再就是日志级别，winston 有 6 种级别的日志：

![图 20](../../assets/nest-ref/5bcc789e8b95.png)

*图 20：参考教程中与“再就是日志级别，winston 有 6 种级别的日志：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5577d07cbe21459f9b4fffcba5443e7b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=472&h=486&s=30770&e=png&b=f7f7f7)。*

从上往下，重要程度依次降低。

比如当你指定 level 是 info 时，那 info、warn、error 的日志会输出，而 http、debug 这些不会。

![图 21](../../assets/nest-ref/725ff61288b4.png)

*图 21：参考教程中与“比如当你指定 level 是 info 时，那 info、warn、erro…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/65d7eba57be74bb4a295117aa74a0b89~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=826&h=608&s=91608&e=png&b=1d1d1d)。*

![图 22](../../assets/nest-ref/6a0ddb2b5b7f.png)

*图 22：参考教程中与“比如当你指定 level 是 info 时，那 info、warn、erro…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/38f5993e89a44ae08d6d38512d7a62f4~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=858&h=702&s=105645&e=png&b=1d1d1d)。*

日志级别的功能虽然简单，但却是很实用的功能。

日志可以通过 format 指定格式：

simple：

![图 23](../../assets/nest-ref/cce545855e7a.png)

*图 23：参考教程中与“simple：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8399f03b559e4d35ab022d17bec48d48~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=786&h=744&s=114721&e=png&b=1d1d1d)。*

json：
![图 24](../../assets/nest-ref/0054bab5babe.png)

*图 24：参考教程中与“json：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f1a86f51a19b4aedb73ca853a4d49b7d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=794&h=718&s=120569&e=png&b=1d1d1d)。*

prettyPrint（比 json 的格式多了一些空格）：

![图 25](../../assets/nest-ref/9d0a7f380ca1.png)

*图 25：参考教程中与“prettyPrint（比 json 的格式多了一些空格）：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/eff507e4696e453eaa6f10d272bf2bc4~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=896&h=792&s=131623&e=png&b=1d1d1d)。*

用 combine 组合 timestamp 和 json：

![图 26](../../assets/nest-ref/d4263da2fc35.png)

*图 26：参考教程中与“用 combine 组合 timestamp 和 json：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9740fb3f13414789884fb2d615676d25~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1296&h=742&s=149315&e=png&b=1d1d1d)。*

或者再组合个 label：

![图 27](../../assets/nest-ref/75ef2ed970c4.png)

*图 27：参考教程中与“或者再组合个 label：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f453f0e45de044509a7de965edefdd15~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1488&h=626&s=142403&e=png&b=1d1d1d)。*

加上个标签，再搜索相关日志就方便多了。

彩色：

![图 28](../../assets/nest-ref/ada77858ffc0.png)

*图 28：参考教程中与“彩色：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/61e3762babce4aa681dc2d132b825ee5~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=834&h=698&s=113226&e=png&b=1d1d1d)。*

通过这些，就可以指定各种日志格式。

但现在有个问题，如果我不同的 transport 要指定不同的格式呢？

可以这样：

```ts
import winston from 'winston';

const logger = winston.createLogger({
    level: 'debug',
    transports: [
        new winston.transports.Console({
            format: winston.format.combine(
                winston.format.colorize(),
                winston.format.simple()
            ),
        }),
        new winston.transports.File({
            dirname: 'log3',
            filename: 'test.log',
            format: winston.format.json()
        }),
    ]
});

logger.info('光光光光光光光光光');
logger.error('东东东东东东东东');
logger.debug(66666666);
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

每个 transport 单独指定 format 就好了。

![图 29](../../assets/nest-ref/fa5c3ff27e2f.png)

*图 29：参考教程中与“每个 transport 单独指定 format 就好了。”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9ba9e0e9c4ac47a5a1563c3bc2e6dce1~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=514&h=160&s=22739&e=png&b=181818)。*

![图 30](../../assets/nest-ref/fbe099108db8.png)

*图 30：参考教程中与“每个 transport 单独指定 format 就好了。”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/50cea20a3307415c8ba1369094ead62b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1190&h=210&s=50227&e=png&b=1e1e1e)。*

那如果我有的日志只想 console，而有的日志希望写入文件，而且配置都不同呢？

我们可以创建多个 logger 实例，每个 logger 实例有不同的 format、transport、level 等配置：

```ts
import winston from 'winston';

winston.loggers.add('console', {
    format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
    ),
    transports: [
        new winston.transports.Console()
    ]
});

winston.loggers.add('file', {
    format:winston.format.combine(
        winston.format.timestamp(),
        winston.format.json()
    ),
    transports: [
        new winston.transports.File({
            dirname: 'log4',
            filename: 'test.log',
            format: winston.format.json()
        })
    ]
});

const logger1 = winston.loggers.get('console');

logger1.info('aaaaa');
logger1.error('bbbbb');

const logger2 = winston.loggers.get('file');

logger2.info('xxxx');
logger2.info('yyyy');
```

我们创建了 2 个 logger 实例，其中一个只写入 console，另一个只写入 file，并且 format 都不同。

然后分别用不同的 logger 来打印日志。

![图 31](../../assets/nest-ref/6c178e2dd8ae.png)

*图 31：参考教程中与“然后分别用不同的 logger 来打印日志。”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ee8252d81b5b4d6fbacdaa32eded9861~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=386&h=148&s=18845&e=png&b=181818)。*

![图 32](../../assets/nest-ref/a265a38c5ea8.png)

*图 32：参考教程中与“然后分别用不同的 logger 来打印日志。”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/eb3fa4aba52e4e54bb7059e8317c89cb~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1228&h=214&s=45557&e=png&b=1f1f1f)。*

这样，项目中有不同的日志需求的时候，就可以创建多个 logger 实例。

此外，winston 还支持指定如何处理未捕获的错误的日志：

```ts
import winston from 'winston';

const logger = winston.createLogger({
    level: 'debug',
    format: winston.format.simple(),
    transports: [
        new winston.transports.Console()
    ],
    exceptionHandlers: [
        new winston.transports.File({
            filename: 'error.log'
        })
    ]
});

throw new Error('xxx');

logger.info('光光光光光光光光光');
logger.error('东东东东东东东东');
logger.debug(66666666);
```

跑一下，可以看到错误日志被输出到了 error.log

![图 33](../../assets/nest-ref/e52db688c9fe.png)

*图 33：参考教程中与“跑一下，可以看到错误日志被输出到了 error.log”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/05be437a9ab24732a2c04d0b57e8bd5d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1224&h=246&s=52553&e=png&b=1f1f1f)。*

除了 error 外，Promise 的未捕获异常也可以指定如何处理日志：

```ts
import winston from 'winston';

const logger = winston.createLogger({
    level: 'debug',
    format: winston.format.simple(),
    transports: [
        new winston.transports.Console()
    ],
    rejectionHandlers: [
        new winston.transports.File({
            filename: 'rejection.log'
        })
    ]
});

(async function(){
    throw Error('yyy');
})();

logger.info('光光光光光光光光光');
logger.error('东东东东东东东东');
logger.debug(66666666);
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

![图 34](../../assets/nest-ref/d96f39363e7f.png)

*图 34：参考教程中与“除了 error 外，Promise 的未捕获异常也可以指定如何处理日志：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/50ec5aff43824a1ba3df19fefa42aca6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1238&h=268&s=66666&e=png&b=1f1f1f)。*

这些就是 winston 的主要功能了。

案例代码在[小册仓库](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/winston-test)。

## 参考拆解：Nest 集成 Winston

我们学习了 Nest 如何自定义 logger，也学习了 Winston 的使用。

那如何在 Nest 里集成 Winston 呢？

这节我们来实现下。

```bash
nest new nest-winston-test
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 35](../../assets/nest-ref/62b2429cb228.png)

*图 35：参考教程中与“这节我们来实现下。”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2a6ddf416f7847b4a12d9fc2732a0307~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1044&h=734&s=179723&e=png&b=020202)。*

创建个 nest 项目。

在 src 添加一个 MyLogger.ts

```ts
import { LoggerService, LogLevel } from '@nestjs/common';

export class MyLogger implements LoggerService {
    log(message: string, context: string) {
        console.log(`---log---[${context}]---`, message)
    }

    error(message: string, context: string) {
        console.log(`---error---[${context}]---`, message)
    }

    warn(message: string, context: string) {
        console.log(`---warn---[${context}]---`, message)
    }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

然后在 main.ts 里引入：

![图 36](../../assets/nest-ref/ee909af1bed4.png)

*图 36：参考教程中与“然后在 main.ts 里引入：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/832f3c922d9a42ec9c72f4f3e6ae1e15~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=898&h=454&s=93386&e=png&b=1f1f1f)。*

```js
app.useLogger(new MyLogger());
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

把服务跑起来：

```bash
npm run start:dev
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 37](../../assets/nest-ref/eb7535729d4d.png)

*图 37：参考教程中与“把服务跑起来：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/63a4ccef41024896984cc364a8ddae11~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1234&h=292&s=71857&e=png&b=181818)。*

现在的 logger 就换成我们自己的了。

然后在 AppController 里添加 logger：

![图 38](../../assets/nest-ref/b55bd88139d3.png)

*图 38：参考教程中与“然后在 AppController 里添加 logger：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7f85411fb623487294b99ea259f8f329~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1126&h=592&s=124574&e=png&b=1f1f1f)。*

浏览器访问下：

![图 39](../../assets/nest-ref/7738e8a60b83.png)

*图 39：参考教程中与“浏览器访问下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6a60d5d558794fe7b448267881887987~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=622&h=208&s=18157&e=png&b=ffffff)。*

![图 40](../../assets/nest-ref/35c41d24403c.png)

*图 40：参考教程中与“浏览器访问下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/139cd0a1b1dd4178b250a24b12e85164~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=998&h=368&s=72573&e=png&b=181818)。*

这样就完成了 logger 的自定义。

接下来只要换成 winston 的 logger 就好了。

安装 winston：

```bash
npm install --save  winston
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

然后改下 MyLogger：

```ts
import { ConsoleLogger, LoggerService, LogLevel } from '@nestjs/common';
import { createLogger, format, Logger, transports } from 'winston';

export class MyLogger implements LoggerService {

    private logger: Logger;

    constructor() {
        this.logger = createLogger({
            level: 'debug',
            format: format.combine(
                format.colorize(),
                format.simple()
            ),
            transports: [
                new transports.Console()
            ]
        });
    }

    log(message: string, context: string) {
        this.logger.log('info', `[${context}] ${message}`);
    }

    error(message: string, context: string) {
        this.logger.log('error', `[${context}] ${message}`);
    }

    warn(message: string, context: string) {
        this.logger.log('warn', `[${context}] ${message}`);
    }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

把 console.log 换成 winston 的 logger。

再跑下：

![图 41](../../assets/nest-ref/8fe644e67b34.png)

*图 41：参考教程中与“再跑下：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a6d7b41086534c52984e9b820425b72d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1040&h=420&s=97595&e=png&b=191919)。*

现在的日志就是 winston 的了。

只不过和 nest 原本的日志格式不大一样。

这个简单，我们自己写一下这种格式就好了。

安装 dayjs 格式化日期：

```bash
npm install --save dayjs
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

安装 chalk 来打印颜色：

```bash
npm install --save chalk@4
```

注意：这里用的是 chalk 4.x 的版本。

然后来实现下 nest 日志的格式：

```ts
import { ConsoleLogger, LoggerService, LogLevel } from '@nestjs/common';
import * as chalk from 'chalk';
import * as dayjs from 'dayjs';
import { createLogger, format, Logger, transports } from 'winston';

export class MyLogger implements LoggerService {

    private logger: Logger;

    constructor() {
        super();

        this.logger = createLogger({
            level: 'debug',
            transports: [
                new transports.Console({
                    format: format.combine(
                        format.colorize(),
                        format.printf(({context, level, message, time}) => {
                            const appStr = chalk.green(`[NEST]`);
                            const contextStr = chalk.yellow(`[${context}]`);

                            return `${appStr} ${time} ${level} ${contextStr} ${message} `;
                        })
                    ),
                })
            ]
        });
    }

    log(message: string, context: string) {
        const time = dayjs(Date.now()).format('YYYY-MM-DD HH:mm:ss');

        this.logger.log('info', message, { context, time });
    }

    error(message: string, context: string) {
        const time = dayjs(Date.now()).format('YYYY-MM-DD HH:mm:ss');

        this.logger.log('info', message, { context, time });
    }

    warn(message: string, context: string) {
        const time = dayjs(Date.now()).format('YYYY-MM-DD HH:mm:ss');

        this.logger.log('info', message, { context, time });
    }
}
```

这里用到了 printf 的 format 函数，它可以自定义打印的日志格式。

我们用 chalk 加上了颜色，并且打印了 dayjs 格式化的时间。

效果是这样的：

![图 42](../../assets/nest-ref/3b073a4c8141.png)

*图 42：参考教程中与“效果是这样的：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5586d8f5b4cd4305bea2797bf2e459de~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1338&h=392&s=126132&e=png&b=181818)。*

是不是和 nest 原本的日志很像了？

然后我们再加一个 File 的 transport。

![图 43](../../assets/nest-ref/a418a60f3e2b.png)

*图 43：参考教程中与“然后我们再加一个 File 的 transport。”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9db123bf4e974ca7a6e3cb0cf3ce8056~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1378&h=952&s=184712&e=png&b=1f1f1f)。*

指定为 json 格式，加上时间戳：

```ts
new transports.File({
    format: format.combine(
        format.timestamp(),
        format.json()
    ),
    filename: '111.log',
    dirname: 'log'
})
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

console 的日志是这样的：

![图 44](../../assets/nest-ref/b35f7fe57aa5.png)

*图 44：参考教程中与“console 的日志是这样的：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f5a4bb470c244503ac0a6d9cd4cc6dc6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1292&h=372&s=126240&e=png&b=191919)。*

file 的日志是这样的：

![图 45](../../assets/nest-ref/f436c1b6757f.png)

*图 45：参考教程中与“file 的日志是这样的：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ecb310931904490f8569e929cd5334fe~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2032&h=274&s=107610&e=png&b=1f1f1f)。*

这样，我们就完成了 nest 和 winston 的集成。

我们还可以进一步把它封装成一个动态模块。

![图 46](../../assets/nest-ref/d420e59d5ea3.png)

*图 46：参考教程中与“我们还可以进一步把它封装成一个动态模块。”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6e3b134ef6834e20af7011c1ddb674f2~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=722&h=110&s=28520&e=png&b=191919)。*

```ts
import { DynamicModule, Global, Module } from '@nestjs/common';
import { LoggerOptions, createLogger } from 'winston';
import { MyLogger } from './MyLogger';

export const WINSTON_LOGGER_TOKEN = 'WINSTON_LOGGER';

@Global()
@Module({})
export class WinstonModule {

    public static forRoot(options: LoggerOptions): DynamicModule {
        return {
            module: WinstonModule,
            providers: [
                {
                    provide: WINSTON_LOGGER_TOKEN,
                    useValue: new MyLogger(options)
                }
            ],
            exports: [
                WINSTON_LOGGER_TOKEN
            ]
        };
      }
}

```

添加 forRoot 方法，接收 winston 的 createLogger 方法的参数，返回动态模块的 providers、exports。

用 useValue 创建 logger 对象作为 provider。

这里的 MyLogger 是之前那个复制过来的，但需要改一下 constructor：

![图 47](../../assets/nest-ref/14a53cf6f2e9.png)

*图 47：参考教程中与“这里的 MyLogger 是之前那个复制过来的，但需要改一下 constru…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/064e62df7d7549fab47b1074d919548e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1586&h=700&s=206697&e=png&b=1d1d1d)。*

```js
constructor(options) {
    this.logger = createLogger(options)
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

然后在 AppModule 引入下：

![图 48](../../assets/nest-ref/8d71ab8b2541.png)

*图 48：参考教程中与“然后在 AppModule 引入下：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ad440d150d934da7aa711b62dce8e17d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1562&h=1234&s=251865&e=png&b=1f1f1f)。*

```ts
import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { WinstonModule } from './winston/winston.module';
import { transports, format } from 'winston';
import * as chalk from 'chalk';

@Module({
  imports: [WinstonModule.forRoot({
      level: 'debug',
      transports: [
          new transports.Console({
              format: format.combine(
                  format.colorize(),
                  format.printf(({context, level, message, time}) => {
                      const appStr = chalk.green(`[NEST]`);
                      const contextStr = chalk.yellow(`[${context}]`);

                      return `${appStr} ${time} ${level} ${contextStr} ${message} `;
                  })
              ),

          }),
          new transports.File({
              format: format.combine(
                  format.timestamp(),
                  format.json()
              ),
              filename: '111.log',
              dirname: 'log'
          })
      ]
  })],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}

```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

之后改一下 main.ts 里用的 logger：

![图 49](../../assets/nest-ref/327eef4f2e96.png)

*图 49：参考教程中与“之后改一下 main.ts 里用的 logger：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/42d162c402d144e3b2f7d5f9268ef399~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1092&h=502&s=104732&e=png&b=1f1f1f)。*

```js
app.useLogger(app.get(WINSTON_LOGGER_TOKEN));
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

功能正常：

![图 50](../../assets/nest-ref/696420f52387.png)

*图 50：参考教程中与“功能正常：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2241720859204baaaf86b519c85e3273~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1294&h=438&s=129221&e=png&b=181818)。*

只不过现在就没必要每次都 new 了：

![图 51](../../assets/nest-ref/6f77c78fedf2.png)

*图 51：参考教程中与“只不过现在就没必要每次都 new 了：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/06cd31d3fde048e199b09f19a550c9f2~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1074&h=728&s=160802&e=png&b=1f1f1f)。*

改成 inject 的方式，始终使用同一个实例，性能更好：

```ts
@Inject(WINSTON_LOGGER_TOKEN)
private logger;
```

当然，其实这个模块没必要自己封装，社区有已经封装好的可以直接用：[nest-winston](https://www.npmjs.com/package/nest-winston)

36w 的周下载量：

![图 52](../../assets/nest-ref/2385700100ee.png)

*图 52：参考教程中与“w 的周下载量：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ce857271b4fb44c69c5f7ba521febeb8~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2430&h=1486&s=325020&e=png&b=fefefe)。*

用法也和我们实现的差不多。

案例代码在[小册仓库](https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/nest-winston-test)。

## 本章小结

业务代码使用 Nest `Logger`，需要第三方能力时再实现 `LoggerService` 适配器。

Winston 负责级别、格式和 transport，应用把结构化日志写到标准输出由平台采集。

适配器不自动清理敏感信息，字段白名单和调用前脱敏仍要由业务代码保证。

下一篇用 OpenAPI 描述会议室 API，让前端、测试工具和文档使用同一份接口结构。

## 参考链接

- [NestJS：Logger](https://docs.nestjs.com/techniques/logger)
- [Winston 官方仓库](https://github.com/winstonjs/winston)
- [Winston Transports](https://github.com/winstonjs/winston/blob/master/docs/transports.md)
