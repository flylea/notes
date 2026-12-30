# 10 继承、接口与 Mixin

TypeScript 用 `extends` 做单继承，用 `interface` 和 `implements` 约束结构，再用组合或 Mixin 复用代码。
Dart 也有 `extends` 和 `implements`，但它没有单独的 `interface` 关键字，任何类都可以作为接口；共享实现通过 `mixin` 按顺序叠加。

这一章的重点是分清“继承实现”“实现契约”和“横向复用代码”这三种关系。
写 Flutter 时，`State` 继承、接口约束和 Mixin 混用会经常遇到。

![继承与 Mixin](assets/ch10-inheritance.png)

图 10-1 单继承负责纵向复用，接口定义契约，Mixin 负责横向组合能力。

## 继承、向上转型与多态

完整示例：[ch10-extends.dart](../../apps/dart_examples/example/ch10-extends.dart)

```dart
class Animal {
  const Animal(this.name);

  final String name;

  String speak() => '$name 发出声音';
}

class Dog extends Animal {
  const Dog(super.name);

  @override
  String speak() => '$name：汪汪';
}

void main() {
  final dog = const Dog('阿黄');
  final Animal animal = dog;

  print(dog.speak());
  print(animal.speak());
  print(animal is Dog);
}
```

运行结果：

```text
阿黄：汪汪
阿黄：汪汪
true
```

`Dog extends Animal` 继承 `name` 字段和 `speak` 方法，`@override` 表示重写父类方法。
`const Dog(super.name)` 把构造参数直接转发给父类构造函数，调用方写 `Dog('阿黄')`。
`Animal animal = dog;` 是向上转型，运行时调用的仍是 `Dog.speak`，所以两次输出都是“汪汪”。

### 单继承和运行时多态

Dart 只支持单继承，一个类只能有一个直接父类。
子类可以访问父类的非私有字段和方法，私有成员以下划线开头，只在同一个库内可见。
`@override` 是注解，也是检查工具：父类没有同名方法时，分析器会提示拼写或设计错误。

向上转型后的对象仍然保留真实类型。
静态类型是 `Animal`，运行时对象是 `Dog`，调用虚方法 `speak` 会执行子类实现。
`animal is Dog` 返回 `true`，说明 Dart 保留了运行时类型信息。
TypeScript 的 `extends` 和 `super` 用法相近，`override` 关键字在 TS 中是可选检查；Dart 也建议写 `@override`，让分析器确认父类确实有同名成员。

### 覆盖父类方法的边界

方法签名必须兼容。
返回类型可以更具体，参数类型要符合父类契约；把父类接收 `String` 的方法改成只接收 `int`，分析器会拒绝，因为调用方按父类接口传参时会失败。
如果父类方法是静态的或构造函数，不能通过 `@override` 重写；构造函数通过 `super` 初始化父类，静态成员属于类本身。

## super 的三种用法

完整示例：[ch10-super.dart](../../apps/dart_examples/example/ch10-super.dart)

```dart
class Animal {
  Animal(this.name);

  final String name;

  String speak() => '$name 发出声音';
}

class Dog extends Animal {
  Dog(super.name, this.breed);

  final String breed;

  @override
  String speak() => '${super.speak()}，品种是$breed';
}

void main() {
  final dog = Dog('阿黄', '中华田园犬');
  print(dog.speak());
}
```

运行结果：

```text
阿黄 发出声音，品种是中华田园犬
```

`super` 指向父类中对应的成员。
它可以调用父类构造函数、父类方法和父类属性。
子类构造函数用 `: super(name)` 或 `super.name` 参数把初始化交给父类；重写方法里用 `super.speak()` 复用父类实现。

| 场景 | 写法 | 说明 |
| --- | --- | --- |
| 调用父类构造函数 | `: super(name)` 或 `super.name` | 在初始化阶段执行，不能等构造函数体开始后再补 |
| 调用父类方法 | `super.speak()` | 在重写方法里保留父类行为 |
| 访问父类属性 | `super.name` | 子类同名字段或方法存在时用于区分 |

### 什么时候调用 super

子类只新增行为、不改父类行为时，直接复用继承来的方法，不需要写 `super`。
需要在父类结果上追加内容时，先调用 `super.speak()` 再拼接新内容，比复制父类逻辑更容易维护。
完全替换父类行为时，可以不调用 `super`，但要确保调用方按父类契约使用对象时仍能得到合理结果。

`super` 不是“父类对象副本”，也不是运行时动态查找到的另一个实例。
它只是从当前对象出发，沿继承链查找父类成员。
因此 `super.speak()` 里的 `this.name` 仍然是当前 `Dog` 对象的字段，不会创建第二个 `Animal`。

## abstract class 定义契约与共享实现

完整示例：[ch10-abstract.dart](../../apps/dart_examples/example/ch10-abstract.dart)

```dart
abstract class MessageFormatter {
  const MessageFormatter();

  String formatMessage(String message);

  String formatUpper(String message) => formatMessage(message).toUpperCase();
}

class PrefixFormatter extends MessageFormatter {
  const PrefixFormatter(this.prefix);

  final String prefix;

  @override
  String formatMessage(String message) => '$prefix $message';
}

void main() {
  final MessageFormatter formatter = PrefixFormatter('note:');
  print(formatter.formatMessage('done'));
  print(formatter.formatUpper('done'));
  print(formatter is PrefixFormatter);
}
```

运行结果：

```text
note: done
NOTE: DONE
true
```

`abstract class` 不能直接实例化，但可以声明没有实现的方法，也可以提供已经实现的方法供子类复用。
`formatMessage` 是抽象方法，`formatUpper` 已经实现并调用它；`PrefixFormatter` 只需补上 `formatMessage`。
`MessageFormatter formatter` 的静态类型限制调用方只能使用契约暴露的成员，运行时对象仍是 `PrefixFormatter`。

### 抽象类的两种职责

第一种职责是定义契约。
子类必须实现抽象方法，否则无法通过分析；调用方看到抽象类型就知道一定存在这些成员。
第二种职责是共享实现。
`formatUpper` 把共同的“转大写”逻辑放在父类，子类只提供最核心的格式化步骤，避免每个子类重复写一遍。

TypeScript 的 `abstract class` 也能声明抽象方法、共享实现，并被 `extends`。
Dart 的 `abstract` 只影响能否实例化，不改变运行时类型；同一个类还可以 `implements` 多个接口。
把公共逻辑放在抽象类里，把只定义行为的部分放在接口里，是两种不同的复用方式。

### 抽象类不能做的事情

抽象类不能直接创建实例，但可以有构造函数，供子类通过 `super` 调用。
抽象方法不能有方法体，子类必须实现。
如果需要“只能被实现、不能被继承”的契约，使用 Dart 3 的 `abstract interface class`，它在下一节的 `implements` 示例里出现。

## implements 实现多个接口

完整示例：[ch10-implements.dart](../../apps/dart_examples/example/ch10-implements.dart)

```dart
abstract interface class Notifier {
  void send(String message);
}

abstract interface class Auditable {
  int get sentCount;
}

class ConsoleNotifier implements Notifier, Auditable {
  final List<String> sent = [];

  @override
  void send(String message) => sent.add(message);

  @override
  int get sentCount => sent.length;
}

void main() {
  final notifier = ConsoleNotifier()..send('完成');
  final Notifier asInterface = notifier;

  print(notifier.sentCount);
  print(notifier.sent.single);
  print(asInterface is Auditable);
}
```

运行结果：

```text
1
完成
true
```

`ConsoleNotifier implements Notifier, Auditable` 必须实现两个接口声明的全部成员：`send` 方法和 `sentCount` getter。
`final Notifier asInterface = notifier;` 把对象收窄到 `Notifier` 接口，调用方只能调用 `send`，但仍可在运行时检查它是否也实现 `Auditable`。
`..send('完成')` 是级联调用，返回对象本身，适合连续配置。

### Dart 的隐式接口

Dart 没有 `interface` 关键字，每个类都自带一个隐式接口。
写 `class ConsoleNotifier implements Notifier` 时，`Notifier` 是一个类，`implements` 只拿它的成员签名，不继承方法实现。
`abstract interface class` 是 Dart 3 的类修饰符，表达“这是给外部实现的契约”，和 TypeScript 的接口定位更接近。

实现多个接口时，所有成员都要自己写。
如果两个接口有同名同签名的方法，实现一次即可；同名但签名冲突时，分析器会报错，需要重新设计接口边界。
TypeScript 可以用 `interface` 定义契约，再让类 `implements` 多个接口；Dart 的写法接近，但接口本身仍然是类。

### extends 与 implements 对比

| 特性 | extends | implements |
| --- | --- | --- |
| 数量限制 | 只能继承一个 | 可以实现多个 |
| 方法实现 | 继承父类实现，可重写 | 必须自己实现所有成员 |
| 构造函数 | 通过 `super` 初始化 | 不继承构造函数 |
| 关系 | “是一种” | “能做什么” |
| 典型场景 | 共享逻辑、模板方法 | 多角色、插件契约、可替换实现 |

需要共享实现时用 `extends`，只关心能不能调用某个方法时用 `implements`。
接口方法变多时，实现类会变得臃肿；先把公共实现放进抽象类，或者把能力拆成小接口，再组合使用。

## Mixin 复用实现并按顺序覆盖

完整示例：[ch10-mixin.dart](../../apps/dart_examples/example/ch10-mixin.dart)

```dart
abstract class MessageFormatter {
  String formatMessage(String message) => message;
}

mixin PrefixMixin on MessageFormatter {
  @override
  String formatMessage(String message) => '[通知] $message';
}

mixin BracketMixin on MessageFormatter {
  @override
  String formatMessage(String message) => '【${super.formatMessage(message)}】';
}

class PrefixOnly extends MessageFormatter with PrefixMixin {}

class Stacked extends MessageFormatter with PrefixMixin, BracketMixin {}

class PrefixLast extends MessageFormatter with BracketMixin, PrefixMixin {}

void main() {
  print(PrefixOnly().formatMessage('完成'));
  print(Stacked().formatMessage('完成'));
  print(PrefixLast().formatMessage('完成'));
}
```

运行结果：

```text
[通知] 完成
【[通知] 完成】
[通知] 完成
```

`with PrefixMixin` 把 Mixin 的方法叠加到类上。
`Stacked` 先应用 `PrefixMixin`，再应用 `BracketMixin`，右边的 Mixin 覆盖同名方法，并可以通过 `super.formatMessage` 调用左边或父类的实现，所以得到“【[通知] 完成】”。
`PrefixLast` 把顺序反过来，`PrefixMixin` 最后覆盖，且它没有调用 `super`，最终只有“[通知] 完成”。

### Mixin 的线性化顺序

Mixin 从上到下、从左到右叠加。
右边的 Mixin 可以覆盖左边的实现，`super` 指向上一个实现，最终沿继承链回到父类。
这个顺序在编译期确定，和运行时临时拼方法不同。
写多个 Mixin 时，把“最基础”的能力放左边，把“最后覆盖”的装饰放右边，读代码时就能预测结果。

### Mixin 的限制

Mixin 不能声明构造函数，也不能被直接实例化。
`on MessageFormatter` 约束 Mixin 只能叠加在实现了该基类的类型上；没有这个约束，Mixin 里访问的成员可能不存在。
Mixin 可以声明字段，但字段会让多个类共享同一份状态布局，复杂度会上升；优先把 Mixin 写成无状态的能力。

TypeScript 没有内置 Mixin 语法，只能靠 `implements`、组合函数或手写 `applyMixins` 在运行时复制方法。
Dart 的 Mixin 由编译器线性化，顺序明确可预测。
把独立能力写成小 Mixin，再按需要组合；不要把所有业务状态都塞进一个巨型 Mixin，否则覆盖链会变得难以追踪。

## class、extends、with 和 implements 的完整组合

完整示例：[ch10-combination.dart](../../apps/dart_examples/example/ch10-combination.dart)

```dart
mixin Jumpable {
  void jump() => print('跳跃');
}

mixin Runnable {
  void run() => print('奔跑');
}

abstract class Animal {
  void breathe() => print('呼吸');
}

class Athlete extends Animal
    with Jumpable, Runnable
    implements Comparable<Athlete> {
  Athlete(this.name, this.score);

  final String name;
  final int score;

  @override
  int compareTo(Athlete other) => score.compareTo(other.score);

  void showSkills() {
    breathe();
    run();
    jump();
  }
}

void main() {
  final first = Athlete('选手 A', 95);
  final second = Athlete('选手 B', 88);

  first.showSkills();
  print(first.compareTo(second) > 0 ? 'A 胜' : 'B 胜');
}
```

运行结果：

```text
呼吸
奔跑
跳跃
A 胜
```

一个类可以同时使用四种关系：`extends` 继承一个父类，`with` 叠加多个 Mixin，`implements` 满足多个接口，构造函数初始化自己的字段。
声明顺序固定为 `class 子类 extends 父类 with Mixin1, Mixin2 implements 接口1, 接口2`。
`Athlete` 继承了 `Animal` 的 `breathe`，获得 `Jumpable` 和 `Runnable` 的方法，还要自己实现 `Comparable<Athlete>` 的 `compareTo`。

### 组合时先看契约再看实现

`Comparable<Athlete>` 提供比较契约，排序代码只依赖 `compareTo`，不需要知道 `Athlete` 如何存储分数。
`Animal` 提供共享实现，`Jumpable` 和 `Runnable` 提供横向能力。
三种机制各管一件事，类体里没有重复写“呼吸”“奔跑”“跳跃”的实现。
当某个能力需要访问父类状态时，用 `on` 约束 Mixin；当能力只是独立动作时，保持无状态更安全。

## 你现在能做什么

- 用 `extends`、`@override` 和 `super` 构造函数参数扩展现有类。
- 解释向上转型和运行时多态，知道静态类型如何限制可调用的成员。
- 用 `super` 调用父类构造函数、方法和属性，并知道什么时候不该调用。
- 用 `abstract class` 共享实现并保留必须由子类补齐的方法。
- 用 `implements` 实现一个或多个接口，理解 Dart 的隐式接口。
- 用 `mixin` 和 `with` 组合能力，并能预测多个 Mixin 的覆盖顺序。
- 在一个类里组合 `extends`、`with` 和 `implements`。
- 根据“复用实现”还是“约束契约”选择继承、接口或 Mixin。

## 参考资料

- [Dart 官方文档：类和接口](https://dart.dev/language/classes)
- [Dart 官方文档：继承](https://dart.dev/language/extending)
- [Dart 官方文档：Mixin](https://dart.dev/language/mixins)
- [TypeScript 手册：类](https://www.typescriptlang.org/docs/handbook/2/classes.html)
