# Nest 启动过程：模块扫描、路由表与依赖图

运行 `pnpm start:dev` 后，终端先打印几行 Nest 启动日志，最后才出现监听端口的提示。

如果 Provider 少了模块导出，进程会在打印监听提示之前退出。

如果路由写错了路径，进程照常启动，只有请求进来时才看到 `404`。

这两类问题的出现位置不同，因为启动过程分成几个有先后顺序的阶段。

跟着 `src/main.ts` 的执行顺序走一遍，就能知道每个阶段读了哪些元数据、做了哪些检查。

![Nest 应用启动分为创建容器、配置应用、监听端口三个阶段](../assets/0506-1-bootstrap-stages.svg)

*图 1：`NestFactory.create` 完成扫描与实例化，`listen` 内部的 `init` 才登记路由并触发启动钩子。*

## 从 main.ts 到容器创建

项目的入口文件先创建应用，再设置全局前缀和中间件，最后监听端口。

```ts
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());

app.setGlobalPrefix('api');
app.use(requestIdMiddleware);
app.useGlobalPipes(new StandardSchemaValidationPipe());

await app.listen(Number(process.env.PORT ?? 3000));
```

上面这段结构来自 `src/main.ts`，省略了 CORS、Swagger 和配置读取等细节。

第一行的 `NestFactory.create` 不只创建一个空壳对象，它在返回之前就完成了模块扫描和依赖实例化。

在 `@nestjs/core` 的 `NestFactory.initialize` 里可以看到它创建的四个核心对象：

```ts
const injector = new Injector();
const instanceLoader = new InstanceLoader(container, injector, graphInspector);
const metadataScanner = new MetadataScanner();
const dependenciesScanner = new DependenciesScanner(container, metadataScanner, graphInspector, config);

await dependenciesScanner.scan(await this.toRootModule(module));
await instanceLoader.createInstancesOfDependencies();
dependenciesScanner.applyApplicationProviders();
```

上面这段摘自 `NestFactory.initialize` 的源码，省略了异常捕获和诊断参数。

`DependenciesScanner` 负责读模块和装饰器元数据，把发现的类放进容器。

`InstanceLoader` 负责按依赖顺序创建对象，并调用构造器完成注入。

`applyApplicationProviders` 把 `APP_GUARD`、`APP_INTERCEPTOR`、`APP_FILTER` 这些全局增强器登记到应用配置。

项目 `AppModule` 里的三个 `provide: APP_*` 正是在这一步生效。

## 模块扫描沿着 imports 递归进行

扫描从 `AppModule` 开始，读取 `@Module` 装饰器写入的四个属性。

```ts
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), RoomsModule, BookingsModule],
  controllers: [AppController],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
  ],
})
export class AppModule {}
```

上面的 `imports` 里的每个模块都会被递归扫描，直到没有新的模块出现。

同一个模块类被多个模块导入时，容器只保留一份模块实例，不会重复创建。

扫描每个模块时，`controllers` 列表里的类被登记为路由控制器，`providers` 列表里的类被登记为可注入对象。

`exports` 列表决定哪些 Provider 可以被其他模块使用，导入模块不等于自动获得它的全部 Provider。

`@Global()` 标记的模块只注册一次，它的导出项对整个应用可见，项目里的 `DatabaseModule` 和 `ConfigModule` 都属于这一类。

扫描结束后，容器里有一张模块表、一张 Provider 表和一张控制器表，它们就是后续工作的基础。

## 依赖图决定实例创建顺序

`InstanceLoader.createInstancesOfDependencies` 遍历每个 Provider，逐个创建实例。

创建 `RoomsService` 之前，容器先看它的构造器参数。

`@Inject(PRISMA)` 指向的数据库客户端已经由 `DatabaseModule` 提供，于是直接使用。

如果参数指向另一个服务，而那个服务还没有创建，容器会先创建被依赖的对象，再回到当前对象。

这一层一层“谁需要谁”的关系就是依赖图。

依赖图里有环时，`forwardRef` 或重构服务边界就是下一阶段要讲的处理办法。

依赖图里缺节点时，启动直接失败，报错以 `Nest can't resolve dependencies of the` 开头。

报错里会写出缺失依赖的参数下标和所属模块，按这两个位置去查最快。

## 路由表由三部分拼成

`await app.listen(port)` 第一次调用时会先执行 `app.init()`。

`init` 初始化 HTTP 适配器，挂载解析中间件，调用 `registerModules` 安装中间件配置，再调用 `registerRouter` 登记业务路由。

`registerRouter` 里的路由解析器会读取控制器和方法的元数据。

最终路径由三段拼起来：全局前缀 `api`、控制器上的 `rooms`、方法上的路径。

![全局前缀、控制器路径和方法路径拼成路由表中的每一项](../assets/0506-2-route-table.svg)

*图 2：`registerRouter` 把三段路径与 HTTP 方法组合，得到请求匹配时使用的路由表。*

对照 `rooms.controller.ts`，可以算出五个路由在表里的样子。

| HTTP 方法 | 完整路径 | 对应的控制器方法 |
| --- | --- | --- |
| `GET` | `/api/rooms` | `findAll` |
| `GET` | `/api/rooms/:id` | `findOne` |
| `POST` | `/api/rooms` | `create` |
| `PATCH` | `/api/rooms/:id` | `update` |
| `DELETE` | `/api/rooms/:id` | `remove` |

同一个路径可以登记多个 HTTP 方法，请求进来后先按方法和路径匹配。

路径里的 `:id` 是占位符，匹配到的值会存进请求参数表，交给 `@Param('id')` 读取。

`NodeAdapter` 的路由按具体程度匹配，不按注册顺序匹配，所以静态路径不会被 `:id` 抢走。

路由登记完成后，`init` 依次执行 `onModuleInit`、`onApplicationBootstrap` 等生命周期钩子，再绑定端口。

所以看到“Nest application successfully started”时，路由表已经建好，端口也开始接收连接。

## 全局配置必须写在 listen 之前

`setGlobalPrefix`、`useGlobalPipes`、`enableCors` 这些调用只是把配置写进 `ApplicationConfig` 或适配器。

`registerRouter` 在 `init` 阶段读取这些配置，再生成最终路由和全局管道。

把 `app.setGlobalPrefix('api')` 挪到 `await app.listen(...)` 之后，配置写入太晚，路由已经按旧规则登记完成。

请求 `/api/rooms` 会得到 `404`，而 `/rooms` 反而能访问。

恢复办法是把全局配置全部移到 `listen` 之前，并重启应用。

源码里的模块导入、全局中间件注册也遵循同样原则，都要在 `listen` 之前完成。

## 常见失败与恢复

启动日志停在依赖解析阶段，先看报错里缺失的 token 和所属模块。

检查该 Provider 是否写在所属模块的 `providers` 里，以及所属模块是否导出、当前模块是否导入。

如果报错里出现 `Object` 或 `Function`，回到依赖注入的 token 检查：参数类型是不是接口，导入是不是用了 `type`。

端口正常监听但请求返回 `404`，按三步检查路由。

第一步看 `RoomsModule` 的 `controllers` 是否包含 `RoomsController`。

第二步看 `AppModule` 的 `imports` 是否包含 `RoomsModule`。

第三步用 `curl -i http://localhost:3000/api/rooms` 对比完整路径，确认请求里的前缀、拼写、大小写和控制器的 `@Controller('rooms')` 一致。

`NodeAdapter` 的路径区分大小写，`/api/Rooms` 和 `/api/rooms` 不是同一条路由。

修改模块或控制器后重启进程，再执行同一条 `curl` 命令确认状态码变成 `200`。

## 参考拆解：调试 Nest 源码观察启动与调用

前面我们学过如何调试 Nest 项目，那如何调试 Nest 源码呢？

有的同学说，调试 Nest 项目的时候，调用栈里不就有源码部分么？

其实不是的，这部分是编译后的代码：

![图 3](../assets/nest-ref/a4e2a29fd2b6.png)

*图 3：参考教程中与“其实不是的，这部分是编译后的代码：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dc2bacca10b44fabb6a48e83ae6636fb~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1200&h=650&s=130898&e=png&b=29292a)。*

![图 4](../assets/nest-ref/5dee52128562.png)

*图 4：参考教程中与“其实不是的，这部分是编译后的代码：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8bf49198bf7242a09fd50641f901ec2a~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2316&h=1060&s=447155&e=png&b=1f1f1f)。*

我们新建个 Nest 项目：

```bash
nest new debug-nest-source
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

![图 5](../assets/nest-ref/351a9133bb68.png)

*图 5：参考教程中与“我们新建个 Nest 项目：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9d41d5bfd38849aab63b4924548e298d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=896&h=636&s=269487&e=png&b=010101)。*

点击 debug 面板的 create a launch.json file 按钮：

![图 6](../assets/nest-ref/acba2b84edd9.png)

*图 6：参考教程中与“点击 debug 面板的 create a launch.json file…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/29487c1eaef442cabe547842ee396993~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=722&h=618&s=70481&e=png&b=191919)。*

输入 npm，选择 launch via npm，创建一个调试 npm scripts 的配置：

![图 7](../assets/nest-ref/33a645da2b64.gif)

*图 7：参考教程中与“输入 npm，选择 launch via npm，创建一个调试 npm sc…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a58c3a71d99f4627b5d046366dffad52~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1146&h=774&s=411894&e=gif&f=27&b=222222)。*

改为这样：

```json
{
    "name": "Launch via NPM",
    "request": "launch",
    "runtimeArgs": [
        "run-script",
        "start:dev"
    ],
    "runtimeExecutable": "npm",
    "console": "integratedTerminal",
    "skipFiles": [
        "<node_internals>/**"
    ],
    "type": "node"
}
```

这段配置或请求示例说明了当前步骤使用的数据形状和字段含义。

这个就是跑 npm run start:dev 的调试配置。

指定 console 为 integratedTerminal，这样日志会输出在 terminal。

不然，日志会输出在 debug console。

颜色等都不一样：

![图 8](../assets/nest-ref/0912a88ad8ed.png)

*图 8：参考教程中与“不然，日志会输出在 debug console。颜色等都不一样：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7ca1d191d02a4a038e1f0f8a0ac7ace1~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=898&h=306&s=45124&e=png&b=181818)。*

在 AppController 的 getHello 打个断点：

![图 9](../assets/nest-ref/febcdd6488d3.png)

*图 9：参考教程中与“在 AppController 的 getHello 打个断点：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/174028b51d744df5b0b7ddd2a54486b2~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=908&h=582&s=102402&e=png&b=1f1f1f)。*

点击 debug 启动：

![图 10](../assets/nest-ref/778e08eaf476.gif)

*图 10：参考教程中与“点击 debug 启动：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/766932185fd94fa5ba6c15afd69ece47~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2088&h=1334&s=585171&e=gif&f=34&b=1b1b1b)。*

然后浏览器重新访问 http://localhost:3000

这时候代码就会在断点处断住：

![图 11](../assets/nest-ref/3dc90f777550.png)

*图 11：参考教程中与“这时候代码就会在断点处断住：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f967d940585c4b14a9a2831babc1e1bb~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1936&h=1120&s=350562&e=png&b=1b1b1b)。*

这样就可以断点调试 Nest 项目了。

但如果想调试源码，还需要再做一步：

因为现在调用栈里的 Nest 源码部分都是编译后的：

![图 12](../assets/nest-ref/a4e2a29fd2b6.png)

*图 12：参考教程中与“因为现在调用栈里的 Nest 源码部分都是编译后的：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dc2bacca10b44fabb6a48e83ae6636fb~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1200&h=650&s=130898&e=png&b=29292a)。*

![图 13](../assets/nest-ref/5dee52128562.png)

*图 13：参考教程中与“因为现在调用栈里的 Nest 源码部分都是编译后的：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8bf49198bf7242a09fd50641f901ec2a~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2316&h=1060&s=447155&e=png&b=1f1f1f)。*

我们想调试 Nest 的 ts 源码，这就需要用到 sourcemap 了。

用 npm install 下载的包没有 sourcemap 的代码，想要 sourcemap，需要自己 build 源码。

把 Nest 项目下载下来，并安装依赖（加个 --depth=1 是下载单 commit，--single-branch 是下载单个分支，这样速度会快很多）：

```bash
git clone --depth=1 --single-branch https://github.com/nestjs/nest
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

build 下：
```bash
npm install
npm run build
```

上面的命令按当前步骤执行，观察终端或服务打印的信息是否与下文说明一致。

会在 node_modules/@nestjs 下生成编译后的代码。

看下 npm scripts：

![图 14](../assets/nest-ref/439222906ca9.png)

*图 14：参考教程中与“看下 npm scripts：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0d489d0306b648aba18e3cb3a5bb4d84~tplv-k3u1fbpfcp-watermark.image?)。*

![图 15](../assets/nest-ref/ba075fdeab24.png)

*图 15：参考教程中与“看下 npm scripts：”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/74e417c52bd849bc86bed2bcf9277dde~tplv-k3u1fbpfcp-watermark.image?)。*

可以看到它做的事情就是 tsc 编译代码，然后把编译后的文件移动到 node_modules/@nestjs 目录下。

move 的具体实现可以看 tools/gulp/tasks/move.ts 的代码：

![图 16](../assets/nest-ref/c93badbc3cd9.png)

*图 16：参考教程中与“move 的具体实现可以看 tools/gulp/tasks/move.ts…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bfedccfc74e3406fae4b16bed4e6c2c4~tplv-k3u1fbpfcp-watermark.image?)。*

所以，执行 npm run build，你就会在 node_modules/@nestjs 下看到这样的代码：

![图 17](../assets/nest-ref/c55fae1b5f0d.png)

*图 17：参考教程中与“所以，执行 npm run build，你就会在 node_modules/…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f4d8cee11f2c43bfa2c1ef43309d1f26~tplv-k3u1fbpfcp-watermark.image?)。*

只包含了 js 和 ts，没有 sourcemap：

![图 18](../assets/nest-ref/413b6c98100a.png)

*图 18：参考教程中与“只包含了 js 和 ts，没有 sourcemap：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/79e9d0095df14da5a87825a47863a9d6~tplv-k3u1fbpfcp-watermark.image?)。*

生成 sourcemap 需要改下 tsc 编译配置，也就是 packages/tsconfig.build.json 文件：

![图 19](../assets/nest-ref/381e03beaf46.png)

*图 19：参考教程中与“生成 sourcemap 需要改下 tsc 编译配置，也就是 package…”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/be584d47dc08439989bcb5a168ebeefe~tplv-k3u1fbpfcp-watermark.image?)。*

设置 sourceMap 为 true 也就是生成 sourcemap，但默认的 sourcemap 里不包含内联的源码，也就是 sourcesContent 部分，需要设置 inlineSources 来包含。

再次执行 npm run build，就会生成带有 sourcemap 的代码：

![图 20](../assets/nest-ref/7ba75b45f4da.png)

*图 20：参考教程中与“再次执行 npm run build，就会生成带有 sourcemap 的代…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d988797ac7ea4b028eab5101fe79da36~tplv-k3u1fbpfcp-watermark.image?)。*

并且 sourcemap 是内联了源码的：

![图 21](../assets/nest-ref/6da69b4d5ed6.png)

*图 21：参考教程中与“并且 sourcemap 是内联了源码的：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ea66020f83e34f03ae1325b6a94d05a1~tplv-k3u1fbpfcp-watermark.image?)。*

然后我们跑一下 Nest 的项目，直接跑 samples 目录下的项目即可，这是 Nest 内置的一些案例项目：

![图 22](../assets/nest-ref/0d5d62b94855.png)

*图 22：参考教程中与“然后我们跑一下 Nest 的项目，直接跑 samples 目录下的项目即可，…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/903e5b83481846d883771b742d7d6160~tplv-k3u1fbpfcp-watermark.image?)。*

进入 01-cats-app 目录，安装依赖

```bash
npm install
```

然后把根目录 node_modules 下生成的代码覆盖下 cats 项目的 node_modules 下的代码：

![图 23](../assets/nest-ref/5636dd3e1e1c.png)

*图 23：参考教程中与“然后把根目录 node_modules 下生成的代码覆盖下 cats 项目的…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a247da392ce04a8bb5337cdc163faff6~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1408&h=816&s=366457&e=png&b=fcfbfb)。*

![图 24](../assets/nest-ref/a50e02bcc583.png)

*图 24：参考教程中与“然后把根目录 node_modules 下生成的代码覆盖下 cats 项目的…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/48106b06653a4e39985d6a087bbbf586~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1420&h=722&s=355032&e=png&b=f5f3f2)。*

创建一个调试配置：

![图 25](../assets/nest-ref/acba2b84edd9.png)

*图 25：参考教程中与“创建一个调试配置：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/29487c1eaef442cabe547842ee396993~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=722&h=618&s=70481&e=png&b=191919)。*

改成这样：

![图 26](../assets/nest-ref/151e20e356f0.png)

*图 26：参考教程中与“改成这样：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0afe8030d89546d9866d5c4d9cebf7ac~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=970&h=816&s=113822&e=png&b=1f1f1f)。*

```json
{
    "name": "调试 nest 源码",
    "request": "launch",
    "runtimeArgs": [
        "run-script",
        "start:dev"
    ],
    "runtimeExecutable": "npm",
    "console": "integratedTerminal",
    "cwd": "${workspaceFolder}/sample/01-cats-app/",
    "resolveSourceMapLocations": [
        "${workspaceFolder}/**",
        // "!**/node_modules/**"
    ],
    "skipFiles": [
        "<node_internals>/**"
    ],
    "type": "node"
}
```

指定 cwd 为那个项目的目录，也就是在那个目录下执行 npm run start:dev。

resolveSourceMapLocations 是从哪里找 sourcemap，默认排除掉了 node_modules，我们把它去掉。

在 sample/01-cats-app 的 src/cats/cats.controller.ts 打个断点：

![图 27](../assets/nest-ref/a7a3926bb665.png)

*图 27：参考教程中与“在 sample/01-cats-app 的 src/cats/cats.c…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8b5811867a9348a4b4ebc7215467ec53~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1476&h=748&s=193932&e=png&b=1d1d1d)。*

然后点击 debug 调试：

![图 28](../assets/nest-ref/3e5a0ba9acbd.png)

*图 28：参考教程中与“然后点击 debug 调试：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8948726d03ee4de49cfe09848a069ca4~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1888&h=1476&s=474869&e=png&b=1a1a1a)。*

如果提示端口被占用，你需要先 kill 掉之前的进程再跑：

![图 29](../assets/nest-ref/886b7a0b4512.png)

*图 29：参考教程中与“如果提示端口被占用，你需要先 kill 掉之前的进程再跑：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/999f5d949a5346e7bcd09aeca3f934e2~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1334&h=184&s=57323&e=png&b=181818)。*

![图 30](../assets/nest-ref/b9afb04efbdc.png)

*图 30：参考教程中与“如果提示端口被占用，你需要先 kill 掉之前的进程再跑：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ba62f9b397944abab96f8d539a7d1a5b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=646&h=466&s=79681&e=png&b=191919)。*

浏览器访问 http://localhost:3000/cats

断住之后你看下调用栈：

![图 31](../assets/nest-ref/dde4720eb6fe.png)

*图 31：参考教程中与“断住之后你看下调用栈：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/215301ff39224b57a11c4f7956292b1c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2104&h=1198&s=558249&e=png&b=1a1a1a)。*

这时候 sourcemap 就生效了，可以看到调用栈中的就是 Nest 的 ts 源码。

这样就可以调试 Nest 源码了。

比如我们看下 Nest 的 AOP 部分的源码：

点击这个调用栈：

![图 32](../assets/nest-ref/8db0386888be.png)

*图 32：参考教程中与“点击这个调用栈：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/16875e97dd234dad83f4e704b5889638~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=2318&h=844&s=432529&e=png&b=1d1d1d)。*

可以看到它先创建了所有的 pipes、interceptors、guards 的实例，然后封装了调用 pipe 和 guard 的函数：

![图 33](../assets/nest-ref/ffe2a3641860.png)

*图 33：参考教程中与“可以看到它先创建了所有的 pipes、interceptors、guards…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/3d0ee28fc8bc44d7a79c782afa0feba7~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1012&h=1062&s=143708&e=png&b=1f1f1f)。*

下面调用 hander 的时候，先调用 guard、再调用 interceptor，然后调用 handler，并且 handler 里会先用 pipe 处理参数：

![图 34](../assets/nest-ref/0e1bb02696a5.png)

*图 34：参考教程中与“下面调用 hander 的时候，先调用 guard、再调用 intercep…”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/aa5b7dd0493342e19b16c114b74e91f3~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1110&h=828&s=163438&e=png&b=1f1f1f)。*

![图 35](../assets/nest-ref/0c020024a799.png)

*图 35：参考教程中与“下面调用 hander 的时候，先调用 guard、再调用 intercep…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/448b1b43372f4c9890b845d0a8c56305~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=990&h=400&s=74698&e=png&b=202020)。*

这就是 AOP 机制的源码。

而如果你想在你的项目里调试 Nest 源码，只要把 node_modules/@nestjs 覆盖你项目下那个就好了。

## 本章小结

`NestFactory.create` 扫描模块、登记 Provider 与控制器、创建实例并解析构造器依赖。

`app.listen` 内部的 `init` 负责初始化适配器、挂载中间件、生成路由表和触发生命周期钩子。

依赖错误在监听端口前暴露，路由错误要等请求到达才暴露，两类问题的排查顺序不同。

下一篇打开 Provider 表，看容器怎样用 token 在模块之间查找依赖，以及同一个 token 的几种配方怎样解析。

## 参考链接

- [NestJS: Modules](https://docs.nestjs.com/modules)
- [NestJS: Controllers](https://docs.nestjs.com/controllers)
- [NestJS: First steps](https://docs.nestjs.com/first-steps)
- [NestJS: Global prefix](https://docs.nestjs.com/faq/global-prefix)
