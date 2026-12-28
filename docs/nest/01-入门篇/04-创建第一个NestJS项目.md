# 创建第一个 NestJS 项目

前三章说明了 NestJS 是什么、后端基础概念和核心对象，还没有让你真正创建文件。

这一章从空目录生成 `meeting-api`，启动默认接口，再修改返回值观察热更新。

完成后，你会得到一套可以反复启动、修改和调试的项目。

后面所有章节都在这个项目上继续增加会议室功能。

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

上面的文件列表显示，当前模板包含四个源码文件：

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

如果目录只生成了一半，可以保留不完整目录，再重新运行 `nest new`。

## 使用 NodeAdapter 作为 HTTP 适配器

生成模板默认使用 Express 适配器。

本教程统一使用 `@nestjs/platform-node` 提供的 `NodeAdapter`，让主线只依赖 Node.js 的 HTTP 能力。

在项目目录执行：

```bash
pnpm remove @nestjs/platform-express @types/express
pnpm add --save-exact @nestjs/common@12.7.6 @nestjs/core@12.7.6 @nestjs/platform-node@12.7.6
```

上面的第一条命令移除 Express 适配器和它的类型包。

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

上面的启动入口中，`reflect-metadata` 为装饰器元数据提供运行时支持。

`NestFactory.create()` 读取根模块，创建应用对象，再交给 `NodeAdapter` 处理 HTTP。

`app.listen()` 让 Node.js 监听端口。

`process.env.PORT ?? 3000` 优先使用 `PORT` 环境变量，没有设置时使用 3000。

环境变量是启动进程前放在操作系统环境里的一组配置，程序通过 `process.env` 按名称读取。

端口、密钥和数据库地址常放在环境变量里，这样切换部署环境时不需要修改源码。

在终端执行 `PORT=3100 pnpm start:dev` 时，这个 `PORT` 只对当前命令启动的进程生效。

不熟悉 Shell 变量语法时，可以查看 [Shell 变量](../../shell/05-变量.md)。

这里使用顶层 `await`，因为生成模板使用 ESM 模块格式，Node.js 可以直接等待异步启动结束。

![NestJS、NodeAdapter 与 Node.js 运行时之间的位置关系](../assets/01-positioning.png)

*图 1：NestJS 组织控制器和服务，NodeAdapter 衔接 Node.js 的 HTTP 能力；来源：本教程整理。*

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

上面的 `curl` 命令向本机 3000 端口发送 `GET` 请求。

`-i` 让输出包含状态行和响应头。

省略随连接变化的响应头后，终端显示：

```text
HTTP/1.1 200 OK
Content-Type: text/plain; charset=utf-8

Hello World!
```

`200 OK` 表示请求成功。

`Content-Type` 说明响应体是纯文本。

`Hello World!` 来自 `AppService.getHello()`。

字符串没有经过 JSON 包装，所以这里不是 JSON 响应。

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

上面的 `@Injectable()` 标记这个类可以由 NestJS 创建并注入。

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

上面的 Controller 通过构造器得到 `AppService`。

`@Get()` 把根路径的 `GET` 请求交给 `getHello()`。

文件保存后，运行中的 `pnpm start:dev` 会自动重新编译并重启。

再次请求根路径：

```bash
curl -i http://localhost:3000/
```

上面的请求返回后，响应体的类型已经变成 JSON：

```text
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"name":"meeting-api","status":"ok"}
```

返回普通对象时，Nest 序列化成 JSON，并设置对应的 `Content-Type`。

如果开发终端打印 TypeScript 错误，说明当前代码还没有编译成功。

先修复错误指出的文件和行，再重新请求。

## 开发时常用的 Nest CLI 命令

CLI 后面还要反复使用，先把几个常用命令和实际动作对应起来。

创建项目已经在前面用过：

```bash
pnpm exec nest new another-project --package-manager pnpm
```

上面的创建项目命令之外，在现有项目里生成模块、Controller 和 Service：

```bash
pnpm exec nest generate module rooms
pnpm exec nest generate controller rooms --no-spec
pnpm exec nest generate service rooms --no-spec
```

上面的 `generate` 命令可以缩写成 `g`。

`--no-spec` 不生成测试文件。

生成命令除了写文件，还会自动把模块、Controller 或 Service 登记到最近的模块中。

想一次生成整套 REST 资源时，可以用：

```bash
pnpm exec nest generate resource rooms
```

上面的 `resource` 命令会要求选择传输方式和是否生成 CRUD 代码。

本教程先手写会议室接口，便于看清每一步发生了什么。

开发时启动并监听改动：

```bash
pnpm exec nest start --watch
```

上面的生成命令之后，构建生产代码：

```bash
pnpm exec nest build
```

构建结果输出到 `dist/` 目录。

查看当前系统、Node.js 和 Nest 依赖信息：

```bash
pnpm exec nest info
```

上面的命令列表之外，`nest-cli.json` 可以设置源码目录、入口文件和生成模板选项。

入门阶段保持生成器默认值即可，遇到需要调整构建行为时再读对应配置。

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

上面的 `lsof` 输出里，确认是自己启动的 Node.js 进程以后再结束它。

也可以临时换一个端口：

```bash
PORT=3100 pnpm start:dev
```

终端启动日志显示 3100 后，请求地址也要改成 `http://localhost:3100/`。

请求端提示 `Connection refused` 时，先确认开发终端还在运行，再核对请求端口是否与启动日志一致。

## 本章小结

现在你有一个能启动、修改和热更新的 `meeting-api` 项目。

`main.ts` 创建应用并监听端口，`AppModule` 登记控制器和 Provider。

`AppController` 接收根路径请求，`AppService` 返回一段可以序列化的数据。

`pnpm start:dev` 负责编译和监听改动。

接下来生成会议室控制器，并写出第一条会议室查询接口。

## 参考链接

- [NestJS First Steps](https://docs.nestjs.com/first-steps)
- [NestJS CLI Usage](https://docs.nestjs.com/cli/usages)
- [@nestjs/platform-node](https://github.com/nestjs/nest/tree/master/packages/platform-node)
- [pnpm Installation](https://pnpm.io/installation)
