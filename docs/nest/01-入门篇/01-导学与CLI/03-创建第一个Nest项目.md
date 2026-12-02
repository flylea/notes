# 01.03 安装与环境：创建第一个 Nest 项目

先确认本机环境。打开终端，执行：

```bash
node -v
pnpm -v
```

【实测】本机输出：

```text
v26.14.0
12.23.0
```

一句话：**跑 Nest 12 需要 Node 20.19+ 或 22.12+；用 `nest new` 生成项目时，Node 要 22.22.3+、24.15+ 或 26+。**

## 版本要求

官方[版本兼容表](https://docs.nestjs.com/faq/versions)写明，Nest 12.x 运行在 Node v20.19+，22.x 线要 v22.12+。这是运行应用的下限。

生成器的要求更高。`nest new`、`nest generate` 和 `nest upgrade` 背后是 `@nestjs/schematics`，需要 Node v22.22.3+、v24.15+ 或 v26+。版本不够时，命令会直接报错，不会生成半成品。

本机是 Node 26.14.0，满足两条要求。Node 20 或 22 早期版本的用户，先升级到最新的 22 LTS 或 26 LTS。

LTS 是长期支持版本，官方会持续修安全问题和兼容性问题。奇数版本生命周期短，适合尝鲜，不适合长期项目。用 nvm 或 fnm 管理版本时，进项目目录先跑一次 `node -v`，确认没有切到旧版本。

为什么生成器要求更高的 Node？`nest new` 要调用最新的 schematics，里面用了新的语法和包解析能力。运行应用和生成代码是两条不同的链路，版本要求自然不同。升级时先满足高的那条，低的那条通常也满足。

## 创建项目

本书统一用 pnpm。没有安装 pnpm 的话，用 Corepack 开启：

```bash
corepack enable
corepack prepare pnpm@latest --activate
```

然后用 `pnpm dlx` 调 CLI，不把 CLI 装到全局：

```bash
pnpm dlx @nestjs/cli@12 new meeting-api \
  --package-manager pnpm \
  --skip-tests \
  --no-observe \
  --skills none
```

四个参数各有作用。`--package-manager pnpm` 让 CLI 用 pnpm 安装依赖。`--skip-tests` 不生成测试文件，本书暂不写测试。`--no-observe` 跳过 NestJS Observe 的接入询问。`--skills none` 不安装编辑器技能文件。

省略 `--package-manager` 时，CLI 会再问一次。在脚本或 CI 里没人回答，命令会卡住。省略 `--skip-tests` 会生成 Vitest 配置和 `*.spec.ts`，本书不写测试，留着只会增加噪音。省略 `--no-observe` 时，交互终端默认接入 Observe，非交互环境会跳过询问，但依赖里仍可能多出 SDK。

`--skills none` 针对的是编辑器。CLI 默认会给 Codex、Cursor 和 Claude Code 安装 NestJS 技能文件。学习阶段不需要，先关掉，避免项目里多出几个不认识的目录。

如果你只想先看一个文件，把命令换成 `--minimal`。它生成单文件项目，没有模块、控制器和服务的拆分。适合验证想法，不适合直接长成正式项目。

CLI 还会询问模块系统。直接回车即可，默认是 ESM。ESM 项目的相对导入要带 `.js` 后缀，比如 `import { AppModule } from './app.module.js'`。源码文件仍然是 `.ts`，`.js` 是编译后的目标路径。

ESM 和 CommonJS 是 JavaScript 的两种模块格式。ESM 用 `import` 和 `export`，CommonJS 用 `require` 和 `module.exports`。Nest 12 的脚手架默认 ESM，新项目跟着默认走。老项目迁移时，可以先留在 CommonJS，等依赖都支持再换。

团队还在 CommonJS 时，创建时加 `--type cjs`。两种格式不要在一个项目里混用，混用会让导入路径和打包配置都变得难猜。

后缀容易写错。TypeScript 编译器不会把 `.ts` 写进导入路径，运行时找的是编译后的 `.js`。写成 `./app.module` 在 ESM 下会报模块找不到，写成 `./app.module.ts` 也不行。记住一条：源码里写 `.js`。

【预期输出】创建完成后，CLI 会安装依赖并打印项目结构。进入目录：

```bash
cd meeting-api
```

安装时间取决于网络和包管理器缓存。第一次通常要几分钟，之后会快很多。安装失败时先看 Node 版本，再看 registry 是否可达，最后看 pnpm 的构建脚本是否被拦截。

创建完成后先别改代码。先跑起来，看到 Hello World，再动目录。启动没通时改结构，出了错分不清是环境问题还是代码问题。

## 目录结构

`--skip-tests` 生成的核心文件如下：

```text
meeting-api/
├── src/
│   ├── app.controller.ts
│   ├── app.module.ts
│   ├── app.service.ts
│   └── main.ts
├── nest-cli.json
├── package.json
├── tsconfig.json
└── tsconfig.build.json
```

四个源码文件各管一件事。先记住三个词：模块是登记表，控制器是入口，服务放业务。

| 文件 | 作用 |
| --- | --- |
| `main.ts` | 启动应用，创建 Nest 实例并监听端口 |
| `app.module.ts` | 根模块，登记控制器和服务 |
| `app.controller.ts` | 接 HTTP 请求，调用服务 |
| `app.service.ts` | 放业务逻辑 |

`nest-cli.json` 是 CLI 的配置，`tsconfig.json` 管 TypeScript 编译，`tsconfig.build.json` 在生产构建时排除测试和脚本。现在不用改它们，知道各自负责什么即可。

`main.ts` 只做三件事：导入根模块、创建应用、监听端口。它不放业务，也不写路由。把这三件事守住，启动文件就不会随着业务膨胀。

`tsconfig.json` 里有两个开关和 Nest 直接相关。`experimentalDecorators` 打开装饰器语法，`emitDecoratorMetadata` 把类型写进元数据。少一个，依赖注入就拿不到构造器参数类型。脚手架已经开好，不要手动关掉。

四个文件构成一条最小链路。浏览器请求 `/`，`app.controller.ts` 接住，调用 `app.service.ts` 的 `getHello()`，把返回值交给 Nest，Nest 再写回 HTTP 响应。`app.module.ts` 把这两个类登记到一起，`main.ts` 负责启动。

![图 01.03-1 Nest CLI 在开发时做的事](../../assets/0103-1-cli-flow.svg)

> **图 01.03-1** CLI 读取源码、编译到 `dist/`，Node 运行编译后的 JavaScript。

## 启动应用

开发时用 watch 模式：

```bash
pnpm start:dev
```

【预期输出】

```text
[Nest] 48231  - 12/02/2026, 10:15:00 PM     LOG [NestFactory] Starting Nest application...
[Nest] 48231  - 12/02/2026, 10:15:00 PM     LOG [InstanceLoader] AppModule dependencies initialized +12ms
[Nest] 48231  - 12/02/2026, 10:15:00 PM     LOG [RoutesResolver] AppController {/}: +3ms
[Nest] 48231  - 12/02/2026, 10:15:00 PM     LOG [RouterExplorer] Mapped {/, GET} route +1ms
[Nest] 48231  - 12/02/2026, 10:15:00 PM     LOG [NestApplication] Nest application successfully started +2ms
```

五行日志对应四件事。`NestFactory` 创建应用实例。`InstanceLoader` 扫描模块并创建 Provider（由容器创建和注入的对象）。`RoutesResolver` 找到控制器，`RouterExplorer` 把装饰器里的路径登记成路由。最后一行表示监听已经建立，可以接请求。

启动失败时，日志会停在某一行。停在 `InstanceLoader`，通常是依赖注入找不到 Provider。停在 `RoutesResolver`，通常是控制器写法或路径冲突。知道停在哪一行，比盲改代码快。

返回的 `Content-Type` 是 `text/html`，因为示例控制器返回的是字符串。返回对象时，Nest 会自动序列化成 JSON，并把类型改成 `application/json`。这不是 Express 的默认行为，是 Nest 在适配器上补的一层。

另开一个终端验证：

```bash
curl -i http://localhost:3000
```

【预期输出】

```text
HTTP/1.1 200 OK
Content-Type: text/html; charset=utf-8

Hello World!
```

`start:dev` 会监听文件变化，改完自动编译并重启。它不做热替换，进程会换一个 PID，内存里的状态会丢。需要保留状态时，用 `start` 手动重启，或者把状态放到 Redis。

watch 模式适合改业务代码。改 `tsconfig`、`nest-cli.json` 或环境变量时，最好停掉重开。配置在启动时读取，watch 不一定能感知。

## 脚本与构建

`package.json` 里的脚本不多，先记住四个：

```json
{
  "scripts": {
    "build": "nest build",
    "start": "nest start",
    "start:dev": "nest start --watch",
    "start:debug": "nest start --debug --watch"
  }
}
```

`build` 把 TypeScript 编译到 `dist/`。`start` 编译并运行一次。`start:dev` 监听文件。`start:debug` 带 `--inspect` 启动，供调试器连接，01.06 会展开。

脚本名可以改，但不要删。CI、Dockerfile 和部署平台通常按这几个名字调用。改名前先搜一遍仓库，确认没有地方依赖旧名字。

生产环境直接运行编译产物：

```bash
pnpm build
node dist/main.js
```

这时不需要 `@nestjs/cli`，也不需要 TypeScript。部署包里只要有 `dist/`、`package.json` 和生产依赖。

`dist/` 的入口是 `dist/main.js`，这是 ESM 项目的写法。CommonJS 项目通常是 `dist/main`，不带后缀。路径写错时，Node 会报 `Cannot find module`，先看 `dist/` 里实际生成了什么。

构建产物里不应该有 `src/` 和 `node_modules/`。只有编译后的 JavaScript、声明文件和必要的资源。`nest build` 默认输出到 `dist/`，想改路径就在 `nest-cli.json` 里配 `outDir`。

生产依赖和开发依赖要分开。`@nestjs/cli`、TypeScript、测试框架放 `devDependencies`；`@nestjs/core`、`@nestjs/common`、数据库驱动放 `dependencies`。部署时用 `pnpm install --prod`，只装运行需要的东西。

包管理器选一个团队统一的就好。pnpm 省磁盘、安装快，lockfile 也稳定。npm 兼容性最好，CI 里几乎不用额外配置。yarn 和 bun 也能用，CLI 的 `--package-manager` 都支持。不要在一个项目里混用两种 lockfile。

不把 CLI 装到全局，是为了让项目锁定的版本生效。全局 CLI 只有一个版本，换项目时可能和项目的 `@nestjs/core` 对不上。`pnpm dlx` 每次按命令里的版本运行，项目之间互不影响。

## 常见失败

**`nest: command not found`**：CLI 没有全局安装。用 `pnpm dlx @nestjs/cli@12 ...`，不要把 CLI 装进项目依赖。

**Node 版本不够**：`nest new` 报 `Unsupported Node.js version`。先跑 `node -v`，再升级到 22.22.3+、24.15+ 或 26+。

**端口被占用**：启动时报 `EADDRINUSE: address already in use :::3000`。用 `lsof -i :3000` 找进程，或者改 `main.ts` 里的端口。

**pnpm 拦截构建脚本**：pnpm 10 以后默认不执行依赖的 `postinstall`。看到提示时运行 `pnpm approve-builds`，按需放行。

排查顺序可以固定下来。先看命令本身有没有拼错，再看 Node 版本，再看端口和权限。三步都过了，再去看依赖和配置。不要一上来就删 `node_modules`，那会把真正的问题一起删掉。

CLI 只负责生成骨架和编译，不负责业务分层。生成的控制器和服务是起点，模块怎么拆、服务放什么，仍然要自己设计。把它当成代码生成器，不要当成架构师。

报错信息先读完再搜。Nest 的启动错误通常带模块名和 token 名，照着名字查，比搜整句快。搜不到时，再去看官方文档对应的章节。

## 这一节要记住什么

创建项目只要一条 `pnpm dlx` 命令，参数决定要不要测试、要不要 Observe、用哪个包管理器。生成后的四个源码文件分工固定：`main.ts` 启动，模块登记，控制器接请求，服务放业务。

项目结构会随业务长大。刚开始只有 app 模块，后面会多出 users、bookings、auth 等目录。每加一个业务，就加一个模块，不要在 app 模块里堆所有控制器。拆模块的时机，是第二个业务出现的时候。

结构不是越细越好。一个模块里放三五个相关文件，比每个文件都单独建模块更容易维护。边界清楚比数量重要，先按业务分，再按需要拆。

下一节写第一个自己的接口，把请求里的数据取出来。

<!-- chapter-nav:start -->
---

← [01.02 NestJS解决了什么问题](02-NestJS解决了什么问题.md) · [本章目录](README.md) · [01.04 第一个接口与5种数据入口](04-第一个接口与5种数据入口.md) →
<!-- chapter-nav:end -->
