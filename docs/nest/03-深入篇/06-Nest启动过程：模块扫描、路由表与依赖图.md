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

路由登记完成后，`init` 依次执行 `onModuleInit`、`onApplicationBootstrap` 等生命周期钩子，再真正绑定端口。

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
