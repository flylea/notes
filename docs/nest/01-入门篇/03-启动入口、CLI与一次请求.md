# 启动入口、CLI 与一次请求

第 2 章运行了 `pnpm start:dev`，浏览器和终端随后就能访问接口。

一条命令背后同时涉及 Nest CLI、TypeScript 编译器和 Node.js 进程。

分清这三者以后，看到报错时才能判断该检查命令、源码还是构建结果。

## 启动脚本怎样调用 Nest CLI

打开项目根目录的 `package.json`，其中的脚本包含：

```json
{
  "scripts": {
    "build": "nest build",
    "start": "nest start",
    "start:dev": "nest start --watch",
    "start:prod": "node dist/main"
  }
}
```

上面的脚本把不同动作分开，`pnpm start:dev` 实际执行 `nest start --watch`。

`nest build` 只把源码编译成 JavaScript。

`nest start` 会先完成编译，再启动编译结果。

加上 `--watch` 后，CLI 会继续查看 `src/`，文件变化时重新编译并重启子进程。

`start:prod` 不经过 Nest CLI，直接让 Node.js 运行 `dist/main`。

项目安装的 CLI 可以这样单独调用：

```bash
pnpm exec nest --version
pnpm exec nest info
```

`pnpm exec` 使用当前项目 `node_modules` 里的命令，版本由这个项目的依赖决定。

`nest --version` 检查 CLI 版本，`nest info` 列出当前系统、Node.js 和项目依赖版本。

这两个命令只读取版本信息，不会启动 HTTP 服务。

## 入口文件怎样把应用组装起来

第 2 章修改过的 `src/main.ts` 现在是：

```ts
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
await app.listen(Number(process.env.PORT ?? 3000));
```

这段入口只做三件事：创建应用、指定底层 HTTP 适配器、监听端口。

`AppModule` 告诉 Nest，这个应用从哪个根模块开始查找控制器和 Provider。

适配器把 Node.js 收到的原始请求转换成 NestJS 能处理的请求对象，也负责把结果写回 HTTP 响应。

应用启动时，Nest 读取 `AppModule`，查找它登记的控制器，再根据控制器和方法上的装饰器生成路由表。

监听尚未开始时，这些对象已经创建完成。

`app.listen()` 执行后，Node.js 才开始接受该端口的网络连接。

因此终端显示 `Nest application successfully started` 之前，请求通常还不能成功到达控制器。

![入口文件、根模块与功能模块的关系](../assets/0103-1-entry-module.svg)

*图 3-1：入口文件读取根模块，根模块登记功能对象，HTTP 请求再按照方法和路径进入控制器；来源：本教程自绘。*

## 源码先编译成 dist 再运行

开发时修改的是 `src/` 里的 TypeScript。

项目里的装饰器元数据需要 TypeScript 编译处理，所以 CLI 会根据 `tsconfig.json` 把源码编译到 `dist/`。

执行一次完整构建：

```bash
pnpm build
find dist -maxdepth 2 -type f | sort
```

构建完成后，目录中会出现这些文件：

```text
dist/app.controller.d.ts
dist/app.controller.js
dist/app.controller.js.map
dist/app.module.d.ts
dist/app.module.js
dist/app.module.js.map
dist/app.service.d.ts
dist/app.service.js
dist/app.service.js.map
dist/main.d.ts
dist/main.js
dist/main.js.map
```

`.js` 文件是 Node.js 实际执行的构建结果。

`.d.ts` 保存类型声明，`.js.map` 把报错位置映射回 TypeScript 源码。

真正运行构建结果时可以执行：

```bash
node dist/main.js
```

上面命令直接启动已经生成的 JavaScript，不会监听 `src/` 的变化。

修改源码后，需要重新执行 `pnpm build`，再运行新的 `dist/main.js`。

排查问题时先改 `src/`，不要直接修改 `dist/`，因为下一次构建会覆盖这些文件。

项目源码里的相对导入写成 `.js`，例如 `import { AppModule } from './app.module.js'`。

TypeScript 编译时能根据这个路径找到 `app.module.ts`，输出后的 JavaScript 也满足 Node.js 的 ESM 导入规则。

如果报错提示找不到 `./app.module.js`，先核对相对路径和扩展名，不要把源码里的 `.js` 改成 `.ts`。

## 一次请求怎样经过这张路由表

启动开发进程：

```bash
pnpm start:dev
```

启动日志中的下面几行会列出已经登记的路由：

```text
[RoutesResolver] AppController {/}
[RouterExplorer] Mapped {/, GET} route
[NestApplication] Nest application successfully started
```

`RoutesResolver` 对应一个控制器，`Mapped` 对应控制器里的一个方法。

当前只有 `AppController` 的 `GET /`，所以服务只匹配根路径。

新开一个终端请求它：

```bash
curl -i http://localhost:3000/
```

这里的请求路径 `/` 与日志中的 `{/, GET}` 对应。

方法 `GET` 和路径 `/` 一起决定要调用哪个控制器方法，缺少其中一项都不能算匹配。

例如 `POST /` 不会自动调用 `getHello()`，因为没有登记对应的 POST 路由。

方法收到请求后返回对象，Nest 再把它序列化为 JSON，并通过适配器写出响应。

![一次最小请求从控制器到响应](../assets/01-request-mainline.png)

*图 3-2：请求先按照方法和路径进入控制器，控制器调用其他对象并返回结果，最后由 Nest 和适配器写出 HTTP 响应；来源：本教程整理。*

这张图只画当前项目已经出现的 Controller 和 Service。

中间件、守卫、拦截器、管道和异常过滤器会在后面的章节逐个加入。

## 用 CLI 生成下一个控制器

下一章要处理 `/rooms` 路径下的请求。

先让生成器展示准备修改的文件，但不真正写入：

```bash
pnpm exec nest g controller rooms --no-spec --dry-run
```

`g` 在这里是 `generate` 的缩写，`controller rooms` 要求创建一个名为 rooms 的控制器。

`--no-spec` 不生成测试文件，`--dry-run` 只显示计划修改的文件。

终端会列出两条动作：

```text
CREATE src/rooms/rooms.controller.ts (99 bytes)
UPDATE src/app.module.ts (335 bytes)
Dry run enabled. No files written to disk.
```

上面的输出表示生成器准备创建控制器文件，并把新控制器登记到根模块，但当前还没有写入磁盘。

确认路径正确后去掉 `--dry-run`：

```bash
pnpm exec nest g controller rooms --no-spec
```

生成的控制器只有一个空类：

```ts
import { Controller } from '@nestjs/common';

@Controller('rooms')
export class RoomsController {}
```

`@Controller('rooms')` 给这个类声明了 `/rooms` 路径前缀，类里还没有任何方法。

打开 `src/app.module.ts`，可以看到生成器已经补上了登记：

```ts
import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { RoomsController } from './rooms/rooms.controller.js';

@Module({
  imports: [],
  controllers: [AppController, RoomsController],
  providers: [AppService],
})
export class AppModule {}
```

`controllers` 数组在这里是根模块登记 HTTP 入口的位置。

文件已经存在，但 `RoomsController` 没有任何路由方法，所以请求 `/rooms` 仍然会得到 404。

生成器只负责创建文件并登记类，不会替这个控制器决定接收哪些请求。

恢复方法是打开新文件，按下一章添加 `@Get()` 方法，再观察开发进程重新编译后的路由日志。

## 本章小结

现在你能分清启动过程中的三类对象：CLI 负责编译和启动，入口文件负责创建应用，Node.js 进程负责监听端口。

`src/` 是源码目录，`dist/` 是构建结果，`AppModule` 是应用开始查找对象的根模块。

项目里已经有了一个登记过但还没有路由方法的 `RoomsController`。

下一章会给它添加列表、详情和筛选接口，并观察路径怎样选中具体方法。

## 参考链接

- [NestJS CLI Usage](https://docs.nestjs.com/cli/usages)
- [NestJS First Steps](https://docs.nestjs.com/first-steps)
- [NestJS Modules](https://docs.nestjs.com/modules)
- [Node.js Modules](https://nodejs.org/api/modules.html)
- [Node.js Running TypeScript](https://nodejs.org/api/typescript.html)
