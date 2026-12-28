# 元数据与 reflect-metadata

上一篇看到装饰器在类定义时执行，方法是把信息写到某个对象上。

写到哪个对象、写成什么形状，JavaScript 本身没有现成的语法。

`reflect-metadata` 补上了这组能力，让任意对象都能挂一张“键到值”的登记表。

NestJS 的路由表、模块依赖和授权策略，全部放在这些登记表里。

这一章亲手写一条元数据再读出来，观察它挂在构造函数、原型还是方法函数上。

![类装饰器把信息写在构造函数上，方法装饰器把信息写在方法函数上](../assets/0503-1-metadata-store.svg)

*图 1：元数据以真实对象为宿主，同一个对象的多个键值对组成它的登记表。*

## 元数据就是挂在对象上的键值记录

普通对象可以存业务数据，比如 `room.name` 和 `room.capacity`。

元数据存的是“关于这个对象本身的说明”，比如这个类对应哪个路由前缀。

这些说明不能变成普通属性，否则会和业务字段混在一起，也会出现在遍历和序列化里。

`reflect-metadata` 在 `Reflect` 上增加了一组方法，用独立的存储保存这些说明。

```ts
import 'reflect-metadata';

class RoomsController {}

const PATH_KEY = 'route:path';

Reflect.defineMetadata(PATH_KEY, 'rooms', RoomsController);
console.log(Reflect.getMetadata(PATH_KEY, RoomsController));
```

这段代码在 `RoomsController` 构造函数上写入一条记录，键是 `'route:path'`，值是 `'rooms'`。

运行后终端打印 `rooms`。

`RoomsController` 上并不会多出 `name`、`path` 这样的属性，业务代码也遍历不到这条记录。

可以把它想成对象自带的一张隐藏登记表，键是字符串或 Symbol，值可以是任意 JavaScript 值。

类比的边界在这里：登记表不是普通属性，不能通过点号访问，只能通过 `Reflect` 方法读写。

## 在项目里跑一次读写

在 `apps/nest_example/src/dev/reflect-demo.ts` 建一个练习文件。

```ts
import 'reflect-metadata';

function route(path: string) {
  return (target: Function) => {
    Reflect.defineMetadata('route:path', path, target);
  };
}

@route('rooms')
class RoomsController {}

console.log(Reflect.getMetadata('route:path', RoomsController));
console.log(Reflect.hasMetadata('route:path', RoomsController));
```

执行 `pnpm tsx src/dev/reflect-demo.ts`，终端先打印 `rooms`，再打印 `true`。

上面的 `@route('rooms')` 和 Nest 的 `@Controller('rooms')` 走的是同一套机制。

只是 Nest 用的键名、值的结构更完整，后面还要保存请求方法、参数位置等信息。

`Reflect` 上常用的读写方法有下面几个。

| 方法 | 作用 |
| --- | --- |
| `Reflect.defineMetadata(key, value, target)` | 在目标对象上写入一条元数据 |
| `Reflect.getMetadata(key, target)` | 读取元数据，找不到时沿原型链继续找 |
| `Reflect.getOwnMetadata(key, target)` | 只读目标对象自己的元数据 |
| `Reflect.hasMetadata(key, target)` | 判断是否存在，找不到时沿原型链继续找 |
| `Reflect.getMetadataKeys(target)` | 列出目标对象上的所有键 |
| `Reflect.deleteMetadata(key, target)` | 删除一条记录 |

这些方法由 `reflect-metadata` 包提供，Node.js 自己并没有 `Reflect.defineMetadata`。

`@nestjs/common` 和 `@nestjs/core` 的入口会导入 `reflect-metadata`，项目入口 `src/main.ts` 仍然显式写 `import 'reflect-metadata';`。

入口文件之后的模块才会加载控制器和服务，装饰器执行时这些方法已经就位。

不经过 Nest 的独立脚本必须自己导入 `reflect-metadata`，否则运行时会报错。

## 元数据挂在哪一个对象上

同一个控制器里，类装饰器和方法装饰器面对的是不同的对象。

读一下 Nest 自带装饰器的实现，可以确认写入位置。

```ts
export const SetMetadata = (metadataKey, metadataValue) => {
  const decoratorFactory = (target, key, descriptor) => {
    if (descriptor) {
      Reflect.defineMetadata(metadataKey, metadataValue, descriptor.value);
      return descriptor;
    }
    Reflect.defineMetadata(metadataKey, metadataValue, target);
    return target;
  };
  return decoratorFactory;
};
```

这段代码来自 `@nestjs/common` 的 `set-metadata.decorator.js`，省略了类型标注。

方法装饰器能拿到 `descriptor`，于是把元数据写到 `descriptor.value`，也就是方法函数自己。

类装饰器没有 `descriptor`，于是写到 `target`，也就是类构造函数。

参数装饰器不经过这个方法，它把参数下标和 token 写到类构造函数上，下一篇会看到证据。

因此 `@Controller('rooms')` 的信息在 `RoomsController` 构造函数上。

`@Get(':id')` 的路径和方法信息在 `findOne` 这个函数对象上。

同一个方法在不同实例之间共享一份函数，元数据也只写一次。

## 沿原型链读取与只读自身

`Reflect.getMetadata` 在目标对象找不到记录时，会顺着原型链继续找。

这对继承控制器和抽象基类很重要。

```ts
import 'reflect-metadata';

class BaseController {}
class RoomsController extends BaseController {}

Reflect.defineMetadata('role', 'reader', BaseController);

console.log(Reflect.getMetadata('role', RoomsController));
console.log(Reflect.getOwnMetadata('role', RoomsController));

Reflect.defineMetadata('role', 'admin', RoomsController);
console.log(Reflect.getMetadata('role', RoomsController));
```

这段代码第一次打印 `reader`，因为 `getMetadata` 找到了父类的记录。

第二次打印 `undefined`，因为 `RoomsController` 自己没有写过 `role`。

给子类写入 `admin` 之后，第三次打印 `admin`，父类上的 `reader` 保持不变。

![getMetadata 沿原型链查找，getOwnMetadata 只看对象自身](../assets/0503-2-metadata-inheritance.svg)

*图 2：子类继承父类元数据，自己写入同名键之后覆盖，父类的记录不受影响。*

Nest 的 `Reflector` 用 `getMetadata` 读取，所以父类上写的元数据会被子类读到。

守卫常用 `reflector.getAllAndOverride`，按“方法优先、类兜底”的顺序找同一个键。

## 用 Reflector 读取元数据

业务代码不需要直接调用 `Reflect.getMetadata`，注入 `Reflector` 更清晰。

下面是一个读取路由标题的小例子，可以临时加在控制器上验证。

```ts
import { Controller, Get, Reflector, SetMetadata } from '@nestjs/common';

const TITLE_KEY = 'route:title';

@Controller('rooms')
export class RoomsController {
  @SetMetadata(TITLE_KEY, '会议室列表')
  @Get()
  findAll() {
    return [];
  }
}
```

在守卫或拦截器里，用执行上下文拿到当前方法函数，再交给 `Reflector` 读取。

```ts
@Injectable()
export class TitleInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const title = this.reflector.get<string>(
      TITLE_KEY,
      context.getHandler(),
    );
    console.log('当前接口：', title);
    return next.handle();
  }
}
```

上面的 `context.getHandler()` 返回当前路由方法函数，`reflector.get` 再到这个函数上读 `route:title`。

读取类级别的元数据时改用 `context.getClass()`，传入的是控制器构造函数。

如果装饰器写在父类的路由方法上，`getMetadata` 会沿原型链找到它；`getOwnMetadata` 不会。

## 标准装饰器的 metadata：context.metadata 与 Symbol.metadata

TypeScript 5.2 为 Stage 3 标准装饰器增加了 `context.metadata`。

它和 `reflect-metadata` 的 `Reflect.defineMetadata` 属于两套不同的机制。

`context.metadata` 是一个普通对象，同一个类上的装饰器共享它，类定义完成后挂到类的 `Symbol.metadata` 属性上。

Node.js 26 默认没有 `Symbol.metadata`，单独运行示例时需要先补一个值：

```ts
(Symbol as unknown as { metadata?: symbol }).metadata ??=
  Symbol('Symbol.metadata');

function add(key: string, value: unknown) {
  return function (_target: Function, context: ClassDecoratorContext) {
    context.metadata[key] = value;
  };
}

@add('role', 'admin')
class Demo {}

console.log((Demo as unknown as Record<symbol, unknown>)[Symbol.metadata]);
```

用 `--lib es2023,dom,esnext.decorators` 编译并运行，终端打印 `[Object: null prototype] { role: 'admin' }`。

这段结果说明，标准装饰器也能登记类级元数据，但读取方式是 `Demo[Symbol.metadata]`，不是 `Reflect.getMetadata()`。

标准装饰器不支持 `emitDecoratorMetadata`，所以不会生成 `design:paramtypes`。

NestJS 当前依赖 `reflect-metadata` 的 `Reflect.defineMetadata`、`@Inject` 写入的 `self:paramtypes` 和 `design:paramtypes`，主线继续使用旧版实验装饰器。

项目里不要同时混用两套写法。

## 常见失败与恢复

运行脚本时报 `TypeError: Reflect.defineMetadata is not a function`，说明当前模块没有加载 `reflect-metadata`。

在入口文件最上方补 `import 'reflect-metadata';`，并确认它排在其他业务导入之前。

读取结果一直是 `undefined` 时，先检查写入和读取用的键是不是同一个值。

写成 `Reflect.defineMetadata('route:title', ...)`，读取时用 `Symbol('route:title')`，两者不相等。

把键提取成模块级常量或导出的 Symbol，让读写双方引用同一个变量。

如果元数据在子类实例上读不到，检查读取的是不是 `getOwnMetadata`，以及装饰器是不是写在子类自己重写的方法上。

子类重写了同名方法后，父类方法上的元数据不会自动复制到子类方法，需要在子类方法上重新加装饰器。

## 参考拆解：Reflect metadata API 怎样保存信息

不知道大家有没有感觉很神奇，只是通过装饰器声明了一下，然后启动 Nest 应用，这时候对象就给创建好了，依赖也给注入了。

那它是怎么实现的呢？

大家如果就这样去思考它的实现原理，还真不一定能想出来，因为缺少了一些前置知识。

也就是实现 Nest 最核心的一些 api：Reflect 的 metadata 的 api。

有的同学会说，Reflect 的 api 我很熟呀，就是操作对象的属性、方法、构造器的一些 api：

比如 Reflect.get 是获取对象属性值

![图 3](../assets/nest-ref/942a082b5434.png)

*图 3：参考教程中与“比如 Reflect.get 是获取对象属性值”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b5a7ba0e6dc94d0fb842cafc25ac4dd2~tplv-k3u1fbpfcp-watermark.image?)。*

Reflect.set 是设置对象属性值

![图 4](../assets/nest-ref/8d9a71b8c29c.png)

*图 4：参考教程中与“Reflect.set 是设置对象属性值”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/69c386cd587d4b958212a5ee1ee09a96~tplv-k3u1fbpfcp-watermark.image?)。*

Reflect.has 是判断对象属性是否存在

![图 5](../assets/nest-ref/481b9fd34566.png)

*图 5：参考教程中与“Reflect.has 是判断对象属性是否存在”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/783e8067a805459d9ec0d56292f529a4~tplv-k3u1fbpfcp-watermark.image?)。*

Reflect.apply 是调用某个方法，传入对象和参数

![图 6](../assets/nest-ref/c047597b5471.png)

*图 6：参考教程中与“Reflect.apply 是调用某个方法，传入对象和参数”对应的界面、结果或结构示意。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7708d7a8c01a4fb6ae10b51b98442921~tplv-k3u1fbpfcp-watermark.image?)。*

Reflect.construct 是用构造器创建对象实例，传入构造器参数

![图 7](../assets/nest-ref/8f736cc69288.png)

*图 7：参考教程中与“Reflect.construct 是用构造器创建对象实例，传入构造器参数”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ed7bde270882465cb9ffdc624bbb4e61~tplv-k3u1fbpfcp-watermark.image?)。*

这些 api 在 [MDN 文档](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Reflect)里可以查到，因为它们都已经是 es 标准了，也被很多浏览器实现了。

实现 Nest 用到的 `Reflect.defineMetadata` 没有进入 ECMAScript 标准，它来自早期的 metadata 提案，现在由 [reflect-metadata](https://rbuckton.github.io/reflect-metadata/) 这个包作为旧版装饰器的配套继续维护。

![图 8](../assets/nest-ref/23f3acdd8986.png)

*图 8：参考教程展示的 Reflect metadata API 页面；来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/a9cf799a18794e0a903170b6bf76fa21~tplv-k3u1fbpfcp-watermark.image?)。*

它有这些 api：

```ts
Reflect.defineMetadata(metadataKey, metadataValue, target);

Reflect.defineMetadata(metadataKey, metadataValue, target, propertyKey);

let result = Reflect.getMetadata(metadataKey, target);

let result = Reflect.getMetadata(metadataKey, target, propertyKey);
```

Reflect.defineMetadata 和 Reflect.getMetadata 分别用于设置和获取某个类的元数据，如果最后传入了属性名，还可以单独为某个属性设置元数据。

那元数据存在哪呢？

元数据保存在目标对象对应的内部表里。

给类或静态属性添加元数据时，目标是类构造函数；给实例属性或方法添加元数据时，目标通常是原型或实例。

`reflect-metadata` 内部用 `WeakMap` 记录这些表，不会在对象上新增 `[[Metadata]]` 这样的普通属性。

这有啥用呢？

看上面的 api 确实看不出啥来，但它也支持装饰器的方式使用：

```ts
@Reflect.metadata(metadataKey, metadataValue)
class C {

  @Reflect.metadata(metadataKey, metadataValue)
  method() {
  }
}

```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

Reflect.metadata 装饰器当然也可以再封装一层：

```ts
function Type(type) {
    return Reflect.metadata("design:type", type);
}
function ParamTypes(...types) {
    return Reflect.metadata("design:paramtypes", types);
}
function ReturnType(type) {
    return Reflect.metadata("design:returntype", type);
}

@ParamTypes(String, Number)
class Guang {
  constructor(text, i) {
  }

  @Type(String)
  get name() { return "text"; }

  @Type(Function)
  @ParamTypes(Number, Number)
  @ReturnType(Number)
  add(x, y) {
    return x + y;
  }
}
```

然后我们就可以通过 Reflect metadata 的 api 获取这个类和对象的元数据了：

```ts
let obj = new Guang("a", 1);

let paramTypes = Reflect.getMetadata("design:paramtypes", obj, "add");
// [Number, Number]
```

这里我们用 Reflect.getMetadata 的 api 取出了 add 方法的参数的类型。

看到这里，大家是否明白 nest 的原理了呢？

我们再看下 nest 的源码：

![图 9](../assets/nest-ref/184594c7d821.png)

*图 9：参考教程中与“我们再看下 nest 的源码：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f2bb578b9b624bf993aaedc250ec053d~tplv-k3u1fbpfcp-watermark.image?)。*

上面就是 @Module 装饰器的实现，里面就调用了 Reflect.defineMetadata 来给这个类添加了一些元数据。

所以我们这样用的时候：

```ts
import { Module } from '@nestjs/common';
import { CatsController } from './cats.controller';
import { CatsService } from './cats.service';

@Module({
  controllers: [CatsController],
  providers: [CatsService],
})
export class CatsModule {}
```

其实就是给 CatsModule 添加了 controllers 的元数据和 providers 的元数据。

后面创建 IOC 容器的时候就会取出这些元数据来处理：

![图 10](../assets/nest-ref/71a5483f8d74.png)

*图 10：参考教程中与“后面创建 IOC 容器的时候就会取出这些元数据来处理：”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/12e7eca6e54e4fa1867b16b83237135a~tplv-k3u1fbpfcp-watermark.image?)。*

![图 11](../assets/nest-ref/763eb807799e.png)

*图 11：参考教程中与“后面创建 IOC 容器的时候就会取出这些元数据来处理：”对应的界面、结果或结构示意。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/32ea9f7aa5374ce681053a4dcae06723~tplv-k3u1fbpfcp-watermark.image?)。*

而且 @Controller 和 @Injectable 的装饰器也是这样实现的：

![图 12](../assets/nest-ref/83b8f73b5e9f.png)

*图 12：参考教程中与“而且 @Controller 和 @Injectable 的装饰器也是这样实…”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/bd7235bd63374965a7d55c5866471983~tplv-k3u1fbpfcp-watermark.image?)。*

![图 13](../assets/nest-ref/ea19e421c7e2.png)

*图 13：参考教程中与“而且 @Controller 和 @Injectable 的装饰器也是这样实…”对应的界面、结果或结构示意。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c82a1514a28749668ec631b7e565e466~tplv-k3u1fbpfcp-watermark.image?)。*

Nest 的实现原理就是通过装饰器给 class 或者对象添加元数据，然后初始化的时候取出这些元数据，进行依赖的分析，然后创建对应的实例对象就可以了。

所以说，nest 实现的核心就是 Reflect metadata 的 api。

这组 `Reflect.defineMetadata` API 没有进入 ECMAScript 标准，使用时需要加载 `reflect-metadata` 包。

它现在主要服务旧版 `experimentalDecorators` 项目；TC39 后来推进的 Stage 3 decorator metadata 对应 TypeScript 的 5.2 版本引入的 `context.metadata`，两者不要混为一谈。

其实还有一个疑问，依赖的扫描可以通过 metadata 数据，但是创建的对象需要知道构造器的参数，现在并没有添加这部分 metadata 数据呀：

比如这个 CatsController 依赖了 CatsService，但是并没有添加 metadata 呀：

```ts
import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CatsService } from './cats.service';
import { CreateCatDto } from './dto/create-cat.dto';

@Controller('cats')
export class CatsController {
  constructor(private readonly catsService: CatsService) {}

  @Post()
  async create(@Body() createCatDto: CreateCatDto) {
    this.catsService.create(createCatDto);
  }

  @Get()
  async findAll(): Promise<Cat[]> {
    return this.catsService.findAll();
  }
}
```

这就不得不提到 TypeScript 的优势了，TypeScript 支持编译时自动添加一些 metadata 数据：

比如这段代码：

```ts
import "reflect-metadata";

class Guang {
  @Reflect.metadata("名字", "光光")
  public say(a: number): string {
    return '加油鸭';
  }
}
```

这段代码展示了当前步骤的写法和关键参数，可以结合下文说明理解每一部分的作用。

按理说我们只添加了一个元数据，生成的代码也确实是这样的：

![图 14](../assets/nest-ref/a66e087b1a1e.png)

*图 14：参考教程中与“按理说我们只添加了一个元数据，生成的代码也确实是这样的：”对应的界面、结果或结构示意。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4c525cd38ea542bab80ef31a15719265~tplv-k3u1fbpfcp-watermark.image?)。*

## 本章小结

`reflect-metadata` 让任意对象可以保存键值对形式的说明，读写通过 `Reflect` 上的方法完成。

类装饰器写入构造函数，方法装饰器写入方法函数，两者是不同宿主。

`getMetadata` 会沿原型链查找，`getOwnMetadata` 只看自身，`Reflector` 封装了常用读取方式。

`reflect-metadata` 的 API 来自早期提案；TypeScript 的 5.2 版本引入的 `context.metadata` 和 `Symbol.metadata` 属于标准装饰器的另一套机制，两者不要混用。

下一篇看 TypeScript 在编译时自动生成的 `design:paramtypes`，它也是写到构造函数上的一类元数据。

## 参考链接

- [reflect-metadata 文档](https://github.com/rbuckton/reflect-metadata)
- [TypeScript 5.2 Release Notes: Decorator Metadata](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-2.html#decorator-metadata)
- [MDN: Reflect](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Reflect)
- [NestJS: Guards](https://docs.nestjs.com/guards)
- [NestJS: Custom decorators](https://docs.nestjs.com/custom-decorators)
- [NestJS: Reflector](https://docs.nestjs.com/fundamentals/reflector)
