# 11.13 Nest 的 REPL 模式

排查一个本地复现不了的问题时，最麻烦的是拿不到运行时状态。`BookingsService` 里只有几行逻辑，但想调它一次，要么临时写接口，要么写脚本手动 new 依赖。

Nest 的 REPL 模式解决的就是这件事。它把整个依赖图装进一个 Node REPL，你可以直接取 provider、调方法、看返回值。

这一节讲怎么接、能做什么，以及哪些操作在 REPL 里做很危险。

## REPL 是什么

REPL 是 Read-Eval-Print Loop 的缩写。它读取一行输入，执行，打印结果，再等你输入下一行。

Nest 的 REPL 模式不监听端口，但会创建完整的应用上下文。provider 会实例化，依赖注入会完成，`onModuleInit` 和 `onApplicationBootstrap` 也会执行。

启动完成后，终端里会多出 `get()`、`debug()`、`methods()` 这些函数。它们操作的是同一个 Nest 容器，不是另起一套环境。

![Nest REPL 启动后的终端](../../assets/1113-1-nest-repl-demo.gif)

> **图 11.13-1** 执行 `npm run start -- --entryFile repl` 后，Nest 打印启动日志并进入交互提示符。来源：[NestJS 官方文档](https://docs.nestjs.com/recipes/repl)

这里有个容易忽略的顺序：副作用发生在提示符出现之前。REPL 一启动，定时任务、队列消费者、数据库连接就已经按正常启动流程跑起来了。

它也不是调试器。断点、单步、看调用栈仍然用 `node --inspect`。REPL 适合的是“我想直接调一下这个方法，看它返回什么”。

## 接入与常用命令

在 `src/main.ts` 旁边新建 `src/repl.ts`：

```ts
import { repl } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap(): Promise<void> {
  const server = await repl(AppModule);
  server.setupHistory('.nestjs_repl_history', (err) => {
    if (err) console.error(err);
  });
}

await bootstrap();
```

`repl()` 返回 Node 原生的 REPL server，所以 `setupHistory`、`on('exit')` 这些方法都能用。第二个参数可以传 Node REPL 的选项，比如自定义提示符。

`setupHistory` 把命令历史写到文件里，watch 模式重载后还能用上方向键找回之前的命令。

启动命令是：

```bash
pnpm start -- --entryFile repl
```

`--entryFile repl` 告诉 Nest CLI 用 `src/repl.ts` 作为入口，而不是 `src/main.ts`。它仍然会先编译再运行。

启动成功后会看到三段日志：

```text
[Nest] LOG [NestFactory] Starting Nest application...
[Nest] LOG [InstanceLoader] AppModule dependencies initialized
[Nest] LOG REPL initialized
>
```

看到 `REPL initialized` 就说明容器已经就绪。最后的 `>` 是提示符，后面可以直接输入 JavaScript。

内置函数不多，`help()` 可以全部列出来：

| 函数 | 作用 |
| --- | --- |
| `get(token)` / `$(token)` | 取 provider 或 controller 实例，取不到就抛异常 |
| `resolve(token, contextId)` | 解析 transient 或 request-scoped 实例 |
| `methods(token)` | 列出类上的公开方法 |
| `debug(module?)` | 打印模块树、controller、provider |
| `select(module)` | 进入某个子模块的上下文 |
| `help()` | 列出以上函数 |

最常用的是 `get()` 和 `methods()`：

```text
> const svc = get(BookingsService)
> methods(svc)
Methods:
 ◻ create
 ◻ listForUser
 ◻ cancel
> await svc.listForUser('user-uuid')
[]
```

`methods()` 只列公开方法，私有方法和 getter 不会出现。拿到方法名后，直接 `await` 调用即可。

依赖注入报错时，先看模块树：

```text
> debug(BookingsModule)
BookingsModule:
 - controllers:
  ◻ BookingsController
 - providers:
  ◻ BookingsService
  ◻ BookingsPolicy
```

`debug(模块)` 只打印这个模块里的组件。不传参数时打印整棵树。它比在代码里翻 `imports` 和 `providers` 快得多。

`select()` 处理同名 token。比如 `UsersModule` 和 `AdminModule` 各有一个 `UsersService`，直接 `get(UsersService)` 可能拿到根容器里的那个，进入子模块要用 `select(AdminModule).get(UsersService)`。

`resolve()` 用得少。它要求传 `contextId`，而 REPL 里没有真实请求，需要自己用 `ContextIdFactory.create()` 造一个。调完要释放，否则这个虚拟请求的资源会一直挂着。

## 它绕过了什么

REPL 调的是 service 方法本身，不经过 HTTP 管线。

| 层 | 是否执行 |
| --- | --- |
| Controller 路由 | 不走 |
| Guard | 不走 |
| Pipe 和 DTO 校验 | 不走 |
| Interceptor | 不走 |
| ExceptionFilter | 不走 |
| Service 内部逻辑 | 走 |

所以 REPL 里调用不能当成接口测试。它验证不了鉴权、参数校验、响应序列化，也验证不了“没带 token 会不会被越权访问”。

反过来说，这正是它的价值。想单独验证 service 逻辑时，不用造 token，不用起 HTTP 请求，也不用等前端联调。

请求级上下文在 REPL 里是空的。日志拦截器、审计、多租户如果依赖 AsyncLocalStorage 里的 `userId` 或 `traceId`，这里拿到的都是 `undefined`。

要测这类逻辑，可以手动包一层：

```ts
await als.run({ userId: 'user-uuid' }, () => svc.doWork());
```

`als.run()` 只影响回调里的同步和异步调用。回调外面仍然是空上下文，别把整个 REPL 会话包进去。

事务边界也要注意。事务开在 service 内部，REPL 调用会正常进入事务；事务用 `@Transactional()` 包在 controller 方法上，REPL 里直接调 service 就没有事务。

判断方法很简单：看 service 方法里有没有 `db.transaction(...)`。没有的话，REPL 里的多条写操作可能各提交各的。

## 副作用与安全边界

`repl()` 内部调用 `createApplicationContext()`，然后 `app.init()`。所有 provider 都会实例化，所有启动钩子都会执行。

这意味着：

- `@Cron` 任务会真的开始跑；
- BullMQ 消费者会连上并抢消息；
- 数据库连接池和 Redis 连接会占资源；
- `onModuleInit` 里的缓存预热、配置检查、写启动日志都会执行。

最省事的隔离方式是单独建一个 `ReplModule`，只引入要调试的模块，并关掉定时任务。

```ts
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot({
      cronJobs: false,
      intervals: false,
      timeouts: false,
    }),
    PrismaModule,
    RedisModule,
    UsersModule,
    RoomsModule,
    BookingsModule,
  ],
})
export class ReplModule {}
```

三个开关都关掉，REPL 里就不会有定时任务抢执行。队列消费者和 `onModuleInit` 里的写操作仍然会跑，需要逐个模块确认。

代价是 `get()` 只能拿到 `ReplModule` 引入过的 provider。没引入的模块不在容器里，`select()` 也找不到。

REPL 连的是真数据库，每个写操作都直接落库，没有预演模式。

```ts
const url = process.env.DATABASE_URL ?? '';
if (!/localhost|127\.0\.0\.1/.test(url)) {
  throw new Error('REPL 只允许连本地数据库');
}
```

这段检查放在 `bootstrap()` 里，启动前就拦住远程库。正则只能挡明显的远程地址，更稳的做法是给预发环境单独建只读账号，让写操作直接报错。

生产环境不要保留 REPL 入口。它没有鉴权，本质是任意代码执行。确实要在容器里排查，用一次性容器加只读副本库，跑完就删。

```bash
docker compose exec -it api node dist/repl.js
```

`-it` 不能省。REPL 需要 TTY 和标准输入。少了 `-t` 通常没有交互提示，少了 `-i` 读不到键盘输入，容器会立刻退出。

watch 模式适合开发时反复改代码：

```bash
pnpm start -- --watch --entryFile repl
```

每次重载都会关闭旧容器再建新容器。数据库连接和定时器如果没有正确释放，连开几次后连接数会往上涨。改得频繁时，隔一段时间手动退出重进一次。

历史文件记得加进 `.gitignore`。里面可能有 token、用户 id、SQL 片段，提交进仓库就是一次泄漏。

## 验收与坑

下面是一组本地手测步骤，没有在本机实际执行。


```bash
# 1. 启动 REPL
pnpm start -- --entryFile repl

# 2. 看模块树
> debug()

# 3. 取服务并列出方法
> const svc = get(BookingsService)
> methods(svc)

# 4. 调一个只读方法
> await svc.listForUser('user-uuid')

# 5. 退出
> .exit
```

第 2 步应该能看到 `AppModule` 下的 controller 和 provider。第 4 步返回数组，空数组也是正常结果。第 5 步退出后进程结束，数据库连接随之关闭。

如果 `get(BookingsService)` 报找不到 token，先用 `debug()` 确认它有没有注册。用了 `ReplModule` 的话，最常见的原因就是忘记把 `BookingsModule` 加进 `imports`。

| 写法 | 后果 |
| --- | --- |
| REPL 连生产库 | 一条 `deleteMany` 就是事故 |
| 以为 REPL 会走 Guard 和 Pipe | 误判接口安全，实际只是没走路由 |
| 不关 cron 和消费者 | REPL 一开，后台任务就开始抢执行 |
| 把 REPL 包成 HTTP 服务 | 无鉴权的任意代码执行 |
| 在共享终端打印 ConfigService | 密码和密钥上屏，还会进 shell 历史 |
| 历史文件提交进 git | token、用户 id 进了仓库 |
| watch 模式长时间反复重载 | 连接和定时器泄漏 |
| `select()` 选了没 import 的模块 | 报找不到 token，白折腾 |

REPL 最值钱的地方，是让“调一下 service 看看”变成一条命令。把它限制在本地和只读环境里，再关掉后台任务，它就是一个很顺手的排查工具。

<!-- chapter-nav:start -->
---

← [11.12 实现扫二维码登录](12-实现扫二维码登录.md) · [返回教程目录](../../README.md) · [11.14 使用 Prometheus 实现 Node 性能监控](14-使用Prometheus实现Node性能监控.md) →
<!-- chapter-nav:end -->
