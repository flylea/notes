# 第 2 章 创建第一个 NestJS 项目

学习 NestJS 之前，先要让一个真实项目在自己的电脑上启动。

这一章不讨论抽象用途，只完成四件事：确认 Node.js 和 pnpm，生成项目，启动监听端口，修改一条接口后再次请求。

跑通之后，终端里的每个文件才有明确作用。

## 准备可用的运行环境

NestJS 本身是一个 Node.js 库，所以先确认终端能运行 Node。
打开终端，在任意目录输入：

```bash
node --version
pnpm --version
```

两条命令分别询问 Node.js 和 pnpm 的版本。
本教程的示例环境使用 Node.js 26 LTS 和 pnpm 12。

版本号出现在终端第一行，说明命令可用。
如果提示 `node: command not found`，先安装 Node.js 26。
如果只缺少 `pnpm`，可以安装对应版本：

```bash
corepack enable
corepack prepare pnpm@12.28.0 --activate
```

`corepack enable` 让 Node 管理包管理器命令。
`corepack prepare` 指定 pnpm 版本。

这不是 NestJS 的步骤，而是项目运行前的环境准备。
版本不对时直接生成项目，CLI 可能在安装依赖或执行脚本时失败。

## 选择项目放在哪里

先查看当前绝对路径：

```bash
pwd
```

`pwd` 显示当前目录。
Windows 的 PowerShell 显示格式不同，但作用一样。

本教程把项目统一放在一个学习目录里，例如 `~/code/notes-apps`：

```bash
mkdir -p ~/code/notes-apps
cd ~/code/notes-apps
```

`mkdir -p` 创建目录；目录已经存在时不会报错。
`cd` 把当前终端位置切到该目录。
之后生成的源码、`node_modules` 和构建结果都会在它的子目录里。

不要把项目放进教程仓库的 Markdown 目录。
代码是正在运行的程序，文档是阅读材料，两类文件需要不同的构建和检查方式。

## 用 Nest CLI 生成项目

CLI 是命令工具，用来创建项目、生成模块，再调用编译器启动应用。
本教程固定 Nest CLI 12.1.0：

```bash
pnpm dlx @nestjs/cli@12.1.0 new meeting-api \
  --package-manager pnpm \
  --skip-tests \
  --no-observe \
  --skills none
```

这条命令分成四部分：

- `pnpm dlx` 临时下载并执行 CLI，不先装到全局环境；
- `new meeting-api` 创建名为 `meeting-api` 的项目；
- `--package-manager pnpm` 使用 pnpm 安装依赖；
- `--skip-tests` 跳过测试文件，本教程不把测试框架混进主线。

生成过程会读取模板、写入 `package.json`、安装依赖。
看到 `Successfully created project meeting-api` 后，进入项目：

```bash
cd meeting-api
pnpm exec nest --version
```

第二条命令运行项目锁定的 Nest CLI。
它会打印 `12.1.0`。

这里使用 `pnpm exec`，因为它执行项目依赖中的 CLI。
如果在项目外直接运行全局 `nest`，可能拿到另一个版本。

## 项目里每个入口做什么

项目生成后，最重要的文件只有几处：

```text
meeting-api/
├── package.json
├── pnpm-lock.yaml
├── tsconfig.json
├── nest-cli.json
└── src/
    ├── main.ts
    ├── app.module.ts
    ├── app.controller.ts
    └── app.service.ts
```

`package.json` 写脚本和依赖版本。
`pnpm-lock.yaml` 锁定实际安装版本，应当随源码提交。
`tsconfig.json` 决定 TypeScript 编译方式。
`nest-cli.json` 告诉 CLI 怎样查找源码、构建和启动。

`src/main.ts` 是程序入口。
它创建 Nest 应用并监听端口。

`src/app.module.ts` 是根模块。
NestJS 从它开始读取应用中的控制器和 Provider。

`src/app.controller.ts` 接收根路径请求。
`src/app.service.ts` 提供一个可以被控制器调用的方法。

这些文件名不是装饰。
修改 `main.ts` 改变进程怎样启动；修改模块改变容器有哪些对象；修改控制器改变 HTTP 入口。

## 启动开发进程

在 `meeting-api` 目录运行：

```bash
pnpm start:dev
```

`start:dev` 会启动 Nest CLI 的监听模式。
CLI 先编译 TypeScript，再执行编译后的入口文件。

终端应出现这些关键信息：

```text
[Nest] ... Starting Nest application...
[Nest] ... AppModule dependencies initialized
[Nest] ... Nest application successfully started
```

日志中的模块名说明应用已经从根模块完成装配。
最后一行的 `successfully started` 说明 `app.listen()` 已经完成。

此时终端会保持运行，后续请求继续写在这里的日志中。
不要关闭窗口，也不要把提示符还在等待误认为启动失败。

打开另一个终端请求根接口：

```bash
curl http://localhost:3000/
```

`curl` 发起一个 HTTP GET 请求。
`localhost` 指当前电脑，`3000` 是默认端口。

返回值是：

```text
Hello World!
```

这个字符串来自 `AppController` 调用的 `AppService`。
请求路径、控制器方法和可选的服务方法已经连接起来。

![项目启动后的执行顺序](../../assets/0102-1-startup-flow.svg)

*图 2-1：`pnpm start:dev` 先编译源码，再执行入口；应用完成装配后开始监听端口。*

## 修改接口并观察热重载

打开 `src/app.service.ts`，把返回值改成会议室列表：

```ts
import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getHello(): { message: string; rooms: string[] } {
    return {
      message: 'meeting api is ready',
      rooms: ['青松厅', '海风厅'],
    };
  }
}
```

方法名暂时仍叫 `getHello()`，但返回值从字符串变成了对象。
控制器不需要知道对象怎样序列化，它仍然只调用这个方法。

保存后，开发终端会重新编译并重启应用。
再次请求：

```bash
curl http://localhost:3000/
```

响应变成：

```json
{"message":"meeting api is ready","rooms":["青松厅","海风厅"]}
```

这次变化证明了三个关系：

1. TypeScript 源码先进入编译流程；
2. 修改后开发进程重新创建 Nest 应用；
3. 控制器返回的对象由 HTTP 适配器写成 JSON。

也说明当前项目每次请求都返回固定数组。
它还没有保存用户输入，也没有访问数据库。

## 端口、进程和构建结果

`main.ts` 中的 `app.listen(3000)` 让当前进程占用 3000 端口。
端口是操作系统分配给网络连接的编号。

启动第二个相同项目时，终端可能出现：

```text
Error: listen EADDRINUSE: address already in use :::3000
```

这表示另一个进程已经监听 3000。
先找到并停止原来的开发进程，或者临时改用另一个端口。

在 macOS 或 Linux 上查看占用进程：

```bash
lsof -i :3000
```

`-i :3000` 只筛选使用该端口的进程。
不要直接结束不认识的进程，先核对命令和项目目录。

编译产物默认放在 `dist/`。
它不是源码目录，下一次构建会覆盖。
阅读和修改代码时回到 `src/`，不要把修复写进 `dist/`。

![入口文件、根模块与功能模块](../../assets/0103-1-entry-module.svg)

*图 2-2：入口只负责启动；根模块登记应用，功能模块再把控制器和 Provider 组织在一起。*

## 出错时按哪一步检查

`pnpm start:dev` 没有启动时，先看第一条错误，不要只看最后的退出码。
TypeScript 编译错误会指出文件和行列，端口占用会指出地址。

浏览器或 `curl` 返回 `Connection refused`，表示没有进程监听这个地址。
先确认开发终端仍然运行，再确认请求端口与启动日志一致。

修改文件后没有变化，检查文件是否在 `src/` 下，以及开发进程是否已经退出。
如果是 Node 版本不满足要求，先升级到本教程基线，再重新安装依赖。

## 本章小结

现在你已经能创建 `meeting-api`，分清包配置、入口文件、根模块和控制器，并启动一个会响应请求的进程。

下一步要读懂生成文件之间的关系，以及 CLI 为什么能创建模块和启动构建。

## 参考链接

- [NestJS First Steps](https://docs.nestjs.com/first-steps)
- [NestJS CLI Usage](https://docs.nestjs.com/cli/usages)
- [Node.js Download](https://nodejs.org/)
- [pnpm Installation](https://pnpm.io/installation)
