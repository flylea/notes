# 11.13 Nest 的 REPL 模式

我们写过很多 Module、Service、Controller。

但每次都要把服务跑起来，在浏览器里访问 URL，用 GET 或 POST 传参。

这个流程挺麻烦。能不能像 Node 的 REPL 那样，直接在控制台调试？

REPL 是 read-eval-print-loop，也就是这个：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/777cf2c0ab8b4f648dc795a37f320162~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=566&h=482&s=51437&e=png&b=000000)

Nest 支持 REPL 模式。

创建项目：

```bash
pnpm dlx @nestjs/cli@12 new repl-test \
  --package-manager pnpm --skip-tests
cd repl-test
pnpm add @nestjs/platform-node@^12.6.3 zod@4.6.7
```

【预期输出】

```text
🚀  Successfully created project repl-test
```

这里创建 Nest 12 项目，装上 `NodeAdapter` 和 zod。后面的参数校验用 zod。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/137a3efc322e4e26ba648fb4a617f2f9~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=840&h=642&s=141942&e=png&b=010101)

创建两个模块：

```bash
pnpm exec nest g module aaa
pnpm exec nest g controller aaa
pnpm exec nest g service aaa
pnpm exec nest g module bbb
pnpm exec nest g controller bbb
pnpm exec nest g service bbb
```

【预期输出】

```text
CREATE src/aaa/aaa.module.ts
CREATE src/bbb/bbb.module.ts
```

这里每个模块都有 controller 和 service，方便后面在 REPL 里取。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6754d51a50bb4e16866d1c4483ba3c2b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=926&h=1016&s=239764&e=png&b=191919)

把服务跑起来：

```bash
pnpm start:dev
```

【预期输出】

```text
[Nest] LOG [NestApplication] Nest application successfully started
```

这里启动开发服务，终端出现 `Nest application successfully started`，服务就起来了。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/086be719b6654c86a246a2858423b588~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1704&h=994&s=451390&e=png&b=181818)

浏览器访问两个接口：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c09659fd4f4649f59ad5f9ba34369c4c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=600&h=182&s=19289&e=png&b=ffffff)

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c0d3997c6ede4de5a952612758bd4505~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=604&h=204&s=19983&e=png&b=ffffff)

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

【预期输出】

```text
>
```

这里的 `--entryFile` 指定入口文件是 `repl.ts`。

前面的 `--` 表示后面的参数不交给 `pnpm start:dev`，原样传给 `nest start`。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2b21e78e1a14452c80196ae20c545812~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=690&h=114&s=25838&e=png&b=202020)

也可以直接执行：

```bash
pnpm exec nest start --watch --entryFile repl
```

【预期输出】

```text
>
```

这里不经过 npm script，直接把参数交给 `nest start`。

跑起来后，执行 `debug()`：

```text
debug()
```

这里会打印所有 module，以及 module 下的 controllers 和 providers。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2b15e5eb0e5b474db29720e3211d9a9d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=588&h=794&s=87297&e=png&b=181818)

用 `get()` 取 provider 或 controller，直接调方法：

```text
get(AaaController).findAll()
get(AaaService).findAll()
```

这里不经过 HTTP，直接调用实例方法。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ebfcd94265ab490a8d31e3ebf6b542f5~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1062&h=698&s=116051&e=png&b=1c1c1c)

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

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cdf7f5845e854489b829e8186aac5695~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=690&h=286&s=36309&e=png&b=1f1f1f)

`@Body({ schema })` 需要全局校验管道才会执行。在 `main.ts` 里加上：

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

这里注册全局 schema 校验。参数不合法时直接返回 400。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/01be04999b794519b5e3fdf793c37b82~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1046&h=612&s=127403&e=png&b=1f1f1f)

这里先正常启动服务，再用 curl 测：

```bash
pnpm start:dev
```

【预期输出】

```text
[Nest] LOG [NestApplication] Nest application successfully started
```

然后用 curl 测：

```bash
curl -s -X POST http://localhost:3000/aaa \
  -H 'content-type: application/json' \
  -d '{"aaa":"","bbb":"not-an-email"}'
```

这里会返回 400。`aaa` 为空，`bbb` 不是邮箱，两个都不合法。

【预期输出】

```json
{"message":"Validation failed","statusCode":400}
```

这里的 400 是校验失败，正常参数能通过：

Postman 里也能看到同样的报错：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c14f46a195014e37b9c954d504fbfb5c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=788&h=838&s=83951&e=png&b=fcfcfc)

正常参数能通过：

```bash
curl -s -X POST http://localhost:3000/aaa \
  -H 'content-type: application/json' \
  -d '{"aaa":"hello","bbb":"a@b.com"}'
```

这里返回请求体本身，说明校验通过。

【预期输出】

```json
{"aaa":"hello","bbb":"a@b.com"}
```

这里返回的是合法请求体。那 REPL 里会不会也触发校验？

再跑 REPL：

```bash
pnpm start:dev -- --entryFile repl
```

这里进入 REPL 后直接调用：

```text
get(AaaController).create({ aaa: '', bbb: 'not-an-email' })
```

这里不会报错，原样返回参数。

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bfd8ec0cd0ff4570b7a77d1794988bcd~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1098&h=804&s=167939&e=png&b=1b1b1b)

`@Body()`、`@Query()` 这些装饰器只是元数据。REPL 直接调用函数，不解析装饰器，也不走 pipe、guard、interceptor。

所以 REPL 测 controller 有限制。

测 service 就很合适：

```text
get(AaaService).findAll()
```

这里直接调用 service 方法，能拿到真实返回值。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/637e0aaca9bd4ffca0ea475da193c2bc~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=644&h=214&s=26237&e=png&b=181818)

比如测某个项目 `UserService` 的 `login` 方法：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c56f9d0f87ac40a5978c5f47ecd902fa~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1534&h=1422&s=336812&e=png&b=191919)

不用起 HTTP，也不用临时写接口。

常用的 API 有几个。

`debug()` 查看全部 module：

```text
debug()
```

这里能看到 module、controller、provider 的树。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/47567c24da6341bb93687460679247a5~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=466&h=644&s=62438&e=png&b=181818)

也可以只看某个 module：

```text
debug(AaaModule)
```

这里只打印 `AaaModule` 下的内容。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a8bf9ec2ffbd40a8a1b9b97fc276aa44~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=426&h=296&s=28159&e=png&b=181818)

`methods()` 查看方法：

```text
methods(AaaController)
```

这里列出 controller 上所有可调用的方法。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/843e3284b7444bff885c5a825cf853a0~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=530&h=338&s=27089&e=png&b=181818)

`get()` 或 `$()` 拿到实例：

```text
get(AaaService)
$(AaaService)
```

这里两个写法等价，都返回 provider 实例。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7e4482f8468f4657aa76e08100e363d1~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=800&h=288&s=40856&e=png&b=181818)

常用的就这些。

按住上下键可以在历史命令里导航：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/981e59361f9e45b0b425cdedcf8e0bd3~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1234&h=718&s=96689&e=gif&f=26&b=191919)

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

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4d9ffa40680b4004a7f84bba633b0524~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1572&h=764&s=319655&e=gif&f=42&b=191919)

历史文件就在项目根目录：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7adf2d8d4d024957b788c25fd46cf2af~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=482&h=272&s=27250&e=png&b=1f1f1f)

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

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e8da4ff55b144c98b61c6a4ab7af0873~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=924&h=114&s=25935&e=png&b=202020)

REPL 适合调 service。

controller 上有 pipe、guard、interceptor 的逻辑，REPL 不会触发。验证接口行为，还是得跑 HTTP。

## 参考链接

- [Nest 官方文档：REPL](https://docs.nestjs.com/recipes/repl)
- [Node 官方文档：REPL](https://nodejs.org/api/repl.html)
- [zod 官方文档](https://zod.dev/)

<!-- chapter-nav:start -->
---

← [11.12 实现扫二维码登录](./123-实现扫二维码登录.md) · [返回教程目录](./README.md) · [11.14 使用 Prometheus 实现 Node 性能监控](./125-使用Prometheus实现Node性能监控.md) →
<!-- chapter-nav:end -->
