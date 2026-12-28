# TypeScript 装饰器的执行时机与签名

打开 `rooms.controller.ts`，每个路由方法上面都有一行 `@Get()` 或 `@Post()`。

它们看起来像注释或类型标注，实际上都是函数。

这些函数在模块被导入、类定义求值的时候运行，把路由信息写到类或方法上。

处理请求时，Nest 不会为每个请求重新执行 `@Get()`，只会调用被它标记的方法。

搞清楚装饰器是什么、什么时候执行、参数长什么样，才能读懂 Nest 的内置装饰器，也才能自己写一个。

## 装饰器的本质是类定义阶段的函数调用

TypeScript 官方手册把装饰器定义为一种特殊声明，可以附着在类声明和类成员上。

写法是 `@expression`，这里的表达式在运行时必须求值为一个函数。

这个函数在类定义求值时被调用，拿到类、方法或参数所在的位置。

它可以修改目标对象，也可以把信息登记到目标对象上。

写一个最小例子：

```ts
function mark(target: Function) {
  console.log('mark 被执行：', target.name);
}

@mark
class RoomsService {}

console.log('类定义结束');
```

用项目里的 TypeScript 编译并运行这个文件，终端先打印 `mark 被执行： RoomsService`，再打印 `类定义结束`。

这说明装饰器在 `class RoomsService {}` 求值时立即执行。

它不会等到创建对象，更不会等到某个请求进来。

导入一次模块，装饰器就执行一次，所以装饰器里不适合写查数据库、读请求头这类按请求变化的工作。

把这段源码交给 TypeScript 6 编译，`mark` 会被编译器改写成一个 `__decorate` 调用：

```js
let RoomsService = class RoomsService {
};
RoomsService = __decorate([
    mark
], RoomsService);
```

`__decorate` 是编译器生成的辅助函数。

它在运行时从右往左调用装饰器数组里的函数，再把返回值写回类定义。

这段编译结果揭示了装饰器的本质：语法层写的是 `@mark`，运行时执行的是普通函数调用。

函数可以修改类或方法，也可以把声明写进元数据。

TypeScript Handbook 的装饰器页面描述的是旧版实验装饰器。

NestJS 当前使用的就是这套规则。

TypeScript 5.0 起还支持另一套标准装饰器，后面会单独对比，但 Nest 项目里遇到的 `@Controller`、`@Get`、`@Param` 都按旧版规则工作。

![装饰器在模块导入阶段执行，Nest 启动时读取它们写下的元数据](../assets/0502-1-decorator-timeline.svg)

*图 1：装饰器在类定义时写入元数据，启动扫描和请求处理是两个更晚的阶段。*

## 项目里启用了哪两个编译选项

装饰器要按 Nest 期待的方式工作，`tsconfig.json` 里有两个关键选项。

```json
{
  "compilerOptions": {
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true
  }
}
```

`experimentalDecorators` 让 TypeScript 按旧版装饰器规则编译 `@Get()` 这类写法。

`emitDecoratorMetadata` 让编译器额外生成 `design:type`、`design:paramtypes` 和 `design:returntype` 等类型元数据。

下一篇会专门看它生成了什么。

这两项存在依赖关系：只写 `emitDecoratorMetadata`，TypeScript 会直接报错：

```text
error TS5052: Option 'emitDecoratorMetadata' cannot be specified without specifying option 'experimentalDecorators'.
```

所以新建项目时不要从零手写 `tsconfig.json`，用 `nest new` 生成的配置再按需调整。

装饰器本身不负责保存元数据。

`reflect-metadata` 在全局 `Reflect` 对象上增加 `defineMetadata`、`getMetadata` 等方法，让任意对象都能挂一张隐藏的键值表。

`@nestjs/common` 和 `@nestjs/core` 的入口文件本身会导入 `reflect-metadata`。

项目入口 `src/main.ts` 仍然显式写 `import 'reflect-metadata';`，让依赖关系更清楚，也让不经过 Nest 的独立脚本不会漏掉这个 polyfill。

## 四类装饰器各拿到什么

旧版装饰器可以贴在类、方法、属性或参数上，四种位置对应四种函数签名。

TypeScript 把这些签名定义在 `lib.decorators.legacy.d.ts` 里：

```ts
declare type ClassDecorator = <TFunction extends Function>(
  target: TFunction,
) => TFunction | void;

declare type MethodDecorator = <T>(
  target: Object,
  propertyKey: string | symbol,
  descriptor: TypedPropertyDescriptor<T>,
) => TypedPropertyDescriptor<T> | void;

declare type PropertyDecorator = (
  target: Object,
  propertyKey: string | symbol,
) => void;

declare type ParameterDecorator = (
  target: Object,
  propertyKey: string | symbol | undefined,
  parameterIndex: number,
) => void;
```

![类、方法、属性、参数装饰器接收不同的目标和参数位置](../assets/0502-2-decorator-kinds.svg)

*图 2：四类装饰器接收的参数不同，方法装饰器还能读取并替换方法描述符。*

类装饰器接收构造函数本身。

```ts
function classLabel(name: string) {
  return (target: Function) => {
    console.log(name, target.name);
  };
}

@classLabel('rooms')
class RoomsController {}
```

上面的 `target` 是 `RoomsController` 构造函数，不是它的实例。

类装饰器可以返回一个新的构造函数，用它替换原来的类定义。

Nest 的类装饰器通常只写入元数据，不替换构造函数。

方法装饰器接收原型、方法名和属性描述符，还能返回新的描述符替换原方法。

读取器（getter）和设置器（setter）装饰器与它使用同一套参数。

```ts
function logCall(): MethodDecorator {
  return (target, propertyKey, descriptor) => {
    const original = descriptor.value as (...args: unknown[]) => unknown;
    descriptor.value = function (...args: unknown[]) {
      console.log('调用方法：', String(propertyKey));
      return original.apply(this, args);
    };
  };
}

class RoomsController {
  @logCall()
  findAll() {
    return [];
  }
}
```

这段代码里的 `function` 不能写成箭头函数，原因在后面的失败分支里说明。

`target` 是 `RoomsController.prototype`，所以同一控制器创建多个实例时，包装后的方法也只有一个。

属性装饰器只拿到原型和属性名，拿不到属性值，也不能替换属性的描述符。

所以它只适合记录元数据，不适合包装属性读取过程。

Nest 的路由装饰器都贴方法或参数，不贴类字段。

参数装饰器接收原型、方法名和参数下标，它可以返回 `undefined`，返回值会被忽略。

它只负责观察参数位置或写入元数据。

```ts
function markParam(): ParameterDecorator {
  return (target, propertyKey, parameterIndex) => {
    console.log(String(propertyKey), '的第', parameterIndex, '个参数');
  };
}
```

上面的 `parameterIndex` 从 0 开始，`@Param('id') id: string` 是方法的第一个参数时就是 0。

Nest 的参数装饰器走的就是这条路：`@Param('id')` 把参数下标、取值位置和键名写到方法元数据里，启动时再解析成参数映射。

## 多个装饰器按什么顺序执行

同一段代码里常会叠加好几个装饰器，比如 `@Post()`、`@SetMetadata(...)`、`@ApiOperation(...)`。

写一个记录执行过程的例子，观察实际顺序。

```ts
const events: string[] = [];

function trace(label: string) {
  events.push(`evaluate:${label}`);
  return (..._args: unknown[]) => {
    events.push(`apply:${label}`);
  };
}

@trace('class')
class Demo {
  @trace('method')
  run(@trace('param') value: string) {
    return value;
  }
}

console.log(events.join('\n'));
```

上面的示例按项目里的 TypeScript 6 配置编译并运行，打印顺序是：

```text
evaluate:method
evaluate:param
apply:param
apply:method
evaluate:class
apply:class
```

上面这段结果可以拆成两条规则来记。

参数装饰器先于方法装饰器应用，方法、属性、读取器这类成员装饰器先于类装饰器应用。

同一位置的多个装饰器，工厂函数从上往下求值，得到的装饰器函数再从下往上应用。

把同一位置的两个装饰器放在一起，再运行一次：

```ts
@trace('class-a')
@trace('class-b')
class Demo {
  @trace('method-a')
  @trace('method-b')
  run() {
    return 1;
  }
}
```

打印顺序是：

```text
evaluate:method-a
evaluate:method-b
apply:method-b
apply:method-a
evaluate:class-a
evaluate:class-b
apply:class-b
apply:class-a
```

平时写的 `@Get(':id')` 中，`get(':id')` 只是工厂调用。

它返回真正要应用的函数，写入元数据的动作发生在应用阶段。

这个顺序在调试自定义装饰器时很有用：类装饰器执行时，方法上的元数据已经写完了。

工厂函数适合接收配置，真正的工作应该放进 Guard、Interceptor 或 Service，在请求阶段执行。

Nest 里的 `@UseGuards(AuthGuard)` 也不是每个请求都重新求值。

它在类定义时把 `AuthGuard` 类记录到元数据里，Nest 启动时读取，再在请求进入路由前创建并调用守卫实例。

## 装饰器工厂与组合写法

Nest 的内置装饰器大多会返回一个装饰器工厂，调用后才返回函数。

`@Get()` 和 `@Get(':id')` 都是先调用工厂，再把返回的函数贴到方法上。

需要把几个装饰器打包成一个时，用 `applyDecorators`。

```ts
import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';

export const ADMIN_ONLY = 'admin_only';

export function AdminOnly() {
  return applyDecorators(
    SetMetadata(ADMIN_ONLY, true),
    ApiBearerAuth('access-token'),
  );
}
```

上面的 `AdminOnly()` 会依次应用 `SetMetadata` 和 `ApiBearerAuth`，效果等于在方法上写两行装饰器。

它只是组合，不会引入新的执行时机。

## TypeScript 5.0 之后的标准装饰器

TypeScript 5.0 的发布说明加入了 Stage 3 标准装饰器。

不开启 `experimentalDecorators` 时，TypeScript 按新的标准装饰器规则编译；开启后仍按旧版实验装饰器规则编译。

两套规则在签名、执行顺序和可用位置上都有差别。

标准装饰器不再直接接收 `target`、`propertyKey` 和描述符，而是接收被装饰的值和一个上下文对象：

```ts
function logCall<This, Args extends unknown[], Return>(
  originalMethod: (this: This, ...args: Args) => Return,
  context: ClassMethodDecoratorContext<
    This,
    (this: This, ...args: Args) => Return
  >,
) {
  return function (this: This, ...args: Args): Return {
    console.log(`调用 ${String(context.name)}`);
    return originalMethod.call(this, ...args);
  };
}

class RoomsController {
  @logCall
  findAll() {
    return [];
  }
}
```

这里的第二个参数 `context` 提供 `kind`、`name`、`static`、`private`、`access`、`addInitializer` 和 `metadata` 等字段。

`kind` 说明装饰的是类、方法、字段、读取器、设置器还是 `accessor`。

`addInitializer` 可以登记一个在类定义完成或实例初始化时执行的函数。

标准装饰器可以装饰类、方法、字段、读取器、设置器和 `accessor`，但不能装饰参数。

把 `@mark` 写在方法参数上，TypeScript 会报错：

```text
error TS1206: Decorators are not valid here.
```

标准装饰器也不支持 `emitDecoratorMetadata`。

`emitDecoratorMetadata` 和 `experimentalDecorators` 一起开启时，按旧版规则编译；只开 `emitDecoratorMetadata` 会被 TypeScript 拒绝。

标准装饰器的求值顺序也与旧版不同。

用同一段 `trace` 代码，去掉 `experimentalDecorators` 再编译运行，打印顺序是：

```text
evaluate:class-a
evaluate:class-b
evaluate:method-a
evaluate:method-b
apply:method-b
apply:method-a
apply:class-b
apply:class-a
```

类装饰器的工厂先求值，成员装饰器的工厂再求值；应用阶段仍然从下往上，成员先于类。

TypeScript 5.2 还给标准装饰器加入了 `context.metadata`。

它把元数据写到类的 `Symbol.metadata` 属性上，和 `reflect-metadata` 的 `Reflect.defineMetadata` 是两套不同的机制。

Node.js 当前版本没有内置 `Symbol.metadata`，使用前需要补 polyfill；这一套机制也不在 NestJS 当前版本的主线里使用。

详细写法放在下一篇的“标准装饰器的 metadata”小节。

NestJS 依赖参数装饰器 `@Param`、`@Body`、`@Inject`，也依赖 `emitDecoratorMetadata` 生成的 `design:paramtypes`。

因此 Nest 项目的 `tsconfig.json` 继续保留 `experimentalDecorators` 和 `emitDecoratorMetadata`。

不要在 Nest 项目里打开标准装饰器后再混用旧版参数装饰器。

## 内置装饰器往对象上写了什么

`@Controller('rooms')` 把路由前缀写到 `RoomsController` 构造函数上。

`@Get(':id')` 把请求方法和路径写到 `findOne` 这个方法函数上。

`@Inject(PRISMA)` 把“第几个参数用哪个 token”写到 `RoomsService` 构造函数上。

`@SetMetadata(key, value)` 把自定义信息写到方法函数或类构造函数上。

Nest 在 `@nestjs/common/constants.js` 里集中定义了这些键名，例如：

| 常量 | 实际字符串 | 写在哪里 |
| --- | --- | --- |
| `PATH_METADATA` | `path` | 类构造函数或方法函数 |
| `METHOD_METADATA` | `method` | 方法函数 |
| `PARAMTYPES_METADATA` | `design:paramtypes` | 类构造函数 |
| `SELF_DECLARED_DEPS_METADATA` | `self:paramtypes` | 类构造函数 |
| `GUARDS_METADATA` | `__guards__` | 方法函数或类构造函数 |

`@SetMetadata` 的源码可以直接看出写入位置：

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
  decoratorFactory.KEY = metadataKey;
  return decoratorFactory;
};
```

方法装饰器能拿到 `descriptor`，于是把元数据写到 `descriptor.value`，也就是方法函数自己。

类装饰器没有 `descriptor`，于是写到 `target`，也就是类构造函数。

这些信息都保存在 JavaScript 对象的元数据里，下一篇会打开这张元数据表。

## 常见失败与恢复

自定义方法装饰器最常见的问题是 `this` 丢失。

把上面的 `function (...args)` 改成箭头函数后，调用控制器方法会报 `Cannot read properties of undefined`。

原因是箭头函数没有自己的 `this`，它取的是装饰器函数定义时的 `this`，而不是调用方法时的实例。

恢复办法是保留普通函数写法，用 `original.apply(this, args)` 把调用者的 `this` 传进去。

另一个常见现象是路由返回 `404`，所有 `@Get()` 都像没写一样。

先检查 `tsconfig.json` 里的 `experimentalDecorators` 是否为 `true`，再检查启动入口有没有 `import 'reflect-metadata'`。

如果只有某个方法不匹配路由，检查装饰器是不是贴在了箭头函数类字段上，改回普通类方法即可。

如果编译器报 `TS1206: Decorators are not valid here`，说明项目正在按标准装饰器编译，却写了参数装饰器。

在 Nest 项目里打开 `experimentalDecorators`，再重新编译启动。

如果启动时提示无法解析某个构造器参数，检查类上有没有 `@Injectable()`，并确认 `emitDecoratorMetadata` 没有关掉。

修改后重启应用，用 `curl -i http://localhost:3000/api/rooms` 确认状态码恢复为 `200`。

## 本章小结

装饰器是类定义阶段执行的函数，一次导入只执行一次。

TypeScript 会把 `@mark` 转成 `__decorate` 调用，装饰器可以修改目标或写入元数据。

类、方法、属性、参数四类装饰器接收不同的目标，方法装饰器可以包装或替换原方法。

旧版规则下，同一位置的装饰器先从上往下求值，再从下往上应用，成员装饰器早于类装饰器。

TypeScript 5.0 的标准装饰器使用 `(value, context)` 签名，不支持参数装饰器和 `emitDecoratorMetadata`，求值顺序也不同。

NestJS 当前依赖旧版参数装饰器和 `design:paramtypes`，所以继续使用 `experimentalDecorators` 和 `emitDecoratorMetadata`。

Nest 的内置装饰器把路由、依赖和授权信息写进元数据，下一篇来看这些元数据保存在哪里、怎样读取。

## 参考链接

- [TypeScript Handbook: Decorators](https://www.typescriptlang.org/docs/handbook/decorators.html)
- [TypeScript 5.0 Release Notes: Decorators](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-0.html#decorators)
- [TypeScript 5.2 Release Notes: Decorator Metadata](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-2.html#decorator-metadata)
- [TypeScript tsconfig: experimentalDecorators](https://www.typescriptlang.org/tsconfig/#experimentalDecorators)
- [TypeScript tsconfig: emitDecoratorMetadata](https://www.typescriptlang.org/tsconfig/#emitDecoratorMetadata)
- [NestJS: Controllers](https://docs.nestjs.com/controllers)
- [NestJS: Custom decorators](https://docs.nestjs.com/custom-decorators)
- [NestJS: Custom route decorators](https://docs.nestjs.com/custom-decorators#custom-route-decorators)
- [reflect-metadata](https://github.com/rbuckton/reflect-metadata)
