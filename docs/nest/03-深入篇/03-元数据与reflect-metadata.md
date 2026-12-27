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

所以入口文件 `src/main.ts` 的第一行必须是 `import 'reflect-metadata';`。

入口文件之后的模块才会加载控制器和服务，装饰器执行时这些方法已经就位。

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

## 常见失败与恢复

运行脚本时报 `TypeError: Reflect.defineMetadata is not a function`，说明当前模块没有加载 `reflect-metadata`。

在入口文件最上方补 `import 'reflect-metadata';`，并确认它排在其他业务导入之前。

读取结果一直是 `undefined` 时，先检查写入和读取用的键是不是同一个值。

写成 `Reflect.defineMetadata('route:title', ...)`，读取时用 `Symbol('route:title')`，两者不相等。

把键提取成模块级常量或导出的 Symbol，让读写双方引用同一个变量。

如果元数据在子类实例上读不到，检查读取的是不是 `getOwnMetadata`，以及装饰器是不是写在子类自己重写的方法上。

子类重写了同名方法后，父类方法上的元数据不会自动复制到子类方法，需要在子类方法上重新加装饰器。

## 本章小结

`reflect-metadata` 让任意对象可以保存键值对形式的说明，读写通过 `Reflect` 上的方法完成。

类装饰器写入构造函数，方法装饰器写入方法函数，两者是不同宿主。

`getMetadata` 会沿原型链查找，`getOwnMetadata` 只看自身，`Reflector` 封装了常用读取方式。

下一篇看 TypeScript 在编译时自动生成的 `design:paramtypes`，它也是写到构造函数上的一类元数据。

## 参考链接

- [reflect-metadata 文档](https://github.com/rbuckton/reflect-metadata)
- [NestJS: Guards](https://docs.nestjs.com/guards)
- [NestJS: Custom decorators](https://docs.nestjs.com/custom-decorators)
- [NestJS: Reflector](https://docs.nestjs.com/fundamentals/reflector)
