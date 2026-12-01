# 10 继承、接口与 Mixin

> 前置：[09 类与对象](09-类与对象.md) ｜ 下一章：[11 泛型](11-泛型.md) ｜ 代码：`docs/dart/examples/ch10`

## 复用代码有三种方式

写第二个类时，你会发现它和第一个类有很多相同代码。直接复制最省事，但改一处要改十处。

Dart 提供三条复用路径：

![复用代码的三条路](assets/images/ch10-inheritance.png)

图 10-1 extends、implements、with 的分工（自绘）

| 关键字 | 关系 | 拿到什么 | 数量限制 |
| --- | --- | --- | --- |
| `extends` | is-a | 父类的实现 | 只能一个 |
| `implements` | can-do | 接口签名，没有实现 | 可以多个 |
| `with` | 能力叠加 | Mixin 的实现 | 可以多个 |

## 继承

```dart
// Dart 3.14
class Animal {
  Animal(this.name);

  final String name;

  void speak() => print('$name 发出声音');
}

class Dog extends Animal {
  Dog(super.name);

  @override
  void speak() => print('$name 汪');
}

void main() {
  Dog('旺财').speak(); // 旺财 汪
}
```

`super.name` 把参数传给父类构造函数。`@override` 表示重写父类方法，写错签名时分析器会提醒。

子类可以调用父类实现：

```dart
// Dart 3.14
class Puppy extends Dog {
  Puppy(super.name);

  @override
  void speak() {
    super.speak();
    print('$name 还不太会叫');
  }
}
```

### 抽象类

有些父类不该被实例化，只用来定义骨架：

```dart
// Dart 3.14
abstract class Shape {
  double get area;

  String describe() => '面积是 $area';
}

class Circle extends Shape {
  Circle(this.radius);

  final double radius;

  @override
  double get area => 3.14159 * radius * radius;
}
```

`Shape` 不能 `new`，但可以声明变量类型。`area` 没有实现，子类必须补上。

继承的层级不要超过两层。三层以上，改父类会影响一片，读代码要不停往上翻。

## 重写的规则

重写不是“同名就行”，签名必须兼容：

- 参数类型可以更宽，不能更窄。
- 返回类型可以更窄，不能更宽。
- 可空性要兼容，父类返回非空，子类不能返回可空。
- 抛出的异常不受类型系统限制，但语义上不该扩大。

```dart
// Dart 3.14
class Animal {
  Animal make() => Animal();
}

class Dog extends Animal {
  @override
  Dog make() => Dog(); // 返回类型更具体，允许
}
```

返回 `Dog` 是安全的：调用方按 `Animal` 使用，拿到的是 `Dog`，仍然是 `Animal`。反过来，父类返回 `Dog`、子类返回 `Animal` 就不行。

参数方向相反。父类方法接收 `Animal`，子类不能收窄成 `Dog`：

```dart
// Dart 3.14
class Animal {
  void feed(Animal other) {}
}

class Dog extends Animal {
  // 编译错误：参数类型不兼容
  // void feed(Dog other) {}
}
```

调用方可能传一只猫进来，子类只接受狗就崩了。确实需要收窄时，加 `covariant`：

```dart
// Dart 3.14
class Dog extends Animal {
  @override
  void feed(covariant Dog other) {}
}
```

`covariant` 把检查从编译期推到运行时。传错类型会在调用时抛 `TypeError`，不是编译错误。除非有明确理由，不要用它。

`@override` 不是必需的，但强烈建议写。它让分析器检查“父类真的有这个方法”，方法名拼错时立刻报错。

## 抽象类还是接口

两者都能定义契约，区别在“带不带实现”：

| 方式 | 能有实现 | 能有字段 | 适合 |
| --- | --- | --- | --- |
| `abstract class` | 可以 | 可以 | 有共享逻辑的基类 |
| `abstract interface class` | 可以但不继承 | 可以但不继承 | 纯契约 |
| `implements` 普通类 | 不继承实现 | 不继承字段 | 临时适配 |

抽象类适合“子类大部分行为一样，只有一两个方法不同”：

```dart
// Dart 3.14
abstract class Exporter {
  Future<void> export(List<Record> records);

  String fileName(String prefix) => '$prefix-${DateTime.now().year}.csv';
}
```

子类只需要实现 `export`，文件名逻辑直接复用。

纯接口适合“实现方之间毫无关系”：

```dart
// Dart 3.14
abstract interface class Clock {
  DateTime now();
}
```

测试时钟、系统时钟、固定时钟，各自实现，不需要共享代码。接口越小，假实现越好写。

一个类可以实现多个接口，但只能继承一个类。需要“多个契约 + 一份共享实现”时，继承一个抽象类，再实现若干接口。

## Mixin 的字段与限制

Mixin 可以有字段，但字段属于使用它的类：

```dart
// Dart 3.14
mixin Retryable {
  int retries = 0;

  Future<T> withRetry<T>(Future<T> Function() task) async {
    while (true) {
      try {
        return await task();
      } catch (error) {
        if (++retries >= 3) rethrow;
      }
    }
  }
}

class ApiClient with Retryable {}
```

`ApiClient` 的每个实例都有自己的 `retries`。两个实例互不影响。

Mixin 不能有构造函数。它没有独立的初始化时机，字段只能给默认值，或者在 `on` 约束的类里初始化。

Mixin 里的 `this` 是“最终使用它的类”。所以 Mixin 不能假设自己知道完整类型，只能依赖 `on` 约束声明的成员。

```dart
// Dart 3.14
mixin Named on Animal {
  String describe() => '$name，${runtimeType}';
}
```

`on Animal` 保证 `name` 存在，`runtimeType` 是运行时的具体类。没有 `on`，访问 `name` 直接编译错误。

`mixin class` 既能被 `with`，也能被 `extends`：

```dart
// Dart 3.14
mixin class JsonCodec {
  String encode(Object value) => value.toString();
}
```

它适合“既能当工具混入，又能当基类”的小能力。限制是它不能有未初始化的 `final` 字段，也不能有构造函数。

## Mixin 的线性化

多个 Mixin 叠加时，方法查找从右往左：

```dart
// Dart 3.14
mixin A { String get name => 'A'; }
mixin B on A { @override String get name => 'B(${super.name})'; }
mixin C on A { @override String get name => 'C(${super.name})'; }

class X with A, B, C {}
```

`X().name` 的结果是 `C(B(A))`。最右边的 `C` 最先被找到，`super` 往左走。

这解释了为什么日志 Mixin 要放最右边：它在最外层，能包住里面的调用。放最左边，会被后面的实现覆盖。

线性化也意味着同名方法只有一个最终实现。不要指望两个 Mixin 的同名方法都执行，除非它们显式调用 `super`。

## 继承的代价

继承是最强的耦合。子类拿到父类的全部公开和受保护成员，父类改一个方法，所有子类都受影响。

常见的“脆弱基类”问题：

- 父类给某个方法加了日志，子类重写时忘了调 `super`，日志丢了。
- 父类改了方法签名，十几个子类一起编译失败。
- 父类新增一个字段，子类构造函数全部要改。
- 父类假设某个方法“不会被重写”，子类偏偏重写了。

层级越深，问题越难定位。调用一个方法，实际执行的可能在第四层子类，堆栈要往上翻半天。

继承适合“稳定的分类”。`Animal` → `Dog` 这种关系，几年都不会变。业务实体之间的继承，往往半年就重构一次。

判断能不能继承，问一句：子类在任何使用父类的地方，都能替换父类吗？如果子类需要抛“不支持这个操作”，说明它不该继承。

```dart
// Dart 3.14
class Bird {
  void fly() {}
}

class Penguin extends Bird {
  @override
  void fly() => throw UnsupportedError('企鹅不会飞');
}
```

`Penguin` 是 `Bird`，但不能飞。调用方拿到 `Bird` 就可能调用 `fly()`，运行时炸。这不是企鹅的问题，是分类错了。

改成“会飞的能力”作为接口或 Mixin，`Penguin` 不实现它，类型系统就能提前拦住。

## 组合与委托

组合是“持有另一个对象，把工作交给它”：

```dart
// Dart 3.14
class HttpClient {
  Future<String> get(String url) async => '...';
}

class UserRepository {
  UserRepository(this._client);

  final HttpClient _client;

  Future<String> loadProfile() => _client.get('/profile');
}
```

`UserRepository` 不是 `HttpClient`，但用它发请求。测试时传一个假客户端，不用起网络。

需要转发很多方法时，写起来啰嗦。可以显式实现接口，再把调用委托出去：

```dart
// Dart 3.14
abstract interface class Storage {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
}

class LoggedStorage implements Storage {
  LoggedStorage(this._inner);

  final Storage _inner;

  @override
  Future<String?> read(String key) {
    print('read $key');
    return _inner.read(key);
  }

  @override
  Future<void> write(String key, String value) {
    print('write $key');
    return _inner.write(key, value);
  }
}
```

这层包装能做日志、缓存、重试、指标，而不改原实现。装饰器模式在 Dart 里就是这么写的。

代价是每个方法都要转发一遍。接口小的时候划算，接口有二十个方法时，考虑代码生成或换设计。

组合的边界比继承清楚：`UserRepository` 只暴露自己想暴露的方法，不会因为持有 `HttpClient` 就变成 `HttpClient`。

## 多态与类型判断

多态的意思是：调用方按父类类型调用，实际执行子类的方法。

```dart
// Dart 3.14
abstract class Shape {
  double get area;
}

class Circle extends Shape {
  Circle(this.radius);
  final double radius;

  @override
  double get area => 3.14159 * radius * radius;
}

class Square extends Shape {
  Square(this.side);
  final double side;

  @override
  double get area => side * side;
}

double totalArea(List<Shape> shapes) =>
    shapes.fold(0, (sum, shape) => sum + shape.area);
```

`totalArea` 不知道具体是圆还是方，也不需要知道。新增一种形状，这个函数不用改。

需要按类型分支时，先想想能不能用多态代替：

```dart
// Dart 3.14
// 不推荐：每加一种形状都要改这里
double areaOf(Shape shape) {
  if (shape is Circle) return 3.14159 * shape.radius * shape.radius;
  if (shape is Square) return shape.side * shape.side;
  throw ArgumentError('未知形状');
}
```

这段代码把“形状怎么算面积”从类里搬到了外面，新增形状要改所有类似函数。多态就是为了消除这种分支。

确实需要分支时，用 `sealed` 加 `switch`，让编译器检查穷尽。第 17 章会展开。

`as` 强转尽量少用。它跳过检查，转错直接抛 `TypeError`。先用 `is` 判断，再让类型提升生效。

`runtimeType` 只用于调试和日志。拿它做业务判断，等于把类名当字符串用，重命名就崩。

## super 的细节

子类构造函数必须先满足父类。`super()` 可以写在初始化列表，也可以省略由编译器隐式调用无参构造。

```dart
// Dart 3.14
class Animal {
  Animal(this.name);
  final String name;
}

class Dog extends Animal {
  Dog(String name, this.breed) : super(name);
  final String breed;
}
```

父类没有无参构造时，子类必须显式调用 `super(...)`。忘了会报：

```text
The superclass 'Animal' doesn't have a zero argument constructor.
```

`super.name` 是参数转发简写，等价于在初始化列表里 `super(name)`，同时把参数赋给同名字段。它只能用于父类的位置参数。

命名参数用 `super.name` 也能转发：

```dart
// Dart 3.14
class Dog extends Animal {
  Dog({super.name, required this.breed});
  final String breed;
}
```

初始化列表里，`super(...)` 只能出现一次，且要在其他初始化之前。字段初始化、断言、父类构造的顺序由语言规定，不要依赖副作用。

`super.method()` 调用父类实现，不要求父类方法是抽象方法。重写后想保留一部分原行为，就调它。但要知道：父类实现可能依赖私有状态，子类不该假设它的行为永远不变。

## 模板方法

抽象类可以固定流程，把变化的步骤留给子类：

```dart
// Dart 3.14
abstract class Importer {
  Future<void> run(String path) async {
    final raw = await read(path);
    final rows = parse(raw);
    await save(rows);
  }

  Future<String> read(String path);
  List<Row> parse(String raw);
  Future<void> save(List<Row> rows);
}
```

`run` 是模板，`read`、`parse`、`save` 是钩子。子类只实现变化的部分，流程顺序不会走错。

模板方法适合“步骤固定、实现可变”的场景：导入、导出、构建、部署。步骤本身经常变时，不要用模板，直接写成组合的服务。

模板方法里的钩子不要太多。五六个抽象方法，子类要一次实现全部，和写一个新类差不多。

钩子方法可以是空的，给一个默认实现：

```dart
// Dart 3.14
void onProgress(int current, int total) {}
```

子类需要时再重写。这样简单实现不用被迫写一堆空方法。

## 接口隔离

一个接口塞太多方法，实现方会被迫写一堆用不上的空实现：

```dart
// 不推荐
abstract interface class Repository {
  Future<List<Book>> list();
  Future<Book> byId(String id);
  Future<void> save(Book book);
  Future<void> delete(String id);
  Future<void> sync();
}
```

只读页面只需要 `list` 和 `byId`，却要实现另外三个。拆成小接口：

```dart
// Dart 3.14
abstract interface class BookReader {
  Future<List<Book>> list();
  Future<Book> byId(String id);
}

abstract interface class BookWriter {
  Future<void> save(Book book);
  Future<void> delete(String id);
}
```

读依赖 `BookReader`，写依赖 `BookWriter`，测试时只假实现需要的那部分。一个类可以同时实现两个接口，能力并没有丢。

接口按“调用方需要什么”拆，不按“实现方有什么”拆。服务端有十个接口，不代表客户端要有一个十方法的 Repository。

## 类修饰符怎么选

给别人用的库，修饰符是 API 的一部分：

| 你想表达 | 用 |
| --- | --- |
| 这个类可以被继承，但实现必须保持一致 | `base` |
| 这个类只是契约，允许别人自己实现 | `interface` |
| 这个类不允许任何扩展 | `final` |
| 这个类有一组固定子类型 | `sealed` |
| 这个能力既能混入又能继承 | `mixin class` |

应用内部代码，默认不加修饰符。Dart 的默认就是“可继承、可实现”，加限制要有理由。

加 `final` 之前想清楚测试怎么办。不能实现接口，就只能注入实例或用依赖注入包一层。为了“安全”封死，测试成本可能更高。

`sealed` 适合状态和结果类型。它的子类必须和父类在同一个库，编译器知道完整集合，`switch` 才能穷尽。第 17 章会用 `sealed` 写异步状态。

`base` 适合框架基类。它保证所有子类都沿用你的实现，外部不能用一个空实现替换掉核心逻辑。代价是外部也无法用假子类测试，只能组合。

修饰符不能滥用。一个普通业务类标成 `final`，半年后想扩展只能改源码。限制越强，未来改动越贵。

## Mixin 还是扩展

两者都能给类“加方法”，差别很大：

| 维度 | Mixin | 扩展 |
| --- | --- | --- |
| 能否有状态 | 可以 | 不可以 |
| 能否重写方法 | 可以 | 不可以 |
| 是否改变类型 | 是，`with` 后类型包含 Mixin | 否，静态解析 |
| 能否访问私有成员 | 同库可以 | 同库可以 |
| 是否参与多态 | 是 | 否 |
| 适用 | 共享行为、横切能力 | 给已有类型加工具方法 |

需要日志、重试、缓存这种“包住原方法”的能力，用 Mixin。需要给 `String`、`DateTime` 加格式化方法，用扩展。

扩展不能有字段。想在扩展里存状态，只能在别处维护 Map，既不安全也容易泄漏。

扩展是静态分派的。变量声明成父类类型，调用的是父类的扩展，不是子类的。Mixin 的方法走虚分派，实际类型的方法生效。

## 继承与测试

测试继承体系，重点在三处：

1. 父类的契约，所有子类都要满足。
2. 子类新增的行为。
3. 模板方法的流程顺序。

父类契约可以写一组共享测试，每个子类跑一遍：

```dart
// Dart 3.14
void testShape(Shape Function() create) {
  test('面积大于等于 0', () {
    expect(create().area, greaterThanOrEqualTo(0));
  });
}
```

子类测试调用 `testShape(() => Circle(1))`，保证没有违反父类的基本约定。

不要为了测试去继承具体类。具体类带一堆依赖，构造就失败。让被测类依赖接口，测试传假实现，比造一个子类简单。

模板方法测流程，不测每个钩子的细节。用一个记录调用的假子类，断言 `read → parse → save` 的顺序。

## Object 的四个成员

所有类都隐式继承 `Object`，它提供了四个常用成员：

| 成员 | 默认行为 | 什么时候重写 |
| --- | --- | --- |
| `toString()` | `Instance of 'X'` | 日志需要可读 |
| `==` | 引用比较 | 值对象按字段比较 |
| `hashCode` | 身份哈希 | 重写 `==` 时必须一起 |
| `runtimeType` | 实际类型 | 不要重写 |

`noSuchMethod` 也在 `Object` 上，但它是给动态代理用的。普通类不要重写它来“兜底未实现的方法”，那会把编译错误变成运行时错误。

`runtimeType` 返回的是实际类型，不是声明类型：

```dart
// Dart 3.14
Animal animal = Dog('旺财');
print(animal.runtimeType); // Dog
```

它适合调试和日志。业务分支用 `is` 或模式匹配，不要拿类型名做字符串比较。

`Object` 类型可以装任何非空值。需要“任意值”又不想放弃类型检查时，用 `Object?`，不要用 `dynamic`。

## 默认实现放在哪

三种方式都能给方法提供默认实现，但语义不同：

| 方式 | 子类拿到实现 | 能否多继承 | 适合 |
| --- | --- | --- | --- |
| 抽象类的具体方法 | 继承 | 否 | 同一家族的共享逻辑 |
| Mixin | 混入 | 是 | 跨家族的能力 |
| 组合 + 委托 | 不自动拿到 | 是 | 边界清楚的服务 |

抽象类里写具体方法，子类 `extends` 后直接可用。它适合“所有子类都该这样”的逻辑，比如统一的错误包装、统一的模板流程。

Mixin 适合“有些类需要、有些类不需要”的能力，比如重试、日志、缓存。不需要的类不 `with`，不会被迫接受。

组合适合“这个类不该拥有那个能力，只是用一下”。`OrderService` 不该变成 `Logger`，持有它就行。

`implements` 不继承任何实现。哪怕父类写了方法体，`implements` 之后也要全部重写。这是很多人第一次用接口时踩的坑：

```dart
// Dart 3.14
abstract class Base {
  void hello() => print('hello');
}

class Impl implements Base {
  @override
  void hello() => print('hello'); // 必须自己写
}
```

想要实现，用 `extends`；想要契约，用 `implements`。两者可以同时用：继承一个基类，再实现多个接口。

## 什么时候不该用继承

出现下面任意一条，先考虑组合：

- 子类只需要父类的一两个方法。
- 子类会重写大部分方法。
- 子类需要“关掉”父类的某个能力。
- 两个类只是代码相似，业务上没有 is-a 关系。
- 继承层级已经超过两层。
- 父类经常变，子类经常跟着改。

一个典型信号是“子类方法里大量 `throw UnsupportedError`”。这说明子类不支持父类的契约，类型关系不成立。

另一个信号是“父类字段有一半在子类里用不到”。基类塞了太多东西，子类被迫接受。

组合的代价是多写几个转发方法，但换来了清楚的边界。继承的代价是永久的耦合，改一次父类要回归所有子类。

不确定时先用组合。等真的出现“所有子类都需要同一段逻辑，而且顺序固定”，再抽基类。

## 接口

Dart 没有单独的 `interface` 关键字。任何类都能被 `implements`：

```dart
// Dart 3.14
abstract interface class Repository {
  Future<List<String>> loadAll();
  Future<void> save(String item);
}

class MemoryRepository implements Repository {
  final _items = <String>[];

  @override
  Future<List<String>> loadAll() async => List.unmodifiable(_items);

  @override
  Future<void> save(String item) async => _items.add(item);
}
```

`implements` 不继承任何实现，方法签名必须全部重写。这正是依赖倒置需要的：上层依赖接口，下层换实现不影响上层。

`abstract interface class` 是类修饰符的用法，表示这个类只想被实现，不想被继承。修饰符下面单独讲。

## 类修饰符：把继承权限写进类型

默认的类谁都能继承、谁都能实现。库的作者想限制这一点时，用修饰符：

| 修饰符 | 库外继承 | 库外实现 | 库外实例化 | 典型用途 |
| --- | --- | --- | --- | --- |
| `base` | 可以 | 禁止 | 可以 | 保证所有子类都沿用你的实现 |
| `interface` | 禁止 | 可以 | 可以 | 只暴露契约，不允许改实现 |
| `final` | 禁止 | 禁止 | 可以 | 彻底封闭，连实现都不许替换 |
| `sealed` | 禁止 | 禁止 | 不可实例化（隐式抽象） | 有限的子类型集合，配合穷尽检查 |
| `mixin class` | 可以 | 可以 | 可以 | 既能被 `with`，也能被 `extends` |

举两个最常见的场景。

框架想保证所有子类行为一致，用 `base`：

```dart
// Dart 3.14
base class Vehicle {
  void start() => print('启动');
}

class Car extends Vehicle {} // 编译错误
```

`base` 类的子类也必须声明成 `base`、`final` 或 `sealed`：

```text
'Car' must be 'base', 'final' or 'sealed' because the supertype
'Vehicle' is 'base'.
```

所以正确写法是 `final class Car extends Vehicle`，或者 `base class Car`。这样约束会沿着继承链一直传下去，不会有人用普通类把实现换掉。

库外还有一层限制：只能 `extends`，不能 `implements`。`base` 类的方法体是契约的一部分，允许外部实现，就等于允许别人用空实现替换掉你的逻辑。

不想让任何人扩展，用 `final`：

```dart
// Dart 3.14
final class ApiClient {
  ApiClient(this.baseUrl);
  final String baseUrl;
}
```

`final` 适合“实现细节已经定死、换实现没有意义”的类。测试时不能靠实现接口打桩，只能注入实例或用依赖注入包一层。

### 修饰符会向下传递

子类必须遵守父类的限制：

- `base` 类的子类必须是 `base`、`final` 或 `sealed`。
- `interface` 类的子类必须是 `interface`、`base`、`final` 或 `sealed`。
- `final` 类不能再被继承，谈不上子类。

违反了会直接报错，不会给你“先编译过再说”的机会。

### sealed 与 final 的区别

两者都禁止外部继承，差别在子类型数量：

- `final`：没有子类，就是一个终点。
- `sealed`：有一组已知子类，全部在同一个库里，编译器知道完整集合。

所以 `sealed` 能支撑穷尽 `switch`，`final` 不能。第 17 章会展开。

## Mixin

Mixin 是一组可以叠加的能力：

```dart
// Dart 3.14
mixin Walker {
  void walk() => print('$runtimeType 在走');
}

mixin Swimmer {
  void swim() => print('$runtimeType 在游');
}

class Duck with Walker, Swimmer {}

void main() {
  Duck().walk();
  Duck().swim();
}
```

`mixin` 不能单独实例化，只能被 `with`。多个 Mixin 按声明顺序叠加，后面的可以覆盖前面的同名方法。

### on 限制适用范围

```dart
// Dart 3.14
mixin Flyer on Animal {
  void fly() => print('$name 在飞');
}

class Bird extends Animal with Flyer {
  Bird(super.name);
}
```

`on Animal` 表示只有 `Animal` 的子类才能用这个 Mixin，而且 Mixin 里能访问 `Animal` 的成员。

### Mixin 的顺序

```dart
// Dart 3.14
mixin A {
  String get label => 'A';
}

mixin B {
  String get label => 'B';
}

class AB with A, B {}
class BA with B, A {}

void main() {
  print(AB().label); // B
  print(BA().label); // A
}
```

后声明的覆盖先声明的。顺序会影响行为，写的时候要明确。

## 三者怎么选

| 场景 | 选择 |
| --- | --- |
| 子类真的是父类的一种 | `extends` |
| 只需要一组方法签名 | `implements` |
| 多个不相关的类共享一段行为 | `with` |
| 不确定 | 先组合，把对象作为字段 |

Flutter 里三者都常见：

- `StatefulWidget` 继承 `Widget`。
- `ChangeNotifier` 常被 `implements` 成 ViewModel 接口。
- `SingleTickerProviderStateMixin` 给 `State` 提供 `Ticker` 能力。

## 构造函数转发

子类构造要先满足父类：

```dart
// Dart 3.14
class Animal {
  Animal(this.name, {this.age = 0});
  final String name;
  final int age;
}

class Dog extends Animal {
  Dog(super.name, {super.age, required this.breed});
  final String breed;
}
```

`super.name` 把参数直接转给父类，不用在子类再声明同名字段。`super.age` 连默认值一起继承。

父类有命名构造函数时，用 `super.named(...)` 指定：

```dart
// Dart 3.14
class Puppy extends Animal {
  Puppy() : super('幼犬', age: 0);
}
```

## Mixin 的叠加顺序

```dart
// Dart 3.14
abstract class Repository {
  void save();
}

mixin Logged on Repository {
  @override
  void save() {
    print('before');
    super.save();
    print('after');
  }
}

mixin Cached on Repository {
  @override
  void save() => print('cache');
}

class Repo extends Repository with Cached, Logged {
  @override
  void save() => super.save();
}
```

`Repo().save()` 输出 `before`、`cache`、`after`。Mixin 从右往左包裹，`Logged` 在最外层，`Cached` 在它下面。

顺序反过来写成 `with Logged, Cached`，`Cached` 会覆盖 `Logged`，日志就没了。Mixin 的顺序是行为，不是装饰。

## 组合替代继承

两个类只是“都用到了同一段代码”，没有 is-a 关系，用组合：

```dart
// Dart 3.14
class Logger {
  void log(String message) => print(message);
}

class OrderService {
  OrderService(this._logger);
  final Logger _logger;

  void place() {
    _logger.log('下单');
  }
}
```

组合的边界清楚：`OrderService` 不是 `Logger`，但可以用它。测试时传一个假 Logger 就行。

## 常见错误

### 想要多继承

```dart
// 编译错误
class Duck extends Bird, Fish {}
```

Dart 只支持单继承。需要多个能力，用 Mixin；需要多个契约，用 `implements`。

### 继承只是为了复用代码

如果两个类没有 is-a 关系，继承会制造错误的分类。比如 `Order` 继承 `User` 只为复用 `id` 字段，后面所有接受 `User` 的地方都会误收 `Order`。用组合：

```dart
class Order {
  Order(this.user);
  final User user;
}
```

### Mixin 里访问不存在的成员

```text
The getter 'name' isn't defined for the type 'Walker'.
```

用 `on` 约束基类，或者把需要的成员声明成抽象 getter。

### 重写时改了签名

```text
The method doesn't override an inherited method.
```

参数类型、返回类型、可空性都要兼容。改完跑一次 `dart analyze`。

### implements 之后漏了方法

```text
Missing concrete implementation of 'Repository.save'.
```

`implements` 要求实现全部成员。抽象类可以只实现一部分，剩下的留给子类；具体类必须全部补齐。

### 子类重复声明父类字段

```dart
// Dart 3.14
class Animal {
  Animal(this.name);
  final String name;
}

class Dog extends Animal {
  Dog(super.name, this.name); // 错误：name 已经存在
  final String name;
}
```

子类不需要重复声明父类字段。用 `super.name` 转发，或者声明一个不同名的字段。

### Mixin 的 on 约束不满足

```text
'Walker' can't be mixed onto 'Object' because it requires 'Animal'.
```

使用 Mixin 的类必须是 `on` 指定类型的子类。先继承对应的基类，再 `with`。

### 用扩展“重写”已有方法

扩展不能重写实例方法。类自身有同名方法时，永远优先调用类的方法。扩展只在“类没有这个成员”时生效，别指望它改变已有行为。

## 练习

1. 定义 `abstract class Payment`，子类 `Alipay`、`WeChatPay` 实现 `pay(double amount)`。
2. 写两个 Mixin：`Loggable` 提供 `log(String)`，`Cacheable` 提供 `cacheKey`，叠加到一个类上。
3. 把一段用继承写的代码改成组合，说明为什么更合适。
4. 给 `Shape` 写一个 `sealed` 版本，用 `switch` 穷尽圆和方。
5. 写一个 `Retryable` Mixin，用 `on ApiClient` 限制适用范围。
6. 用 `implements` 实现两个小接口，再写假实现测试。
7. 给一个类加 `covariant` 参数，说明运行时可能抛什么。
8. 把模板方法的三个钩子改成组合的服务，比较两种写法。

## 检查点

```bash
cd docs/dart/examples/ch10
dart analyze
dart run main.dart
```

预期：

```text
No issues found!
旺财 汪
面积是 12.56636
Duck 在走
Duck 在游
B
A
```

输出里的 `B` 和 `A` 来自两个类叠加顺序不同，顺序反过来，结果就反过来，这正是 Mixin 线性化的直观体现。跑通之后，试着把 `Logged` 和 `Cached` 换个位置，观察日志还在不在。

继承、接口、Mixin 没有绝对优劣，判断标准始终是关系：is-a 用继承，can-do 用接口，能力叠加用 Mixin，不确定就组合。这四条记不住也没关系，写多了自然会形成判断。

下次写新类时，先问一句：它真的是另一个东西的一种吗？问完再动手，大多数错误继承都能避开。这个习惯比任何设计原则都实用，值得长期坚持，越早养成越省事。写代码先想关系，再想语法。
