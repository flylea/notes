# 第 3 章 读懂启动入口、CLI 与项目文件

## 用 CLI 添加一个业务模块

真实项目不会把所有代码继续放进 `AppModule`。

以会议室功能为例，可以在项目根目录依次生成模块、控制器和 Service：

```bash
pnpm exec nest generate module rooms --no-spec
pnpm exec nest generate controller rooms --no-spec
pnpm exec nest generate service rooms --no-spec
```

三条命令分别创建以下文件：

```text
src/rooms/rooms.module.ts
src/rooms/rooms.controller.ts
src/rooms/rooms.service.ts
```

`generate` 可以缩写为 `g`，例如 `pnpm exec nest g module rooms --no-spec`。

![入口文件与根模块的职责](../../assets/0103-1-entry-module.svg)

*图 3-1：`main.ts` 决定怎样启动应用，`AppModule` 决定容器中有哪些对象；两者不要混成一张配置清单。*

`module`、`controller` 和 `service` 是要生成的构件类型。

`rooms` 是文件名和默认类名的来源，CLI 会生成 `RoomsModule`、`RoomsController` 和 `RoomsService`。

`--no-spec` 只生成应用代码，不生成 `*.spec.ts`。

生成的模块还需要被 `AppModule` 导入，控制器和服务才会挂到应用上。

打开 `src/rooms/rooms.module.ts`，确认 `controllers` 和 `providers` 已经写入：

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

再在 `src/app.module.ts` 的 `imports` 中登记：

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

现在访问 `/rooms` 才有登记入口。

只创建了文件但没有导入模块时，NestJS 不会自动扫描整个磁盘寻找控制器。

另外，ESM 项目中的相对路径要保留 `.js` 后缀。

CLI 生成的文件如果因为目录 nesting 出现导入路径差异，以实际输出位置为准，不要复制另一层目录的写法。

## CLI 生成器有哪些构件

`nest generate` 接收的第一项是构件类型，第二项是名称或路径。

常用构件可以直接记成下表：

| 命令 | 生成的默认文件 | 什么时候使用 |
| --- | --- | --- |
| `nest g module rooms` | `rooms/rooms.module.ts` | 新建业务边界 |
| `nest g controller rooms` | `rooms/rooms.controller.ts` | 新建 HTTP 入口 |
| `nest g service rooms` | `rooms/rooms.service.ts` | 新建可注入业务类 |
| `nest g provider room-policy` | `room-policy.provider.ts` | 新建自定义 Provider |
| `nest g guard auth` | `auth.guard.ts` | 新建访问检查 |
| `nest g pipe trim` | `trim.pipe.ts` | 新建参数转换器 |
| `nest g interceptor timing` | `timing.interceptor.ts` | 新建响应或耗时处理 |
| `nest g filter http-exception` | `http-exception.filter.ts` | 新建异常处理器 |
| `nest g decorator public` | `public.decorator.ts` | 新建元数据装饰器 |
| `nest g middleware request-id` | `request-id.middleware.ts` | 新建原始请求中间件 |

这些缩写来自 CLI 的 schematics 定义，例如 `module` 可写成 `mo`，`controller` 可写成 `co`，`provider` 可写成 `pr`。

命令只负责生成文件和更新附近的模块元数据。

它不会替你决定业务边界、参数形状或异常状态码。

生成结果仍然要按模块导入关系审查一遍。

一次生成整套 REST 资源骨架时执行：

```bash
pnpm exec nest generate resource rooms \
  --type rest \
  --no-spec \
  --no-interactive
```

`resource` 会同时创建 Module、Controller、Service 以及默认 CRUD 方法，适合用来观察标准分层。

`--type rest` 指定 HTTP 资源，不生成 GraphQL 或微服务模板。

`--no-spec` 跳过测试文件，保持教程主线简单。

`--no-interactive` 让 CLI 直接采用默认值，便于在终端重复执行。

执行前先用 `--dry-run` 看计划写入哪些文件：

```bash
pnpm exec nest generate resource rooms \
  --type rest \
  --no-spec \
  --no-interactive \
  --dry-run
```

`--dry-run` 只打印将要创建、更新和跳过的路径，不落盘。

确认路径不会覆盖现有模块后，再去掉该参数执行。

如果项目采用按领域分目录的结构，可以把相对 `sourceRoot` 的路径放在名称后面：

```bash
pnpm exec nest generate service bookings modules/bookings \
  --flat \
  --no-spec
```

`modules/bookings` 是 CLI 的位置参数，不是 `--path` 选项。

路径相对于 `nest-cli.json` 中的 `sourceRoot`，这里默认是 `src`。

`--flat` 避免再创建一层 `bookings/` 子目录，最终文件位于 `src/modules/bookings/bookings.service.ts`。

不加 `--flat` 时，CLI 会把服务放进同名子目录。

`--skip-import` 跳过自动向模块登记生成物，适合你需要手工整理模块边界的情况。

这些选项不会改变 NestJS 的运行时规则。

最后生效的仍然是 `@Module()`、控制器装饰器和 Provider token。

## 不启动 HTTP 服务时也能使用 NestJS

定时任务、一次性数据修复脚本和后台 Worker 不需要监听端口，但仍希望复用模块、依赖注入和 Service。

入口这样写：

```ts
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { RoomsService } from './modules/rooms/rooms.service.js';

const context = await NestFactory.createApplicationContext(AppModule);

try {
  const rooms = context.get(RoomsService);
  const available = await rooms.list('available');
  console.log(`可用会议室数量：${available.length}`);
} finally {
  await context.close();
}
```

`createApplicationContext` 会读取根模块并创建依赖图。

它不会创建 HTTP 适配器，也不会监听端口。

`context.get(RoomsService)` 按 token 取出已经由容器创建的单例。

`context.close()` 触发销毁钩子，让数据库连接池等资源有机会释放。

`try / finally` 保证脚本抛错时也能执行关闭逻辑。

这里的 `context` 不是 HTTP 应用实例。

它没有 `listen()`、`setGlobalPrefix()` 这类 HTTP 配置能力。

把同一套 Service 放进独立入口，业务规则不必为了命令行任务再复制一份。

后台 Worker 接入 Redis 或队列后也可以沿用这个入口。

## 启动选项怎样改变应用

`NestFactory.create` 的第二个参数传适配器时，第三个参数可以继续传应用选项：

```ts
const app = await NestFactory.create(AppModule, new NodeAdapter(), {
  routeConflictPolicy: {
    duplicate: 'error',
    shadow: 'warn',
  },
  abortOnError: false,
});
```

`NodeAdapter` 的路由器本身按具体程度匹配路径。

字面路径优先于参数路径，参数路径优先于通配符，因此不需要再用 `routeResolutionStrategy` 改变注册顺序。

`routeResolutionStrategy` 主要用于对顺序敏感的 Express 适配器；在 `NodeAdapter` 和 Fastify 适配器上，`'specificity'` 不会改变匹配结果。

`routeConflictPolicy.duplicate: 'error'` 会在启动阶段拒绝重复的“方法、路径、主机和版本”组合，三种适配器都支持它。

`routeConflictPolicy.shadow: 'warn'` 在 `NodeAdapter` 上只会报告仅参数名不同的重叠路径，例如 `/rooms/:id` 和 `/rooms/:roomId`。

在按注册顺序匹配的 Express 适配器上，`shadow` 还能发现 `/rooms/available` 与 `/rooms/:id` 这种具体路径被参数路径遮住的情况。

策略值默认是 `'off'`，设为 `'error'` 时，NestJS 会在 `app.init()` 或 `app.listen()` 阶段把全部冲突汇总成 `RouteConflictException`。

这些策略把路由冲突提前到启动阶段暴露。

它们不能替代清晰的路由设计和接口边界。

`abortOnError: false` 让启动装配失败时抛出异常，而不是直接结束进程。

应用选项应与运行环境匹配，不需要把所有可选项一次性打开。

在 `main.ts` 里创建应用后，还可以通过 `app.get()` 取得容器中的实例：

```ts
import { ConfigService } from '@nestjs/config';

const app = await NestFactory.create(AppModule, new NodeAdapter());
const config = app.get(ConfigService);
console.log(config.get<string>('environment'));
```

`app.get()` 适合入口层读取配置、获取日志器或注册需要实例的全局组件。

业务类之间仍应通过构造器注入协作。

在业务方法里频繁调用 `app.get()` 会隐藏依赖，也会让对象难以独立复用。

## 一次请求在容器中的经过

![请求从控制器进入服务](../../assets/01-request-mainline.png)

*图 3-2：入口文件只启动容器；真正处理请求的是根模块所登记的功能模块中的控制器和服务。*

把最小请求写成一条调用链：

```text
GET /
  -> NodeAdapter 接收 HTTP 请求
  -> 路由匹配 AppController.getHello
  -> 容器已经提供 AppController 实例
  -> AppController 调用注入的 AppService
  -> getHello() 返回字符串
  -> Nest 根据返回值生成响应
```

这条主线里只有两个业务类，却已经包含了 NestJS 的三个核心对象模型：

- 控制器负责“哪个 HTTP 请求进入哪个方法”；
- Provider 负责“谁创建可复用的对象”；
- 模块负责“这些对象属于哪个作用域，哪些对象可以被其他模块使用”。

请求进入控制器之前，NestJS 还可以依次经过中间件、守卫、拦截器和管道。

控制器返回之后，拦截器还能变换返回值，异常过滤器可以接管抛出的异常。

这些扩展点不是每章各自孤立的功能，它们都围绕同一条请求处理链工作。

## 本章小结

读完并跑过本章示例后，你应该能从入口文件追到根模块，分清 CLI、源码和构建产物的作用。

需要记住的边界是：`dist` 是构建结果，不应直接修改。


## 参考链接

- [NestJS Documentation](https://docs.nestjs.com/)
- [NestJS First Steps](https://docs.nestjs.com/first-steps)
- [NestJS Controllers](https://docs.nestjs.com/controllers)
- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Modules](https://docs.nestjs.com/modules)
- [NestJS CLI Usages](https://docs.nestjs.com/cli/usages)
- [NestJS Standalone Applications](https://docs.nestjs.com/standalone-applications)
- [@nestjs/platform-node](https://github.com/nestjs/nest/tree/master/packages/platform-node)
