# 10 继承、接口与 Mixin

继承允许一个类基于另一个类进行扩展。Dart 只支持单继承，但通过接口（`implements`）和 Mixin（`with`）可以灵活地实现多重能力复用。

本章说明继承、方法重写、抽象类、接口和 Mixin 的关系，以 Dart 3.14.1 为版本基线。

配套代码：[可执行入口](../../apps/dart_examples/example/ch10.dart)、[库实现](../../apps/dart_examples/lib/ch10_inheritance.dart)、[章节测试](../../apps/dart_examples/test/chapters_test.dart)。

![继承、接口与 Mixin](assets/ch10-inheritance.png)

图 10-1 继承表达“是一种”的关系，接口规定能力，Mixin 横向复用方法实现。

## extends 单继承

Dart 只支持单继承，每个类只能有一个直接父类。继承链可以很长：子类继承父类，父类再继承祖父类，层层传递。

```dart
// 父类（基类、超类）
class Animal {
  String name;

  Animal(this.name);

  void eat() {
    print('$name 在吃东西');
  }

  void sleep() {
    print('$name 在睡觉');
  }
}

// 子类：使用 extends 继承 Animal
class Dog extends Animal {
  String breed;

  // 子类构造函数需要调用父类构造函数
  Dog(String name, this.breed) : super(name);

  // 子类新增的方法
  void bark() {
    print('$name（$breed）在汪汪叫！');
  }
}

void main() {
  var dog = Dog('旺财', '金毛');

  // 调用从父类继承的方法
  dog.eat();
  dog.sleep();

  // 调用子类自己的方法
  dog.bark();

  // 子类对象也是父类类型
  Animal animal = dog;
  animal.eat();
}
```

运行结果：

```text
旺财 在吃东西
旺财 在睡觉
旺财（金毛）在汪汪叫！
旺财 在吃东西
```

子类可以访问父类中所有非私有的成员变量和方法。私有成员（以下划线开头）不会被继承。

> Dart 中没有 `public`、`protected`、`private` 关键字。以下划线 `_` 开头的成员是库级私有（library-private），只能在同一库中访问。这和 Java、C++ 的访问控制不同。

## 方法重写 @override

子类可以重写父类的方法，提供自己的实现。使用 `@override` 注解明确表示重写意图，编译器会检查是否真的重写了父类方法。

```dart
class Animal {
  String name;
  Animal(this.name);

  void makeSound() {
    print('$name 发出了一些声音');
  }

  @override
  String toString() {
    return '动物: $name';
  }
}

class Cat extends Animal {
  Cat(String name) : super(name);

  @override
  void makeSound() {
    print('$name 喵喵叫～');
  }
}

class Duck extends Animal {
  Duck(String name) : super(name);

  @override
  void makeSound() {
    print('$name 嘎嘎叫！');
  }
}

void main() {
  var cat = Cat('小花');
  var duck = Duck('唐老鸭');

  cat.makeSound();
  duck.makeSound();

  // 多态：同一个方法，不同对象有不同表现
  List<Animal> animals = [
    Cat('咪咪'),
    Duck('鸭鸭'),
    Cat('球球'),
  ];

  print('--- RUNOOB 动物园 ---');
  for (var animal in animals) {
    animal.makeSound();
  }
}
```

运行结果：

```text
小花 喵喵叫～
唐老鸭 嘎嘎叫！
--- RUNOOB 动物园 ---
咪咪 喵喵叫～
鸭鸭 嘎嘎叫！
球球 喵喵叫～
```

上面的例子展示了多态（Polymorphism）：同一个方法调用 `animal.makeSound()`，实际执行的行为取决于对象的真实类型。

> 使用 `@override` 有两个好处：一是让代码意图更清晰，二是如果父类没有同名方法（例如拼写错误），编译器会报错提醒。建议始终加上 `@override`。

## super 关键字

`super` 代表父类对象，子类通过 `super` 调用父类的构造函数、方法和属性。

```dart
class Vehicle {
  String brand;
  int year;

  Vehicle(this.brand, this.year);

  void start() {
    print('$brand 车辆启动了');
  }

  void displayInfo() {
    print('品牌: $brand, 年份: $year');
  }
}

class ElectricCar extends Vehicle {
  int batteryLevel;

  ElectricCar(String brand, int year, this.batteryLevel)
      : super(brand, year);

  @override
  void start() {
    super.start();
    print('电池电量: $batteryLevel%');
    print('电动机无声启动完成');
  }

  @override
  void displayInfo() {
    super.displayInfo();
    print('电池电量: $batteryLevel%');
  }
}

void main() {
  var car = ElectricCar('RUNOOB EV', 2026, 85);
  car.start();
  print('---');
  car.displayInfo();
}
```

运行结果：

```text
RUNOOB EV 车辆启动了
电池电量: 85%
电动机无声启动完成
---
品牌: RUNOOB EV, 年份: 2026
电池电量: 85%
```

### super 的使用场景总结

| 场景 | 语法 | 说明 |
| --- | --- | --- |
| 调用父类构造函数 | `: super(args)` | 必须在初始化列表中调用 |
| 调用父类方法 | `super.methodName()` | 可在子类重写方法中调用 |
| 访问父类属性 | `super.propertyName` | 访问父类的成员变量 |

## 抽象类 abstract

抽象类不能被直接实例化，它只定义接口规范，由子类实现具体逻辑。

```dart
abstract class Shape {
  // 抽象方法：没有方法体，子类必须实现
  double getArea();
  double getPerimeter();

  // 抽象类中也可以有具体方法
  void describe() {
    print('这是一个形状，面积: ${getArea()}, 周长: ${getPerimeter()}');
  }
}

class Rectangle extends Shape {
  double width;
  double height;

  Rectangle(this.width, this.height);

  @override
  double getArea() => width * height;

  @override
  double getPerimeter() => 2 * (width + height);
}

class Circle extends Shape {
  double radius;

  Circle(this.radius);

  @override
  double getArea() => 3.14159 * radius * radius;

  @override
  double getPerimeter() => 2 * 3.14159 * radius;
}

void main() {
  // Shape shape = Shape();  // 错误：抽象类不能实例化

  var rect = Rectangle(10, 5);
  var circle = Circle(7);

  rect.describe();
  circle.describe();

  // 抽象类作为类型使用
  List<Shape> shapes = [
    Rectangle(3, 4),
    Circle(5),
    Rectangle(6, 2),
  ];

  print('--- RUNOOB 形状统计 ---');
  double totalArea = 0;
  for (var shape in shapes) {
    totalArea += shape.getArea();
  }
  print('总面积: ${totalArea.toStringAsFixed(2)}');
}
```

运行结果：

```text
这是一个形状，面积: 50.0, 周长: 30.0
这是一个形状，面积: 153.93791, 周长: 43.98226
--- RUNOOB 形状统计 ---
总面积: 102.54
```

按代码计算，`12 + 78.53975 + 12` 的结果是 `102.54`。

> 抽象类的核心价值是定义契约。它告诉所有子类：必须实现这些方法，否则编译不通过。实现者不会遗漏方法，调用者也可以确信方法一定存在。

## implements 实现接口

在 Dart 中，每个类都隐式定义了一个接口。使用 `implements` 关键字可以让一个类实现另一个类的接口，并且可以同时实现多个接口。

```dart
// 定义一个打印接口
class Printable {
  void printContent() {}
}

// 定义一个保存接口
class Savable {
  void save() {}
}

// 使用 implements 实现多个接口
class Document implements Printable, Savable {
  String title;
  String content;

  Document(this.title, this.content);

  @override
  void printContent() {
    print('--- 文档: $title ---');
    print(content);
    print('--- RUNOOB 打印结束 ---');
  }

  @override
  void save() {
    print('文档 "$title" 已保存到磁盘');
  }
}

void main() {
  var doc = Document('Dart 教程', '这是一份 Dart 入门指南');

  // 多态：Document 既是 Printable 也是 Savable
  Printable printable = doc;
  printable.printContent();

  Savable savable = doc;
  savable.save();
}
```

运行结果：

```text
--- 文档: Dart 教程 ---
这是一份 Dart 入门指南
--- RUNOOB 打印结束 ---
文档 "Dart 教程" 已保存到磁盘
```

> `implements` 和 `extends` 的关键区别：`extends` 继承父类的实现（方法体），而 `implements` 只接收接口签名，你必须重新实现所有成员。此外，`extends` 只能继承一个类，`implements` 可以实现多个接口。

### extends 和 implements 对比

| 特性 | extends | implements |
| --- | --- | --- |
| 数量限制 | 只能继承一个 | 可以实现多个 |
| 方法实现 | 继承父类的实现 | 必须自己实现所有方法 |
| 构造函数 | 可以调用 `super()` | 不继承构造函数 |
| 使用场景 | “是一种”的关系 | “能做什么”的契约 |

## 多接口实现

Dart 可以实现多个接口，这是突破单继承限制的主要方式。

```dart
class Flyable {
  void fly() {}
}

class Swimmable {
  void swim() {}
}

class Walkable {
  void walk() {}
}

// 一只鸭子可以飞、游、走
class Duck implements Flyable, Swimmable, Walkable {
  String name;

  Duck(this.name);

  @override
  void fly() {
    print('$name 在天空中飞翔');
  }

  @override
  void swim() {
    print('$name 在水面上游泳');
  }

  @override
  void walk() {
    print('$name 在陆地上摇摇晃晃地走');
  }
}

// 一条鱼只能游
class Fish implements Swimmable {
  @override
  void swim() {
    print('鱼儿在水中游动');
  }
}

void main() {
  var duck = Duck('RUNOOB 鸭');

  // 鸭子可以扮演多种角色
  (duck as Flyable).fly();
  (duck as Swimmable).swim();
  (duck as Walkable).walk();

  // 类型检查
  print('鸭子能飞吗? ${duck is Flyable}');
  print('鸭子能游吗? ${duck is Swimmable}');

  var fish = Fish();
  print('鱼能飞吗? ${fish is Flyable}');
}
```

运行结果：

```text
RUNOOB 鸭 在天空中飞翔
RUNOOB 鸭 在水面上游泳
RUNOOB 鸭 在陆地上摇摇晃晃地走
鸭子能飞吗? true
鸭子能游吗? true
鱼能飞吗? false
```

## Mixin 代码复用

Mixin 是一种在多个类之间复用代码的机制，它解决了多个类需要共享相同方法、但又不适合继承的问题。

使用 `mixin` 关键字定义 Mixin，使用 `with` 关键字把它混入类中。

```dart
mixin Logger {
  // Mixin 中的方法可以被多个类复用
  void log(String message) {
    print('[${DateTime.now()}] $message');
  }

  void logError(String message) {
    print('[ERROR ${DateTime.now()}] $message');
  }
}

mixin TimestampFormatter {
  String formatTimestamp(DateTime dt) {
    return '${dt.year}-${dt.month.toString().padLeft(2, '0')}'
        '-${dt.day.toString().padLeft(2, '0')}';
  }
}

// 使用 with 关键字混入 Mixin
class UserService with Logger, TimestampFormatter {
  void createUser(String name) {
    log('创建用户: $name');
    var now = DateTime.now();
    print('创建时间: ${formatTimestamp(now)}');
  }
}

class OrderService with Logger {
  void createOrder(String orderId) {
    log('创建订单: $orderId');
  }

  void cancelOrder(String orderId) {
    logError('取消订单失败: $orderId');
  }
}

void main() {
  var userService = UserService();
  userService.createUser('runoob');

  var orderService = OrderService();
  orderService.createOrder('ORD-001');
  orderService.cancelOrder('ORD-001');
}
```

运行结果（时间戳会随运行时刻变化）：

```text
[2026-12-27 15:10:13.790038] 创建用户: runoob
创建时间: 2026-12-27
[2026-12-27 15:10:13.791301] 创建订单: ORD-001
[ERROR 2026-12-27 15:10:13.791394] 取消订单失败: ORD-001
```

`UserService` 和 `OrderService` 来自不同的业务领域，不适合用继承共享 `Logger`。通过 Mixin，它们都能获得日志功能，互不影响。

> Mixin 不能声明构造函数，也不能被直接实例化。它的用途是提供可复用的方法，不涉及实例的状态初始化。

### Mixin 的限制条件

Mixin 可以使用 `on` 关键字限制它只能被特定类型的类使用。

```dart
class Animal {
  String name;
  Animal(this.name);
}

// 这个 Mixin 只能混入到 Animal 及其子类中
mixin FlyableMixin on Animal {
  void fly() {
    print('$name 飞起来了！');
  }
}

// Bird 是 Animal，可以使用 FlyableMixin
class Bird extends Animal with FlyableMixin {
  Bird(String name) : super(name);
}

// 下面这行会报错：Car 不是 Animal，不能使用 FlyableMixin
// class Car with FlyableMixin {}  // 错误！

void main() {
  var bird = Bird('RUNOOB 小鸟');
  bird.fly();

  // FlyableMixin 中的方法可以访问 Animal 的属性 name
  print('小鸟的名字: ${bird.name}');
}
```

运行结果：

```text
RUNOOB 小鸟 飞起来了！
小鸟的名字: RUNOOB 小鸟
```

### class、Mixin、extends、implements 的完整组合

Dart 中一个类可以同时使用 `extends`、`with` 和 `implements`：

```dart
mixin Jumpable {
  void jump() => print('跳起来！');
}

mixin Runnable {
  void run() => print('跑步前进！');
}

class Animal {
  void breathe() => print('呼吸...');
}

// 继承 Animal，混入 Jumpable 和 Runnable，实现 Comparable
class Athlete extends Animal
    with Jumpable, Runnable
    implements Comparable<Athlete> {
  String name;
  int score;

  Athlete(this.name, this.score);

  @override
  int compareTo(Athlete other) => score.compareTo(other.score);

  void showSkills() {
    breathe();
    run();
    jump();
  }
}

void main() {
  var a1 = Athlete('RUNOOB 选手A', 95);
  var a2 = Athlete('选手B', 88);

  a1.showSkills();
  print('${a1.name} vs ${a2.name}: ${a1.compareTo(a2) > 0 ? "A 胜" : "B 胜"}');
}
```

运行结果：

```text
呼吸...
跑步前进！
跳起来！
RUNOOB 选手A vs 选手B: A 胜
```

完整声明顺序：`class 子类 extends 父类 with Mixin1, Mixin2 implements 接口1, 接口2`。

> 在现代 Dart 中，pure 接口通常写成 `abstract interface class`，只允许实现、不允许继承，意图更明确。第 20 章会继续介绍类修饰符。

## 你现在能做什么

- 使用 `extends` 建立单继承关系，并在子类构造函数中调用 `super`
- 使用 `@override` 重写父类方法，理解运行时多态
- 使用 `abstract class` 定义契约，让子类实现抽象方法
- 使用 `implements` 实现一个或多个接口
- 使用 `mixin` 和 `with` 横向复用能力，并用 `on` 限制 Mixin 的使用范围

## 参考资料

- [菜鸟教程：Dart 继承与多态](https://www.runoob.com/dart/dart-inheritance.html)
- [菜鸟教程：Dart 接口与 Mixin](https://www.runoob.com/dart/dart-interfaces-and-mixins.html)
- [Dart 官方文档：类继承](https://dart.dev/language/classes#inheritance)
- [Dart 官方文档：Mixin](https://dart.dev/language/mixins)
