# 自定义 Logger 与 Winston 集成

`meeting-api` 现在用的是 Nest 自带的 `Logger`。
第一章已经让它按环境输出可读文本或单行 JSON，也配了字段脱敏。
对大多数只把日志交给容器收集的服务来说，内置能力已经够用，再引入一个日志库反而会增加级别映射和配置成本。
真正需要换 Winston 的场合通常很具体：已有日志平台要求固定的字段和传输方式，单机部署要按文件大小滚动，或者团队其他服务统一使用 Winston 的 format 与 transport。
这一章沿着现有入口做替换，先写 `LoggerService` 适配器，再处理级别、脱敏、启动日志和排错。

![Nest Logger 把业务调用转交给 Winston transport 和外部采集系统](../../assets/0343-1-logger-adapter.svg)

*图 1：业务类只依赖 Nest 的 `Logger`，适配器实现 `LoggerService`，Winston 决定格式、级别和输出位置。*

## 业务代码只认识 LoggerService

业务类里出现的是 `new Logger(RoomsService.name)`，它不会导入 Winston。
这个实例把上下文名记在自己身上，调用 `log()`、`error()`、`warn()` 时，最后再把上下文作为参数交给当前的全局日志实现。
全局实现默认是 `ConsoleLogger`，通过 `app.useLogger()` 可以换成任何实现了 `LoggerService` 的对象。

```ts
import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class RoomsService {
  private readonly logger = new Logger(RoomsService.name);

  created(roomId: string): void {
    this.logger.log({ event: 'room.created', roomId });
  }

  failed(error: unknown): void {
    const stack = error instanceof Error ? error.stack : undefined;
    this.logger.error('create room failed', stack);
  }
}
```

`created()` 的日志最终以 `log(message, 'RoomsService')` 的形态进入适配器，`failed()` 则是 `error(message, stack, 'RoomsService')`。
如果不方便创建实例，`Logger.warn('服务启动', 'Bootstrap')` 这类静态方法也能用，上下文同样跟在参数末尾。
`LoggerService` 只强制要求 `log`、`error`、`warn` 三个方法，`debug`、`verbose`、`fatal` 是可选的。
适配器偷懒不写 `fatal()` 也能通过编译，代价是进程级崩溃日志在自定义 Logger 生效后直接消失，所以六个方法最好一次写全。

## 用 Winston 实现适配器

项目固定使用 `winston@3.19.0`，安装包里没有 `nest-winston` 和 `winston-daily-rotate-file`。
这个适配器只做三件事：按 Nest 的级别过滤，把上下文、堆栈和结构化字段整理进 Winston 的日志对象，再把日志交给一个已配置好的 Winston 实例。

Winston 的默认级别是 `error`、`warn`、`info`、`http`、`verbose`、`debug`、`silly`，其中没有 `fatal`。
Nest 的级别顺序是 `fatal`、`error`、`warn`、`log`、`debug`、`verbose`，两套名字并不一一对应。
适配器把 `log` 映射到 `info`，把 `fatal` 映射到 `error` 并额外保留 `nestLevel: 'fatal'` 字段，这样告警检索仍能找出致命错误。

```ts
import type { LoggerService, LogLevel } from '@nestjs/common';
import { createLogger, format, transports, type Logger as WinstonLogger } from 'winston';

type NestLevel = LogLevel;

const NEST_LEVELS: NestLevel[] = ['fatal', 'error', 'warn', 'log', 'debug', 'verbose'];
const WINSTON_LEVEL: Record<NestLevel, string> = {
  fatal: 'error',
  error: 'error',
  warn: 'warn',
  log: 'info',
  debug: 'debug',
  verbose: 'debug',
};
const STACK_FORMAT = /\n[ \t]+at .+:\d+:\d+/;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export class NestWinstonLogger implements LoggerService {
  private enabled = new Set<NestLevel>(NEST_LEVELS);

  constructor(private readonly winston: WinstonLogger) {}

  log(message: unknown, ...optionalParams: unknown[]): void {
    this.write('log', message, optionalParams);
  }

  error(message: unknown, ...optionalParams: unknown[]): void {
    this.write('error', message, optionalParams);
  }

  warn(message: unknown, ...optionalParams: unknown[]): void {
    this.write('warn', message, optionalParams);
  }

  debug(message: unknown, ...optionalParams: unknown[]): void {
    this.write('debug', message, optionalParams);
  }

  verbose(message: unknown, ...optionalParams: unknown[]): void {
    this.write('verbose', message, optionalParams);
  }

  fatal(message: unknown, ...optionalParams: unknown[]): void {
    this.write('fatal', message, optionalParams);
  }

  setLogLevels(levels: NestLevel[]): void {
    this.enabled = new Set(levels);
    const leastSevere = [...NEST_LEVELS].reverse().find((level) => this.enabled.has(level));
    this.winston.level = leastSevere ? WINSTON_LEVEL[leastSevere] : 'error';
  }

  private write(level: NestLevel, message: unknown, optionalParams: unknown[]): void {
    if (!this.enabled.has(level)) {
      return;
    }
    const params = [...optionalParams];
    const last = params.at(-1);
    let context: string | undefined;
    if (typeof last === 'string' && !STACK_FORMAT.test(last)) {
      context = params.pop() as string;
    }
    const stackIndex = params.findIndex(
      (item) => typeof item === 'string' && STACK_FORMAT.test(item),
    );
    const stack =
      stackIndex >= 0 ? (params.splice(stackIndex, 1)[0] as string) : undefined;
    const fields: Record<string, unknown> = { context, nestLevel: level };
    if (stack) {
      fields.stack = stack;
    }
    for (const item of params) {
      if (isRecord(item)) {
        Object.assign(fields, item);
      }
    }
    let text = 'log';
    if (message instanceof Error) {
      text = message.message;
      fields.stack ??= message.stack;
    } else if (isRecord(message)) {
      Object.assign(fields, message);
      text = typeof message.event === 'string' ? message.event : 'log';
    } else {
      text = String(message);
    }
    this.winston.log({ ...fields, level: WINSTON_LEVEL[level], message: text });
  }
}

export const createAppLogger = (isProduction: boolean): NestWinstonLogger =>
  new NestWinstonLogger(
    createLogger({
      level: isProduction ? 'info' : 'debug',
      format: format.combine(format.timestamp(), format.json()),
      transports: [new transports.Console()],
    }),
  );
```

`write()` 用剩余参数接收所有附加参数，因为 Nest 传进来的参数个数随调用方式变化。
`Logger` 构造时带了上下文，最后一个参数就是上下文名；`error()` 还可能夹着一个多行堆栈字符串，所以适配器先用换行加 `at` 的格式判断堆栈，再把剩下的普通对象并入日志字段。

`setLogLevels()` 是 `LoggerService` 的可选方法，执行 `app.useLogger(['error', 'warn'])` 这类调用时框架会回调它，让适配器把启用级别同步给 Winston。
Nest 的 `verbose` 比 `debug` 更细，而 Winston 的 `verbose` 比 `debug` 更严重，映射表把两者都落到 Winston 的 `debug`，再用 `enabled` 集合区分实际启用了哪一个。
这类映射没有标准答案，关键是别让两个级别体系互相抵消，写完以后按级别各打一条日志核对。

## 输出到控制台、文件或远程服务

生产环境优先只写标准输出，让容器运行时或日志采集器去收集、轮转和保留。
文件 transport 适合单机练习或明确要求本地留档的场景，Winston 内置的 `transports.File` 支持 `maxsize` 和 `maxFiles`，超过单个文件大小后自动切成新文件。

```ts
const fileLogger = createLogger({
  level: 'info',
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

这段配置在开发时把同样的日志写到控制台和 `logs/app.log`，生产上一般删掉文件 transport，交给平台管理。
按天切割需要额外的 `winston-daily-rotate-file` 包，当前项目没有安装，真要使用就单独添加并配置保留天数，别把日期交给 `filename` 自己拼接。

Winston 还内置了 `transports.Http`，但同步写远程日志会让接口延迟跟着采集服务抖动；要求实时上传时，优先让采集器读标准输出，而不是在请求线程里发 HTTP。
多实例部署时，本机文件只会留在各自的磁盘上，故障后换一台实例就查不到之前的日志，容器里也不该把文件当作唯一出口。

## 替换入口 Logger 并接住启动日志

当前 `main.ts` 直接使用默认 `ConsoleLogger`，没有 `bufferLogs`。
换成自定义适配器时，创建应用阶段产生的启动日志会先于 `app.useLogger()` 执行，如果不缓冲，最早的几行仍然是默认格式。
`bufferLogs: true` 会把它们暂存起来，等新的 Logger 设置好后再统一输出。

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import { createAppLogger } from './common/logger/create-app-logger.js';

const app = await NestFactory.create(AppModule, new NodeAdapter(), {
  bufferLogs: true,
});
const config = app.get(ConfigService);
const isProduction = config.get<string>('environment') === 'production';

app.useLogger(createAppLogger(isProduction));
await app.listen(Number(config.get<number>('port') ?? 3000));
```

`app.useLogger()` 必须在 `listen()` 之前调用，否则监听成功和路由注册的日志已经用默认格式打印出去了。
适配器从 `ConfigService` 读取环境，而不是在模块顶层直接读 `process.env`，这样启动前的配置校验仍然有效。

`NEST_LOG_LEVEL` 只对内置的 `ConsoleLogger` 生效，换到自定义适配器后不会自动接管，需要过滤级别时使用 `app.useLogger([...])` 或在配置里传入。

如果容器里的其他模块也要注入同一个实例，可以再包一层全局模块，避免每个业务模块各建一个 `createLogger()`。

```ts
import { DynamicModule, Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createAppLogger } from './create-app-logger.js';

export const APP_LOGGER = Symbol('APP_LOGGER');

@Global()
@Module({})
export class LoggerModule {
  static forRoot(): DynamicModule {
    return {
      module: LoggerModule,
      providers: [
        {
          provide: APP_LOGGER,
          inject: [ConfigService],
          useFactory: (config: ConfigService) =>
            createAppLogger(config.get<string>('environment') === 'production'),
        },
      ],
      exports: [APP_LOGGER],
    };
  }
}
```

在 `AppModule` 的 `imports` 里导入 `LoggerModule.forRoot()`，入口改成 `app.useLogger(app.get(APP_LOGGER))`。
这样 Nest 内部日志、业务里的 `new Logger()` 和需要直接注入 Winston 的代码用的是同一个实例，不会出现两套格式或重复写文件。

直接注入 Winston 只适合确实需要 transport 特有能力的地方，例如审计日志单独写文件；普通业务日志继续用 Nest 的 `Logger` 就够了。

## 脱敏和字段边界

Winston 不会自动识别业务秘密，`format.json()` 会把对象原样写进日志。
自定义 format 按字段名遮掉常见敏感键，可以放在 `format.json()` 前面使用。

```ts
const SENSITIVE_KEY = /password|token|authorization|cookie|secret/i;

const redactFields = format((info) => {
  for (const key of Object.keys(info)) {
    if (SENSITIVE_KEY.test(key)) {
      info[key] = '[REDACTED]';
    }
  }
  return info;
});
```

这段 format 只处理日志对象顶层的键，嵌套对象、数组、字符串消息和堆栈里的秘密都不会被替换。
把整个 `req.headers` 丢进日志再指望 redact 兜底并不可靠，正确做法是调用前只挑需要的字段，把令牌、Cookie、请求体和连接串留在外面。

适配器把结构化对象放在日志顶层，字段名要稳定，例如业务事件统一用 `event`，HTTP 访问统一带 `requestId`、`method`、`path`、`status`、`durationMs`，这样平台才能建立固定索引。
错误对象可能自带请求配置或响应头，记日志前只保留 `message`、`code`、`stack` 这类字段，别把第三方 SDK 的整个错误对象直接序列化。

![结构化日志写到标准输出，采集器按 requestId 建立索引](../../assets/2104-1-log-pipeline.svg)

*图 2：应用只把 JSON 行写到 stdout，采集器负责收集、打标签和检索，`requestId` 在查询时把同一次请求的日志串起来。*

## 换完 Logger 后先核对这几处

启动日志还是默认的 Nest 格式，先检查 `NestFactory.create` 有没有传 `bufferLogs: true`，以及 `app.useLogger()` 是否在 `listen()` 之前执行。
如果业务里同时保留了 `new ConsoleLogger()` 或直接调用 `winston.createLogger()`，还会看到两套格式交替出现，确认只有一个入口在决定全局 Logger。

调低级别后 `debug` 一条都没有，把 Winston 的 `level` 和适配器的 `enabled` 集合分别打印出来核对；Winston 配成 `info` 时，即使 Nest 放行 `debug` 也会被它过滤掉。
`error()` 的堆栈在日志里消失，先确认调用时传的是 `Error.stack`，再检查适配器的参数签名是不是写成了固定的 `(message, context)`，把堆栈当成了上下文。

日志文件里一条记录被拆成多行，检查是否给某个 transport 配了 `format.printf` 或 `prettyPrint`；采集器按行读取，多行堆栈会被当成多条记录，标准输出上保持 `format.json()`。
看到密码或令牌出现在日志里，先删掉输出点并确认采集平台已经保存了多少历史记录，再补脱敏规则；已经进入磁盘或平台的内容不会因为改代码而消失。

日志量突然上涨时，先看是否在循环或高频回调里逐条打日志，再考虑采样和聚合；单请求内重复的状态变化可以合并成一条汇总记录。
只在标准输出上加 JSON、没有文件轮转和远程 transport 的需求时，继续用内置的 `ConsoleLogger` 更省事，它能直接输出 JSON 并按字段脱敏，不必为了“用日志库”而换 Winston。
下一章处理 OpenAPI，把会议室接口的输入、输出和认证要求写进一份可浏览、可导出的接口文档。
