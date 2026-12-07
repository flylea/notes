# 04.07 为什么 Node 里要用 Winston 打印日志

Node 里怎么打印日志？

有同学说，用 `console.log` 就行。

服务端一般不用 `console.log` 处理正式日志。

`console.log` 默认写到标准输出。日志能不能保留、能保留多久，要看终端、容器或日志采集程序。

排查问题时，我们还要搜索日志、按级别过滤、按时间归档。`console.log` 没有这些能力。

所以服务端通常会用专门的日志框架，比如 Winston。

Winston 是 Node 里常用的日志框架。它的 npm 页面可以看到每周千万级下载量：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3a0d65f5b90548bfaa4c5ac12a888697~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=556&h=604&s=47935&e=png&b=fefefe)

Winston 能做什么？怎么用？

先建一个项目试试。

终端

```bash
mkdir winston-test
cd winston-test
npm init -y
```

【预期输出】命令生成 `package.json`，终端没有报错。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/642f73bedb39404aaebab2522cd2f7fe~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=812&h=686&s=127944&e=png&b=000000)

安装 Winston：

终端

```bash
npm install --save winston
```

【预期输出】npm 把 `winston` 写进依赖，并生成 `node_modules`。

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

【预期输出】终端没有报错，`package.json` 里出现 `"type": "module"`。

没有这一项，Node 会按 CommonJS 解析 `.js` 文件，`import winston from 'winston'` 会报语法错误。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6e342e670838498b8f1b1a42dc913bed~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=530&h=402&s=55987&e=png&b=202020)

运行：

终端

```bash
node index.js
```

【预期输出】终端打印三条日志，`log/test.log` 里也出现同样三行。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5ea61bd0d0cf45e6b0f31ade40551308~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1210&h=564&s=88217&e=png&b=1b1b1b)

再跑一遍：

终端

```bash
node index.js
```

【预期输出】`log/test.log` 在原有内容后面追加三行。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/527f2f4f626948e6bc30fb40e6ae038c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=908&h=338&s=56832&e=png&b=1d1d1d)

## 日志文件太大怎么办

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

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a4f8daa3082c4ff3a323e2a9c60ecef1~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1114&h=642&s=119756&e=png&b=1f1f1f)

多运行几次：

终端

```bash
for i in {1..12}; do node index.js; done
```

【预期输出】`log/` 里出现新的日志文件。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4b0e054204ef45438c81d714c76c0515~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1132&h=1148&s=223224&e=png&b=1a1a1a)

大约跑十次，第二个文件出现了：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d3d388d3363547be863123c531bdba92~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=910&h=332&s=59599&e=png&b=1e1e1e)

这时第一个文件刚好是 1 KB：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1ec72c1f41154446827eaa063bd5435e~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=926&h=596&s=67453&e=png&b=fefefe)

这就是按大小切分日志。

## 按日期滚动日志

更常见的管理方式是按日期切分。

今天的日志写一个文件，明天的日志写另一个文件。

Winston 文档列出了多种 transport：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ea5db55345e24f0bb77ddc3c37d37ba3~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=864&h=1016&s=106987&e=png&b=ffffff)

`Console`、`File`、`Http`、`Stream` 是内置 transport。

社区还提供 MongoDB、每日滚动文件等 transport。

按日期滚动要用 `winston-daily-rotate-file`：

终端

```bash
npm install --save winston-daily-rotate-file
```

【预期输出】npm 安装 `winston-daily-rotate-file`，终端没有报错。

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

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/33f0cb082f31458e988525910787d0fb~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1182&h=322&s=62610&e=png&b=1e1e1e)

运行后，`log2/` 里会按分钟生成日志文件。

终端

```bash
node index.js
ls log2
```

【预期输出】`ls log2` 显示形如 `test-2026-12-07-10-30.log` 的文件。

## 把日志发到 Nest 服务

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

【预期输出】终端出现 `Successfully created project winston-log-server`。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9d82b3a3bc694cdebed44d65a4a6dcdd~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=942&h=674&s=284602&e=png&b=010101)

添加一个接收路由：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b9627e64fdb34e36a2bc0ae411bbb06b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=814&h=666&s=117492&e=png&b=1f1f1f)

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

【预期输出】终端出现 `Nest application successfully started`。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a877b312c1e84825b8ab687f52a80866~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1228&h=366&s=122431&e=png&b=181818)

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

【预期输出】终端打印三条日志，Nest 服务也打印收到的 JSON。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e78108e221b74dcf81e7551f990e49b4~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=542&h=164&s=23391&e=png&b=191919)

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9b39035003c343b7a6d31e89a3a6576c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=830&h=512&s=111820&e=png&b=181818)

内置和社区 transport 基本够用。日志要发到别的服务，或者写进数据库，都可以换对应 transport。

## 动态增删 transport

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

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4e4a9ad955fb498182bda9231b0dd581~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1082&h=684&s=92309&e=png&b=1c1c1c)

运行：

终端

```bash
node index.js
```

【预期输出】终端没有日志，`test.log` 里有三条。

## 日志级别

Winston 有 6 种常用级别：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5577d07cbe21459f9b4fffcba5443e7b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=472&h=486&s=30770&e=png&b=f7f7f7)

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

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/65d7eba57be74bb4a295117aa74a0b89~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=826&h=608&s=91608&e=png&b=1d1d1d)

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/38f5993e89a44ae08d6d38512d7a62f4~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=858&h=702&s=105645&e=png&b=1d1d1d)

运行：

终端

```bash
node index.js
```

【预期输出】只打印 `error: error`、`warn: warn`、`info: info`。

## 日志格式

`format` 决定每条日志的形状。

`simple` 是最简单的文本格式：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8399f03b559e4d35ab022d17bec48d48~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=786&h=744&s=114721&e=png&b=1d1d1d)

`json` 把日志写成 JSON：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f1a86f51a19b4aedb73ca853a4d49b7d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=794&h=718&s=120569&e=png&b=1d1d1d)

`prettyPrint` 比 `json` 多一些空格，适合人看：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/eff507e4696e453eaa6f10d272bf2bc4~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=896&h=792&s=131623&e=png&b=1d1d1d)

用 `combine` 可以组合多个格式。下面给日志加上时间戳，再输出 JSON：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9740fb3f13414789884fb2d615676d25~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1296&h=742&s=149315&e=png&b=1d1d1d)

再加一个 `label`，按业务模块搜索日志会方便很多：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f453f0e45de044509a7de965edefdd15~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1488&h=626&s=142403&e=png&b=1d1d1d)

需要颜色时加 `colorize`：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/61e3762babce4aa681dc2d132b825ee5~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=834&h=698&s=113226&e=png&b=1d1d1d)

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

【预期输出】终端出现一条带 `timestamp`、`label`、`level` 和 `orderId` 的日志。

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

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9ba9e0e9c4ac47a5a1563c3bc2e6dce1~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=514&h=160&s=22739&e=png&b=181818)

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/50cea20a3307415c8ba1369094ead62b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1190&h=210&s=50227&e=png&b=1e1e1e)

运行：

终端

```bash
node index.js
```

【预期输出】终端有彩色日志，`log3/test.log` 里是 JSON。

## 多个 logger 实例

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

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ee8252d81b5b4d6fbacdaa32eded9861~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=386&h=148&s=18845&e=png&b=181818)

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/eb3fa4aba52e4e54bb7059e8317c89cb~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1228&h=214&s=45557&e=png&b=1f1f1f)

运行：

终端

```bash
node index.js
```

【预期输出】终端出现 `aaaaa` 和 `bbbbb`，`log4/test.log` 出现 `xxxx` 和 `yyyy`。

## 未捕获异常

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

【预期输出】进程以非零状态退出，`error.log` 里出现异常和堆栈。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/05be437a9ab24732a2c04d0b57e8bd5d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1224&h=246&s=52553&e=png&b=1f1f1f)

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

【预期输出】`rejection.log` 出现 `unhandledRejection` 和错误堆栈。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/50ec5aff43824a1ba3df19fefa42aca6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1238&h=268&s=66666&e=png&b=1f1f1f)

## 参考链接

- [Winston 官网文档](https://github.com/winstonjs/winston)
- [Winston transport 文档](https://github.com/winstonjs/winston/blob/HEAD/docs/transports.md)
- [winston-daily-rotate-file](https://github.com/winstonjs/winston-daily-rotate-file)
- [Nest Logger](https://docs.nestjs.com/application/logger)

<!-- chapter-nav:start -->
---

← [04.06 Nest 里如何打印日志](./039-Nest里如何打印日志.md) · [返回教程目录](./README.md) · [04.08 Nest 集成日志框架 Winston](./041-Nest集成日志框架Winston.md) →
<!-- chapter-nav:end -->
