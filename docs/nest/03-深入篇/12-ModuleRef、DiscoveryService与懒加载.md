# ModuleRef、DiscoveryService 与懒加载

构造器注入在写代码时就知道需要哪个类，容器也只在启动时创建一次对象。

有些需求做不到这一点：运行时才决定调用哪个导出器，或者要收集所有带某个标记的插件。

还有些功能模块很大，但一个月用不了几次，不想在启动时一起加载。

Nest 分别用 `ModuleRef`、`DiscoveryService` 和 `LazyModuleLoader` 应付这三种情况。

这一章看它们各自能做什么、从哪里拿对象，以及为什么不能拿它们代替正常的依赖注入。

![ModuleRef 的 get、resolve、create 与 each 选项各自的用途](../assets/0512-1-module-ref-actions.svg)

*图 1：单例用 `get`，带作用域的用 `resolve`，未登记的类用 `create`，收集多份实现用 `each: true`。*

## ModuleRef 是当前模块的查找入口

`ModuleRef` 由 `@nestjs/core` 提供，任何 Provider 都可以直接注入它。

它默认只在自己的宿主模块里查找 token，对应选项 `strict` 的默认值为 `true`。

```ts
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

@Injectable()
export class ReportFacade {
  constructor(private readonly moduleRef: ModuleRef) {}

  exportNow(): void {
    const exporter = this.moduleRef.get(ReportExporter);
    exporter.run();
  }
}
```

上面这段代码在 `ReportFacade` 所属模块里查找 `ReportExporter`，找不到就抛出异常。

`ReportExporter` 如果是写在另一个模块里的单例，当前模块需要导入它。

不想通过模块导入也可以显式传 `{ strict: false }`，让查找范围扩大到整个应用。

```ts
const exporter = this.moduleRef.get(ReportExporter, { strict: false });
```

上面的写法适合工具类、全局注册表这类在所有模块都能用的单例。

传 `{ each: true }` 时返回数组，里面是每个模块里登记在同一个 token 下的实例。

这个选项常用来收集多个实现同一接口的插件，后面自己写插件注册表时可以用到。

## 带作用域的实例要用 resolve

`ModuleRef.get` 只能取已经存在于应用级缓存里的单例。

对 `Scope.REQUEST` 或 `Scope.TRANSIENT` 的 Provider 调用 `get`，Nest 会直接抛错。

错误消息是：

```text
RequestContextService is marked as a scoped provider.
Request and transient-scoped providers can't be used in combination with "get()" method.
Please, use "resolve()" instead.
```

这条错误指出了替代方法：改用 `resolve`。

```ts
const context = await this.moduleRef.resolve(RequestContextService);
```

上面的调用会为当前解析创建一个新的上下文实例，并返回 Promise。

连续调用两次 `resolve` 默认各自产生新的实例，因为每次都会生成新的 `contextId`。

把第一次得到的 `contextId` 传给第二次调用，就能让两次拿到同一个实例。

`resolve` 也可以用于单例，它同样会返回单例缓存里的实例。

如果只是想临时创建一个没有登记过的类，用 `create`。

```ts
const task = await this.moduleRef.create(OneOffExportTask);
```

上面创建出来的对象不写入容器缓存，用完就被垃圾回收。

它仍然会解析构造器依赖，但依赖必须能在当前模块作用域里找到。

## DiscoveryService 扫描已经登记的 Provider 和控制器

`DiscoveryService` 不创建对象，它把容器里已经登记的 Provider 和控制器包装对象列出来。

使用前要在当前模块的 `imports` 里加入 `DiscoveryModule`。

```ts
import { Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';

@Module({
  imports: [DiscoveryModule],
  providers: [ResourceRegistry],
})
export class RegistryModule {}
```

这段配置让 `ResourceRegistry` 可以注入 `DiscoveryService`。

`DiscoveryService.createDecorator()` 会生成一个带 `KEY` 属性的装饰器。

```ts
import { DiscoveryService } from '@nestjs/core';

export const ReportedResource = DiscoveryService.createDecorator<{ label: string }>();
```

生成的装饰器还是一个元数据装饰器，用法和 `SetMetadata` 类似，额外带了查询用的 `KEY`。

```ts
@ReportedResource({ label: '会议室' })
@Injectable()
export class RoomsService {}
```

这段代码这样处理后，`RoomsService` 就被打上了可被发现的标记。

在注册表服务的 `onModuleInit` 里扫描所有带标记的 Provider。

```ts
@Injectable()
export class ResourceRegistry implements OnModuleInit {
  resources: Array<{ label: string; instance: unknown }> = [];

  constructor(private readonly discovery: DiscoveryService) {}

  onModuleInit(): void {
    const providers = this.discovery.getProviders({
      metadataKey: ReportedResource.KEY,
    });
    this.resources = providers
      .filter((wrapper) => wrapper.instance !== undefined)
      .map((wrapper) => ({
        label: this.discovery.getMetadataByDecorator(ReportedResource, wrapper)?.label ?? '',
        instance: wrapper.instance,
      }));
  }
}
```

这段代码在模块初始化完成后运行，拿到的是包装了实例和元数据的 `InstanceWrapper`。

`getMetadataByDecorator` 按装饰器读取元数据，`wrapper.instance` 才是 Provider 对象。

`onModuleInit` 的时机比构造器晚，所以能保证要扫描的对象已经创建。

除了 `getProviders`，还有 `getControllers`，返回值同样是包装对象数组。

![DiscoveryService 扫描元数据，LazyModuleLoader 按需加载模块](../assets/0512-2-discovery-and-lazy.svg)

*图 2：DiscoveryService 读取已登记的对象用于插件注册表，LazyModuleLoader 把不常用的模块推迟到第一次使用时。*

## LazyModuleLoader 按需加载模块

`LazyModuleLoader` 同样来自 `@nestjs/core`，用它可以等到需要时才扫描和初始化一个模块。

```ts
import { Injectable } from '@nestjs/common';
import { LazyModuleLoader } from '@nestjs/core';

@Injectable()
export class ReportsFacade {
  constructor(private readonly lazyLoader: LazyModuleLoader) {}

  async generate(): Promise<Report> {
    const moduleRef = await this.lazyLoader.load(
      () => import('./reports/reports.module.js').then((m) => m.ReportsModule),
    );
    const reports = moduleRef.get(ReportsService);
    return reports.generate();
  }
}
```

这段代码里的动态 `import()` 把报表模块的文件加载推迟到了第一次调用 `generate` 的时候。

`load` 返回这个懒加载模块自己的 `ModuleRef`，接着用 `get` 取出其中的 `ReportsService`。

`ReportsModule` 不能被入口模块用静态 `import` 直接放进 `imports`，否则它启动时就加载了，失去延迟意义。

适合懒加载的是导出报表、管理后台、批量修复工具这类访问频率低、依赖较重的功能。

高频接口不适合懒加载，第一次请求会额外承担模块初始化的耗时。

## 常见失败与恢复

注入 `DiscoveryService` 时报 `Nest can't resolve dependencies`，检查当前模块有没有导入 `DiscoveryModule`。

`getProviders` 返回空数组时，先确认装饰器写在 Provider 类上并且该类确实被某个模块登记。

在构造器里扫描时，部分 Provider 还没有创建，扫描方法放到 `onModuleInit` 或 `onApplicationBootstrap` 更稳妥。

调用 `moduleRef.get` 报 `... is marked as a scoped provider`，按错误提示改用 `await moduleRef.resolve(...)`。

需要同一个请求内多次解析得到同一个对象时，把第一次的 `contextId` 存下来传给后续 `resolve` 调用。

懒加载报 `ERR_MODULE_NOT_FOUND`，检查动态 `import` 的路径和 `.js` 后缀是否与编译后的文件对应。

## 用 DiscoveryService 在启动时检查路由归属

下面这个启动钩子用它列出已登记的控制器，帮助我们确认模块有没有被正确导入。

```ts
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { DiscoveryService, MetadataScanner } from '@nestjs/core';

@Injectable()
export class RouteAuditService implements OnApplicationBootstrap {
  constructor(
    private readonly discovery: DiscoveryService,
    private readonly scanner: MetadataScanner,
  ) {}

  onApplicationBootstrap(): void {
    const controllers = this.discovery
      .getControllers()
      .filter((wrapper) => typeof wrapper.instance === 'object');

    for (const wrapper of controllers) {
      console.log(wrapper.metatype?.name ?? 'anonymous controller');
    }
  }
}
```

这段代码在应用启动完成后打印控制器类名，不修改路由和依赖。

如果某个模块没有出现在输出里，先检查它是否在根模块的 `imports` 中，而不是先怀疑 `DiscoveryService` 本身。

`MetadataScanner` 还可以遍历方法上的元数据，用来生成接口清单或校验装饰器是否成对使用。

懒加载模块时，第一次 `load()` 会创建模块并解析依赖，失败会抛出错误，调用方要捕获后记录日志并返回可理解的失败响应。

不要把懒加载当成提升启动速度的默认手段，只有确实很少使用且加载成本高的模块才值得拆出去。

## 本章小结

`ModuleRef.get` 在宿主模块里取单例，`strict: false` 扩大到整个应用，`each: true` 返回多个实例。

带作用域的 Provider 用 `resolve` 创建，未登记的类用 `create` 临时实例化。

`DiscoveryService` 按装饰器元数据扫描已经登记的 Provider 和控制器，适合实现插件注册表。

`LazyModuleLoader` 把不常用模块推迟到第一次使用时加载，常驻主流程仍然使用正常的模块导入。

下一篇看 Nest 怎样与具体 HTTP 库解耦，用独立应用上下文跑脚本，以及 `NodeAdapter` 提供了哪些能力。

## 参考链接

- [NestJS: Module reference](https://docs.nestjs.com/fundamentals/module-ref)
- [NestJS: Discovery service](https://docs.nestjs.com/fundamentals/discovery-service)
- [NestJS: Lazy loading modules](https://docs.nestjs.com/fundamentals/lazy-loading-modules)
- [NestJS: Injection scopes](https://docs.nestjs.com/fundamentals/injection-scopes)
