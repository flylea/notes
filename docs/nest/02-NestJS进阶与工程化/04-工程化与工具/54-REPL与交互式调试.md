# 第 54 章 REPL 与交互式调试

## 不经过 HTTP 也能调用应用里的服务

修改查询逻辑时，为了看一个返回值，通常要启动服务、拼 URL、准备请求头，再发送请求。
如果只是想确认某个 Service 拿到了什么对象，可以把应用容器启动起来，在终端里直接调用方法。

REPL 是 read-eval-print-loop，即读取输入、执行代码、打印结果，再继续等待输入。
Nest 提供 REPL 模式，启动后会保留依赖容器，并暴露几个常用对象供你调用。

先看启动后的终端：

![](../../assets/p1-124-01.png)

Nest 支持 REPL 模式。

创建项目：

```bash
pnpm dlx @nestjs/cli@12 new repl-test \
  --package-manager pnpm --skip-tests
cd repl-test
pnpm add @nestjs/platform-node@^12.6.3 zod@4.6.7
```


```text
🚀  Successfully created project repl-test
```

这里创建 Nest 12 项目，装上 `NodeAdapter` 和 zod。
后面的参数校验用 zod。

*图 54-1：普通调试先经过 HTTP；REPL 直接取得容器中的 Provider。*

![](../../assets/p1-124-02.png)

创建两个模块：

```bash
pnpm exec nest g module aaa
pnpm exec nest g controller aaa
pnpm exec nest g service aaa
pnpm exec nest g module bbb
pnpm exec nest g controller bbb
pnpm exec nest g service bbb
```


```text
CREATE src/aaa/aaa.module.ts
CREATE src/bbb/bbb.module.ts
```

这里每个模块都有 controller 和 service，方便后面在 REPL 里取。

![](../../assets/p1-124-03.png)

把服务跑起来：

```bash
pnpm start:dev
```


```text
[Nest] LOG [NestApplication] Nest application successfully started
```

这里启动开发服务，终端出现 `Nest application successfully started`，服务就起来了。

![](../../assets/p1-124-04.png)

浏览器访问两个接口：

![](../../assets/p1-124-05.png)

![](../../assets/p1-124-06.png)

前面都是这么测接口的。

其实还可以用 REPL。

在 `src` 下创建 `repl.ts`：

`repl-test/src/repl.ts`

```ts
import { repl } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  await repl(AppModule);
}

bootstrap();
```

这里把整个 `AppModule` 交给 `repl()`，Nest 会建好依赖图，再进入交互式控制台。

停掉服务，用 REPL 入口启动：

```bash
pnpm start:dev -- --entryFile repl
```


```text
>
```

这里的 `--entryFile` 指定入口文件是 `repl.ts`。

前面的 `--` 表示后面的参数不交给 `pnpm start:dev`，原样传给 `nest start`。

![](../../assets/p1-124-07.png)

也可以直接执行：

```bash
pnpm exec nest start --watch --entryFile repl
```


```text
>
```

这里不经过 npm script，直接把参数交给 `nest start`。

跑起来后，执行 `debug()`：

```text
debug()
```

这里会打印所有 module，以及 module 下的 controllers 和 providers。

![](../../assets/p1-124-08.png)

用 `get()` 取 provider 或 controller，直接调方法：

```text
get(AaaController).findAll()
get(AaaService).findAll()
```

这里不经过 HTTP，直接调用实例方法。

![](../../assets/p1-124-09.png)

GET、POST 方法都能调。

有人会问，POST 方法没有参数怎么调？

那就给 controller 加一个带参数的方法：

`repl-test/src/aaa/aaa.controller.ts`

```ts
import { Body, Controller, Get, Post } from '@nestjs/common';
import { z } from 'zod';
import { AaaService } from './aaa.service.js';

export const createAaaSchema = z.object({
  aaa: z.string().min(1),
  bbb: z.email(),
});

export type CreateAaaDto = z.infer<typeof createAaaSchema>;

@Controller('aaa')
export class AaaController {
  constructor(private readonly aaaService: AaaService) {}

  @Get()
  findAll() {
    return this.aaaService.findAll();
  }

  @Post()
  create(@Body({ schema: createAaaSchema }) body: CreateAaaDto) {
    return body;
  }
}
```

这里用 zod 定义 `CreateAaaDto`，`bbb` 必须是邮箱。

给 POST 方法加上参数后，代码大概是这样：

![](../../assets/p1-124-10.png)

`@Body({ schema })` 需要全局校验管道才会执行。
在 `main.ts` 里加上：

`repl-test/src/main.ts`

```ts
import { StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
app.useGlobalPipes(new StandardSchemaValidationPipe());
await app.listen(3000);
```

这里注册全局 schema 校验。
参数不合法时直接返回 400。

![](../../assets/p1-124-11.png)

这里先正常启动服务，再用 curl 测：

```bash
pnpm start:dev
```


```text
[Nest] LOG [NestApplication] Nest application successfully started
```

然后用 curl 测：

```bash
curl -s -X POST http://localhost:3000/aaa \
  -H 'content-type: application/json' \
  -d '{"aaa":"","bbb":"not-an-email"}'
```

这里会返回 400。
`aaa` 为空，`bbb` 不是邮箱，两个都不合法。


```json
{"message":"Validation failed","statusCode":400}
```

这里的 400 是校验失败，正常参数能通过：

Postman 里也能看到同样的报错：

![](../../assets/p1-124-12.png)

正常参数能通过：

```bash
curl -s -X POST http://localhost:3000/aaa \
  -H 'content-type: application/json' \
  -d '{"aaa":"hello","bbb":"a@b.com"}'
```

这里返回请求体本身，说明校验通过。


```json
{"aaa":"hello","bbb":"a@b.com"}
```

这里返回的是合法请求体。
那 REPL 里会不会也触发校验？

再跑 REPL：

```bash
pnpm start:dev -- --entryFile repl
```

这里进入 REPL 后直接调用：

```text
get(AaaController).create({ aaa: '', bbb: 'not-an-email' })
```

这里不会报错，原样返回参数。

![](../../assets/p1-124-13.png)

`@Body()`、`@Query()` 这些装饰器只是元数据。
REPL 直接调用函数，不解析装饰器，也不走 pipe、guard、interceptor。

所以 REPL 测 controller 有限制。

测 service 就很合适：

```text
get(AaaService).findAll()
```

这里直接调用 service 方法，能拿到真实返回值。

![](../../assets/p1-124-14.png)

比如测某个项目 `UserService` 的 `login` 方法：

![](../../assets/p1-124-15.png)

不用起 HTTP，也不用临时写接口。

常用的 API 有几个。

`debug()` 查看全部 module：

```text
debug()
```

这里能看到 module、controller、provider 的树。

![](../../assets/p1-124-16.png)

也可以只看某个 module：

```text
debug(AaaModule)
```

这里只打印 `AaaModule` 下的内容。

![](../../assets/p1-124-17.png)

`methods()` 查看方法：

```text
methods(AaaController)
```

这里列出 controller 上所有可调用的方法。

![](../../assets/p1-124-18.png)

`get()` 或 `$()` 拿到实例：

```text
get(AaaService)
$(AaaService)
```

这里两个写法等价，都返回 provider 实例。

![](../../assets/p1-124-19.png)

常用的就这些。

按住上下键可以在历史命令里导航：

![](../../assets/p1-124-20.gif)

但重新启动后，历史就没了。

改一下 `repl.ts`：

`repl-test/src/repl.ts`

```ts
import { repl } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const replServer = await repl(AppModule);
  replServer.setupHistory('.nestjs_repl_history', (err) => {
    if (err) {
      console.error(err);
    }
  });
}

bootstrap();
```

这里把历史写到 `.nestjs_repl_history`，下次启动会从文件恢复。

再跑的时候，上下键还能翻到之前的命令：

![](../../assets/p1-124-21.gif)

历史文件就在项目根目录：

![](../../assets/p1-124-22.png)

可以把它加到 `.gitignore`，不要提交。

还可以把命令配到 `package.json`：

`repl-test/package.json`

```json
{
  "scripts": {
    "repl:dev": "nest start --watch --entryFile repl"
  }
}
```

这里以后直接跑 `pnpm repl:dev`，不用每次记参数。

![](../../assets/p1-124-23.png)

REPL 适合调 service。

controller 上有 pipe、guard、interceptor 的逻辑，REPL 不会触发。
验证接口行为，还是得跑 HTTP。

## REPL 和 Node REPL 有什么关系

Node.js 自带 REPL，能逐行执行 JavaScript 表达式。
Nest 的 `repl(AppModule)` 会先创建应用上下文，把模块和 Provider 装进依赖容器，再把几个 Nest 原生函数注入到 Node REPL 的全局环境。

所以 REPL 里既能执行普通 JavaScript，也能用 `get()` 取 Provider：

```ts
import { repl } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap(): Promise<void> {
  const server = await repl(AppModule);
  server.setupHistory('.nestjs_repl_history', (error) => {
    if (error) console.error(error);
  });
}

await bootstrap();
```

`repl()` 返回 Node.js 的 `REPLServer`，可以传 `setupHistory`。
它会等待应用上下文完成初始化后进入提示符，不会自动执行 `main.ts` 中的端口监听、全局前缀和 HTTP 中间件配置。

因此，REPL 里的 `AppModule` 是应用上下文，不是完整 HTTP 服务器。
`main.ts` 中的全局 Guard、Pipe、Interceptor 只有在调用 HTTP 适配器并完成应用初始化时才会挂上；REPL 直接调用 Controller 方法不会经过它们。

## 启动方式和命令

从 CLI 启动入口：

```bash
pnpm exec nest start --entryFile repl
```

开发时监听源码：

```bash
pnpm exec nest start --watch --entryFile repl
```

也可以写进 `package.json`：

```json
{
  "scripts": {
    "repl": "nest start --entryFile repl",
    "repl:dev": "nest start --watch --entryFile repl"
  }
}
```

执行：

```bash
pnpm repl
pnpm repl:dev
```

`--entryFile repl` 会寻找 `src/repl.ts`。
如果文件在 `src/tools/repl.ts`，入口文件应写 `tools/repl`。
workspace 项目要带项目名，例如 `nest start meeting-api --entryFile repl`。

第一次启动时，终端会显示 Nest 模块加载日志和 `REPL initialized`，随后出现 `>` 提示符。
输入 `help()` 查看当前可用函数，`$.help` 查看 `$` 的参数与返回值。

## Nest 原生函数

| 函数 | 用途 | 例子 |
| --- | --- | --- |
| `debug()` | 打印模块、Controller、Provider 树 | `debug()` |
| `debug(Module)` | 只打印某个模块 | `debug(BookingsModule)` |
| `get(token)` / `$(token)` | 从上下文取实例 | `get(BookingsService)` |
| `methods(token)` | 列出实例公开方法 | `methods(BookingsService)` |
| `help()` | 显示内置函数 | `help()` |
| `resolve(token, contextId)` | 解析请求/瞬态作用域实例 | 用于专项调试 |
| `select(Module)` | 返回选中模块的应用上下文 | `select(BookingsModule)` |

`get()` 找不到 Provider 会抛出异常；`resolve()` 用于瞬态或请求作用域，需要传入上下文 ID。
大部分单例 Service 用 `get()` 即可。

`methods()` 显示的是公开方法和签名，不是 JavaScript 对象上的所有属性。
它适合确认 Service 暴露了哪些方法，不能代替查看源码。

## 在会议室项目中调试 Service

假设已经有：

```ts
@Injectable()
export class BookingsService {
  constructor(private readonly database: DatabaseService) {}

  async findRoomBookings(roomId: string) {
    return this.database.db.orm.public.Booking
      .where({ roomId })
      .select()
      .all();
  }
}
```

启动 REPL 后：

```text
> get(BookingsService)
> await get(BookingsService).findRoomBookings('room-1')
```

第二条命令会真正执行数据库查询。
它验证的是 Service 和数据库连接，不会经过 HTTP 路由、路径参数解析、Zod 校验或 Guard。

如果数据库连接配置来自 `.env`，REPL 进程会读取与 API 相同的环境变量。
先确认当前指向的是开发数据库：

```bash
NODE_ENV=development pnpm repl
```

不要把 REPL 指向生产数据库。
即便只是调用 `findAll()`，一个错误的参数或误触发的写入方法也会直接影响真实数据。

## 直接调用 Controller 的边界

在 REPL 里可以：

```text
> get(BookingsController)
> await get(BookingsController).findAll()
```

但这只是调用 TypeScript 方法本身。
请求对象、响应对象和依赖请求的 Provider 不会自动存在，装饰器也不会自动执行。

例如 Controller 方法依赖 `@Param('id')` 的参数，REPL 不会把字符串路径转成方法参数；它需要你手动传参：

```text
> await get(BookingsController).findOne('room-1')
```

如果方法内部用 `@Req()` 读取当前用户，REPL 里的 `req` 不会是一个真实 HTTP 请求。
此时应调用 Service，或用真实 HTTP 请求验证整条链路。

## 请求作用域与 `resolve`

普通 Provider 默认单例，`get()` 直接返回同一个实例。
请求作用域的 Provider 每次请求都会新建，REPL 没有 HTTP 请求上下文，直接 `get()` 可能得到不适合当前场景的实例。

Nest REPL 提供 `resolve(token, contextId)` 来解析瞬态或请求作用域实例。
`contextId` 是 Nest 内部用于区分请求上下文的标识，普通手工调试通常不需要自己构造。
遇到 `resolve` 或 `get` 报错，先确认 Provider 的作用域，不要把它当成 Service 不存在。

## 通过 REPL 检查模块依赖

`debug()` 能看到模块之间的关系，但不会展示注入 token 的底层值。
需要检查某个 Provider 是否已注册时：

```text
> get(DatabaseService)
> get(ConfigService)
```

如果抛 `Nest can't resolve dependencies`，常见原因有：

- 该 Provider 没在当前模块或导入模块的 exports 中；
- 注入 token 是字符串/符号，不能用类名 `get()`；
- 应用上下文初始化失败，先检查启动日志；
- 依赖的模块存在循环引用。

REPL 的启动日志会显示依赖解析错误。
不要用 `get()` 反复猜测，先修复模块 `imports`/`providers`/`exports`。

## 调试工作流：REPL 与 HTTP 怎样配合

推荐流程：

1. 先用 `pnpm exec nest start --watch` 运行完整 HTTP 服务，确认路由与中间件配置。
2. 用 `curl` 或前端调用真实接口，观察状态码与响应体。
3. 用 REPL 直接调用 Service，隔离数据库或业务方法的问题。
4. 修复后重新通过 HTTP 验证 Guard、Pipe、Interceptor 和异常过滤器。

REPL 和 HTTP 不是互相替代。
REPL 能快速检查 Service 的输入输出，但不覆盖 HTTP 生命周期；HTTP 能验证完整链路，但一次请求无法方便地逐行执行中间状态。

## 安全地与历史记录

REPL 能执行任意 JavaScript，权限等同于当前进程。
不要在共享服务器上开一个无认证的 REPL，也不要把 REPL 入口部署到生产容器。

历史文件会保存输入过的表达式，可能包含邮箱、令牌或查询参数：

```bash
echo '.nestjs_repl_history' >> .gitignore
```

如果历史文件已经包含秘密，删除文件并轮换相关令牌。
更安全的做法是只在本地启用历史，CI 和共享环境使用默认无历史模式。

不要在 `repl.ts` 里调用 `app.listen()`：

```ts
// 不推荐在 REPL 入口中启动 HTTP 服务
await app.listen(3000);
```

它会占用端口，并在退出时留下监听行为。
REPL 只应建立应用上下文和交互界面。

## 参数与退出边界

REPL 没有 `--port` 或路由前缀参数，因为它不监听 HTTP。
常用 CLI 参数只有入口文件、watch 和项目名：

| 参数 | 用途 |
| --- | --- |
| `--entryFile repl` | 指定 REPL 入口 |
| `--watch` | 文件变化后重新加载 |
| `<project>` | workspace 中指定应用 |

输入 `.exit` 或按 `Ctrl-D` 退出。
若进程被后台任务占用，先检查是否在 REPL 中启动了 `setInterval`、数据库游标或未关闭的流；这些资源不会因为退出提示符而自动结束。

## 在会议室项目中的位置

把 REPL 当作开发工具，不放在生产 `main.ts` 中。
用它检查 `BookingsService.create()` 的输入输出、验证 Prisma 查询和调试缓存失效逻辑；接口契约与权限仍由 HTTP 请求和 Swagger 文档验证。

如果同一个 workspace 有 API 和 Worker，REPL 入口应放在各自 `apps/*/src/repl.ts`，通过 `nest start <app> --entryFile repl` 指定。
共享库的 Provider 在应用上下文里正常注入，前提是 `AppModule` 已经导入相应模块。

## 一个完整的 Service 调试例子

假设预订取消逻辑失败，先把 Service 公开方法暴露出来：

```ts
// src/bookings/bookings.service.ts
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';

@Injectable()
export class BookingsService {
  constructor(private readonly database: DatabaseService) {}

  async cancel(bookingId: string, userId: string) {
    return this.database.db.transaction(async (tx) => {
      const booking = await tx.orm.public.Booking
        .where({ id: bookingId, userId })
        .first();

      if (!booking) throw new Error('BOOKING_NOT_FOUND');
      if (booking.status === 'cancelled') return booking;

      return tx.orm.public.Booking
        .where({ id: bookingId })
        .updateFirst({ status: 'cancelled' });
    });
  }
}
```

在 REPL 中先确认取到的是单例：

```text
> const service = get(BookingsService)
> methods(BookingsService)
> await service.cancel('booking-id-from-dev-db', 'user-id-from-dev-db')
```

如果不确定数据库里有哪些测试记录，可以先用只读方法：

```text
> await get(BookingsService).findById('booking-id-from-dev-db')
```

不要把真实用户 ID 或生产记录粘进终端历史。
调试前确认 `DATABASE_URL` 指向开发数据库；不要在 REPL 中直接调用会发送短信、扣款或修改生产状态的方法。

## 常用 REPL 选项与行为

`repl()` 第二个参数会传给 Node.js REPL：

```ts
const server = await repl(AppModule, {
  prompt: 'meeting> ',
  useColors: true,
});
```

| 选项 | 作用 | 常见值 |
| --- | --- | --- |
| `prompt` | 自定义提示符 | `'meeting> '` |
| `useColors` | 输出使用颜色 | `true` |
| `preview` | 是否预览输入结果 | `true` |
| `terminal` | 是否像终端一样交互 | 默认自动判断 |
| `historySize` | 内存历史条数 | `1000` |

这些是 Node.js `REPLServer` 的选项，不是 Nest 专有参数。
修改后要确认终端支持颜色和交互输入；CI 中没有 TTY 时，REPL 不应该作为自动启动入口。

## REPL 常见失败与检查

- 没有出现 `>`：入口文件路径不对，检查 `--entryFile` 是否与文件名一致。
- 提示 `Nest can't resolve dependencies`：模块或 Provider 没有导出，或应用配置缺少环境变量。
  先修启动依赖，再重试。
- `get(Service)` 返回异常：确认服务类是 `@Injectable()` 且在模块 `providers` 中；自定义 token 要通过 `@Inject()` 注入，不能直接 `get(Class)` 取到字符串 token。
- REPL 调用 Controller 没有校验：这是正常边界。
  装饰器和管道只在 Nest 的 HTTP 请求管线中执行。
- REPL 里写入操作影响数据：立即确认连接环境，使用只读账号或开发库；不要在生产数据库上试验。
- 历史文件缺失：检查 `setupHistory` 回调错误、当前目录权限和 `.gitignore`；历史文件路径是相对于进程当前目录的。
- `watch` 重载后变量丢失：每次重载都是新的进程实例，重新执行 `get()` 或重新定义变量。

## REPL 与模块关闭

REPL 进程退出时会停止事件循环，但不会自动把你在终端里调用的每个业务方法都变成可回滚事务。
已经提交的写入不会撤销，外部调用也不会因为退出而取消。

如果调试代码启动了自己的定时器或订阅，需要在离开前释放：

```text
> const timer = setInterval(() => console.log('tick'), 1000)
> clearInterval(timer)
```

Nest 应用上下文可以显式关闭：

```text
> await app.close()
```

如果入口里把 `app` 保存到全局变量，可以用它触发模块的 `onModuleDestroy` 与 Provider 清理。
不要在仍有长连接或定时任务时直接强制结束终端。

## 在会议室项目中的位置与边界

REPL 是开发期的交互式工具，依赖 `@nestjs/core`、应用模块和开发环境配置。
它不进入生产 Compose 服务，也不作为健康检查入口。

它的最大价值是隔离业务方法：当 HTTP 请求返回错误时，用 REPL 直接调用 Service，判断问题在数据库查询、事务逻辑还是请求管线。
修复后仍用 HTTP 请求验证完整链路，避免把“能直接调用”误认为“接口正确”。

## 本章小结

读完并跑过本章示例后，你应该能用 REPL 取得应用上下文，直接调用 Service 来观察和调试真实对象。

需要记住的边界是：REPL 只适合本地诊断，不能用来绕过正式接口。


## 参考链接

- [Nest 官方文档：REPL](https://docs.nestjs.com/recipes/repl)
- [Node 官方文档：REPL](https://nodejs.org/api/repl.html)
- [zod 官方文档](https://zod.dev/)
