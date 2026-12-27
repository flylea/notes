# emitDecoratorMetadata 与 design 类型元数据

`RoomsController` 的构造器只写了 `private readonly rooms: RoomsService`，没有 `@Inject`。

Nest 启动时仍然知道要注入 `RoomsService`，并把已经创建好的实例传进来。

这条线索来自 TypeScript 编译器自动生成的一段额外代码。

打开 `tsconfig.json` 里的 `emitDecoratorMetadata` 之后，每个带装饰器的声明都会多出 `design:` 开头的元数据。

这一章看这些元数据长什么样、哪些类型能还原、哪些类型会丢失。

![TypeScript 编译器在带装饰器的类上生成 design:paramtypes 元数据](../assets/0504-1-design-paramtypes.svg)

*图 1：编译器生成 `design:paramtypes`，Nest 在启动时读取这个数组，把它当作构造器各位置的查找线索。*

## 编译后多出来的几行

写一个带装饰器的类，观察 TypeScript 生成的 JavaScript。

```ts
function mark(_target: unknown) {}

class RoomsService {}

@mark
class RoomsController {
  constructor(private readonly rooms: RoomsService) {}
}
```

上面这个类只带一个装饰器，下面用项目里的编译器编译它，观察类定义后面多出的那段调用。

```js
__decorate([
  __metadata("design:paramtypes", [RoomsService])
], RoomsController);
```

上面这段输出由编译器插入，`__metadata` 最终调用 `Reflect.metadata` 把数组写到构造函数上。

它与上一章的 `Reflect.defineMetadata` 写入的是同一张登记表，键名固定为 `design:paramtypes`。

读取时拿到的就是 `[RoomsService]`，数组下标对应构造器参数的位置。

Nest 的依赖注入正是把这个数组里的每一项当作 token 去查找 Provider。

`design:` 元数据一共有三种键。

| 键 | 写在哪里 | 内容 |
| --- | --- | --- |
| `design:type` | 属性或参数 | 单个类型对应的构造函数 |
| `design:paramtypes` | 类构造函数 | 构造器每个参数的类型数组 |
| `design:returntype` | 方法函数 | 返回值类型对应的构造函数 |

Nest 做构造器注入时主要读取 `design:paramtypes`。

## 哪些类型能还原，哪些会丢失

不是所有类型标注都能变成运行时值，编译器的规则和类型擦除一致。

![不同类型标注生成的 design:paramtypes 对比](../assets/0504-2-design-types-table.svg)

*图 2：类保留为构造函数，接口变成 `Object`，基本类型变成包装构造函数，泛型参数直接丢失。*

把几组常见写法放在一个练习文件里编译，再用 `Reflect.getMetadata` 读出来。

```ts
function mark(_target: unknown) {}

@mark
class ByInterface {
  constructor(private readonly repository: RoomRepository) {}
}

@mark
class Primitives {
  constructor(
    private readonly name: string,
    private readonly capacity: number,
    private readonly enabled: boolean,
    private readonly tags: string[],
    private readonly date: Date,
  ) {}
}

@mark
class Generics {
  constructor(private readonly items: Promise<RoomsService>) {}
}
```

上面三个类都带装饰器，用 `Reflect.getMetadata` 读取它们的 `design:paramtypes`，打印结果分别是：

```text
[ 'Object' ]
[ 'String', 'Number', 'Boolean', 'Array', 'Date' ]
[ 'Promise' ]
```

上面第一行来自接口 `RoomRepository`，运行时只剩 `Object`。

第二行来自基本类型和数组、日期，它们对应 JavaScript 内置的包装构造函数。

第三行原本写的是 `Promise<RoomsService>`，泛型参数被擦除，只剩下 `Promise`。

这三行结果说明，`design:paramtypes` 只能作为“类注入”的线索。

接口、联合类型、字面量类型和泛型参数都没有对应的运行时类，不能靠它推断。

## 装饰器是生成元数据的前提

`emitDecoratorMetadata` 不会给所有类都生成元数据。

只有带至少一个装饰器的声明，编译器才会插入 `__metadata` 调用。

所以项目里的服务类都要写 `@Injectable()`，控制器要写 `@Controller()`。

去掉 `RoomsService` 上的 `@Injectable()`，它又出现在别的构造器参数里时，编译产物里就没有这条记录。

容器读不到参数类型，启动时报错，提示无法解析依赖。

恢复办法是在类上补回 `@Injectable()`，然后重新编译并启动。

即使类 constructor 为空，保留 `@Injectable()` 也不会带来额外开销，它只写入一个标记。

## 显式 `@Inject` 与自动推断的关系

`@Inject(token)` 会把自己的记录写到另一个键 `self:paramtypes`。

看 `@nestjs/common` 里的实现，可以确认它做了两件事。

```ts
export function Inject(token) {
  return (target, key, index) => {
    const dependencies = Reflect.getMetadata('self:paramtypes', target) || [];
    Reflect.defineMetadata(
      'self:paramtypes',
      [...dependencies, { index, param: token }],
      target,
    );
  };
}
```

上面这段代码省略了属性注入的分支和类型标注。

它把 `{ index, param }` 追加到构造函数上的 `self:paramtypes` 数组里。

容器解析构造器时，先看 `self:paramtypes` 里有没有这个位置的显式 token。

有就按这个 token 查找，没有才退回去看 `design:paramtypes`。

这就是 `RoomsService` 写成 `@Inject(PRISMA) private readonly db: Database` 能正常工作的原因。

`Database` 是接口，自动推断只会得到 `Object`，显式 token 把查找键改成了 `PRISMA`。

## 常见失败与恢复

启动时报 `Nest can't resolve dependencies`，先确认出问题的参数有没有 `@Inject`。

参数类型是接口或联合类型时必须写 `@Inject(token)`，因为编译器只能生成 `Object`。

参数类型是类时，检查三件事：类上有没有 `@Injectable()`、导入语句有没有带 `type`、提供它的模块有没有导出。

导入写成 `import type { RoomsService }` 时，当前配置下 `design:paramtypes` 记录的是 `Function`。

改成普通 `import { RoomsService }` 后，记录变回 `RoomsService`，容器才能按类找到 Provider。

如果改完仍失败，打开编译产物搜索 `design:paramtypes`，看实际生成的数组是不是你以为的那个类。

## 本章小结

`emitDecoratorMetadata` 让编译器为带装饰器的声明生成 `design:type`、`design:paramtypes` 和 `design:returntype`。

类类型能还原成构造函数，接口变成 `Object`，泛型参数丢失，基本类型变成包装构造函数。

`@Inject(token)` 写入 `self:paramtypes`，优先级高于自动推断。

装饰器生成数据，元数据保存数据，下一篇自己写一个容器，用这两类信息把对象创建和注入串起来。

## 参考链接

- [TypeScript: emitDecoratorMetadata](https://www.typescriptlang.org/tsconfig#emitDecoratorMetadata)
- [NestJS: Providers](https://docs.nestjs.com/providers)
- [NestJS: Injection scopes](https://docs.nestjs.com/fundamentals/injection-scopes)
- [reflect-metadata 文档](https://github.com/rbuckton/reflect-metadata)
