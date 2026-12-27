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

## 本章小结

业务代码使用 Nest `Logger`，需要第三方能力时再实现 `LoggerService` 适配器。

Winston 负责级别、格式和 transport，应用把结构化日志写到标准输出由平台采集。

适配器不自动清理敏感信息，字段白名单和调用前脱敏仍要由业务代码保证。

下一篇用 OpenAPI 描述会议室 API，让前端、测试工具和文档使用同一份接口结构。

## 参考链接

- [NestJS：Logger](https://docs.nestjs.com/techniques/logger)
- [Winston 官方仓库](https://github.com/winstonjs/winston)
- [Winston Transports](https://github.com/winstonjs/winston/blob/master/docs/transports.md)
