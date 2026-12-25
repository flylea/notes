# 第 2 章 创建第一个 NestJS 项目

## 创建并启动第一个项目

准备 Node.js 26 LTS，并确认 `pnpm` 可用。下面的命令使用 Nest CLI 12.1.0 创建 ESM 项目，同时跳过测试和可观测性附加包，保持学习主线简单：

```bash
pnpm dlx @nestjs/cli@12.1.0 new first-nest-app \
  --package-manager pnpm \
  --type esm \
  --skip-tests \
  --no-observe \
  --skip-skills \
  --no-interactive
```

进入目录，把生成器默认使用的 Express 适配器换成教程主线使用的 `NodeAdapter`：

```bash
cd first-nest-app
pnpm remove @nestjs/platform-express
pnpm add @nestjs/platform-node@12.7.6
```

把 `src/main.ts` 改成下面的样子：

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
await app.listen(Number(process.env.PORT ?? 3000));
```

`NestFactory.create` 读取 `AppModule` 里的登记信息，组装对象。第二个参数 `new NodeAdapter()` 决定底部使用 `@nestjs/platform-node` 处理 HTTP。ESM 项目的相对导入要保留 `.js` 后缀，即使源文件是 `.ts`。

启动开发模式：

```bash
pnpm start:dev
```


```text
Nest application successfully started
```

另一个终端执行：

```bash
curl -i http://localhost:3000
```


```text
HTTP/1.1 200 OK
Content-Type: text/plain; charset=utf-8

Hello World!
```

`Hello World!` 不是浏览器写死的文本，它来自服务端。

`NodeAdapter` 把控制器返回的字符串按 `text/plain` 发送，不会像 Express 适配器那样自动改成 `text/html`。

如果浏览器要显示 HTML，应显式设置 `Content-Type` 或使用模板，不要依赖字符串返回值的默认类型。

接下来找到它经过的几个类。

## 脚手架创建了哪些文件

执行 `nest new` 后，终端会打印创建出来的文件和依赖安装过程。

不要只看“项目创建成功”，先把目录里的文件分成入口、模块和编译配置三组。

```text
first-nest-app/
  src/
    main.ts
    app.module.ts
    app.controller.ts
    app.service.ts
  test/
  package.json
  tsconfig.json
  tsconfig.build.json
  nest-cli.json
  eslint.config.mjs
```

本章使用了 `--skip-tests`，所以新项目里不会有 `test/` 和 `*.spec.ts`。

已有项目或截图里如果仍看到这些文件，说明脚手架参数不同，不影响后面的应用代码。

| 文件 | 谁读取它 | 作用 |
| --- | --- | --- |
| `src/main.ts` | Node.js 启动 | 创建 Nest 应用、选择 HTTP 适配器、监听端口 |
| `src/app.module.ts` | `NestFactory.create()` | 声明根模块，把控制器、Provider 和其他模块装进应用 |
| `src/app.controller.ts` | Nest 路由注册器 | 把 HTTP 方法和 URL 映射到类方法 |
| `src/app.service.ts` | Nest 依赖注入容器 | 承载可复用的业务方法 |
| `package.json` | pnpm 与 Node.js | 锁定框架版本、脚本和模块类型 |
| `tsconfig.json` | TypeScript | 控制 ESM、严格类型和装饰器元数据 |
| `nest-cli.json` | Nest CLI | 决定源码目录、输出目录和生成模板 |

入口文件先创建应用，再由根模块决定应用包含什么。

控制器不负责创建 Service，Service 也不负责创建控制器。

这些对象的创建和连接都由 NestJS 容器完成，下一篇会沿着启动顺序看它怎样工作。

## CLI 参数逐项说明

回顾最开始的创建命令：

```bash
pnpm dlx @nestjs/cli@12.1.0 new first-nest-app \
  --package-manager pnpm \
  --type esm \
  --skip-tests \
  --no-observe \
  --skip-skills \
  --no-interactive
```

`pnpm dlx` 临时下载并执行指定版本的 CLI，不会把这个生成器永久安装到全局环境。

`@nestjs/cli@12.1.0` 与教程的脚手架版本一致，避免不同机器生成完全不同的模板。

`new first-nest-app` 表示创建名为 `first-nest-app` 的新目录。

`--package-manager pnpm` 让脚手架使用 pnpm 安装依赖并写入 pnpm 的锁文件。

`--type esm` 让生成的 `package.json` 使用 `"type": "module"`，相对导入因此要写 `.js` 后缀。

`--skip-tests` 跳过测试文件和测试配置，教程的主线不引入自动化测试。

`--no-observe` 不安装可观测性附加包，后面讲到日志和 OpenTelemetry 时再按需接入。

`--skip-skills` 跳过额外技能目录，避免生成与教程无关的编辑器辅助文件。

`--no-interactive` 禁止命令等待交互问题，适合脚本化和重复执行。

如果某台机器上的 CLI 版本更新，先检查生成后的 `package.json`。

本教程统一以当前锁定版本为准，不假设更新后的脚手架仍生成相同文件。

## 从进程启动到端口监听

`pnpm start:dev` 实际启动的是 Nest CLI 的监听编译流程。

它在源码变化后重新编译 TypeScript，再启动或重启 Node.js 进程。

真正的应用入口是 `dist/main.js`，不是 `src/main.ts` 本身。

入口文件里只做启动工作：

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());
await app.listen(Number(process.env.PORT ?? 3000));
```

启动过程按下面的顺序发生。

1. Node.js 加载入口模块，并读取 `reflect-metadata` 所需的基础环境。
2. `NestFactory.create()` 接收根模块 `AppModule` 作为装配起点。
3. 容器扫描模块里的 `imports`、`controllers` 和 `providers`。
4. 容器先创建被依赖的 Provider，再把实例传给需要它的构造函数。
5. 路由注册器读取控制器和方法上的路径装饰器。
6. 传入的 `new NodeAdapter()` 创建 HTTP 服务器。
7. `app.listen(3000)` 让进程监听端口，等待请求。

这段顺序解释了为什么依赖缺失会在启动时失败。

容器在开始监听端口之前就要完成对象装配，不能让一个无法创建的控制器等到第一个请求才暴露错误。

![NestJS 启动时从根模块建立应用层、HTTP 适配器和运行时边界](../../assets/0101-1-nest-layers.svg)

*图 01.01-3：启动时先建立模块与依赖图，再由 HTTP 适配器接收网络请求；业务对象不需要直接操作底层 socket。*

## `NestFactory.create()` 的参数

`create` 的第一个参数是根模块类：

```ts
const app = await NestFactory.create(AppModule, new NodeAdapter());
```

这里传的是 `AppModule`，不是 `new AppModule()`。

根模块类告诉 NestJS“从这张装配图开始”，实例由容器创建。

第二个参数是 HTTP 适配器实例。

本教程使用 `NodeAdapter`，它负责把 NestJS 的路由模型接到 Node.js HTTP 服务器。

适配器不是业务模块，控制器也不需要判断自己运行在哪种底层 HTTP 实现上。

如果省略第二个参数，Nest 会使用当前安装的默认平台适配器。

教程项目明确删除 `@nestjs/platform-express` 并安装 `@nestjs/platform-node`，就是为了让适配器可见且无歧义。

`create` 返回的应用对象可以继续做全局配置：

```ts
app.setGlobalPrefix('api');
app.enableShutdownHooks();
```

`setGlobalPrefix('api')` 把所有路由统一放到 `/api` 下。

`enableShutdownHooks()` 让容器收到终止信号后执行已注册的关闭钩子。

这两项不会创建新路由，它们改变的是整个应用的运行方式。

## 看启动日志判断应用到了哪一步

执行：

```bash
pnpm start:dev
```

终端会显示 Nest 的启动日志，包括加载的模块、路由映射和监听结果。

如果只有编译信息而没有应用监听日志，说明进程还在编译或启动过程中。

如果出现 `Nest can't resolve dependencies`，说明模块装配失败，端口通常还没有监听。

如果应用已经监听但没有出现某条路由，先检查控制器是否在 `controllers` 中登记，再检查路径拼写。

不要把“终端已经滚动了很多行”当作启动成功。

以明确的应用监听日志和一次 HTTP 请求结果为准。

终止开发进程使用 `Ctrl+C`，进程会让出端口后再重新启动。

现在你已经能创建 NestJS 应用，并说明一次请求怎样从控制器进入服务。下一章会在这个骨架上处理路由参数、请求方法和状态码。

## 第一次运行时要观察什么

第一次创建项目后，按下面顺序检查，比看到终端有输出就直接打开浏览器更可靠。

先读取版本：

```bash
node --version
pnpm --version
pnpm exec nest --version
```

`node --version` 要与项目 `engines` 和 `STYLE-GUIDE.md` 基线兼容。

`pnpm --version` 用来确认实际使用的包管理器版本。

`pnpm exec nest --version` 读取当前项目里的本地 CLI，不依赖全局安装。

再安装依赖：

```bash
pnpm install
```

依赖安装结束后检查锁文件是否存在：

```bash
ls pnpm-lock.yaml
```

锁定文件保证其他机器安装到相同依赖版本。

不要把删掉锁文件当成解决编译错误的常规手段。

然后执行类型检查：

```bash
pnpm typecheck
```

类型检查不启动服务器，也不会连接数据库。

它只检查 TypeScript 源码中的导入、类型和构造器声明。

最后再启动开发进程：

```bash
pnpm start:dev
```

另一个终端执行：

```bash
curl -i http://localhost:3000
```

终端日志显示 Nest 正在监听端口，HTTP 响应返回 `200 OK`，这两个事实同时成立才算最小应用跑通。

如果 `pnpm typecheck` 失败，先修复类型错误，不要继续猜端口。

如果类型检查通过但启动失败，重点看模块装配、入口导入和运行环境。

如果应用监听但 curl 连接失败，检查监听地址、端口和是否还有其他进程占用。

如果 curl 返回 404，检查控制器前缀和路由方法。

这一组命令只验证本地第一个示例，不代表数据库、Redis、反向代理或生产部署已经可用。

## 细讲：01.01 先跑起来

Nest 项目怎么创建？

我们试一下。

### 先看本机环境

先看本机的 Node 和 pnpm：

```bash
node -v
pnpm -v
```

上面两条命令会打印 Node 和 pnpm 的版本。


```text
v26.14.0
12.26.0
```

跑 Nest 12 要求 Node 20 以上。`nest new` 生成项目要求 Node 22.22.3、24.15 或 26 以上。

版本低了，先升级 Node。

如果 `pnpm -v` 报 `command not found`，执行：

```bash
corepack enable
corepack install -g pnpm@latest
```

这两行只安装 pnpm，不会修改项目代码。装完再跑一次 `pnpm -v`，能看到版本号就行。

### 把项目建起来

找一个放代码的目录，执行：

```bash
pnpm dlx @nestjs/cli@12 new meeting-api \
  --package-manager pnpm \
  --skip-tests \
  --no-observe \
  --skills none
```

这段命令会创建目录、安装依赖，然后把新建的文件一个个打印出来。


```text
CREATE meeting-api/src/app.controller.ts
CREATE meeting-api/src/app.module.ts
CREATE meeting-api/src/app.service.ts
CREATE meeting-api/src/main.ts
✔ Installation in progress
🚀  Successfully created project meeting-api
```

看到 `Successfully created project meeting-api`，项目就建好了。

`@nestjs/cli` 是创建和启动 Nest 项目的命令行工具，后面简称 CLI。

那四个参数是干什么的？

- `--package-manager pnpm` 指定用 pnpm 装依赖。
- `--skip-tests` 只生成业务代码，不生成额外目录。
- `--no-observe` 不接 NestJS Observe。
- `--skills none` 不安装编辑器技能文件。

### 换成 NodeAdapter

项目建好了，先别急着写业务。

Nest 12 默认用的不是 NodeAdapter。官方从 12.3 起推荐 NodeAdapter，并计划在 13 让它成为默认。

这套教程统一用 NodeAdapter，早换早一致。

进项目目录，装适配器：

```bash
cd meeting-api
pnpm add @nestjs/platform-node@^12.6.3
```

这段命令只装适配器，不会改现有代码。装完再改 `main.ts`。

`meeting-api/src/main.ts`

```ts
import { NestFactory } from '@nestjs/core';
import { NestNodeApplication, NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create<NestNodeApplication>(
    AppModule,
    new NodeAdapter(),
  );
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
```

这段代码把 `AppModule` 交给 `NestFactory.create`，第二个参数换成 `new NodeAdapter()`。

NodeAdapter 是 Nest 和 Node 自带 `node:http` 之间的一层适配器。它把请求交给 Nest，再把 Nest 生成的响应写回客户端。

文件里的 `.js` 后缀不用改。源码是 `.ts`，`.js` 是编译后的目标路径。

![](../../assets/0101-1-nest-layers.svg)

### 跑起来

在 `meeting-api` 目录执行：

```bash
pnpm start:dev
```

上面这条命令会编译 TypeScript，监听文件变化。改完代码会自动重启，不用每次手动停。

3000 端口被占用时，启动会失败，日志里出现 `EADDRINUSE`。


```text
Starting compilation in watch mode...
Found 0 errors. Watching for file changes.

[Nest] LOG [NestFactory] Starting Nest application...
[Nest] LOG [InstanceLoader] AppModule dependencies initialized +4ms
[Nest] LOG [RoutesResolver] AppController {/}: +2ms
[Nest] LOG [RouterExplorer] Mapped {/, GET} route +0ms
[Nest] LOG [NestApplication] Nest application successfully started +1ms
```

浏览器打开 `http://localhost:3000`。


```text
Hello World!
```

看到 `Hello World!`，说明第一个 Nest 服务已经跑起来了。

### 和前端的入口文件对照一下

如果你写过 Vite + React，入口文件通常长这样：

`web/src/main.tsx`

```tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
```

这段代码把 `<App />` 挂到页面的 `#root` 节点上。构建之后，Vite 产出一组静态文件，浏览器加载这些文件。

Nest 的入口是你前面改过的那份 `meeting-api/src/main.ts`。它把 `AppModule` 交给 `NestFactory.create`，再监听 3000 端口。

构建之后，Nest 产出一个 Node 进程，这个进程要一直运行。

| Vite 入口 | Nest 入口 |
| --- | --- |
| `createRoot(...)` 挂载 React 组件 | `NestFactory.create(...)` 创建应用 |
| `<App />` 是组件树的根 | `AppModule` 是后端的根 |
| `#root` 是页面节点 | `3000` 是监听端口 |
| 构建产物是静态文件 | 构建产物是 Node 进程 |
| 浏览器负责执行 | Node 负责执行 |

两边都叫入口，产出物不同。写前端时你关心组件挂到哪里，写后端时你关心请求进哪个类。

### CLI 还能做什么

项目跑起来后，CLI 还会经常用到：

- `nest generate` 生成 Controller、Service、Module 等代码。
- `nest build` 编译项目。
- `nest start` 启动开发服务。
- `nest info` 查看 Node、npm 和依赖版本。

先把 `nest new` 和 `nest start` 用熟。其他命令遇到时再查，不用一次背完。


这一节从空目录建出了一个能返回 `Hello World!` 的后端。

`pnpm start:dev` 负责编译、监听和启动，浏览器访问 3000 端口就能看到结果。

`main.ts` 把 `AppModule` 交给 Nest；Vite 的 `main.tsx` 把 React 组件挂到页面节点。两者都叫入口，但一个产出静态文件，一个产出 Node 进程。

下一节给这个后端加一个 `/rooms` 路由。

## 本章小结

本章围绕“创建第一个 NestJS 项目”展开，依次讲清：创建并启动第一个项目、脚手架创建了哪些文件、CLI 参数逐项说明、从进程启动到端口监听、`NestFactory.create()` 的参数、看启动日志判断应用到了哪一步、第一次运行时要观察什么。


NestJS 是运行在 Node.js 上的服务端应用框架。它用模块登记功能边界，用控制器接收 HTTP 请求，用 Provider 承载服务和其他可注入对象，再由依赖注入容器按构造函数声明组装它们。HTTP 的底层解析交给适配器，本章使用 `NodeAdapter`；数据库、ORM 和部署仍由独立工具负责。

## 参考链接

- [NestJS Documentation](https://docs.nestjs.com/)
- [NestJS First Steps](https://docs.nestjs.com/first-steps)
- [NestJS Controllers](https://docs.nestjs.com/controllers)
- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Modules](https://docs.nestjs.com/modules)
- [NestJS CLI Usages](https://docs.nestjs.com/cli/usages)
- [NestJS Standalone Applications](https://docs.nestjs.com/standalone-applications)
- [@nestjs/platform-node](https://github.com/nestjs/nest/tree/master/packages/platform-node)
- [Nest 起步](https://docs.nestjs.com/first-steps)：创建项目、启动应用和第一个接口。
- [Nest CLI](https://docs.nestjs.com/cli/overview)：CLI 子命令和参数。

---

← [第 1 章 什么是 NestJS](01-什么是NestJS.md) · [返回教程目录](../../README.md) · [第 3 章 读懂启动入口、CLI 与项目文件](03-读懂启动入口CLI与项目文件.md) →
