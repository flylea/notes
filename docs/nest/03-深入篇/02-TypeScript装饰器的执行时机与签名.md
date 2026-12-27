# TypeScript 装饰器的执行时机与签名

打开 `rooms.controller.ts`，每个路由方法上面都有一行 `@Get()` 或 `@Post()`。

它们看起来像注释或类型标注，实际上都是函数。

这些函数在模块被导入、类定义的时候运行，把路由信息写到类上。

真正处理请求时，Nest 不会再执行 `@Get()`，只会调用被它标记的方法。

搞清楚装饰器什么时候执行、参数长什么样，才能读懂 Nest 的内置装饰器，也才能自己写一个。

## 装饰器是类定义阶段执行的函数

在 `apps/nest_example/scratch/decorator-demo.ts` 写入一个最小例子。

```ts
function mark(target: Function) {
  console.log('mark 被执行：', target.name);
}

@mark
class RoomsService {}

console.log('类定义结束');
```

用 `tsx` 或 `tsc` 编译后运行这个文件，终端先打印 `mark 被执行： RoomsService`，再打印 `类定义结束`。

上面这段输出说明，装饰器在 `class RoomsService {}` 求值时立即执行。

它不会等到创建对象，更不会等到某个请求进来。

导入一次模块，装饰器就执行一次，所以装饰器里不适合写查数据库、读请求头这类按请求变化的工作。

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

上面第一行让 TypeScript 按旧版装饰器规则编译 `@Get()` 这类写法。

第二行让编译器额外生成 `design:paramtypes` 等信息，下一篇会专门看它生成了什么。

这两项少一个，装饰器读到的参数就可能和 Nest 的预期不一致。

新建项目时不要从零手写 `tsconfig.json`，用 `nest new` 生成的配置再按需调整。

## 四类装饰器各拿到什么

装饰器可以贴在类、方法、属性或参数上，四种位置对应四种函数签名。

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

方法装饰器接收原型、方法名和属性描述符，还能返回新的描述符替换原方法。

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

参数装饰器接收原型、方法名和参数下标，它可以返回 `undefined`，只负责写元数据。

```ts
function markParam(): ParameterDecorator {
  return (target, propertyKey, parameterIndex) => {
    console.log(String(propertyKey), '的第', parameterIndex, '个参数');
  };
}
```

上面的 `parameterIndex` 从 0 开始，`@Param('id') id: string` 是方法的第一个参数时就是 0。

属性装饰器只拿到原型和属性名，拿不到属性值。

所以 Nest 的路由装饰器都贴方法，不贴类字段。

## 多个装饰器按什么顺序执行

同一段代码里常会叠加好几个装饰器，比如 `@Post()`、`@Can(...)`、`@ApiOperation(...)`。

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

按项目里的 TypeScript 6 配置编译并运行，打印顺序是：

```text
evaluate:method
evaluate:param
apply:param
apply:method
evaluate:class
apply:class
```

上面这段结果可以拆成两条规则来记。

写在类成员上的装饰器先于类装饰器执行，所以方法上的 `@Get()` 先于类上的 `@Controller()`。

同一位置的多个装饰器，工厂函数从上往下求值，得到的装饰器函数再从下往上应用。

平时写的 `@Get(':id')` 中，`get(':id')` 只是工厂调用，真正写元数据的动作发生在应用阶段。

这个顺序在调试自定义装饰器时很有用：类装饰器执行时，方法上的元数据已经写完了。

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

## 内置装饰器往对象上写了什么

`@Controller('rooms')` 把路由前缀写到 `RoomsController` 构造函数上。

`@Get(':id')` 把请求方法和路径写到 `findOne` 这个方法上。

`@Inject(PRISMA)` 把“第几个参数用哪个 token”写到 `RoomsService` 构造函数上。

`@Can(RoomPolicy, 'manage')` 把授权策略写到方法或类上，守卫运行时读取。

这些信息都保存在 JavaScript 对象的元数据里，下一篇会打开这张元数据表。

装饰器负责登记，具体什么时候读取、怎样执行，由 Nest 的启动流程和请求管线决定。

## 常见失败与恢复

自定义方法装饰器最常见的问题是 `this` 丢失。

把上面的 `function (...args)` 改成箭头函数后，调用控制器方法会报 `Cannot read properties of undefined`。

原因是箭头函数没有自己的 `this`，它取的是装饰器函数定义时的 `this`，而不是调用方法时的实例。

恢复办法是保留普通函数写法，用 `original.apply(this, args)` 把调用者的 `this` 传进去。

另一个常见现象是路由返回 `404`，所有 `@Get()` 都像没写一样。

先检查 `tsconfig.json` 里的 `experimentalDecorators` 是否为 `true`，再检查启动入口有没有第一行 `import 'reflect-metadata'`。

如果只有某个方法不匹配路由，检查装饰器是不是贴在了箭头函数类字段上，改回普通类方法即可。

修改后重启应用，用 `curl -i http://localhost:3000/api/rooms` 确认状态码恢复为 `200`。

## 本章小结

装饰器是类定义阶段执行的函数，一次导入只执行一次。

类、方法、属性、参数四类装饰器接收不同的目标，方法装饰器可以包装原方法。

同一位置的装饰器先从上往下求值，再从下往上应用，成员装饰器早于类装饰器。

Nest 的内置装饰器把路由、依赖和授权信息写进元数据，下一篇来看这些元数据保存在哪里、怎样读取。

## 参考链接

- [TypeScript Handbook: Decorators](https://www.typescriptlang.org/docs/handbook/decorators.html)
- [NestJS: Controllers](https://docs.nestjs.com/controllers)
- [NestJS: Custom decorators](https://docs.nestjs.com/custom-decorators)
- [NestJS: Custom route decorators](https://docs.nestjs.com/custom-decorators#custom-route-decorators)
