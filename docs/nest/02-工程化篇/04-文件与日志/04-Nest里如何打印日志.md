# 04.04 Nest 里如何打印日志

Nest 默认的启动日志是这样：

```text
[Nest] 61205  - 12/06/2026, 10:15:00 PM     LOG [NestFactory] Starting Nest application...
[Nest] 61205  - 12/06/2026, 10:15:00 PM     LOG [RoutesResolver] AppController {/}: +3ms
[Nest] 61205  - 12/06/2026, 10:15:00 PM     LOG [NestApplication] Nest application successfully started +2ms
```

这三行已经有时间、级别、来源和消息，能看出应用启动到了哪一步。它们缺少请求 ID、用户 ID 这类可检索字段，出了问题只能按时间和文字去猜。

日志要交给事后的人查，必要时还要交给日志平台筛选和报警。`console.log` 只把字符串写到屏幕，没有级别、上下文和结构化字段，不适合承担这件事。

## 一条日志该带什么

### 日志在干什么

日志不是“一行字”。一行能用的日志，拆开至少有五块：时间、级别、来源（哪个类或模块）、消息、结构化字段。缺哪块会出什么事，后面挨个看。

先说最要紧的一样：结构化字段。它是 `requestId`、`orderId` 这种独立的键值对，日志平台能按它筛选、分组、报警。把它拼进字符串，机器就只能拿正则去碰运气：这就是很多“日志不少，就是查不出来”的根子。

日志最后要落到一条流里：`stdout`（正常输出）或 `stderr`（错误输出）。容器里通常由采集程序从这两条流把日志收走，再送到 Loki、Elasticsearch 这类平台。Nest 的 `Logger` 就包在这一层上面：它替你补时间、级别和 context，也能把参数整理成 JSON。

两个官方入口先放这儿：[Nest Logger](https://docs.nestjs.com/techniques/logger) 是这一章要用的 API；[Node 的 process I/O 说明](https://nodejs.org/api/process.html#a-note-on-process-io) 解释 `stdout`/`stderr` 在终端和管道下行为为什么不同。

### 五个字段各自管什么

这几块在 Nest 里都有对应的 API。先把词统一，后面会反复用。

- 级别（severity）：这条信息有多急。Nest 的顺序是 `fatal > error > warn > log > debug > verbose`。它不只是个标签，也是运行时的过滤器：设成 `warn`，只有 `warn`、`error`、`fatal` 能出来。
- 上下文（context）：谁打的，一般写类名。它回答“哪个模块产生的日志”，避免所有模块的输出混在一起。
- 结构化字段（structured params）：`requestId`、`userId`、`orderId` 这类可以按值查询的键值对。它们是日志平台能分组、能筛、能报警的前提；和“一句话里塞进去的键值”只差一个位置：放在对象里是字段，拼进字符串就只是字。
- 输出流：`stdout` 还是 `stderr`。采集端通常把两条流分开收，错误走 `stderr` 才能被单独告警。

拿这几项去量 `console.log`，它一项都及不了格：没有级别、没有上下文、只能拼字符串、永远写 `stdout`。它唯一的优点是零成本：调本地脚本时依然好用，进了业务代码就是负债。

## Nest 的 Logger 替你做了什么

`Logger` 来自 `@nestjs/common`，用法只有两种形态：

```ts
import { Logger } from '@nestjs/common';

// 形态一：静态方法，快速打一行
Logger.log('bootstrap done');

// 形态二：实例，带上下文，推荐
const logger = new Logger(UploadService.name);
logger.log('merged upload', { uploadId: 'u_1', parts: 4 });
```

实例形态的第一个参数是上下文，日志里会显示成 `[UploadService]`。它比静态方法好在两点：上下文只写一次，后面每行自动带上；这个实例还能被注入、被替换（依赖注入是什么，01.07 节讲过，这里只要知道“能被换掉”就够了）。

`Logger` 本身不负责写，它只是入口。真正写日志的是 `LoggerService` 接口的实现，默认实现叫 `ConsoleLogger`。换掉实现以后，业务代码照常调用 `logger.log()`，输出目的地和格式由新实现决定。

![图 04.04-1 Nest Logger 的输出路径](../../assets/0404-1-logger-pipeline.svg)

> **图 04.04-1** 门面收下消息和字段，实现决定格式与输出流，级别过滤在中间。

注意最后两个分支：错误写的是另一条流，并非级别更高的普通日志。这个做法来自 Unix 惯例：采集端可以只订阅 `stderr` 做告警，不用去解析 `stdout` 里那几十万行正常日志。

### 级别：什么时候用哪个

六个级别，对应六种场景，别用混：

| 级别 | 用在 | 生产默认 |
| --- | --- | --- |
| `fatal` | 进程无法继续，即将退出 | 开 |
| `error` | 请求失败、外部依赖挂了，但进程还活着 | 开 |
| `warn` | 可恢复的异常、降级、慢查询 | 开 |
| `log` | 关键业务事件：启动、任务开始/结束 | 开 |
| `debug` | 排查用的中间状态：缓存命中、SQL 参数 | 关 |
| `verbose` | 极细的追踪，通常只临时打开 | 关 |

“生产默认”这一列按成本核算，不按个人偏好。`debug` 级别的日志量通常是 `log` 的十倍以上，QPS 800 的接口一天写 60 GB 不是夸张：把所有响应体打进 `debug`，磁盘压力能直接把 Pod 驱逐。

级别过滤的写法有三种，都在应用创建时或运行中指定：

```ts
// 1. 创建时给数组
const app = await NestFactory.create(AppModule, new NodeAdapter(), {
  logger: ['error', 'warn', 'log'],
});

// 2. 按级别字符串算，>=warn 就是 warn/error/fatal
const app = await NestFactory.create(AppModule, new NodeAdapter(), {
  logger: filterLogLevels('>=warn'),
});

// 3. 运行中改（比如配置加载完之后）
app.useLogger(['error', 'warn']);
```

数组的语义要留意：它按“最严重级别”级联。传 `['log']`，`warn`、`error`、`fatal` 也会一起打开，因为它们的严重程度都在 `log` 之上。想让 `error` 出来但 `log` 不出来，得传 `['error']`。

`filterLogLevels` 是 Nest 12 提供的工具，接受 `'>=warn'`、`'>warn'`、`'warn'` 和逗号列表 `'error,warn'`。它比手写数组不容易错：手写很容易把顺序搞反，或者漏掉 `fatal`。

运行中改级别最实用的场景是“临时开 debug”：线上出问题，把某个请求的 `debug` 打开，复现完再关掉。前提是你的日志实现支持 `setLogLevels()`，它在 `LoggerService` 接口里是可选方法。

### 从字符串到结构化

这是 Nest 12 变化最大的一块，也是旧教程最容易带偏的地方。

以前要打结构化字段，只能拼字符串或者自己 `JSON.stringify`：

```ts
logger.log(`merged upload uploadId=${uploadId} parts=${parts}`); // 老写法
```

问题在哪？这行字对人很友好，对机器等于一句没有标点的句子。`uploadId` 的值里要是夹了个空格或换行，字段边界就没了；用户输入里塞一行伪造的内容，还能凭空造出一条假日志。

v12 起，`Logger` 的方法接受“消息 + 一个纯对象”，对象会被当成 structured params，合并进同一条日志：

```ts
logger.log('merged upload', { uploadId: 'u_1', parts: 4 });
```

开启 JSON 输出后，实际是这样：

```json
{"level":"log","pid":61205,"timestamp":1793980007729,"message":"server started","params":{"port":3000,"env":"production"}}
```

字段是固定的：`level`、`pid`、`timestamp`、`message`、`params`，有堆栈时多一个 `stack`。日志平台可以直接按 `params.userId` 建索引，不用写正则。

两个细节值得记住。第一，只有纯对象会被当成 params。传 `Map`、类实例、数组，行为不一样：数组会被当成格式化参数，类实例会被序列化成对象但可能丢方法。第二，`flattenParams: true` 会把 params 摊平到根，变成 `{"level":"log","userId":1,...}`，适合对接那些不支持嵌套字段的采集端。

还有一个隐藏福利：惰性求值。`logger.debug(() => heavyDump())` 只在 `debug` 级别开启时才执行函数。生产环境关掉 `debug` 时，这段开销是零。别小看它，有些团队为了打一行调试日志把整个对象深度遍历了一遍，QPS 一上来就是热点。

### 让输出适配环境

`ConsoleLogger` 有一组选项，改的是“长什么样”，不是“记什么”：

```ts
// 本地：带颜色、带时间、方便肉眼看
const dev = new ConsoleLogger({ prefix: 'api', timestamp: true, colors: true });

// 生产：一行一个 JSON，交给采集端
const prod = new ConsoleLogger({ json: true });
```

这段分别构造了开发和生产两个 logger：开发看颜色和时间，生产只输出单行 JSON。两者改的是格式，不是记录内容。

常用的几个：

- `json`：单行 JSON，生产必开。
- `prefix`：默认 `Nest`，多进程时改成服务名，方便区分。
- `timestamp`：文本模式加时间戳。JSON 模式的 `timestamp` 是 epoch 毫秒，要 ISO 字符串就继承 `ConsoleLogger` 覆盖 `getTimestamp()`。
- `logLevels`：构造时直接定级别，等价于 `filterLogLevels` 的结果。
- `compact` / `depth` / `maxArrayLength`：控制文本模式下对象的打印深度，防止一行日志打出几百 KB。

一个常被忽略的事实：JSON 模式下 `colors` 无效。有人两个都开，然后在日志平台里看到一堆 `\u001b[32m` 转义符，还以为是采集端的问题。给机器读的东西，本来就不该带给人看的装饰。

自定义 logger 也很直接，实现 `LoggerService` 接口即可：

```ts
import { Injectable, LoggerService } from '@nestjs/common';

@Injectable()
export class AppLogger implements LoggerService {
  log(message: unknown, ...optional: unknown[]): void { /* ... */ }
  error(message: unknown, ...optional: unknown[]): void { /* ... */ }
  warn(message: unknown, ...optional: unknown[]): void { /* ... */ }
  debug?(message: unknown, ...optional: unknown[]): void { /* ... */ }
  verbose?(message: unknown, ...optional: unknown[]): void { /* ... */ }
  setLogLevels?(levels: LogLevel[]): void { /* ... */ }
}
```

挂上去有两种方式：`app.useLogger(app.get(AppLogger))` 走依赖注入（推荐，logger 自己能注入 `ConfigService`）；或者 `app.useLogger(new AppLogger())` 直接给实例（简单，但不能注入）。

用 DI 版本时，启动阶段有个坑：`NestFactory.create()` 返回之前，Nest 自己的启动日志已经用默认 logger 打出去了。要保证从第一行开始就用你的 logger，加 `bufferLogs`：

```ts
const app = await NestFactory.create(AppModule, new NodeAdapter(), { bufferLogs: true });
app.useLogger(app.get(AppLogger));
await app.listen(3000);
```

`bufferLogs: true` 让启动日志先进入缓冲区，等你挂上自定义 logger 再一起 flush。默认 `autoFlushLogs` 会在 `listen()` 时自动冲，不用手动管。如果初始化就失败了，Nest 会退回默认 logger 把缓冲打出来，所以不会丢启动错误。

## 真跑一遍

以下输出来自早先 Nest 12.4.0 的运行记录，没有在 12.6.3 复跑。

```ts
import { ConsoleLogger, Logger, filterLogLevels } from '@nestjs/common';

const json = new ConsoleLogger({ json: true });
json.log('server started', { port: 3000, env: 'production' });
json.warn('slow query', { ms: 1200, sql: 'select 1' });
json.error('payment failed', 'trace..', 'PaymentsService');

const human = new ConsoleLogger({ prefix: 'api', timestamp: true, logLevels: filterLogLevels('>=warn') });
human.log('this line is filtered out');
human.warn('deprecated endpoint', { path: '/v1/pay' });

const logger = new Logger('UploadService');
logger.log('merged upload', { uploadId: 'u_1', parts: 4 });
```

运行后，前三条走 JSON，`human` 的 `log` 被过滤掉，最后一条来自 `UploadService` 实例。接着逐条看输出。

```text
{"level":"log","pid":61205,"timestamp":1793980007729,"message":"server started","params":{"port":3000,"env":"production"}}
{"level":"warn","pid":61205,"timestamp":1793980007729,"message":"slow query","params":{"ms":1200,"sql":"select 1"}}
{"level":"error","pid":61205,"timestamp":1793980007729,"message":"payment failed","stack":"trace.."}
[api] 61205  - 11/06/2026, 11:46:47 PM    WARN deprecated endpoint { path: '/v1/pay' }
[Nest] 61205  - 11/06/2026, 11:46:47 PM     LOG [UploadService] merged upload { uploadId: 'u_1', parts: 4 }
```

三件事可以对着输出确认。

第一，`human.log(...)` 那行没有出现：`filterLogLevels('>=warn')` 生效了，`log` 被过滤掉，`warn` 通过。

第二，`json.error` 的第三个参数 `'PaymentsService'` 没有变成 context。`error()` 的签名是 `error(message, stack?, context?)`，第三个位置是 context，但 JSON 模式里它并没有被渲染成 `context` 字段。想稳定带上下文，用 `new Logger('PaymentsService')` 的实例方法，别用静态方法传参。

第三，错误那行走的是 `stderr`。在终端里看不出区别，但 `node app.js 2>error.log` 之后，它只会出现在 `error.log` 里。这一条直接决定了告警能不能只订阅错误流。

## 几条踩过的坑

日志里不要有敏感信息。手机号、身份证、token、完整请求体：这些一旦进了日志平台，就等于永久留存，还要走数据合规流程。要么在业务层脱敏，要么在 logger 层统一过滤字段名（`password`、`token`、`authorization`）。

别用字符串拼接。 `` logger.log(`user ${id} paid ${amount}`) `` 看起来方便，但字段无法索引、无法聚合，还容易因为用户输入里的换行伪造一条假日志（日志注入）。用结构化参数。

`error` 要传 Error 对象，不是 `error.message`。堆栈是排查的主要线索，只写 message 等于把最值钱的部分扔了：

```ts
try {
  await this.pay(order);
} catch (error) {
  this.logger.error('payment failed', error instanceof Error ? error.stack : String(error), { orderId: order.id });
}
```

每个请求打一行“入口 + 出口”就够。中间过程用 `debug`。否则一次请求打十几行，日志量翻十倍，真正有用的那行会被淹掉。

生产开 JSON，别开颜色。颜色转义符会污染字段，`level` 前面多几个字节，正则匹配全挂。

## 内置 logger 的边界

到这里，Nest 内置 logger 已经能覆盖大多数场景：分级、结构化、JSON、DI、运行中调级别、错误分流。官方文档的说法也很明确：内置 logger + JSON + 结构化参数 + 一个 traceId 就够用了。

真正需要第三方库的是这几种情况：

- 要把日志写到文件或传输到远端（内置只写 stdout/stderr，靠采集端收）；
- 需要字段级脱敏、采样、redaction（内置没有这层）；
- 极致吞吐，日志量大到 `ConsoleLogger` 的字符串处理成瓶颈；
- 多进程/多服务统一格式，需要一套跨语言的 schema。

内置 logger 的职责到“把日志交出去”为止；日志出了进程之后的事，例如存多久、放哪、崩了怎么办，它不管。下一节讲什么时候需要 Winston。


<!-- chapter-nav:start -->
---

← [04.03 大文件分片上传](03-大文件分片上传.md) · [返回教程目录](../../README.md) · [04.05 为什么 Node 里要用 Winston 打印日志](05-为什么Node里要用Winston打印日志.md) →
<!-- chapter-nav:end -->
