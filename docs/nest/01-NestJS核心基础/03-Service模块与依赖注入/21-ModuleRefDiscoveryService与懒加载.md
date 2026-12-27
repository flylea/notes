# 第 21 章 ModuleRef、DiscoveryService 与懒加载

## 通过 `ModuleRef` 动态查找

![容器查找、发现与懒加载](../../assets/0214-1-container-discovery.svg)

*图 21-1：三种工具解决的问题不同；只有静态依赖无法满足时，才把查找或加载推迟到运行时。*

有些框架扩展或插件不能提前声明构造器依赖，需要按 token 在运行时查找。

`ModuleRef` 可以在当前模块上下文中查找 Provider：

```ts
@Injectable()
export class CapabilityRegistry {
  constructor(private readonly moduleRef: ModuleRef) {}

  getRoomsService(): RoomsService {
    return this.moduleRef.get(RoomsService, { strict: false });
  }
}
```

`strict: true` 只允许查找当前模块中的 Provider。

`strict: false` 可以在已加载的容器范围内继续查找。

应优先使用构造器注入。

构造器让依赖在启动时就可见，也能让编译器和启动检查发现问题。

`ModuleRef` 更适合基础设施插件，不适合普通业务 Service 随手定位对象。

### `get()` 不能解析 scoped Provider

`get()` 只能取单例作用域的普通 Provider。

请求作用域、临时作用域，以及因为依赖请求作用域而隐式变成请求作用域的对象，都不能用 `get()` 获取。

对它们要使用 `resolve()`。

### `resolve()` 与 API 子树

`resolve()` 每次调用都会在一个独立的 DI 子树里创建实例。

同一 token 连续解析两次，通常得到不同对象：

```ts
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { TransientService } from './transient.service.js';

@Injectable()
export class ScopedResolver implements OnModuleInit {
  constructor(private readonly moduleRef: ModuleRef) {}

  async onModuleInit(): Promise<void> {
    const [a, b] = await Promise.all([
      this.moduleRef.resolve(TransientService),
      this.moduleRef.resolve(TransientService),
    ]);
    console.log(a === b);
  }
}
```

这里的比较结果是 `false`。

要让多次解析共享同一棵子树，传入同一个上下文标识：

```ts
import { ContextIdFactory } from '@nestjs/core';

async onModuleInit(): Promise<void> {
  const contextId = ContextIdFactory.create();
  const [a, b] = await Promise.all([
    this.moduleRef.resolve(TransientService, contextId),
    this.moduleRef.resolve(TransientService, contextId),
  ]);
  console.log(a === b);
}
```

此时结果是 `true`。

手动 `ContextIdFactory.create()` 创建的子树里，`REQUEST` 是 `undefined`。

需要给这棵子树补一个请求对象时：

```ts
const contextId = ContextIdFactory.create();
this.moduleRef.registerRequestByContextId(customRequest, contextId);
```

### 在当前请求的子树里解析

在请求处理过程中，想解析另一个请求作用域 Provider，要拿到当前请求的上下文标识：

```ts
import {
  Inject,
  Injectable,
} from '@nestjs/common';
import {
  ContextIdFactory,
  ModuleRef,
  REQUEST,
} from '@nestjs/core';
import type { NodeRequest } from '@nestjs/platform-node';

@Injectable()
export class BookingContextService {
  constructor(
    private readonly moduleRef: ModuleRef,
    @Inject(REQUEST)
    private readonly request: NodeRequest,
  ) {}

  async loadRepository() {
    const contextId = ContextIdFactory.getByRequest(this.request);
    return this.moduleRef.resolve(
      RoomScopedRepository,
      contextId,
    );
  }
}
```

`ContextIdFactory.getByRequest()` 返回当前请求对应的上下文标识。

拿不到时不要退回到 `ContextIdFactory.create()`，那样会建立一棵新子树，丢失当前请求的状态。

### 动态实例化未登记的类

`create()` 用于实例化一个没有提前登记为 Provider 的类：

```ts
@Injectable()
export class BookingFactoryProvider implements OnModuleInit {
  private factory?: BookingFactory;

  constructor(private readonly moduleRef: ModuleRef) {}

  async onModuleInit(): Promise<void> {
    this.factory = await this.moduleRef.create(BookingFactory);
  }
}
```

`create()` 会解析这个类构造器里声明的依赖。

它适合按条件创建不同实现、插件工厂等场景。

`ModuleRef.create()` 不会把这个类登记成可被其他模块注入的 Provider。

## `ModuleRef` 的使用边界

![模块内的 Provider 地图](../../assets/0201-1-provider-map.svg)

*图 21-2：`ModuleRef` 只能查到当前模块作用域中可见的 Provider；它不会绕过模块边界，也不会自动发现未导入的模块。*

`ModuleRef` 能在运行时查找对象，但不要把它当成服务定位器。

普通业务 Service 之间应使用构造器注入。

构造器让依赖在启动时可见，也能让编译器和启动检查发现问题。

只有在下列情况才考虑 `ModuleRef`：

- 编写插件或框架扩展，无法提前知道要解析哪个 token。
- 需要动态创建未被登记的类。
- 需要在异步生命周期的某个阶段按上下文标识解析 scoped Provider。

把 `ModuleRef` 注入普通业务 Service 再用 `get()` 取依赖，会让模块边界形同虚设。

## `DiscoveryService`：运行时查看整个应用

前面的 `Reflector` 只能读到“当前这次请求”对应的类和方法。

有些基础设施需要知道整个应用里注册了哪些 Provider、哪些控制器带了某个标记。

例如统计所有带 `@FeatureFlag('experimental')` 的服务，或者在启动时打印路由审计信息。

这时使用 `DiscoveryService`，它来自 `@nestjs/core`。

先导入 `DiscoveryModule`：

```ts
import { Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { FeatureRegistry } from './feature-registry.service.js';

@Module({
  imports: [DiscoveryModule],
  providers: [FeatureRegistry],
  exports: [FeatureRegistry],
})
export class FeatureModule {}
```

需要扫描的模块导入它以后，就可以注入 `DiscoveryService`。

```ts
import { Injectable } from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';

@Injectable()
export class FeatureRegistry {
  constructor(private readonly discovery: DiscoveryService) {}
}
```

### 获取 Provider 与 Controller

两个最基本的查询：

```ts
const providers = this.discovery.getProviders();
const controllers = this.discovery.getControllers();
```

它们返回 `InstanceWrapper` 数组。

每个包装对象包含实例、token、类（`metatype`）、所属模块等信息。

可以按模块过滤：

```ts
const providers = this.discovery.getProviders({
  include: [BookingsModule],
});
```

`include` 是模块类数组，只扫描这些模块里登记的组件。

不传时扫描整个应用。

扫描整个容器只在构建插件、审计、自动注册这类基础设施中使用。

普通业务 Service 需要另一个 Service 时，仍应使用构造器注入。

### 用装饰器给 Provider 打标记

`DiscoveryService.createDecorator()` 创建一个专门供发现服务读取的装饰器：

```ts
import { DiscoveryService } from '@nestjs/core';

export const FeatureFlag = DiscoveryService.createDecorator();
```

把它贴在 Provider 上：

```ts
import { Injectable } from '@nestjs/common';
import { FeatureFlag } from './feature-flag.decorator.js';

@Injectable()
@FeatureFlag('experimental')
export class SmartRoomMatchingService {}
```

这个装饰器会把类登记成“带标记的类”，并保存标记值。

扫描时可以直接只取带该标记的 Provider：

```ts
const providers = this.discovery.getProviders({
  metadataKey: FeatureFlag.KEY,
});
```

`FeatureFlag.KEY` 是自动生成的元数据键。

传入 `metadataKey` 比取全部 Provider 再逐个过滤更直接。

读取某个包装对象的标记值：

```ts
const value = this.discovery.getMetadataByDecorator(
  FeatureFlag,
  wrapper,
);
```

这个方法返回该 Provider 上 `@FeatureFlag()` 的值。

没有标记时返回 `undefined`。

下面把这些 API 组合成一个启动时登记功能的注册表：

```ts
import {
  Injectable,
  type OnModuleInit,
} from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';
import { FeatureFlag } from './feature-flag.decorator.js';

@Injectable()
export class FeatureRegistry implements OnModuleInit {
  private readonly flags = new Map<string, string>();

  constructor(private readonly discovery: DiscoveryService) {}

  onModuleInit(): void {
    const providers = this.discovery.getProviders({
      metadataKey: FeatureFlag.KEY,
    });

    for (const wrapper of providers) {
      const name = wrapper.metatype?.name ?? String(wrapper.token);
      const flag = this.discovery.getMetadataByDecorator(
        FeatureFlag,
        wrapper,
      );
      if (flag) {
        this.flags.set(name, flag);
      }
    }
  }

  isExperimental(name: string): boolean {
    return this.flags.get(name) === 'experimental';
  }

  list(): string[] {
    return [...this.flags.keys()];
  }
}
```

`onModuleInit()` 在所有依赖解析完成后运行，此时扫描结果稳定。

`wrapper.metatype` 可能是 `undefined`，所以用了可选链。

`flags` 只保存名称和标记，不保存业务状态。

### 方法级元数据

同一个装饰器也可以贴到方法上。

读取方法级标记时，给 `getMetadataByDecorator()` 传第三个参数：

```ts
const flag = this.discovery.getMetadataByDecorator(
  FeatureFlag,
  wrapper,
  'findAvailableRooms',
);
```

第三个参数是方法名。

它适合“某个方法还处于实验阶段”这种细粒度标记。

扫描方法前要先确认 `wrapper.instance` 存在。

请求作用域的 Provider 在启动时可能还没有实例，这时应读取 `wrapper.metatype` 的原型方法元数据，或者把发现逻辑放在真正需要它的请求上下文中。

## 实际边界

### 不要用 Discovery 代替依赖注入

在业务 Service 里写 `discovery.getProviders()` 找另一个 Service，会隐藏依赖关系。

构造器上看不出它依赖谁，编辑器也无法跳转。

发现服务适合“框架级、插件级、全局扫描级”的需求。

普通业务流程只用构造器注入。

### 元数据键拼错不会报错

`Reflector.get('role', ...)` 写成单数时，只会得到 `undefined`。

守卫看到 `undefined` 后若选择“没有要求就放行”，权限检查就被绕过了。

所以权限装饰器要使用 `Reflector.createDecorator` 或统一的工厂函数，禁止在业务代码里散写字符串键。

### 自定义装饰器不写信息时不要改请求

参数装饰器应该只读请求。

在参数装饰器里修改 `request.user` 会让数据来源变得难以追踪。

写入请求对象的工作由守卫或中间件完成，它们有明确的执行顺序。

### 检查是否真的需要 `@CurrentUser()`

只有一个方法需要当前用户时，直接 `@Req()` 取也无可厚非。

三个以上方法重复同一段取值逻辑时，再封装成参数装饰器。

封装的收益是消除重复和统一类型，不是让装饰器越多越好。

## 本章小结

读完并跑过本章示例后，你应该能在受控场景中按 token 获取实例、发现 Provider 并懒加载模块。

需要记住的边界是：绕过依赖注入会让依赖关系变得不可见。


## 参考链接

- [NestJS Modules](https://docs.nestjs.com/modules)
- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Custom Providers](https://docs.nestjs.com/fundamentals/custom-providers)
- [NestJS Module Reference](https://docs.nestjs.com/fundamentals/module-ref)
- [NestJS Custom decorators](https://docs.nestjs.com/custom-decorators)
- [NestJS Execution context](https://docs.nestjs.com/fundamentals/execution-context)
- [NestJS Discovery service](https://docs.nestjs.com/fundamentals/discovery-service)
- [NestJS Guards](https://docs.nestjs.com/guards)
- [NestJS Pipes](https://docs.nestjs.com/pipes)
