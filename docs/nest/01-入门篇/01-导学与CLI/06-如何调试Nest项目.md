# 01.06 调试：断点为什么打不中

开发时用 `start:debug` 启动：

```bash
pnpm start:debug
```

【预期输出】

```text
Debugger listening on ws://127.0.0.1:9229/6f2c1a3b-...
For help, see: https://nodejs.org/en/learn/getting-started/debugging
```

一句话：**Nest 的调试靠 Node Inspector。`nest start --debug` 拉起的是带 `--inspect` 的子进程，编辑器要连到这个子进程，断点才能命中。**

## 调试器连的是谁

`nest start` 是父进程，负责编译和监听文件。真正运行应用的是它 `spawn` 出来的 Node 子进程。`--debug` 会把 `--inspect` 传给子进程，调试端口默认是 9229。

父子进程要分清。父进程只做编译和转发信号，里面没有控制器和服务。调试器连到父进程，断点永远不命中。看到 `Debugger listening on`，说明子进程已经起来了。

调试端口默认只监听 `127.0.0.1`，本机以外的机器连不上。这是安全默认值。确实需要远程连接时，用 SSH 隧道，不要把监听地址改成 `0.0.0.0` 后直接暴露。

![图 01.06-1 调试器连到哪个进程](../../assets/0106-1-debug-process.svg)

> **图 01.06-1** 编辑器、`nest start` 父进程、带 `--inspect` 的子进程和 source map 的关系。

直接运行编译产物时，自己加参数：

```bash
node --inspect dist/main.js
```

`--inspect` 启动调试服务器，不暂停应用。`--inspect-brk` 会在第一行暂停，适合调试启动阶段。想改端口或允许远程连接，用 `--inspect=0.0.0.0:9230`。

启动阶段出错时，用 `--inspect-brk`。应用会在加载模块之前停住，你可以从入口一行行往下走，看是哪个 Provider 先失败。普通 `--inspect` 启动太快，等你连上，错误已经打完了。

两个参数可以组合。`node --inspect-brk` 先暂停，连上后继续；`node --inspect` 直接跑，适合已经启动成功、只想看某个请求的情况。选哪个，取决于你要看启动还是看运行。

## VS Code 怎么连

新建 `.vscode/launch.json`：

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "node",
      "request": "attach",
      "name": "Attach to Nest",
      "port": 9229,
      "restart": true,
      "sourceMaps": true
    }
  ]
}
```

先跑 `pnpm start:debug`，再在 VS Code 里选 `Attach to Nest` 启动调试。`restart: true` 让 watch 重启后自动重连。没有它，每次改代码都要手动断开再连。

`request` 是 `attach`，不是 `launch`。`launch` 由编辑器负责启动进程，`attach` 连到一个已经存在的进程。Nest 的 watch 模式自己管进程，所以用 `attach` 更稳。

端口要和实际输出一致。`nest start --debug 9230` 会把端口改到 9230，`launch.json` 也要跟着改。两边不一致时，VS Code 只会提示连接超时，不会告诉你端口错了。

连接超时先查三件事。进程有没有起来，端口有没有监听，防火墙有没有拦。用 `lsof -i :9229` 看监听状态，比反复点“重新连接”快。

也可以用 VS Code 的 `Node.js: Auto Attach`。打开命令面板，选 `Auto Attach`，再选 `Always`。之后从终端启动的 Node 进程会自动挂上调试器，不用手写配置。

Auto Attach 适合临时排查。它会对所有 Node 进程生效，包括构建脚本和测试。项目多时，手动 attach 更可控。

watch 重启后 PID 会变。`restart: true` 让 VS Code 自动重连；没有它，调试器会停在旧进程上，断点自然不命中。改完代码先看调试状态栏，确认已经连到新进程。

## 断点为什么打不中

第一，看调试器连的是不是子进程。`nest start` 的父进程没有业务代码，断点当然不命中。确认输出里有 `Debugger listening on`，并且端口和 `launch.json` 一致。

断点是灰色而不是红色，通常表示 source map 没加载。先看 `dist/` 里有没有 `.map` 文件，再看编辑器有没有开启 `sourceMaps`。两个都对了，断点才会变成实心。

连上之后先看调用栈。栈顶是当前函数，往下是调用者。栈里出现 `dist` 路径，说明映射没生效；出现 `src` 路径，说明映射正常。变量面板可以展开对象，也可以临时求值，求值不要改状态。看清楚再动手。

第二，看 source map。TypeScript 编译后运行的是 `dist/*.js`，断点打在 `src/*.ts` 上，需要 `.map` 文件把位置映射回去。`tsconfig.json` 里要有：

```json
{
  "compilerOptions": {
    "sourceMap": true
  }
}
```

第三，看 `dist/` 是不是新的。改完代码没重新编译，断点会落在旧行号。先跑一次 `pnpm build`，再启动调试。

内联 source map 也能用，但文件会变大。开发时用独立 `.map` 文件就够了，生产再决定要不要隐藏。无论哪种，编辑器都要能找到对应的源码路径。

```bash
pnpm build
```

构建和 watch 是两条路径。watch 在内存里编译，`dist/` 可能还是旧的。调试前手动 build 一次，能排除大部分行号错位。

第四，看端口有没有被占。`EADDRINUSE: address already in use :::9229` 说明上一个调试进程没退。用下面的命令找出来：

```bash
lsof -i :9229
```

杀掉旧进程，或者换一个端口。

第五，看代码有没有被压缩。生产构建开启 minify 后，变量名和行号都会变，断点位置对不上。开发调试用 `nest start --debug`，不要拿生产产物调业务逻辑。

Windows 上用 `netstat -ano | findstr :9229`，再按 PID 结束进程。命令不同，思路一样：先确认谁占着端口，再决定杀进程还是换端口。

## 不装 VS Code 也能调

Chrome 和 Edge 都能连 Node Inspector。打开 `chrome://inspect`，点 `Open dedicated DevTools for Node`，确认端口是 9229。页面里会出现 `Target`，点 `inspect` 就能看到源码、断点和调用栈。

浏览器调试适合快速看变量。项目大时，VS Code 的工作区、条件断点和 Logpoint 更顺手。

Chrome 的 Sources 面板能看 `file://` 下的源码。断点打在 `src` 还是 `dist`，取决于 source map 有没有被正确加载。加载失败时，Sources 里只会出现编译后的 JavaScript。

Firefox 和 Safari 也能连 Node Inspector，但配置路径不一样。团队统一用一个工具，排查步骤才好写进文档。混用时，先确认大家连的是同一个端口。

## 三种更省时间的断点

条件断点只在表达式为真时停下。比如 `id === '99'`，循环一千次也只停一次。在 VS Code 里右键行号，选 `Add Conditional Breakpoint`。

条件表达式要简单。调用函数、访问数据库、修改状态，都可能让断点本身产生副作用。只做比较和判空，别在条件里写业务逻辑。

Logpoint 不暂停，只往控制台打一行。适合看请求进来了几次、参数是什么。它比在代码里加 `console.log` 干净，改完不用删。

Logpoint 的表达式用花括号包住，比如 `id={id}`。它不会中断请求，适合高并发场景。打太多会影响性能，排查完记得关掉。

断点也会叠加。同一个位置既有条件断点又有 Logpoint，先命中的那个生效。排查完把临时断点清掉，避免下次调试被旧条件拦住。

异常断点在任何异常抛出时停下。打开 `Run and Debug` 面板，勾选 `Caught Exceptions` 和 `Uncaught Exceptions`。Nest 的异常过滤器会吞掉很多错误，异常断点能让你看到第一次抛出的位置。

## 日志和断点怎么配合

断点看局部，日志看全局。请求 ID、用户 ID、耗时这类信息，用日志打出来更合适。Nest 自带 `Logger`：

```ts
import { Logger } from '@nestjs/common';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  findById(id: string) {
    this.logger.debug(`findById id=${id}`);
    return this.users.findById(id);
  }
}
```

日志里带请求 ID，才能把一次请求的多行日志串起来。第 4 章会讲结构化日志和请求上下文。

`Logger` 默认输出到标准输出。生产环境通常接 JSON 格式，交给日志平台解析。不要用 `console.log` 代替 `Logger`，它没有级别、没有上下文，也不好统一关掉。

日志级别也要控制。开发时开 `debug`，生产只开 `log`、`warn` 和 `error`。`debug` 打太多，磁盘和日志平台都会吃不消。

## 生产环境的边界

不要在生产开放 9229。Inspector 能执行代码、读内存，等于把服务器交给了连上来的人。需要远程排查时，用 SSH 隧道把端口转发到本机，排查完立刻关掉。

SSH 隧道的做法是 `ssh -L 9229:127.0.0.1:9229 user@host`。本机连 `127.0.0.1:9229`，流量走加密通道。不要把 9229 直接暴露在公网，也不要写进安全组。

远程调试要留记录。谁连的、连了多久、改了什么，事后要能查到。生产排障优先看日志和指标，Inspector 是最后手段。

调试完把临时配置恢复。`launch.json` 里的远程地址、端口转发和 Auto Attach，都不该跟着代码提交。下一次有人拉下仓库，不应该自动连到某台服务器。

source map 也不要公开。它可以上传到错误监控平台，但不该放在静态目录里让所有人下载。源码结构本身也是信息。

生产构建可以关掉 source map，或者只生成隐藏的 `.map` 上传。`nest build --source-map` 能显式打开，默认行为看 `tsconfig`。上线前确认静态目录里没有 `.map` 文件。

## 这一节要记住什么

调试的第一步是确认连对了进程，第二步是确认 source map 能映射回 TypeScript。断点不中，先看端口和 `dist/`，再看 `launch.json`。条件断点、Logpoint 和异常断点，能省下大量重复运行。

调试不是靠猜。先确认进程，再确认映射，最后才看代码。顺序对了，大部分问题几分钟就能定位。

把这几步写成自己的检查表。下次断点不中，从进程、端口、source map 依次往下查，不要一上来就重装依赖。

调试的目标是找到第一处错误，不是把所有代码走一遍。定位到就停，改完再跑。别恋战，记住这一点就够了，真的，慢一点。

下一节进入模块、Provider 和依赖注入，把这一章用到的对象关系讲透。

<!-- chapter-nav:start -->
---

← [01.05 依赖注入：对象由谁创建](05-IoC解决了什么痛点问题.md) · [本章目录](README.md) · [02.01 Provider：对象由谁创建、怎么创建](../02-核心概念/01-使用多种Provider，灵活注入对象.md) →
<!-- chapter-nav:end -->
