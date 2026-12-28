# 创建第一个 NestJS 项目

项目开发离不开工程化的部分，比如创建项目、编译构建、开发时 watch 文件变动自动构建等。
Nest 项目自然也是这样，所以它在 `@nestjs/cli` 这个包里提供了 `nest` 命令。

这一章先创建贯穿入门的 `meeting-api` 项目并把它跑起来，再回头把 `nest` 命令的常用子命令过一遍。

## 准备终端、Node.js 和 pnpm

接下来的命令都在终端里执行。
终端会记住一个当前目录，相对路径和生成出来的文件都以当前目录为起点。
不熟悉目录切换时，可以按需查看 [Linux 文件与目录操作](../../linux/09-文件与目录操作.md)。

不熟悉命令提示符和当前目录时，可以查看 [Bash 简介](../../shell/01-Bash简介.md)。
使用 Windows 时，教程里的命令需要在 WSL 的 Linux 终端中执行。
还没有 WSL 时，按 [Windows WSL 安装 Linux](../../linux/04-Windows-WSL安装Linux.md) 准备环境。

先确认 Node.js 和 pnpm 已经安装：

```bash
node --version
pnpm --version
```

上面的命令用来确认版本，教程基线是 Node.js 26 LTS 和 pnpm 12.28.0。
版本不同可能带来 TypeScript 默认配置或生成模板的差异。

`node` 提示 `command not found` 时，需要先按 [Node.js 官方下载页](https://nodejs.org/en/download) 安装 Node.js。
只有 `pnpm` 找不到时，可以运行：

```bash
corepack enable
corepack prepare pnpm@12.28.0 --activate
pnpm --version
```

这三条命令启用 Node.js 自带的 Corepack，准备指定版本的 pnpm，再检查终端能否找到它。
`corepack` 也提示找不到时，按 [pnpm 官方安装页](https://pnpm.io/installation) 安装。

现在准备一个专门放应用代码的目录：

```bash
mkdir -p ~/code/notes-apps
cd ~/code/notes-apps
pwd
```

`~` 表示当前用户的主目录。
`mkdir -p` 创建目录，目录已经存在时不会报错。
`cd` 进入该目录，`pwd` 打印当前绝对路径。
应用不要生成在教程仓库的 `docs/` 目录里。
`docs/` 保存教程正文，生成的项目需要单独的目录和依赖。

## 用 Nest CLI 生成 meeting-api

在 `~/code/notes-apps` 中执行：

```bash
pnpm dlx @nestjs/cli@12.1.0 new meeting-api \
  --package-manager pnpm \
  --skip-tests \
  --no-observe \
  --skills none
```

`pnpm dlx` 临时下载并执行指定版本的 Nest CLI，不用先全局安装 `nest` 命令。
`new meeting-api` 创建同名目录和一个最小应用。
`--package-manager pnpm` 指定使用 pnpm 安装依赖。
`--skip-tests` 不生成测试文件，本教程不展开测试框架。
`--no-observe` 不额外接入可观测性配置。
`--skills none` 不生成面向 AI 工具的说明文件。

命令结束后，进入项目并查看源码目录：

```bash
cd meeting-api
find src -maxdepth 2 -type f | sort
```

上面的命令列出了当前模板的源码文件：

```text
src/app.controller.ts
src/app.module.ts
src/app.service.ts
src/main.ts
```

`src/main.ts` 是入口文件，负责创建应用和监听端口。
`src/app.module.ts` 是根模块，登记应用包含的 Controller 和 Provider。
`src/app.controller.ts` 接收根路径的请求。
`src/app.service.ts` 提供默认的问候文本。

项目根目录还有 `package.json`、`nest-cli.json` 和 TypeScript 配置文件。
`package.json` 记录依赖和脚本，`nest-cli.json` 告诉 Nest CLI 源码放在 `src/`。
如果依赖安装因为网络中断而失败，进入 `meeting-api` 后重新执行 `pnpm install`。
如果目录只生成了一半，可以保留不完整目录，再重新运行一次创建命令。

## 使用 NodeAdapter 作为 HTTP 适配器

生成模板默认使用 Express 适配器。
本教程统一使用 `@nestjs/platform-node` 提供的 `NodeAdapter`，让主线只依赖 Node.js 的 HTTP 能力。
在项目目录执行：

```bash
pnpm remove @nestjs/platform-express @types/express
pnpm add --save-exact @nestjs/common@12.7.6 @nestjs/core@12.7.6 @nestjs/platform-node@12.7.6
```

第一条命令移除 Express 适配器和它的类型包。
第二条命令安装 `NodeAdapter`，并把核心包固定到 12.7.6。
打开 `src/main.ts`，改成：

```ts
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
await app.listen(Number(process.env.PORT ?? 3000));
```

启动入口中，`reflect-metadata` 为装饰器元数据提供运行时支持。
`NestFactory.create()` 读取根模块，创建应用对象，再交给 `NodeAdapter` 处理 HTTP。
`app.listen()` 让 Node.js 监听端口。
`process.env.PORT ?? 3000` 优先使用 `PORT` 环境变量，没有设置时使用 3000。

环境变量是启动进程前放在操作系统环境里的一组配置，程序通过 `process.env` 按名称读取。
端口、密钥和数据库地址常放在环境变量里，这样切换部署环境时不需要修改源码。
在终端执行 `PORT=3100 pnpm start:dev` 时，这个 `PORT` 只对当前命令启动的进程生效。
不熟悉 Shell 变量语法时，可以查看 [Shell 变量](../../shell/05-变量.md)。

这里使用顶层 `await`，因为生成模板使用 ESM 模块格式，Node.js 可以直接等待异步启动结束。

![NestJS、NodeAdapter 与 Node.js 运行时之间的位置关系](../assets/01-positioning.png)

*图 1：NestJS 组织控制器和服务，NodeAdapter 衔接 Node.js 的 HTTP 能力。*

## 启动项目并请求根路径

启动开发模式：

```bash
pnpm start:dev
```

`start:dev` 是 `package.json` 中的脚本，实际执行 `nest start --watch`。
Nest CLI 先编译 TypeScript，再启动 Node.js 进程。
`--watch` 持续检查源码，保存文件以后重新编译并重启应用。
启动成功后，终端会显示：

```text
[NestFactory] Starting Nest application...
[InstanceLoader] AppModule dependencies initialized
[RoutesResolver] AppController {/}
[RouterExplorer] Mapped {/, GET} route
[NestApplication] Nest application successfully started
```

这些日志依次表示根模块完成初始化、控制器被扫描、路由进入路由表、应用开始监听。
终端停在这里表示进程正在等待请求。
打开第二个终端，请求根路径：

```bash
curl -i http://localhost:3000/
```

`curl` 命令向本机 3000 端口发送 `GET` 请求，`-i` 让输出包含状态行和响应头。
省略随连接变化的响应头后，终端显示：

```text
HTTP/1.1 200 OK
Content-Type: text/plain; charset=utf-8

Hello World!
```

`200 OK` 表示请求成功，`Content-Type` 说明响应体是纯文本。
`Hello World!` 来自 `AppService.getHello()`，字符串没有经过 JSON 包装，所以这里不是 JSON 响应。

![pnpm start:dev 后的启动顺序](../assets/0102-1-startup-flow.svg)

*图 2：CLI 编译 TypeScript，入口文件读取根模块并创建应用，`app.listen()` 后开始等待请求。*

## 修改返回值并观察热更新

打开 `src/app.service.ts`，把返回值改成一个对象：

```ts
import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getHello() {
    return { name: 'meeting-api', status: 'ok' };
  }
}
```

`@Injectable()` 标记这个类可以由 NestJS 创建并注入。
`getHello()` 现在返回项目名和状态组成的普通对象。
生成模板的 `AppController` 给 `getHello()` 声明了 `string` 返回类型，保存对象以后 TypeScript 会报错。
打开 `src/app.controller.ts`，去掉返回类型 `string`：

```ts
import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello() {
    return this.appService.getHello();
  }
}
```

Controller 通过构造器得到 `AppService`，`@Get()` 把根路径的 `GET` 请求交给 `getHello()`。
文件保存后，运行中的 `pnpm start:dev` 会自动重新编译并重启。
再次请求根路径，响应体已经变成 JSON：

```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"name":"meeting-api","status":"ok"}
```

返回普通对象时，Nest 序列化成 JSON，并设置对应的 `Content-Type`。
如果开发终端打印 TypeScript 错误，说明当前代码还没有编译成功。
先修复错误指出的文件和行，再重新请求。

## nest CLI 还能做什么

那 nest 都提供了啥命令呢？
`nest -h` 看看：

![](../assets/nest-ref/c92c85b330e5.png)

*图 3：参考教程中 `nest -h` 的输出，列出了 new、build、start、info、generate 等子命令。*

有创建新项目的 `nest new`，有生成某些代码的 `nest generate`，还有编译构建的 `nest build`、开发模式的 `nest start` 等。
分别看一下，下面命令都在 `meeting-api` 目录里通过 `pnpm exec` 执行。

### nest new

`nest new` 我们已经用过，就是创建一个新的 nest 项目的。
创建项目时有这么几个常用选项：

- `--skip-git` 和 `--skip-install`：跳过 git 的初始化，跳过依赖安装。
- `--package-manager`：指定包管理器，指定之后就不再询问选择哪个。
- `--language`：指定 TypeScript 和 JavaScript，一般我们都选择 ts。
- `--strict`：指定 ts 的编译选项是否开启严格模式；Nest CLI 12.1 默认是 `true`。
- `--collection`：指定使用哪套 schematics 模板，默认是 `@nestjs/schematics`。
- Nest CLI 12.1 还增加了 `--skip-tests`、`--type esm|cjs`、`--minimal`、`--observe/--no-observe`、`--skills` 等选项，创建项目时按需加。

### nest generate

nest 命令除了可以生成整个项目外，还可以生成一些别的代码，比如 controller、service、module 等。
比如生成 module：

```bash
pnpm exec nest generate module aaa
```

![](../assets/nest-ref/1b0cc5d29457.png)

*图 4：`nest generate module aaa` 生成的模块文件。*

上面的命令会生成 module 的代码：

![](../assets/nest-ref/889ae51035ec.png)

*图 5：模块文件里的 `@Module` 声明。*

还会自动在 `AppModule` 里引入：

![](../assets/nest-ref/db3198ef2e51.png)

*图 6：`AppModule` 的 `imports` 里自动加上了新模块。*

当然你也可以生成 controller、service 等代码：

```bash
pnpm exec nest generate controller aaa
```

![](../assets/nest-ref/95a79137c95e.png)

*图 7：用 `nest generate controller` 生成控制器。*

同样，它也会更新到 module 的依赖里去。
生成 service 也是一样：

![](../assets/nest-ref/63967929cc7a.png)

*图 8：用 `nest generate service` 生成服务。*

当然，如果是要完整生成一个模块的代码，不需要一个个生成，可以用：

```bash
pnpm exec nest generate resource rooms
```

它会让你选择是哪种代码，因为 nest 支持 http、websocket、graphql、tcp 等，这里我们选择 http 的 REST 风格 api：

![](../assets/nest-ref/887640ff90de.png)

*图 9：`nest generate resource` 询问传输方式。*

然后会让你选择是否生成 CRUD 代码：

![](../assets/nest-ref/b400f46ade47.png)

*图 10：询问是否生成 CRUD 代码。*

选择是。
然后就会生成整个模块的 CRUD + REST api 的代码：

![](../assets/nest-ref/9f1bd92cf390.png)

*图 11：生成的 resource 文件。*

![](../assets/nest-ref/0ec26f725cb4.png)

*图 12：生成的 controller 与 service 代码。*

当然，它同样会自动在 `AppModule` 引入：

![](../assets/nest-ref/d1bafff9e37d.png)

*图 13：resource 生成的模块被自动引入 `AppModule`。*

这就是 nest generate，可以快速生成各种代码：

![](../assets/nest-ref/ca67ca313ba2.png)

*图 14：`nest generate` 支持的代码类型。*

这些代码模版的集合是在 `@nestjs/schematics` 这个包里定义的。
你可以在 [@nestjs/schematics](https://github.com/nestjs/schematics/tree/master/src/lib) 里看到这些代码模版的定义。

nest generate 也有不少选项：

- `--flat` 和 `--no-flat`：指定是否生成对应目录。
- `--spec` 和 `--no-spec`：指定是否生成测试文件。
- `--skip-import`：指定不在 `AppModule` 里引入新生成的代码。
- `--project`：指定生成代码在哪个子项目中，等用到 monorepo 时再说。

### nest build

然后就是 `nest build` 了，它是用来构建项目的：

```bash
pnpm exec nest build
```

执行 `nest build`，会在 `dist` 目录下生成编译后的代码。

构建器用 `--builder` 指定，可以是 `tsc`、`webpack`、`swc`、`rspack`，默认是 `tsc`。
`tsc` 不做打包，`webpack` 会做打包。
`--watch` 是监听文件变动自动 build；`--watchAssets` 会连别的资源文件一同监听变化并输出到 `dist` 目录。
`--path` 指定 tsconfig 的路径，`--config` 指定 nest-cli 的配置文件。
旧的 `--webpack` 选项在 Nest CLI 12.1 里已经标记为废弃，统一用 `--builder webpack`。

### nest-cli.json

刚刚我们说的那些选项都可以在 `nest-cli.json` 里配置：

![](../assets/nest-ref/c93cc6a1a9d7.png)

*图 15：参考教程中的 `nest-cli.json`。*

比如 `compilerOptions` 里设置 `builder` 就相当于 `nest build --builder ...`。
`deleteOutDir` 设置为 `true`，每次 build 都会清空 `dist` 目录。
`assets` 是指定 build 时把哪些非 js、ts 文件也复制到 `dist` 目录下，可以通过 `include`、`exclude` 精确匹配：

![](../assets/nest-ref/c6d6355e8c4f.png)

*图 16：`assets` 的 include 和 exclude 配置。*

`generateOptions` 和 `nest generate` 时的 `--no-spec`、`--no-flat` 效果一样。
比如把 `flat` 设置为 `false`、`spec` 设置为 `false`，那再 generate 代码时就会多生成一层目录，并且没有测试文件：

![](../assets/nest-ref/85c1d6851b2b.png)

*图 17：`generateOptions` 配置后的生成效果。*

`sourceRoot` 指定源码目录，`entryFile` 指定入口文件的名字，默认是 `main`。
`$schema` 指定 `nest-cli.json` 的 schema，也就是可以有哪些属性：

<https://json.schemastore.org/nest-cli>

### nest start

最后，再来看下 `nest start` 命令：

![](../assets/nest-ref/42db0b5e7b36.png)

*图 18：`nest start` 先 build，再用 node 把 `main.js` 跑起来。*

`--watch` 是最常用的选项，也就是改动文件之后自动重新 build：

```bash
pnpm exec nest start --watch
```

![](../assets/nest-ref/5f33b1b4a972.gif)

*图 19：`nest start --watch` 下的监听与重启输出。*

`--debug` 是启动调试的 websocket 服务，用来 debug。
实际开发时直接执行 `pnpm start:dev` 即可，它对应 `nest start --watch`。

### nest info

最后还有个 `nest info` 命令，这个就是查看项目信息的，包括系统信息、node 和依赖版本：

```bash
pnpm exec nest info
```

![](../assets/nest-ref/f092018ea5c7.png)

*图 20：`nest info` 输出的项目与依赖信息。*

## 启动失败时怎样恢复

同一个端口同一时间只能被一个进程监听。
开发进程还在运行时，再启动一个会报：

```text
Error: listen EADDRINUSE: address already in use :::3000
```

`EADDRINUSE` 表示 3000 端口已有进程占用。
如果占用进程就是刚才启动的开发服务，在原终端按 `Ctrl+C` 停止它。
找不到原终端时，可以查看占用端口的进程：

```bash
lsof -i :3000
```

`lsof` 输出里，确认是自己启动的 Node.js 进程以后再结束它。
也可以临时换一个端口：

```bash
PORT=3100 pnpm start:dev
```

终端启动日志显示 3100 后，请求地址也要改成 `http://localhost:3100/`。
请求端提示 `Connection refused` 时，先确认开发终端还在运行，再核对请求端口是否与启动日志一致。

## 总结

nest 在 `@nestjs/cli` 包里提供了 `nest` 命令，它可以用来做很多事情：

- 生成项目结构和各种代码
- 编译代码
- 监听文件变动自动编译
- 打印项目依赖信息

也就是这些子命令：

- `nest new` 快速创建项目
- `nest generate` 快速生成各种代码
- `nest build` 使用 tsc、webpack、swc 或 rspack 构建代码
- `nest start` 启动开发服务，支持 watch 和调试
- `nest info` 打印 node 和 Nest 包的依赖版本

并且，很多选项都可以在 `nest-cli.json` 里配置，比如 `generateOptions`、`compilerOptions` 等。

现在你有一个能启动、修改和热更新的 `meeting-api` 项目。
下一章生成会议室控制器，并写出第一条会议室查询接口。
