# 第 8 章 Class 类型

类在 JavaScript 里已经是常见写法。TypeScript 在类上加了一层类型检查：属性有没有初始化、成员能不能被外部访问、子类重写的方法签名对不对。这一章从类的基本结构开始，再讲修饰符、继承和抽象类。

## 类也是类型

类声明会同时产生两个东西：一个运行时构造函数，一个实例类型。实例的类型名就是类名：

```ts
class Point {
  x: number;
  y: number;

  constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
  }
}

const point = new Point(1, 2);
```

上面示例中，`point` 的类型是 `Point`。类名可以像接口一样用在标注里：

```ts
function draw(point: Point): void {
  console.log(point.x, point.y);
}
```

`draw` 只要求传入一个具有 `x`、`y` 的 `Point`。运行时它仍然是一个普通对象，类型只在检查和编译阶段存在。

## 属性初始化

实例属性要先声明，再在构造函数或初始化式里赋值。属性有初始值时，可以省略类型标注：

```ts
class Counter {
  count = 0;
  name = "counter";
}
```

这段代码里，`count` 推导为 `number`，`name` 推导为 `string`。

属性没有初始值，也没有在构造函数里赋值时，严格检查会报 TS2564：

```ts
class Bad {
  value: number;
}
```

这段代码不会通过 `strictPropertyInitialization`。改法有三种：给初始值、在构造函数里赋值，或者确认运行前一定赋值时使用非空断言 `!`：

```ts
class Good {
  value: number = 0;
}

class Deferred {
  value!: number;
}
```

`value!` 只跳过初始化检查，不改变运行时。使用它时要能说明谁负责赋值，否则字段在运行时仍然是 `undefined`。

## 访问修饰符：public、protected、private

`public`、`protected` 和 `private` 控制成员在编译时能否被访问：

```ts
class Animal {
  public name: string;
  protected age: number;
  private secret: string;

  constructor(name: string, age: number, secret: string) {
    this.name = name;
    this.age = age;
    this.secret = secret;
  }
}

class Dog extends Animal {
  read(): void {
    console.log(this.name);
    console.log(this.age);
  }
}
```

`name` 在任意位置可访问，`age` 只能在类内部和子类中访问，`secret` 只能在 `Animal` 内部访问。修饰符只影响类型检查，编译后的 JavaScript 不会保留 `private` 关键字。

需要运行时真正的私有字段时，用 JavaScript 的 `#`：

```ts
class Vault {
  #secret = "hidden";

  read(): string {
    return this.#secret;
  }
}
```

`#secret` 由 JavaScript 引擎保证不可从外部访问。TypeScript 的 `private` 可以被 `as any` 绕过，`#` 不能。

## 参数属性、readonly 与 static

构造函数参数前加修饰符，会同时声明属性并赋值：

```ts
class User {
  constructor(
    public id: number,
    private password: string,
    readonly createdAt: Date,
  ) {}
}
```

这段代码等价于先声明三个属性，再在构造函数里逐个赋值。`readonly` 属性只能在声明时或构造函数里赋值，初始化结束后不能再改。

参数属性会生成运行时代码，Node 的类型剥离和 `erasableSyntaxOnly` 不接受它。项目要求可擦除语法时，要展开成显式属性加构造函数赋值。

`static` 成员属于类本身，不属于实例：

```ts
class Counter {
  static instances = 0;

  static create(): Counter {
    Counter.instances++;
    return new Counter();
  }
}

Counter.create();
console.log(Counter.instances);
```

`instances` 通过 `Counter.instances` 访问，不能写成 `this.instances`。静态成员也不能引用类的泛型参数，因为泛型参数在实例化时才确定。

## 继承与 override

`extends` 表示单继承，子类可以重写父类方法：

```ts
class Animal {
  constructor(public name: string) {}

  speak(): string {
    return `${this.name} makes a sound`;
  }
}

class Dog extends Animal {
  override speak(): string {
    return `${this.name} barks`;
  }
}
```

子类构造函数必须先调用 `super()`，再访问 `this`。`override` 明确表示这个方法重写了父类成员；父类没有同名方法时，会报 TS4113。打开 `noImplicitOverride` 后，所有重写都必须写 `override`。

## 抽象类与 implements

`abstract` 类不能直接实例化，抽象成员必须由子类实现：

```ts
abstract class Shape {
  abstract readonly name: string;
  abstract area(): number;

  describe(): string {
    return `${this.name}: ${this.area()}`;
  }
}

class Circle extends Shape {
  readonly name = "circle";

  constructor(private radius: number) {
    super();
  }

  area(): number {
    return Math.PI * this.radius ** 2;
  }
}
```

`Shape` 提供了 `describe()` 的具体实现，把 `name` 和 `area()` 留给子类。抽象类可以有运行时构造函数，接口没有运行时对象。

只用结构约束、不需要共享实现时，用 `implements`：

```ts
interface Printable {
  print(): void;
}

class Document implements Printable {
  print(): void {
    console.log("printing");
  }
}
```

`implements` 只检查实例成员，不提供实现。一个类可以实现多个接口，但只能继承一个类。

NestJS 的生命周期接口就是一个实际例子。示例依赖 `@nestjs/common`：

```ts
import { OnModuleInit } from "@nestjs/common";

export class UserService implements OnModuleInit {
  onModuleInit(): void {
    console.log("module ready");
  }
}
```

`OnModuleInit` 只有方法签名，没有实现。Nest 在模块初始化时调用 `onModuleInit()`，类只负责实现。`OnApplicationShutdown` 同理，适合关闭连接和清理资源。

## Mixin：用类工厂复用成员

JavaScript 的类只能单继承。想给多个不相关的类复用一组成员，可以用 Mixin：写一个接收类、返回新类的函数。

先定义构造器类型：

```ts
type Constructor<T = object> = new (...args: any[]) => T;
```

`Constructor` 表示“能 new 出 T 的类”。`any[]` 在这里是有意放宽的，因为不同类的构造参数不同。

再写类工厂：

```ts
function Timestamped<TBase extends Constructor>(Base: TBase) {
  return class extends Base {
    timestamp = Date.now();
  };
}
```

`Timestamped` 接收一个类，返回一个继承它的新类，并加上 `timestamp` 属性。用法：

```ts
class User {
  constructor(public name: string) {}
}

const TimestampedUser = Timestamped(User);
const user = new TimestampedUser("Ada");

console.log(user.name, user.timestamp);
```

`TimestampedUser` 同时有 `name` 和 `timestamp`，类型也保留下来。`user.name` 是 `string`，`user.timestamp` 是 `number`。

Mixin 适合加一小块正交能力，比如时间戳、日志、序列化。它不适合替代继承树：多个 Mixin 的成员名可能冲突，私有字段也不能跨类访问。Mixin 返回的是新的类，`instanceof User` 对 `TimestampedUser` 仍然成立，但 `instanceof TimestampedUser` 对原始 `User` 不成立。

## accessor：自动访问器

`accessor` 把一个字段变成 getter/setter 对，同时保留字段式的读写语法：

```ts
class Temperature {
  accessor celsius = 0;
}

const weather = new Temperature();
weather.celsius = 25;

const current: number = weather.celsius;
```

这段代码可以像普通属性一样赋值和读取。编译到 ES2022 后，它会变成一个私有槽加一对访问器：

```js
class Temperature {
  #celsius_accessor_storage = 0;
  get celsius() { return this.#celsius_accessor_storage; }
  set celsius(value) { this.#celsius_accessor_storage = value; }
}
```

私有槽由 JavaScript 引擎保证外部改不到，只有 getter/setter 能读写。`accessor` 适合需要把字段变成访问器、又不想手写私有字段的场景；要加校验或副作用，得用装饰器，或者手写 `get`/`set`。

它不能和 `readonly` 一起用，会报 TS1243：

```ts
class Config {
  readonly accessor name = "app";
}
```

需要只读时，写 `get` 访问器，或者把字段声明成 `readonly` 普通属性。需要校验时，也不要直接用 `accessor`，因为自动生成的 setter 没有地方插入判断；改成手写 `get`/`set` 和私有字段。

`accessor` 由 TypeScript 编译，不能直接交给不认这个语法的运行时。目标低于 ES2022 时，编译产物会改用 WeakMap 保存值，运行时行为相同，但调试时看不到同名私有字段。

## 常见错误

私有成员来自不同声明时，两个形状相同的类不能互赋：

```ts
class Account {
  private id = 1;
}

class Wallet {
  private id = 1;
}

const wallet: Wallet = new Account();

const account = new Account();
account.id;
```

这段代码会触发两个错误：

【实测】

```text
cls.ts(11,7): error TS2322: Type 'Account' is not assignable to type 'Wallet'.
  Types have separate declarations of a private property 'id'.
cls.ts(14,9): error TS2341: Property 'id' is private and only accessible within class 'Account'.
```

第一处要求两个类共享同一个私有成员声明，或者只暴露公开接口；第二处要把访问收进类内部，或者提供 getter。公开成员仍按结构比较，去掉 `private` 后错误就会消失。

参数属性在 `erasableSyntaxOnly` 下会报 `TS1294: This syntax is not allowed when 'erasableSyntaxOnly' is enabled.`。改法是展开成显式属性加构造函数赋值。

## 你现在能做什么

- 声明类属性、方法、getter 和 setter，并处理初始化检查。
- 区分 `public`、`protected`、`private` 和 `#`。
- 使用参数属性、`readonly` 和静态成员。
- 写 `extends`、`override`、`implements` 和抽象类。
- 用 `implements` 实现 NestJS 的生命周期接口。
- 用类工厂写 Mixin，用 `accessor` 定义自动访问器，并知道两者的边界。
- 看懂 TS2564、TS2322、TS2341、TS4113 和 TS1294。

下一步进入第 9 章，学习类型断言、类型守卫和可辨识联合。

参考资料：

- [TypeScript Handbook：Classes](https://www.typescriptlang.org/docs/handbook/2/classes.html)：类成员、修饰符和抽象类。
- [TypeScript 4.3 公告](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-3.html)：`override` 和 `noImplicitOverride`。
- [TSConfig 参考](https://www.typescriptlang.org/tsconfig)：严格属性初始化。
- [NestJS 文档：Lifecycle events](https://docs.nestjs.com/fundamentals/lifecycle-events)：`OnModuleInit` 与 `OnApplicationShutdown`。
