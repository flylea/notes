# 第 15 章 Provider 四种配方与异步 Provider

## Service 的异步方法

即使当前用内存数组，也建议把查询方法声明成 `async`：

```ts
@Injectable()
export class RoomsService {
  private readonly rooms: Room[] = [];

  async list(): Promise<Room[]> {
    return [...this.rooms];
  }

  async findOne(id: string): Promise<Room> {
    const room = this.rooms.find((item) => item.id === id);
    if (!room) {
      throw new NotFoundException('会议室不存在');
    }
    return room;
  }
}
```

后续换成数据库后，方法体自然需要 `await`。

提前使用相同签名，Controller 和调用方不需要因为数据源改变而重写。

`throw` 在 `async` 方法里会变成被拒绝的 Promise。

NestJS 会等待 Promise，并把拒绝值交给异常过滤器处理。

不要写成：

```ts
async findOne(id: string) {
  const room = this.rooms.find((item) => item.id === id);
  if (!room) {
    return null;
  }
  return room;
}
```

然后让 Controller 猜测 `null` 应该返回 404 还是 200。

“找不到资源”是业务方法明确知道的失败结果。

Service 抛出 `NotFoundException` 更直接，Controller 也能保持只有一行。

如果某些内部调用确实希望得到可空结果，可以使用单独命名的 `findByIdOrNull()`。

不要用一个模糊的 `null` 同时承担“没找到”和“查询失败”。

## 异步 Provider：容器等待工厂完成

有些对象创建时就必须完成异步操作。

数据库连接池要先连上数据库，配置客户端要先读取密钥，缓存对象要先完成握手。

`useFactory` 可以写成 `async` 函数，返回一个 Promise：

```ts
export const DATABASE_CONNECTION = Symbol('DATABASE_CONNECTION');

export interface DatabaseConnection {
  query(sql: string): Promise<unknown>;
  close(): Promise<void>;
}
```

在模块中登记：

```ts
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DATABASE_CONNECTION,
  connectDatabase,
} from './database.js';
import { RoomsService } from './rooms.service.js';

@Module({
  providers: [
    {
      provide: DATABASE_CONNECTION,
      inject: [ConfigService],
      useFactory: async (
        config: ConfigService,
      ) => {
        const url = config.getOrThrow<string>('database.url');
        return connectDatabase(url);
      },
    },
    RoomsService,
  ],
})
export class DatabaseModule {}
```

`inject` 声明工厂函数需要容器传入的依赖。

`useFactory` 的参数顺序要和 `inject` 数组一一对应。

工厂返回 Promise 时，Nest 会先等待它完成，再实例化任何依赖该 Provider 的类。

所以 `RoomsService` 只要通过 token 注入它，就拿得到已经连接好的对象：

```ts
import { Inject, Injectable } from '@nestjs/common';
import {
  DATABASE_CONNECTION,
  type DatabaseConnection,
} from './database.js';

@Injectable()
export class RoomsService {
  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly database: DatabaseConnection,
  ) {}

  async countRooms(): Promise<number> {
    const rows = await this.database.query(
      'SELECT count(*)::int AS total FROM rooms',
    );
    return (rows as Array<{ total: number }>)[0].total;
  }
}
```

这里不需要在 `RoomsService` 的构造函数里再判断 `database` 是否已经连接。

等待逻辑已经由容器完成。

如果连接失败，Promise 被拒绝，应用启动失败。

这是期望的行为：依赖不可用时，应用不应该开始接收请求。

不要为了让应用“先启动”而在工厂里吞掉连接错误。

日志里应记录连接目标的环境和阶段，不要打印完整连接串。

### 异步 Provider 与 `onModuleInit()` 的区别

`useFactory` 负责“把对象创建出来”。

`onModuleInit()` 负责“对象创建后要做的一次性准备工作”。

连接池在工厂里建立，索引加载和缓存预热可以放在 `onModuleInit()`。

两者都可以异步，但发生的时间点不同：

1. 容器执行异步工厂并等待结果。
2. 把结果注入依赖它的类。
3. 调用模块的 `onModuleInit()`。
4. 全部模块初始化后调用 `onApplicationBootstrap()`。

把连接放在工厂、把预热放在生命周期钩子，语义最清楚。

如果把所有事情都堆在 `onModuleInit()` 里，其他依赖该连接的 Provider 在构造阶段可能先拿到一个尚未就绪的对象。

## Provider 的五种登记方式

NestJS 的 Provider 不只能写类名。

Provider 的本质是“一个 token 对应一种创建实例的方法”。

### 类 Provider

```ts
@Module({
  providers: [RoomsService],
})
export class RoomsModule {}
```

这行等价于：

```ts
{
  provide: RoomsService,
  useClass: RoomsService,
}
```

token 是类本身，创建方式也是实例化这个类。

构造函数参数由容器继续解析。

### `useClass` 替换实现

```ts
export abstract class RoomRepository {
  abstract findById(id: string): Promise<Room | null>;
}

@Injectable()
export class MemoryRoomRepository extends RoomRepository {
  async findById(id: string): Promise<Room | null> {
    return null;
  }
}

@Injectable()
export class RoomsService {
  constructor(private readonly rooms: RoomRepository) {}
}
```

模块中这样绑定：

```ts
providers: [
  RoomsService,
  {
    provide: RoomRepository,
    useClass: MemoryRoomRepository,
  },
]
```

Service 依赖抽象类 `RoomRepository`。

容器实际创建的是 `MemoryRoomRepository`。

后面换成 Prisma 实现时只改 Provider 绑定，Service 的构造器不变。

### `useValue` 提供已经存在的值

```ts
export const ROOM_OPTIONS = Symbol('ROOM_OPTIONS');

@Module({
  providers: [
    {
      provide: ROOM_OPTIONS,
      useValue: { maxEquipmentCount: 20 },
    },
  ],
})
export class RoomsModule {}
```

使用方注入：

```ts
@Injectable()
export class RoomsService {
  constructor(
    @Inject(ROOM_OPTIONS)
    private readonly options: { maxEquipmentCount: number },
  ) {}
}
```

`useValue` 适合常量配置、已经创建的客户端或测试替身。

它不会调用构造函数，也不会自动执行生命周期钩子。

### `useFactory` 按条件创建

```ts
export const ROOM_ID_GENERATOR = Symbol('ROOM_ID_GENERATOR');

@Module({
  providers: [
    {
      provide: ROOM_ID_GENERATOR,
      inject: [ROOM_OPTIONS],
      useFactory: (options: { prefix: string }) => {
        let sequence = 0;
        return () => `${options.prefix}-${++sequence}`;
      },
    },
  ],
})
export class RoomsModule {}
```

`inject` 列出工厂需要由容器提供的依赖。

`useFactory` 的参数顺序与 `inject` 一一对应。

工厂可以执行任意创建逻辑，因此不要在工厂里读取请求级数据。

默认情况下工厂在应用启动期间执行一次。

需要异步初始化时返回 Promise，NestJS 会等待它完成。

### `useExisting` 复用同一个实例

```ts
providers: [
  MemoryRoomRepository,
  {
    provide: RoomRepository,
    useExisting: MemoryRoomRepository,
  },
]
```

这两个 token 会指向同一个对象。

如果写成 `useClass: MemoryRoomRepository`，容器可能创建两份实例。

当两个接口必须共享内部状态、连接或缓存时，`useExisting` 能保持单一实例。

![自定义 Provider 的四种常用形式分别控制实例化、复用和注入 token](../../assets/0201-2-provider-recipes.svg)

*图 01.05-2：`useClass` 创建新实现，`useValue` 提供现成值，`useFactory` 执行创建逻辑，`useExisting` 指向已有实例。*

## 细讲：02.01 一个 token 一种配方

01.08 里，容器按 token 找对象。
当时写的是 `providers: [LoggerService]`。
这种写法是 `useClass` 的简写。

登记表里，token 对应一条配方。
配方决定容器怎么拿到对象。

现在换个需求：线上把日志写进文件，本地打到控制台。
直接改 `LoggerService`，本地调试又不方便。

这一节让同一个 token 按环境换实现。
`RoomsService` 一行都不用改。

![](../../assets/0201-1-provider-map.svg)

### 先看清简写

`meeting-api/src/rooms/rooms.module.ts`

```ts
import { Module } from '@nestjs/common';
import { RoomUsageModule } from '../bookings/room-usage.module.js';
import { RoomsController } from './rooms.controller.js';
import { RoomsService } from './rooms.service.js';

@Module({
  imports: [RoomUsageModule],
  controllers: [RoomsController],
  providers: [RoomsService],
  exports: [RoomsService],
})
export class RoomsModule {}
```

这段代码用简写登记 `RoomsService`。
`providers` 只写类名，没有写 token 和创建方式。
Nest 会把它展开成一份完整登记：

```diff
-  providers: [RoomsService],
+  providers: [
+    { provide: RoomsService, useClass: RoomsService },
+  ],
```

`provide` 是 token，`useClass` 是实现类。
简写成立的条件只有一个：token 就是实现类。

token 换成字符串，必须写 `provide`。
实现类换成另一个类，必须写 `useClass`。
例如 `'LOG_OPTIONS'` 是字符串 token，`FileLogger` 是另一个类。
这两种情况都不能只写类名。

前端可以把它想成 `import { RoomList } from './RoomList'`。
导入名和实现同名时，写一个名字就够了。

类比的边界：Nest 登记的是对象怎么创建，不是 UI 组件。
这一点与 [Nest 官方文档：Custom providers](https://docs.nestjs.com/fundamentals/dependency-injection) 的说明一致。

把 `providers: [RoomsService]` 展开后，token 和实现类就分开了。
`provide` 写查找键，`useClass` 写真正创建哪个类。

完整写法和简写放在一起看，差别只在这里：

![](../../assets/p1-008-01.png)

左边只写类名，右边把 `provide` 和 `useClass` 分开。
要换实现类时，改的就是右边这一行。

### 先给日志加配置

`meeting-api/src/common/logger.service.ts`

```diff
-import { Injectable } from '@nestjs/common';
+import { Inject, Injectable } from '@nestjs/common';

+export type LogOptions = {
+  prefix: string;
+};
+
 @Injectable()
 export class LoggerService {
+  constructor(@Inject('LOG_OPTIONS') protected readonly options: LogOptions) {}
+
   log(message: string) {
-    console.log(`[meeting-api] ${message}`);
+    console.log(`${this.options.prefix} ${message}`);
   }
 }
```

`@Inject('LOG_OPTIONS')` 指定查哪个 token。
参数类型 `LogOptions` 是接口，编译后会被擦掉。

现在容器多了一个依赖。
不登记 `LOG_OPTIONS`，启动时报错：


```text
Nest can't resolve dependencies of the LoggerService (?).
Please make sure that the argument "LOG_OPTIONS" at index [0]
is available in the LoggerModule module.
```

上面这段报错说明：构造器参数声明了，登记表里却没有。

### 配方一：useValue 给现成对象

`meeting-api/src/common/logger.module.ts`

```ts
import { Global, Module } from '@nestjs/common';
import { LoggerService } from './logger.service.js';

@Global()
@Module({
  providers: [
    {
      provide: 'LOG_OPTIONS',
      useValue: { prefix: '[meeting-api]' },
    },
    LoggerService,
  ],
  exports: [LoggerService],
})
export class LoggerModule {}
```

这段代码把配置登记成 `useValue`。
容器拿到的是现成对象，不会执行构造器。
容器不 new 它，拿过来就用。

`useValue` 也可以直接放一个对象：

![](../../assets/p1-008-03.png)

这个对象从模块文件里创建一次。
后面谁注入 `LOG_OPTIONS`，拿到的都是同一份引用。

为了看清结果，加一个只读容器的小脚本。

`meeting-api/src/dev/inspect.ts`（开发用）

```ts
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { RoomsService } from '../rooms/rooms.service.js';

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: false,
});
app.get(RoomsService).findAll();
await app.close();
```

这段脚本只创建应用上下文，不监听端口。
它用来读取容器里的对象。

执行：

```bash
pnpm build
node dist/dev/inspect.js
```

这里用两条命令完成编译和运行。
第一条命令把 TypeScript 编译到 `dist`。
第二条命令运行编译后的脚本。


```text
[meeting-api] 查询会议室
```

把 `prefix` 改成 `[dev]`，再跑一次：


```text
[dev] 查询会议室
```

前缀变了，`RoomsService` 的代码没动。

### 配方二：useClass 按类创建

`meeting-api/src/common/file-logger.service.ts`（新文件）

```ts
import { Injectable } from '@nestjs/common';
import { appendFileSync, mkdirSync } from 'node:fs';
import { LoggerService } from './logger.service.js';

@Injectable()
export class FileLogger extends LoggerService {
  override log(message: string) {
    mkdirSync('logs', { recursive: true });
    appendFileSync('logs/app.log', `${this.options.prefix} ${message}\n`);
  }
}
```

这段代码让 `FileLogger` 继承 `LoggerService`。
子类只覆盖 `log()`。
配置注入和其余方法保持不变。

`meeting-api/src/common/logger.module.ts`

```diff
+import { FileLogger } from './file-logger.service.js';

 @Module({
   providers: [
     {
       provide: 'LOG_OPTIONS',
       useValue: { prefix: '[meeting-api]' },
     },
-    LoggerService,
+    {
+      provide: LoggerService,
+      useClass:
+        process.env.LOG_TARGET === 'file' ? FileLogger : LoggerService,
+    },
   ],
```

`provide` 仍指向 `LoggerService` 这个 token。
`useClass` 根据环境选择实际实现类。
`useClass` 仍然走容器，构造器参数照样注入。
这里的 `provide` 和 `useClass` 不同，所以不能写简写。

执行：

```bash
LOG_TARGET=file node dist/dev/inspect.js
cat logs/app.log
```

这里先用第一条命令让容器选择文件实现。
第二条命令读取它写出的文件。


```text
[meeting-api] 查询会议室
```

上面这行来自 `logs/app.log`。
终端没有输出，说明控制台实现确实被换掉了。

### 配方三：useFactory 调函数

配置要从环境变量读时，`useValue` 写不了表达式。
换成函数：

```diff
     {
       provide: 'LOG_OPTIONS',
-      useValue: { prefix: '[meeting-api]' },
+      useFactory: () => ({
+        prefix: process.env.LOG_PREFIX ?? '[meeting-api]',
+      }),
     },
```

这个工厂函数读取环境变量，返回配置对象。
容器把这个返回值当作 `LOG_OPTIONS`。
需要组合别的 Provider 时，再加上 `inject`。
`inject` 数组的顺序，就是工厂函数参数的顺序。
顺序写错不会报错，只会把参数换成别的对象。

工厂函数需要别的 provider 时，写法如下：

![](../../assets/p1-008-04.png)

`inject` 里写 token，函数参数按位置接住对象。
这几行决定了工厂函数能拿到谁。

如果配置要从远程服务读取，工厂函数还可以是异步的：

![](../../assets/p1-011-01.png)

Nest 会等 Promise 完成，再继续注入。
启动时间会因此变长，但依赖方拿到的已经是最终对象。

执行：

```bash
LOG_PREFIX='[dev]' node dist/dev/inspect.js
```

这里的命令只改环境变量，没有改代码。
前缀因此从 `[meeting-api]` 变成 `[dev]`。


```text
[dev] 查询会议室
```

### 配方四：useExisting 起别名

`meeting-api/src/common/logger.module.ts`

```diff
     {
       provide: LoggerService,
       useClass:
         process.env.LOG_TARGET === 'file' ? FileLogger : LoggerService,
     },
+    {
+      provide: 'LOGGER',
+      useExisting: LoggerService,
+    },
   ],
-  exports: [LoggerService],
+  exports: [LoggerService, 'LOGGER'],
```

`useExisting` 只增加一个查找键。
它没有新的构造器，也没有新的实例。
两个 token 指向同一个对象。

`useExisting` 和 `useClass` 的区别，可以看下面这一组对照：

![](../../assets/p1-011-02.png)

两个 token 注入的是同一个对象，不是复制出来的副本。
要共享状态就用别名，要独立一份就用 `useClass`。

临时把脚本改成比较两个 token：

`meeting-api/src/dev/inspect.ts`

```ts
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { LoggerService } from '../common/logger.service.js';
import { RoomsService } from '../rooms/rooms.service.js';

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: false,
});
console.log('别名同实例：', app.get('LOGGER') === app.get(LoggerService));
app.get(RoomsService).findAll();
await app.close();
```

这段脚本比较两个 token 是否指向同一个对象。
它随后调用一次会议室查询，确认日志仍然可用。

执行：

```bash
pnpm build
node dist/dev/inspect.js
```

这里先重新编译，再比较两个 token。
第二条命令比较两个 token，再打印一次查询结果。


```text
别名同实例：true
[meeting-api] 查询会议室
```

把 `useExisting` 改成 `useClass: LoggerService`，结果变成 `false`。
容器会再创建一个实例，两个 token 各自一份。
别把 `useClass: LoggerService` 当成别名。
它是第二条创建规则。

### 把四种配方放在一起跑

前面四个例子都在日志模块里。
只读一个对象，看不出实例之间的关系。

换一个独立文件，一次比较四种配方。

`meeting-api/src/dev/provider-semantics.ts`（开发用）

```ts
import { Inject, Injectable, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

let created = 0;

@Injectable()
class Alpha {
  serial: number;
  constructor() {
    created += 1;
    this.serial = created;
  }
}

@Injectable()
class Beta {
  name = 'B';
}

@Injectable()
class Gamma {
  constructor(@Inject('SHARED') public readonly cfg: { prefix: string }) {}
}

const Shared = { prefix: '[a]' };

@Module({
  providers: [
    Alpha,
    { provide: 'ALIAS', useExisting: Alpha },
    { provide: 'COPY', useClass: Alpha },
    { provide: 'SHARED', useValue: Shared },
    Beta,
    Gamma,
    {
      provide: 'PAIR',
      useFactory: (a: Alpha, b: Beta) => `${a.serial}${b.name}`,
      inject: [Alpha, Beta],
    },
  ],
})
class DemoModule {}

const app = await NestFactory.createApplicationContext(DemoModule, {
  logger: false,
});
console.log('Alpha 实例数：', created);
console.log('ALIAS 同实例：', app.get('ALIAS') === app.get(Alpha));
console.log('COPY 同实例：', app.get('COPY') === app.get(Alpha));
console.log('PAIR:', app.get('PAIR'));
console.log('SHARED 同引用：', app.get('SHARED') === app.get(Gamma).cfg);
Shared.prefix = '[b]';
console.log('改一处后 Gamma 看到：', app.get(Gamma).cfg.prefix);
await app.close();
```

这段实验代码不经过 HTTP，也不启动端口。
它只创建应用上下文，再按 token 取对象。

执行：

```bash
pnpm build
node dist/dev/provider-semantics.js
```

这里先编译实验文件，再运行实例比较。
第二条命令运行编译产物，打印实例关系和工厂结果。


```text
Alpha 实例数：2
ALIAS 同实例：true
COPY 同实例：false
PAIR: 1B
SHARED 同引用：true
改一处后 Gamma 看到：[b]
```

`Alpha 实例数: 2` 说明 `Alpha` 和 `COPY` 各建了一个实例。
`Alpha` 是简写，`COPY` 是显式 `useClass`。
即使实现类相同，两个 token 也不共享默认实例。

`ALIAS 同实例: true` 说明 `useExisting` 没有新建。
它只是给 `Alpha` 再加一个查找键。

`PAIR: 1B` 说明工厂拿到了 `Alpha` 和 `Beta`。
`1` 来自 `Alpha.serial`，`B` 来自 `Beta.name`。

`SHARED 同引用: true` 说明 `useValue` 没有复制对象。
后面把 `Shared.prefix` 改成 `[b]`。
`Gamma` 通过同一个引用立刻看到 `[b]`。

把 `inject` 的顺序改成 `[Beta, Alpha]`：

```diff
-      inject: [Alpha, Beta],
+      inject: [Beta, Alpha],
```

这次把 `Beta` 放在 `Alpha` 前面。
工厂函数仍按位置接收参数。

再跑一次。


```text
PAIR: undefinedundefined
```

`a` 拿到 `Beta`，`b` 拿到 `Alpha`。
模板字符串读 `a.serial` 和 `b.name`，两边都没有，结果是 `undefinedundefined`。
Nest 不按函数参数名匹配，也不会在运行时校验这两个对象。

### 四种配方怎么选

![](../../assets/0201-2-provider-recipes.svg)

| 写法 | token | 实例从哪来 | 默认单例下是否新建 |
| --- | --- | --- | --- |
| `providers: [X]` | 类 `X` | 等价于 `useClass: X` | 每个 token 第一次解析时新建一次 |
| `useClass` | `provide` 的值 | 容器创建 `useClass` 指定的类 | 每个 token 第一次解析时新建一次 |
| `useValue` | `provide` 的值 | 直接使用你给的对象 | 不新建，也不复制 |
| `useFactory` | `provide` 的值 | 调用函数，返回值就是实例 | 每个 token 调用一次 |
| `useExisting` | `provide` 的值 | 查找另一个已有 token | 不新建 |

同一个 token 只能选一种配方。
需要第二个名字时，用 `useExisting`，不要用 `useClass`。
需要另一个实例时，用 `useClass`，不要指望 `useExisting` 帮你复制。
需要共享同一份配置对象时，`useValue` 正合适。
需要计算配置或依赖别的 Provider 时，用 `useFactory`。

token 也可以是 Symbol。
Symbol 不会和别的包重名，适合跨模块共享。
登记时写 `provide: LOGGER_TOKEN`，注入时写 `@Inject(LOGGER_TOKEN)`，配方不变。

这一节只讨论默认单例。
异步 `useFactory`、`Scope.REQUEST` 和 `Scope.TRANSIENT` 会改变实例的创建时机。
`Scope.REQUEST` 让每个请求新建一次实例，`Scope.TRANSIENT` 让每次注入新建一次。
这些内容放到后面的注入作用域章节，先用默认单例理解四种配方。


`providers: [RoomsService]` 只是 `useClass` 的简写。
需要换实现时写 `useClass`，加别名时写 `useExisting`，传配置对象时写 `useValue`，需要计算时写 `useFactory`。
同一个 token 只认一条配方，别指望一个配方创建两个独立实例。

下一节看生命周期：这些对象什么时候创建，什么时候销毁。

## 本章小结

本章围绕“Provider 四种配方与异步 Provider”展开，依次讲清：Service 的异步方法、异步 Provider：容器等待工厂完成、Provider 的五种登记方式。

## 参考链接

- [NestJS Providers](https://docs.nestjs.com/providers)
- [NestJS Modules](https://docs.nestjs.com/modules)
- [NestJS Dependency Injection](https://docs.nestjs.com/fundamentals/dependency-injection)
- [NestJS Custom Providers](https://docs.nestjs.com/fundamentals/custom-providers)
- [NestJS Module Reference](https://docs.nestjs.com/fundamentals/module-ref)
- [自定义 Provider](https://docs.nestjs.com/fundamentals/dependency-injection)：provider 的基本注册方式，以及 `useClass`、`useValue`、`useFactory` 和 `useExisting`。
- [Martin Fowler：依赖注入](https://martinfowler.com/articles/injection.html)：控制反转和依赖注入的经典长文。

---

← [第 14 章 依赖注入：容器、token 与依赖图](14-依赖注入容器token与依赖图.md) · [返回教程目录](../../README.md) · [第 16 章 注入作用域、单例与可选依赖](16-注入作用域单例与可选依赖.md) →
