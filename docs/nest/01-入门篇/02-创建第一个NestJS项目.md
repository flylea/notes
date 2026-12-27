# 创建第一个 NestJS 项目

第 1 章展示了 NestJS 怎样把请求交给控制器，但那段代码还没有放进一个完整项目。

这一章从空目录创建 `meeting-api`，启动默认接口，再修改它的响应内容。

完成后，你会得到一条能重复启动、修改和观察结果的开发命令。

## 先准备终端和工作目录

接下来的命令都在终端里执行。

终端会记住一个“当前目录”，相对路径都从当前目录开始计算。

不熟悉目录切换时，可以先看 [Linux 文件与目录操作](../../linux/09-文件与目录操作.md)。

不熟悉命令提示符、当前目录和历史命令时，可以先看 [Bash 简介](../../shell/01-Bash简介.md) 和 [目录堆栈](../../shell/10-目录堆栈.md)。

使用 Windows 时，教程里的命令需要在 WSL 的 Linux 终端中执行。

还没有 WSL 时，按 [Windows WSL 安装 Linux](../../linux/04-Windows-WSL安装Linux.md) 准备环境。

先确认终端能找到 Node.js 和 pnpm：

```bash
node --version
pnpm --version
```

`node --version` 输出 Node.js 版本，教程基线是 Node.js 26 LTS。

`pnpm --version` 打印 pnpm 版本，教程基线是 pnpm 12。

版本较低时，后续生成的 TypeScript 配置或 NestJS 命令可能与教程不同。

如果第一条命令提示 `command not found`，说明终端没有找到 Node.js，需要先按 [Node.js 官方下载页](https://nodejs.org/en/download) 安装 Node.js 26 LTS。

如果只有 `pnpm` 找不到，可以先在终端执行：

```bash
corepack enable
corepack prepare pnpm@12.28.0 --activate
pnpm --version
```

上面三条命令启用 Node.js 自带的 Corepack，把 pnpm 12.28.0 设为可用版本，再让终端重新检查版本。

`corepack` 本身也提示找不到时，按 [pnpm 官方安装页](https://pnpm.io/installation) 安装，再重新执行 `pnpm --version`。

现在创建一个专门放应用代码的目录：

```bash
mkdir -p ~/code/notes-apps
cd ~/code/notes-apps
pwd
```

`~` 表示当前用户的主目录，`mkdir -p` 会创建目录，已经存在时不会报错。

`cd` 把终端切换到该目录，`pwd` 打印当前所在的绝对路径。

不要把应用生成在仓库的 `docs/` 目录里，那里存放的是教程正文。

## 生成 meeting-api 项目

在 `~/code/notes-apps` 中运行：

```bash
pnpm dlx @nestjs/cli@12.1.0 new meeting-api \
  --package-manager pnpm \
  --skip-tests \
  --no-observe \
  --skills none
```

`pnpm dlx` 会临时下载并执行指定版本的 Nest CLI，不需要先把 CLI 安装到全局环境。

`new meeting-api` 创建同名目录和一个最小 NestJS 应用。

`--package-manager pnpm` 让生成器用 pnpm 安装依赖。

`--skip-tests` 不生成测试文件，本教程不展开测试框架。

`--no-observe` 不额外接入可观测性配置，后续需要时再说明。

`--skills none` 不向项目写入面向 AI 编程工具的说明文件。

命令结束后，当前目录下会出现 `meeting-api`：

```bash
cd meeting-api
find src -maxdepth 2 -type f | sort
```

上面的 `cd` 命令进入刚创建的项目，`find src` 列出源码目录中的两层文件。

命令会列出四个源码文件：

```text
src/app.controller.ts
src/app.module.ts
src/app.service.ts
src/main.ts
```

`src/main.ts` 是应用入口，负责创建应用并开始监听端口。

`src/app.module.ts` 是根模块，登记这个应用包含哪些控制器和 Provider。

`src/app.controller.ts` 接收根路径 `/` 的请求。

`src/app.service.ts` 返回一句默认的问候文本。

项目里还有 `package.json`、`nest-cli.json` 和两个 `tsconfig` 文件。

`package.json` 记录依赖和启动脚本，`nest-cli.json` 告诉 CLI 源码放在 `src/`。

现在先让项目运行起来，后面会逐个打开并解释这些文件。

如果依赖安装因为网络中断而失败，先重新进入 `meeting-api` 执行 `pnpm install`。

如果目录只生成了一半，可以把不完整的目录改名保留，再重新运行上面的 `nest new` 命令。

## 固定 HTTP 适配器并启动项目

生成器默认安装 Express 适配器，本教程统一使用 `NodeAdapter`。

在 `meeting-api` 目录执行：

```bash
pnpm remove @nestjs/platform-express @types/express
pnpm add --save-exact @nestjs/common@12.7.6 @nestjs/core@12.7.6 @nestjs/platform-node@12.7.6
```

上面第一条命令移除 Express 适配器及其类型包。

第二条命令安装 `NodeAdapter` 所在的 `@nestjs/platform-node`，并把 NestJS 核心包固定到 12.7.6。

打开 `src/main.ts`，把内容改成：

```ts
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
await app.listen(Number(process.env.PORT ?? 3000));
```

`reflect-metadata` 在这里为装饰器保存的元数据提供运行时支持。

`NestFactory.create()` 读取根模块 `AppModule`，创建应用对象，并使用传入的 `NodeAdapter` 处理 HTTP。

`app.listen()` 让 Node.js 进程监听端口，`process.env.PORT ?? 3000` 表示优先读取环境变量 `PORT`，没有设置时使用 3000。

这里使用了顶层 `await`，因为项目使用 ESM 模块格式，Node.js 可以直接等待异步启动完成。

![NestJS、NodeAdapter 与 Node.js 运行时之间的位置关系](../assets/01-positioning.png)

*图 2-1：NestJS 组织控制器和服务，NodeAdapter 衔接 Node.js 的 HTTP 能力，数据库和部署工具不属于 NestJS 运行时；来源：本教程整理。*

现在启动开发模式：

```bash
pnpm start:dev
```

`pnpm start:dev` 会执行 `package.json` 中同名的脚本，脚本内容是 `nest start --watch`。

CLI 先把 TypeScript 编译成 JavaScript，再启动 Node.js 进程。

`--watch` 会持续查看源码，文件保存后重新编译并重启应用。

启动成功后，终端会保留应用进程并显示关键日志：

```text
[NestFactory] Starting Nest application...
[InstanceLoader] AppModule dependencies initialized
[RoutesResolver] AppController {/}
[RouterExplorer] Mapped {/, GET} route
[NestApplication] Nest application successfully started
```

上面的日志表示根模块已经初始化，`AppController` 登记的 `GET /` 路由已经进入路由表，应用开始接收请求。

终端停在这里并不表示程序卡住，进程正在等待网络连接。

再打开一个终端窗口，请求根路径：

```bash
curl -i http://localhost:3000/
```

`curl` 向本机 3000 端口的根路径发送一次 `GET` 请求，`-i` 让输出包含响应状态和响应头。

省略会随时间和连接变化的响应头后，终端显示：

```text
HTTP/1.1 200 OK
Content-Type: text/plain; charset=utf-8

Hello World!
```

第一行的 `200 OK` 表示请求处理成功。

`Content-Type` 说明响应体是纯文本，`Hello World!` 来自 `AppService.getHello()`。

默认模板把一个字符串返回给 Nest，`NodeAdapter` 按纯文本发送，所以这里不是 JSON。

![pnpm start:dev 后的启动顺序](../assets/0102-1-startup-flow.svg)

*图 2-2：CLI 编译 TypeScript，入口文件读取根模块并创建应用，`app.listen()` 之后进程开始等待请求；来源：本教程自绘。*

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

`@Injectable()` 标记这个类可以由 NestJS 创建并交给其他类使用。

`getHello()` 现在返回包含项目名和状态的普通对象。

默认生成的 `AppController` 给这个方法写了 `getHello(): string`，返回对象后 TypeScript 会指出类型不匹配。

打开 `src/app.controller.ts`，去掉 `string` 返回类型：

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

控制器通过构造器取得 `AppService`，`@Get()` 把根路径的 `GET` 请求交给 `getHello()`。

文件保存后，运行中的 `pnpm start:dev` 会重新编译并重启进程。

再次请求：

```bash
curl -i http://localhost:3000/
```

终端中的关键响应会变成：

```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"name":"meeting-api","status":"ok"}
```

这次控制器返回普通对象，Nest 把对象序列化成 JSON，并设置对应的 `Content-Type`。

如果 `pnpm start:dev` 所在终端打印 TypeScript 错误，当前代码还没有编译成功，需要先修复报错指出的文件和行。

## 端口被占用时怎样恢复

同一个端口同一时间只能被一个进程监听。

原来的开发进程还在运行时，再启动一个就会失败。

报错中会包含：

```text
Error: listen EADDRINUSE: address already in use :::3000
```

`EADDRINUSE` 表示 3000 端口已有进程使用。

如果旧进程就是自己刚才启动的，在原终端按 `Ctrl+C` 停止它，再运行 `pnpm start:dev`。

找不到原终端时，可以先查看占用 3000 端口的进程：

```bash
lsof -i :3000
```

上面命令会列出占用 3000 端口的进程名和 PID，确认是自己启动的 Node.js 进程后再结束它。

临时换端口也可以：

```bash
PORT=3100 pnpm start:dev
```

如果启动日志里的端口变成 3100，请求地址也要同步改成 `curl -i http://localhost:3100/`。

请求端打印 `Connection refused` 时，先看应用终端是否仍在运行，再核对两个端口是否一致。

## 本章小结

现在你有了一个可以启动和热更新的 `meeting-api` 项目。

入口文件负责创建应用并监听端口，根模块登记控制器和 Provider，控制器接收根路径请求，服务返回可序列化的数据。

`pnpm start:dev` 负责编译和重启，源码改动保存在 `src/`，不要在浏览器里修改响应。

这一章还没有会议室接口。

下一章会拆开启动入口、根模块、构建目录和 CLI，并生成下一章要用的会议室控制器。

## 参考链接

- [NestJS First Steps](https://docs.nestjs.com/first-steps)
- [NestJS CLI Usage](https://docs.nestjs.com/cli/usages)
- [NestJS Standalone Applications](https://docs.nestjs.com/standalone-applications)
- [@nestjs/platform-node](https://github.com/nestjs/nest/tree/master/packages/platform-node)
- [pnpm Installation](https://pnpm.io/installation)
