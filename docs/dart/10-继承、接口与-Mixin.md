# 10 继承、接口与 Mixin

TypeScript 用 `extends` 做单继承，用 `interface` 和 `implements` 约束结构，再用组合或 Mixin 复用代码。Dart 也有 `extends` 和 `implements`，但它没有单独的 `interface` 关键字，任何类都可以作为接口；共享实现通过 `mixin` 按顺序叠加。

这一章的重点是分清“继承实现”“实现契约”和“横向复用代码”这三种关系。写 Flutter 时，`State` 继承、接口约束和 Mixin 混用会经常遇到。

![继承与 Mixin](assets/ch10-inheritance.png)

图 10-1 单继承负责纵向复用，接口定义契约，Mixin 负责横向组合能力。

## extends、override 与 super 参数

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

`Dog extends Animal` 继承 `name` 字段和 `speak` 方法，`@override` 表示重写父类方法。`const Dog(super.name)` 把构造参数直接转发给父类构造函数，调用方写 `Dog('阿黄')`。`Animal animal = dog;` 是向上转型，运行时调用的仍是 `Dog.speak`，所以两次输出都是“汪汪”。

TypeScript 的 `extends` 和 `super` 用法相近，`override` 关键字在 TS 中是可选检查；Dart 也建议写 `@override`，让分析器确认父类确实有同名成员。Dart 没有 JavaScript 的隐式原型链，类型在编译期确定；`animal is Dog` 在运行时检查真实类型，返回 `true`。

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

`abstract class` 不能直接实例化，但可以声明没有实现的方法，也可以提供已经实现的方法供子类复用。`formatMessage` 是抽象方法，`formatUpper` 已经实现并调用它；`PrefixFormatter` 只需补上 `formatMessage`。`MessageFormatter formatter` 的静态类型限制调用方只能使用契约暴露的成员，运行时对象仍是 `PrefixFormatter`。

TypeScript 的 `abstract class` 也能声明抽象方法、共享实现，并被 `extends`。Dart 的 `abstract` 只影响能否实例化，不改变运行时类型；同一个类还可以 `implements` 多个接口。把公共逻辑放在抽象类里，把只定义行为的部分放在接口里，是两种不同的复用方式。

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

`ConsoleNotifier implements Notifier, Auditable` 必须实现两个接口声明的全部成员：`send` 方法和 `sentCount` getter。`final Notifier asInterface = notifier;` 把对象收窄到 `Notifier` 接口，调用方只能调用 `send`，但仍可在运行时检查它是否也实现 `Auditable`。`..send('完成')` 是级联调用，返回对象本身，适合连续配置。

TypeScript 可以用 `interface` 定义契约，再让类 `implements` 多个接口。Dart 没有 `interface` 关键字，任何类都自带一个隐式接口，所以你可以写 `class ConsoleNotifier implements Notifier`，其中 `Notifier` 是类。Dart 3 的类修饰符 `abstract interface class` 表达“这是给外部实现的契约，不要继承实现”，和 TypeScript 的接口定位更接近，但仍然是类。

需要共享实现时用 `extends`，只关心能不能调用某个方法时用 `implements`。接口方法变多时，实现类会变得臃肿；先把公共实现放进抽象类，或者把能力拆成小接口，再组合使用。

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

`with PrefixMixin` 把 Mixin 的方法叠加到类上。`Stacked` 先应用 `PrefixMixin`，再应用 `BracketMixin`，右边的 Mixin 覆盖同名方法，并可以通过 `super.formatMessage` 调用左边或父类的实现，所以得到“【[通知] 完成】”。`PrefixLast` 把顺序反过来，`PrefixMixin` 最后覆盖，且它没有调用 `super`，最终只有“[通知] 完成”。

TypeScript 没有内置 Mixin 语法，只能靠 `implements`、组合函数或手写 applyMixins 在运行时复制方法。Dart 的 Mixin 由编译器线性化，顺序明确可预测，`on MessageFormatter` 约束 Mixin 只能叠加在实现了该基类的类型上。把独立能力写成小 Mixin，再按需要组合；不要把所有业务状态都塞进一个巨型 Mixin，否则覆盖链会变得难以追踪。

## 你现在能做什么

- 用 `extends`、`@override` 和 `super` 构造函数参数扩展现有类。
- 用 `abstract class` 共享实现并保留必须由子类补齐的方法。
- 用 `implements` 实现一个或多个接口，理解 Dart 的隐式接口。
- 用 `mixin` 和 `with` 组合能力，并能预测多个 Mixin 的覆盖顺序。
- 根据“复用实现”还是“约束契约”选择继承、接口或 Mixin。

## 参考资料

- [Dart 官方文档：类和接口](https://dart.dev/language/classes)
- [Dart 官方文档：继承](https://dart.dev/language/extending)
- [Dart 官方文档：Mixin](https://dart.dev/language/mixins)
- [TypeScript 手册：类](https://www.typescriptlang.org/docs/handbook/2/classes.html)
