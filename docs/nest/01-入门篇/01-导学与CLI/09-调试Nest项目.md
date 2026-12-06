# 01.09 调试 Nest 项目

开发时用 `start:debug` 启动：

```bash
pnpm start:debug
```

【预期输出】

```text
Debugger listening on ws://127.0.0.1:9229/6f2c1a3b-...
For help, see: https://nodejs.org/en/learn/getting-started/debugging
```

看到这行，说明调试端口已经打开。断点仍然可能不命中，先要确认编辑器连到了哪个进程。

## 调试器连的是子进程

`nest start` 是父进程，负责编译和监听文件。真正运行应用的是它启动的 Node 子进程。`--debug` 把 `--inspect` 传给子进程，端口默认是 9229。

父进程里没有控制器和服务。编辑器连到父进程，断点不会命中。看到 `Debugger listening on`，说明子进程已经起来，接下来把调试器连到 9229。

![图 01.09-1 调试器连到哪个进程](../../assets/0109-1-debug-process.svg)

> **图 01.09-1** 编辑器、`nest start` 父进程、带 `--inspect` 的子进程和 source map 的关系。

### 用 VS Code 连接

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

先跑 `pnpm start:debug`，再在 VS Code 里选 `Attach to Nest`。`request` 用 `attach`，因为进程由 Nest 启动，编辑器只负责连接。`restart: true` 让 watch 重启后自动重连。

端口要和实际输出一致。`nest start --debug 9230` 会把端口改到 9230，`launch.json` 也要跟着改。两边不一致时，编辑器通常只提示连接超时。

连接失败时查三处：进程有没有起来，端口有没有监听，防火墙有没有拦。用 `lsof -i :9229` 看监听状态，比反复点“重新连接”快。

## 断点为什么打不中

先看调试器连的是不是子进程。父进程没有业务代码，断点当然不命中。

再看 source map。TypeScript 编译后运行的是 `dist/*.js`，断点打在 `src/*.ts` 上，需要 `.map` 文件把位置映射回去。`tsconfig.json` 里要有：

```json
{
  "compilerOptions": {
    "sourceMap": true
  }
}
```

断点是灰色而不是红色，通常表示 source map 没加载。先看 `dist/` 里有没有 `.map` 文件，再看编辑器有没有开启 `sourceMaps`。连上之后看调用栈：出现 `dist` 路径说明映射没生效，出现 `src` 路径说明正常。

最后看 `dist/` 是不是新的。改完代码没重新编译，断点会落在旧行号。先跑一次 `pnpm build`，再启动调试。

端口被占用时，启动会报 `EADDRINUSE: address already in use :::9229`。用 `lsof -i :9229` 找到旧进程，杀掉或换端口。

调试启动阶段时，用 `node --inspect-brk dist/main.js`。它会在第一行暂停，适合看哪个 Provider 先失败。普通 `--inspect` 启动太快，等你连上，错误已经打完了。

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

日志里带请求 ID，才能把一次请求的多行日志串起来。04 章会讲结构化日志和请求上下文。

条件断点和 Logpoint 也能减少反复启动。条件断点只在表达式为真时停下，适合循环里只盯一个值；Logpoint 不暂停，只往控制台打一行。条件表达式只做比较和判空，不要在里面查数据库或改状态。

## 生产环境的边界

不要在生产开放 9229。Inspector 能执行代码、读内存，等于把服务器交给了连上来的人。需要远程排查时，用 SSH 隧道把端口转发到本机：

```bash
ssh -L 9229:127.0.0.1:9229 user@host
```

排查完立刻关掉隧道。`launch.json` 里的远程地址、端口转发和 Auto Attach 都不该跟着代码提交。source map 也不要放在静态目录里，它可以上传到错误监控平台，但不该让所有人下载。

下一章进入模块、Provider 和依赖注入，把这一章用到的对象关系讲透。

<!-- chapter-nav:start -->
---

← [01.08 模块作用域、单例与循环依赖](08-模块作用域与循环依赖.md) · [本章目录](README.md) · [02.01 Provider 的 token 与四种写法](../02-核心概念/01-Provider的token与四种写法.md) →
<!-- chapter-nav:end -->
