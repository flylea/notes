# 第 3 章 读懂启动入口、CLI 与项目文件

项目能启动以后，初学者最容易把三个问题混在一起：为什么改了 `main.ts` 就改变监听行为，为什么创建模块要执行 CLI，为什么浏览器访问的是 `dist` 中编译后的代码。

本章沿着“生成一个会议室模块”的过程拆开这三件事。

最后你会知道每个生成文件由谁读取，以及出错时该看源文件还是构建产物。

## CLI 不是应用本身

CLI 是项目里的开发工具。
它只负责创建文件、读取配置、调用 TypeScript 编译器和启动 Node.js。

确认当前命令来自项目依赖：

```bash
pnpm exec nest --version
```

输出：

```text
12.1.0
```

`pnpm exec` 会把项目的 `node_modules/.bin` 放进查找路径。
所以它不会误用另一份全局 CLI。

在项目根目录生成会议室模块：

```bash
pnpm exec nest generate module rooms --no-spec
pnpm exec nest generate controller rooms --no-spec
pnpm exec nest generate service rooms --no-spec
```

三条命令分别创建一个模块、一个控制器和一个可注入服务。
`--no-spec` 表示不额外生成测试文件。

CLI 根据名称推导类名和文件名：

```text
src/rooms/rooms.module.ts
src/rooms/rooms.controller.ts
src/rooms/rooms.service.ts
```

它不会自动设计模块边界。
这些文件是否放在一起，仍要由业务能力决定。

## 入口文件负责启动进程

打开 `src/main.ts`，本教程采用顶层 `await`：

```ts
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
await app.listen(Number(process.env.PORT ?? 3000));
```

`import 'reflect-metadata'` 为装饰器元数据提供运行时支持。
`NestFactory.create()` 读取根模块并创建依赖容器。
`new NodeAdapter()` 指定 HTTP 请求和响应的底层实现。
`app.listen()` 最终让进程监听端口。

这里的相对导入带 `.js` 后缀，是因为目标代码使用 ESM。
源码文件是 `.ts`，浏览器和 Node.js 最终执行的是编译后的 `.js`，Node 按运行文件解析相对路径。

根模块不再只是空壳：

```ts
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { RoomsModule } from './rooms/rooms.module.js';

@Module({
  imports: [RoomsModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

`imports` 把会议室模块加入应用。
根模块没有引用 `RoomsController` 或 `RoomsService`，因为模块封装了它们。

![入口文件只负责启动](../../assets/0103-1-entry-module.svg)

*图 3-1：`main.ts` 创建应用并监听端口；`AppModule` 从根模块开始收集功能模块。*

## 源码到进程之间有一次编译

开发模式运行：

```bash
pnpm start:dev
```

它调用 `nest start --watch`。
CLI 先根据 `nest-cli.json` 找到 `src/main.ts`，把 TypeScript 编译到 `dist/`，再让 Node.js 执行入口。

普通构建：

```bash
pnpm build
```

它只生成 `dist/`，不保持监听。

构建后再运行：

```bash
node dist/main.js
```

这条命令直接执行构建结果。
如果只修改 `dist/main.js`，下一次 `pnpm build` 会把修改覆盖。

开发时修改 `src/`，检查编译错误，再观察进程是否重启。
终端里出现 `File change detected` 和新的编译日志，说明监听已经接收保存。

![请求进入控制器和服务](../../assets/01-request-mainline.png)

*图 3-2：源码经过编译和容器装配后，请求才会到达控制器；`dist/` 只是编译结果，不参与业务设计。*

## 不启动 HTTP 也能使用 NestJS

定时任务、命令行脚本和 REPL 不一定需要监听端口。
这时可以创建独立应用上下文：

```ts
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

const app = await NestFactory.createApplicationContext(AppModule);

const service = app.get(RoomsService);
console.log(service.list());

await app.close();
```

`createApplicationContext()` 仍然读取模块、创建 Provider 和解析依赖。
区别是它不创建 HTTP 监听器。

`app.get(RoomsService)` 按 token 从容器取对象。
任务结束后必须调用 `app.close()`，让数据库连接、定时器和监听器执行销毁逻辑。

HTTP 服务中也一样可以按类型取得 Provider，但业务代码优先使用构造器注入。
容器负责装配依赖，服务内部不需要再到处调用 `app.get()`。

## CLI 生成的文件怎样接回模块

CLI 生成的 `RoomsModule` 起初是空壳：

```ts
import { Module } from '@nestjs/common';

@Module({})
export class RoomsModule {}
```

要让模块真正工作，需要登记控制器和 Provider：

```ts
import { Module } from '@nestjs/common';
import { RoomsController } from './rooms.controller.js';
import { RoomsService } from './rooms.service.js';

@Module({
  controllers: [RoomsController],
  providers: [RoomsService],
})
export class RoomsModule {}
```

这时根模块已经导入 `RoomsModule`，请求才能进入这个控制器。
仅仅生成文件、不登记到模块，不会被容器扫描。

## 常见错误先检查什么

出现 `Cannot find module './app.module.js'` 时，先检查源码中的相对路径和后缀。
TypeScript 源码写 `.js` 导入，是为了编译后仍与 ESM 运行规则一致。

出现 `EADDRINUSE` 时，是端口已被其他进程占用。
停止旧进程，或通过环境变量临时换端口：

```bash
PORT=3100 pnpm start:dev
```

生成模块后接口仍然 404，检查模块是否已加入根模块的 `imports`。
生成文件不会自动改变应用图。

## 本章小结

CLI 只创建文件和调用编译工具；`main.ts` 负责创建应用和监听；模块负责登记对象；`dist/` 是可重复生成的构建结果。

下一章开始在同一个会议室模块中定义路由，并观察路径怎样对应到控制器方法。

## 参考链接

- [NestJS CLI Usage](https://docs.nestjs.com/cli/usages)
- [NestJS Standalone Applications](https://docs.nestjs.com/standalone-applications)
- [NestJS Modules](https://docs.nestjs.com/modules)
- [@nestjs/platform-node](https://github.com/nestjs/nest/tree/master/packages/platform-node)
