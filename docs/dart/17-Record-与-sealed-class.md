# 17 Record 与 sealed class

> 前置：[16 枚举与模式匹配](16-枚举与模式匹配.md) ｜ 下一章：[18 扩展方法与扩展类型](18-扩展方法与扩展类型.md) ｜ 代码：`docs/dart/examples/ch17`

## 两个小工具，解决两类建模问题

函数要返回两个值，临时建个类太重。状态只有几种，用继承又怕漏分支。

Record 和 sealed class 分别解决这两件事。

![用 sealed class 描述有限状态](assets/images/ch17-adt.png)

图 17-1 封闭类型与穷尽检查（自绘）

## Record

Record 是匿名的、不可变的值组合：

```dart
// Dart 3.14
(int, String) pair = (18, '小明');

print(pair.$1); // 18
print(pair.$2); // 小明
```

字段按位置访问，`$1`、`$2`。可读性差时用命名字段：

```dart
// Dart 3.14
({int age, String name}) user = (age: 18, name: '小明');

print(user.name);
print(user.age);
```

### 解构

```dart
// Dart 3.14
final (age, name) = (18, '小明');
final (:name, :age) = (age: 18, name: '小明');
```

解构可以放在 `final`、`var` 或函数参数里。

### 返回多个值

```dart
// Dart 3.14
(int, int) minMax(List<int> values) {
  var min = values.first;
  var max = values.first;
  for (final value in values) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return (min, max);
}

void main() {
  final (min, max) = minMax([3, 1, 4, 1, 5]);
  print('$min-$max'); // 1-5
}
```

### Record 与类的边界

| 场景 | 选择 |
| --- | --- |
| 函数临时返回两个值 | Record |
| 需要方法、校验、序列化 | 类 |
| 公开 API 的领域对象 | 类 |
| 私有辅助函数的中间结果 | Record |

Record 没有名字，不能加方法，不适合当领域模型。它适合“就地用完”的小数据。

## Record 的运行时与判等

Record 的类型由字段数量和类型决定：

```dart
// Dart 3.14
print((1, 'a').runtimeType);        // (int, String)
print((a: 1, b: 'x').runtimeType);  // ({int a, String b})
```

`$1`、`$2` 是编译器生成的 getter，不是 Map 的键，也不能被重写。命名字段就是普通 getter，名字写错编译不过。

判等按结构逐字段比较，不看对象身份：

```dart
// Dart 3.14
final a = (1, 'x');
final b = (1, 'x');
print(identical(a, b)); // false
print(a == b);          // true
```

两个不同的对象，值一样就相等。`hashCode` 也按字段组合计算，所以 Record 可以安全地当 Map 的键或 Set 的元素。

这带来一个容易忽略的后果：`(1, 2)` 和 `(1.0, 2.0)` 相等，因为 `1 == 1.0`。数值类型混用时，判等可能和你想的不一样。需要严格区分 `int` 和 `double` 时，不要用 Record 做键。

Record 不可变，字段隐式 `final`。没有 `copyWith`，改一个字段就重新构造：

```dart
// Dart 3.14
final point = (x: 1, y: 2);
final moved = (x: point.x + 1, y: point.y);
```

## 位置字段与命名字段

两种字段可以混用：

```dart
// Dart 3.14
typedef HttpResponse = (int status, {String body, Map<String, String> headers});

HttpResponse fetch() => (
  200,
  body: 'ok',
  headers: {'content-type': 'text/plain'},
);

void main() {
  final (status, :body, :headers) = fetch();
  print('$status ${headers['content-type']} $body');
}
```

位置字段适合“顺序天然明确”的小组合，比如 `(min, max)`、`(x, y)`。一旦字段超过两个、或者类型相同，就该用命名字段。

```dart
// 不推荐
(String, String) splitName(String full) { ... }

// 更好
({String first, String last}) splitName(String full) { ... }
```

两个 `String` 的位置 Record，调用方很容易把 `first` 和 `last` 弄反，编译器也帮不上忙。

解构时字段必须和形状完全匹配。位置解构不能拿去解命名 Record，反之亦然：

```dart
// Dart 3.14
final (a, b) = (x: 1, y: 2); // 编译错误
final (:x, :y) = (1, 2);     // 编译错误
```

用 `_` 可以跳过不关心的位置字段：

```dart
// Dart 3.14
final (_, second) = (1, 2);
```

## 什么时候不该返回 Record

Record 的边界很窄：调用方就在附近、字段含义一目了然、不需要校验和序列化。

出现下面任一情况，换成类：

- 返回值要跨层传递，比如 Repository 到 ViewModel。
- 字段需要校验，比如金额不能为负。
- 需要 `toJson` / `fromJson`。
- 需要 `copyWith`、`toString` 的可读输出。
- 字段超过三个，或者有两个同类型字段。
- 需要作为公开 API 的一部分，被其他团队使用。

一个实用规则：如果给 Record 起了 `typedef`，并且这个别名出现在两个以上文件里，它大概率该升级成类。`typedef` 只是名字，不带任何约束。

## sealed class

`sealed` 表示这个类只能在同一个库里被继承，外部无法新增子类：

```dart
// Dart 3.14
sealed class LoadState {}

class Loading extends LoadState {}

class Success extends LoadState {
  Success(this.books);
  final List<String> books;
}

class Failure extends LoadState {
  Failure(this.message);
  final String message;
}
```

有了封闭性，`switch` 就能做穷尽检查：

```dart
// Dart 3.14
String describe(LoadState state) => switch (state) {
  Loading() => '加载中',
  Success(:final books) => '共 ${books.length} 本',
  Failure(:final message) => '失败：$message',
};
```

新增一个 `Empty` 子类，所有 `switch` 立刻编译报错，提醒你补分支。这是普通继承做不到的。

### 同一个库是什么意思

`sealed` 的子类必须和父类在同一个库。一个 `.dart` 文件是一个库，`part` 文件也算同一个库：

```dart
// lib/state.dart
part 'state_loading.dart';
part 'state_data.dart';

sealed class LoadState {
  const LoadState();
}
```

```dart
// lib/state_loading.dart
part of 'state.dart';

final class Loading extends LoadState {
  const Loading();
}
```

`part` 文件共享作用域，所以能继承 `sealed`。但这也意味着 `part` 不能跨包拆分，生成器用它可以，手写代码还是尽量放在一个文件里。

外部包无法给 `sealed` 加子类。这是穷尽检查成立的前提：编译器能看到所有子类。

### sealed 不等于 final

| 修饰符 | 能否继承 | 能否实例化 | 用途 |
| --- | --- | --- | --- |
| `sealed` | 同库可以 | 不能 | 封闭联合类型 |
| `final` | 任何地方都不能 | 能 | 禁止继承的普通类 |
| `base` | 可以，但子类也必须 base | 能 | 要求继承链保持 base |
| `interface` | 只能 implement | 能 | 只暴露接口 |

`sealed` 隐式抽象，不能 `new LoadState()`。`final` 类可以实例化，只是不能有子类。两者解决的不是同一个问题。

子类可以标 `final`，禁止再往下继承：

```dart
// Dart 3.14
sealed class Event {
  const Event();
}

final class Login extends Event {
  const Login(this.userId);
  final String userId;
}
```

这样 `Login` 不能再被继承，`switch` 的分支也不会因为孙类而失效。

## 设计 sealed 类型的原则

第一，集合必须真的封闭。支付方式、加载状态、编辑器工具，这些是有限集合；插件、扩展点、用户自定义类型，不该用 sealed。

第二，变体只放数据。行为写在 `switch` 函数或扩展里：

```dart
// Dart 3.14
sealed class Shape {
  const Shape();
}

final class Circle extends Shape {
  const Circle(this.radius) : assert(radius > 0);
  final double radius;
}

final class Rect extends Shape {
  const Rect(this.width, this.height)
      : assert(width > 0),
        assert(height > 0);

  final double width;
  final double height;
}
```

把校验放在构造函数里，非法值根本创建不出来。`switch` 里就不用反复判断“半径是不是负数”。

第三，叶子节点标 `final`。`sealed` 只约束直接子类，孙类仍可能增加分支。叶子标 `final`，封闭集合才是真正封闭的。

第四，命名按上下文收敛。`Loading`、`Data`、`Failure` 已经足够，不要再加 `LoadStateLoading` 这种前缀。类型本身已经说明了归属。

第五，别做太深的层次。`sealed` 下面再套 `sealed`，分支会迅速膨胀。两层通常够用：一层联合类型，一层具体变体。

第六，公开库新增变体是破坏性变更。使用方的穷尽 `switch` 会编译失败，必须升主版本。内部状态可以随便加，公开 API 要想清楚。

## 用 sealed 建模命令与事件

购物车的操作可以写成一堆方法，也可以写成事件：

```dart
// Dart 3.14
sealed class CartEvent {
  const CartEvent();
}

final class ItemAdded extends CartEvent {
  const ItemAdded(this.sku, this.quantity);
  final String sku;
  final int quantity;
}

final class ItemRemoved extends CartEvent {
  const ItemRemoved(this.sku);
  final String sku;
}

final class CheckedOut extends CartEvent {
  const CheckedOut();
}
```

状态更新是一个纯函数：

```dart
// Dart 3.14
CartState reduce(CartState state, CartEvent event) => switch (event) {
  ItemAdded(:final sku, :final quantity) => state.add(sku, quantity),
  ItemRemoved(:final sku) => state.remove(sku),
  CheckedOut() => state.clear(),
};
```

好处：

- 新增事件时，所有 reducer 编译失败，不会漏处理。
- 事件可以记录、回放、做审计。
- 测试一个事件就是构造一个对象，不需要搭整套 UI。
- 时间旅行、撤销重做有了基础。

前提是 reducer 保持纯函数。里面发请求、写数据库，回放就会重复副作用。I/O 放到事件处理之后，由另一层执行。

事件也要考虑版本。旧客户端收到新事件时，加一个 `UnknownEvent` 保存原始数据，比直接崩溃好：

```dart
// Dart 3.14
final class UnknownEvent extends CartEvent {
  const UnknownEvent(this.raw);
  final Map<String, Object?> raw;
}
```

`UnknownEvent` 是边界类型，不应该进入业务分支。它只负责“先接住，等升级后再处理”。

## 用 sealed class 建模状态

异步界面通常有四种状态：

```dart
// Dart 3.14
sealed class AsyncState<T> {
  const AsyncState();
}

class AsyncLoading<T> extends AsyncState<T> {
  const AsyncLoading();
}

class AsyncData<T> extends AsyncState<T> {
  const AsyncData(this.value);
  final T value;
}

class AsyncError<T> extends AsyncState<T> {
  const AsyncError(this.message);
  final String message;
}

class AsyncEmpty<T> extends AsyncState<T> {
  const AsyncEmpty();
}
```

界面渲染：

```dart
// Flutter 3.50
Widget build(BuildContext context) => switch (state) {
  AsyncLoading() => const CircularProgressIndicator(),
  AsyncData(:final value) => QuoteCard(quote: value),
  AsyncError(:final message) => ErrorView(message: message),
  AsyncEmpty() => const EmptyView(),
};
```

四个分支都处理了，不会出现“忘了空态”的白屏。

## Result 类型

不想用异常表达业务失败时，用 sealed class：

```dart
// Dart 3.14
sealed class Result<T> {
  const Result();
}

class Ok<T> extends Result<T> {
  const Ok(this.value);
  final T value;
}

class Err<T> extends Result<T> {
  const Err(this.message);
  final String message;
}
```

调用方必须处理两种结果：

```dart
final result = await repository.load();
switch (result) {
  case Ok(:final value):
    print(value);
  case Err(:final message):
    print(message);
}
```

异常适合“意外”，Result 适合“预期内的失败”。网络断了、校验没过，都可以是 Result。

Result 可以继续组合，不必每层都 switch：

```dart
// Dart 3.14
extension ResultX<T> on Result<T> {
  R fold<R>({
    required R Function(T value) ok,
    required R Function(String message) err,
  }) {
    return switch (this) {
      Ok(:final value) => ok(value),
      Err(:final message) => err(message),
    };
  }

  Result<R> map<R>(R Function(T value) transform) {
    return switch (this) {
      Ok(:final value) => Ok(transform(value)),
      Err(:final message) => Err(message),
    };
  }
}
```

```dart
// Dart 3.14
final label = result.fold(
  ok: (user) => '你好，${user.name}',
  err: (message) => '加载失败：$message',
);

final name = result.map((user) => user.name);
```

`map` 只变换成功值，错误原样传递。`fold` 把两种结果压成一个值。需要异步变换时，写 `Future<Result<R>>` 的版本，不要在里面 `await` 后丢掉错误。

Result 不是银弹。团队里一半人抛异常、一半人返回 Result，调用方会漏处理。选一种风格，在边界统一转换：Repository 内部可以抛，对外返回 Result；或者反过来，但不要混着来。

## 穷尽检查的边界

`sealed` 的价值在于编译期穷尽。它有两个前提：

- 所有直接子类必须和父类在同一个库。
- `switch` 不能写 `_` 兜底。

```dart
// Dart 3.14
sealed class Payment {}

class Paid extends Payment {}
class Refunded extends Payment {}

String label(Payment payment) => switch (payment) {
  Paid() => '已支付',
  Refunded() => '已退款',
};
```

新增 `Failed` 子类后，`label` 立刻编译失败。这是故意的：编译器逼你处理新情况。

如果写了 `_ => '其他'`，新增子类不会报错，而是静默走进兜底分支。除非业务真的允许“未知状态”，否则不要加。

## Record 的值语义

Record 按结构比较，不看对象身份：

```dart
// Dart 3.14
print((1, 2) == (1, 2));                    // true
print((a: 1, b: 2) == (b: 2, a: 1));        // true
print((a: 1, b: 2).hashCode == (b: 2, a: 1).hashCode); // true
```

命名字段的书写顺序不影响判等。`hashCode` 也按同样的规则计算，所以 Record 可以直接当 `Map` 的键：

```dart
// Dart 3.14
final cache = <(int, String), String>{};
cache[(200, '/quotes')] = 'ok';
print(cache[(200, '/quotes')]); // ok
```

一个反直觉的点：字段类型不参与判等，值相等就相等。`1 == 1.0` 在 Dart 里为 `true`，所以 `(1, 2) == (1.0, 2.0)` 也是 `true`。

Record 不可变，字段隐式为 `final`。它没有方法、没有构造函数、不能被继承。需要这些能力时，写类。

## 给 Record 起名字

返回类型写一长串字段，签名会很难读。用 `typedef` 起名：

```dart
// Dart 3.14
typedef LatLng = ({double lat, double lng});
typedef Page<T> = ({List<T> items, int total});

LatLng locate(String city) => (lat: 24.48, lng: 118.09);
```

名字只是别名，运行时还是 Record，没有额外开销。它改善的是可读性，不会带来校验。需要保证经纬度合法的，还是得用类。

## Record 的限制

Record 很轻，但能力也有限：

| 能力 | Record | 类 |
| --- | --- | --- |
| 命名字段 | 有 | 有 |
| 方法 | 无 | 有 |
| 构造函数校验 | 无 | 有 |
| JSON 序列化 | 手写 | 可生成 |
| 继承 | 不支持 | 支持 |
| `copyWith` | 无 | 可生成 |

它适合“函数内部用一下”的值。一旦需要跨越多个层、需要校验、需要序列化，就升级成类。

嵌套 Record 可读性会迅速下降：

```dart
// Dart 3.14
typedef Point = ({double x, double y});
typedef Segment = ({Point start, Point end});

final segment = (
  start: (x: 0.0, y: 0.0),
  end: (x: 1.0, y: 1.0),
);
print(segment.end.x);
```

两层还能读，三层以上就该建类。字段名重复时，Record 的类型会变得很长，错误信息也不好看。

Record 也能泛型化：

```dart
// Dart 3.14
typedef Pair<T> = (T first, T second);

Pair<int> swap(Pair<int> pair) => (pair.second, pair.first);
```

泛型 Record 适合写通用算法，但公开 API 里还是建议用具名类，读文档的人不用猜 `$1` 是什么。

### Record 不能替代 JSON

```dart
// Dart 3.14
final json = (id: 'b1', title: 'Dart');
// jsonEncode(json); // JsonUnsupportedObjectError
```

`jsonEncode` 不认识 Record。要序列化，先转成 Map：

```dart
// Dart 3.14
final json = {'id': pair.id, 'title': pair.title};
```

这一步转换就是信号：如果这个值需要进出 JSON，它更适合用类或 DTO。

## sealed 与 JSON 边界

sealed class 在编译期封闭，但外部数据不受类型系统保护。编码和解码要分开处理。

```dart
// Dart 3.14
sealed class Payment {
  const Payment();
}

class Paid extends Payment {
  const Paid(this.amount);
  final int amount;
}

class Refunded extends Payment {
  const Refunded(this.reason);
  final String reason;
}
```

编码可以直接穷尽，不需要兜底：

```dart
// Dart 3.14
Map<String, Object?> encode(Payment payment) => switch (payment) {
  Paid(:final amount) => {'type': 'paid', 'amount': amount},
  Refunded(:final reason) => {'type': 'refunded', 'reason': reason},
};
```

解码不行。`json['type']` 是 `String?`，服务端可能返回你没见过的新类型：

```dart
// Dart 3.14
Payment decode(Map<String, Object?> json) => switch (json['type']) {
  'paid' => Paid(json['amount'] as int),
  'refunded' => Refunded(json['reason'] as String),
  final other => throw FormatException('未知支付类型：$other'),
};
```

`final other` 这一支不能省。省了编译不过，因为输入是开放的字符串，不是封闭的 sealed 类型。

服务端和客户端分开升级时，更稳的做法是加一个 `Unknown` 子类，把原始 JSON 存下来，等 App 升级后再解析。直接抛异常会让旧版本用户看到错误页。

```dart
// Dart 3.14
class UnknownPayment extends Payment {
  const UnknownPayment(this.raw);
  final Map<String, Object?> raw;
}
```

这样界面可以显示“该支付方式暂不支持”，而不是整页崩掉。解码的兜底分支是唯一该保留 `_` 的地方。

新增子类后，`encode` 也会编译失败。这不是麻烦，是穷尽检查在提醒你：新类型还没有对应的编码规则。

## 在 switch 里加条件

sealed 的子类型固定，但同一子类型可能要根据字段再分情况：

```dart
// Dart 3.14
String badge(AsyncState<List<String>> state) => switch (state) {
  AsyncData(:final value) when value.isEmpty => '空书架',
  AsyncData(:final value) => '${value.length} 本',
  AsyncLoading() => '加载中',
  AsyncError(:final message) => message,
  AsyncEmpty() => '空书架',
};
```

`when` 分支必须放在更宽的分支前面。把 `AsyncData(:final value)` 写在前面，后面带 `when` 的那条就成了死代码，分析器会提示。

## Result 的工程化

第 14 章的最小 `Result` 只带了字符串。实际项目里，错误需要类型、堆栈和可重试信息：

```dart
// Dart 3.14
sealed class Result<T> {
  const Result();
}

final class Ok<T> extends Result<T> {
  const Ok(this.value);
  final T value;
}

final class Err<T> extends Result<T> {
  const Err(this.error, [this.stackTrace]);
  final AppException error;
  final StackTrace? stackTrace;
}

extension ResultX<T> on Result<T> {
  Result<R> map<R>(R Function(T value) transform) => switch (this) {
    Ok(:final value) => Ok(transform(value)),
    Err(:final error, :final stackTrace) => Err(error, stackTrace),
  };

  Result<R> flatMap<R>(Result<R> Function(T value) transform) =>
      switch (this) {
        Ok(:final value) => transform(value),
        Err(:final error, :final stackTrace) => Err(error, stackTrace),
      };

  T getOrElse(T Function(AppException error) fallback) => switch (this) {
    Ok(:final value) => value,
    Err(:final error) => fallback(error),
  };
}
```

`map` 变换成功值，`flatMap` 串联可能失败的操作，`getOrElse` 在边界上取默认值。三个方法覆盖了大多数组合需求。

异步版本要单独写，因为 `await` 之后类型会变：

```dart
// Dart 3.14
Future<Result<R>> mapAsync<R>(
  Future<R> Function(T value) transform,
) async {
  if (this case Ok(:final value)) {
    try {
      return Ok(await transform(value));
    } on AppException catch (error, stackTrace) {
      return Err(error, stackTrace);
    }
  }

  final failure = this as Err<T>;
  return Err(failure.error, failure.stackTrace);
}
```

这里只捕获 `AppException`。编程错误（`Error`）继续抛，不要伪装成业务失败。

多个 Result 组合时，不要写成一串嵌套 `switch`。先收进列表，再统一判断：

```dart
// Dart 3.14
Result<List<T>> sequence<T>(List<Result<T>> results) {
  final values = <T>[];
  for (final result in results) {
    switch (result) {
      case Ok(:final value):
        values.add(value);
      case Err(:final error, :final stackTrace):
        return Err(error, stackTrace);
    }
  }
  return Ok(values);
}
```

遇到第一个错误就返回，语义和 `Future.wait` 的快速失败一致。需要收集全部错误时，把返回值改成 `Result<List<T>>` 加错误列表，别硬塞进一个异常。

## AsyncState 的细节

四态（loading、data、error、empty）是起点，不是全部。真实界面还会遇到“刷新中”和“有旧数据的失败”：

```dart
// Dart 3.14
sealed class FeedState<T> {
  const FeedState();
}

final class FeedLoading<T> extends FeedState<T> {
  const FeedLoading();
}

final class FeedRefreshing<T> extends FeedState<T> {
  const FeedRefreshing(this.previous);
  final T previous;
}

final class FeedData<T> extends FeedState<T> {
  const FeedData(this.value, {this.stale = false});
  final T value;
  final bool stale;
}

final class FeedFailure<T> extends FeedState<T> {
  const FeedFailure(this.error, {this.previous});
  final AppException error;
  final T? previous;
}
```

`FeedRefreshing` 让界面保留旧内容，只在顶部显示进度条。`FeedFailure.previous` 让下拉刷新失败时还能显示旧数据，同时给一条提示。

如果把“刷新中”也塞进 `FeedLoading`，界面会闪一下白屏。如果把“有旧数据的失败”塞进 `FeedFailure` 而不带数据，用户会突然失去内容。

空态的处理要统一。要么 `FeedData([])` 表示空，要么单独 `FeedEmpty`，不要两套并存。前者分支少，后者语义清楚，选一个并在团队里写死。

## enum、sealed、Record 怎么选

| 需求 | 选择 |
| --- | --- |
| 一组固定常量，没有附加数据 | `enum` |
| 固定几种情况，每种带不同数据 | `sealed class` |
| 临时返回几个值，不需要方法 | `Record` |
| 需要序列化、相等、copyWith | `sealed class` 或普通类 |
| 需要在运行时遍历所有值 | `enum` |

枚举适合状态标签，sealed 适合状态携带数据，Record 适合一次性组合。

## 用 sealed 取代布尔标志

```dart
// Dart 3.14
class BadState {
  bool isLoading = false;
  String? error;
  List<String>? data;
}
```

三个字段能组合出八种状态，其中五种是非法的：加载中又有错误、成功但没数据、又有错误又有数据。

换成封闭类型：

```dart
// Dart 3.14
sealed class UiState {}

class Loading extends UiState {}
class Empty extends UiState {}
class Failure extends UiState {
  Failure(this.message);
  final String message;
}
class Data extends UiState {
  Data(this.items);
  final List<String> items;
}
```

非法状态从类型层面就不存在。渲染时 `switch` 必须覆盖四种情况，不会漏。

## 嵌套模式与守卫

```dart
// Dart 3.14
String describe(LoadState state) => switch (state) {
  Loading() => '加载中',
  Success(:final books) when books.isEmpty => '空书架',
  Success(:final books) => '共 ${books.length} 本',
  Failure(:final message) => '失败：$message',
};
```

`when` 让同一个类型按条件分叉。分支从上到下匹配，把更具体的条件放前面。

嵌套解构也能写：

```dart
// Dart 3.14
final (int status, String body) = (200, 'ok');
final message = switch ((status, body)) {
  (200, final text) => '成功：$text',
  (>= 400, _) => '失败',
  _ => '未知',
};
```

## 序列化

sealed class 没有内置的 JSON 支持，需要自己加类型字段：

```dart
// Dart 3.14
Map<String, Object?> toJson(LoadState state) => switch (state) {
  Loading() => {'type': 'loading'},
  Success(:final books) => {'type': 'success', 'books': books},
  Failure(:final message) => {'type': 'failure', 'message': message},
};

LoadState fromJson(Map<String, Object?> json) => switch (json['type']) {
  'loading' => Loading(),
  'success' => Success((json['books'] as List).cast<String>()),
  'failure' => Failure(json['message'] as String),
  _ => throw FormatException('未知状态：${json['type']}'),
};
```

类型字段是唯一真相。不要根据“有没有 books 字段”猜状态，字段一多就会猜错。

## 从布尔标志迁移

旧代码里常见这种状态袋：

```dart
// Dart 3.14
class FeedState {
  bool loading = false;
  String? error;
  List<Item>? items;
}
```

它能表示八种组合，其中五种没有意义。迁移不要一次全改：

1. 先列出所有合法状态，写成 sealed 类型。
2. 给现有界面行为补测试，尤其是空态和错误态。
3. 新类型和旧字段并存，用扩展把旧字段映射成新类型。
4. 一屏一屏替换渲染逻辑。
5. 全部替换后，删掉布尔字段。

过渡期的映射：

```dart
// Dart 3.14
FeedUiState get uiState {
  if (loading) return const FeedLoading();
  if (error != null) return FeedFailure(error!);
  final value = items ?? const [];
  return value.isEmpty ? const FeedEmpty() : FeedData(value);
}
```

这段映射只应该存在几天。长期保留，两套状态会不同步：布尔字段说加载中，sealed 说已有数据，界面到底信谁？

迁移顺序按“读多写少”的页面开始。先换详情页，再换列表页，最后换写入流程。写入流程状态最多，放到最后。

## 测试封闭类型

sealed 的穷尽检查在编译期，测试要做的是保证每个变体的行为正确。

先写一个覆盖所有变体的函数，新增变体时它会编译失败：

```dart
// Dart 3.14
String describe(FeedState<List<Item>> state) => switch (state) {
  FeedLoading() => '加载中',
  FeedRefreshing() => '刷新中',
  FeedData(:final value) => '${value.length} 条',
  FeedFailure(:final error) => error.message,
};
```

再用列表把每个变体都跑一遍：

```dart
// Dart 3.14
test('每个状态都有可读描述', () {
  final states = <FeedState<List<Item>>>[
    const FeedLoading(),
    const FeedRefreshing([]),
    const FeedData([]),
    FeedFailure(const NetworkException('断网')),
  ];

  for (final state in states) {
    expect(describe(state), isNotEmpty);
  }
});
```

序列化要测往返：

```dart
// Dart 3.14
test('编码后解码得到同样的类型', () {
  final original = FeedFailure<List<Item>>(
    const NetworkException('断网'),
  );
  final restored = decodeFeed(encodeFeed(original));
  expect(restored, isA<FeedFailure<List<Item>>>());
});
```

Record 的测试更简单：直接比对值，不需要实现 `==`。

```dart
// Dart 3.14
expect(minMax([3, 1, 2]), (1, 3));
```

编译期穷尽检查只能证明“分支写了”，不能证明“分支写对了”。每个变体至少一条行为断言，别只靠编译通过。

## 性能与内存

Record 是对象，不是编译期常量折叠出来的元组。每次创建都有分配成本，只是比完整类轻。

在普通业务代码里，这个成本可以忽略。每秒创建几十万个 Record 的热点循环，才需要测量。真要优化，先看分配剖分，不要凭感觉把 Record 改成可复用对象。

sealed 的 `switch` 编译成一系列类型检查，分支越多，最坏情况检查越多。把最常见的变体放前面，能少做几次判断。但这点开销和一次 I/O 比，通常不值一提。

不要为了性能把 sealed 拆成一个大类加 `int type` 字段。那样失去穷尽检查，运行时分支错误会更多。类型安全带来的收益，远大于几次类型判断。

Record 嵌套过深会增加类型字符串的长度，编译错误和日志都会变难读。两层是上限，超过就建类。

## Record 在函数签名里的写法

Record 可以直接做参数和返回值：

```dart
// Dart 3.14
(int, int) divmod(int a, int b) => (a ~/ b, a % b);

Future<(int, String)> loadStatus() async {
  await Future<void>.delayed(const Duration(milliseconds: 10));
  return (200, 'ok');
}

void printPair((int, int) pair) {
  final (a, b) = pair;
  print('$a, $b');
}
```

函数参数不能直接解构，先收下整个 Record，再在函数体里拆。返回类型可以写成 `typedef`，让签名短一些：

```dart
// Dart 3.14
typedef DivMod = (int quotient, int remainder);

DivMod divmod(int a, int b) => (quotient: a ~/ b, remainder: a % b);
```

异步返回 Record 时，错误仍然走 Future：

```dart
// Dart 3.14
try {
  final (status, body) = await loadStatus();
  print('$status $body');
} on AppException catch (error) {
  print(error.message);
}
```

Record 不改变错误模型。它只是把多个成功值打包，失败还是异常或 `Result`。

## sealed 与访问控制

`sealed` 阻止外部继承，但不阻止外部构造。变体的构造函数如果是公开的，任何人都能 `Loading()`。

需要限制构造时，把构造函数设为私有，暴露静态工厂：

```dart
// Dart 3.14
sealed class Token {
  const Token();
}

final class ValidToken extends Token {
  const ValidToken._(this.value);
  final String value;

  factory ValidToken(String value) {
    if (value.isEmpty) throw ArgumentError('token 不能为空');
    return ValidToken._(value);
  }
}
```

这样校验无法绕过。`sealed` 管继承，私有构造函数管实例化，两者解决不同问题。

导出时也可以只暴露父类：

```dart
// lib/token.dart
export 'src/token.dart' show Token;
```

但使用方看不到 `ValidToken`，就没法模式匹配具体变体。除非只提供方法、不暴露数据，否则不要把变体藏起来。

公开库还要文档化“哪些变体是稳定的”。使用方按变体写 `switch`，新增一个就会编译失败，这是契约的一部分。

## 用 sealed 建模权限

布尔标志很容易组合出非法状态：

```dart
// Dart 3.14
class BadPermission {
  bool isGuest = false;
  bool isMember = false;
  bool isAdmin = false;
  bool isOwner = false;
}
```

一个人可以同时是 guest 和 admin，也可以什么都不是。换成封闭类型：

```dart
// Dart 3.14
sealed class Role {
  const Role();
}

final class Guest extends Role {
  const Guest();
}

final class Member extends Role {
  const Member(this.userId);
  final String userId;
}

final class Admin extends Role {
  const Admin(this.userId);
  final String userId;
}

final class Owner extends Role {
  const Owner(this.userId);
  final String userId;
}
```

权限判断集中在一个函数：

```dart
// Dart 3.14
bool canDelete(Role role, Resource resource) => switch (role) {
  Guest() => false,
  Member(:final userId) => resource.ownerId == userId,
  Admin() => true,
  Owner() => true,
};
```

`when` 可以处理“管理员不能删自己的审计日志”这类例外：

```dart
// Dart 3.14
bool canDeleteAudit(Role role, AuditLog log) => switch (role) {
  Admin() when log.isSelfAction => false,
  Admin() => true,
  Owner() => true,
  _ => false,
};
```

最后一个 `_` 是必要的，因为前三个分支没有覆盖 `Guest` 和 `Member`。这里用 `_` 表示“其余角色一律拒绝”，语义明确，不是偷懒。

权限模型不要用继承来表达“管理员也是成员”。Dart 单继承，套两层就会僵化。用封闭类型加显式规则，更容易审阅。

## Record 的不可变是浅的

Record 的字段是 `final`，但字段指向的对象不一定不可变：

```dart
// Dart 3.14
final pair = ([1, 2], 'x');
pair.$1.add(3); // 可以，列表本身可变
print(pair.$1); // [1, 2, 3]
```

需要真正不可变，传进去之前包一层：

```dart
// Dart 3.14
final pair = (List<int>.unmodifiable([1, 2]), 'x');
```

这带来一个更隐蔽的问题：Record 的判等用字段的 `==`，而 `List` 的 `==` 是身份比较。

```dart
// Dart 3.14
print(([1], 2) == ([1], 2)); // false
```

两个列表内容一样，但不是同一个对象。把 Record 当 Map 键时，这种字段会让查找失败。要么用不可变值类型，要么别把集合塞进 Record 键。

`double.nan` 也有类似问题：`nan != nan`，所以包含 NaN 的 Record 永远不等于自己。需要判等时，先处理 NaN。

## sealed 与泛型

`sealed` 类型可以带类型参数，变体跟着一起泛型化：

```dart
// Dart 3.14
sealed class AsyncState<T> {
  const AsyncState();
}

final class AsyncData<T> extends AsyncState<T> {
  const AsyncData(this.value);
  final T value;
}

final class AsyncFailure<T> extends AsyncState<T> {
  const AsyncFailure(this.message);
  final String message;
}

String describe(AsyncState<List<String>> state) => switch (state) {
  AsyncData(:final value) => '${value.length} 条',
  AsyncFailure(:final message) => message,
};
```

`switch` 里的 `AsyncData(:final value)` 不用写 `<List<String>>`，类型从 `state` 推出来，`value` 就是 `List<String>`。

泛型是协变的：`AsyncData<Dog>` 可以赋给 `AsyncState<Animal>`。这让集合和状态容器用起来自然，但也意味着 `AsyncState<Animal>` 背后可能是 `AsyncData<Dog>`。往里写值时，类型系统会拦住不安全的操作。

不要用原始类型 `AsyncState`（等于 `AsyncState<dynamic>`）。它会丢掉元素类型，`value` 退化成 `dynamic`，模式匹配也帮不上忙。

嵌套泛型要适可而止。`AsyncState<Result<List<Book>>>` 能读，但再包一层就该抽类型别名或专门的模型。

## 变体放在哪

sealed 的父类和所有直接子类必须在同一个库，最实际的做法是放在同一个文件：

```text
lib/
  feed/
    feed_state.dart      // FeedState 和四个变体
    feed_reducer.dart    // 状态转换函数
    feed_encoder.dart    // JSON 编解码
```

一个文件里放五个小类，比强行拆成五个文件再用 `part` 更清楚。`part` 会共享私有作用域，拆分边界变得模糊，手写代码时尽量不用。

派生逻辑放别的文件没问题：reducer、编码器、扩展方法都不需要继承父类。它们 import `feed_state.dart`，不会造成循环依赖。

领域状态文件不要 import Flutter。`FeedState` 只描述数据，`Widget` 在 UI 层根据它渲染。这样同一个状态可以在命令行、服务端、测试里复用。

变体多起来后（超过六七个），先想想是不是把两个维度混在了一个类型里。比如“加载状态”和“筛选条件”是两件事，不应该变成十几个组合变体。

跨包暴露时，使用方需要能构造测试数据。构造函数全设私有，会让测试很难写；保留公开的常量构造，或者提供测试专用的工厂。

## 常见错误

### 用 Record 当领域模型

```dart
final user = (18, '小明');
```

过两周你就不记得 `$1` 是年龄还是 ID。领域对象用类，Record 只做临时组合。

### sealed 子类跨文件

```text
The class 'Loading' can't extend 'LoadState' because 'LoadState' is declared in a different library.
```

sealed 的子类必须和父类在同一个库。通常写在同一个文件，或者用 `part`（不推荐）。

### switch 加了 `_`

```dart
switch (state) {
  Loading() => ...,
  _ => ...,
}
```

加了通配符，穷尽检查就失效。新增状态不会报错，运行时走进兜底分支。除非确实要兜底，否则别写 `_`。

### Record 字段顺序写错

```dart
final (name, age) = (18, '小明'); // 类型对不上，编译错误
```

位置 Record 依赖顺序。字段一多，改用命名字段。

### 把 Record 当可变容器

```dart
// 不推荐
final state = (items: <Item>[], loading: false);
state.items.add(item); // 能改，但状态没有“变新”
```

Record 本身不可变，里面的列表可变。直接改列表，监听方收不到通知，判等也还是旧值。状态更新要构造新的 Record 和新列表。

### 用 List 字段做 Map 键

```dart
// 查找失败
final cache = <(List<int>, String), String>{};
cache[([1], 'a')] = 'x';
print(cache[([1], 'a')]); // null
```

List 按身份比较，两次创建的 `[1]` 不相等。键里只放不可变值，或者用字符串编码。

### 在 Object 上 switch sealed 类型

```dart
// 不穷尽
void handle(Object value) {
  switch (value) {
    case Loading():
      break;
    case Data():
      break;
  }
}
```

变量声明成 `Object`，类型集合就是开放的，必须加 `_`。想获得穷尽检查，参数类型写成 `LoadState`，不要向上转成 `Object`。

### 用 String 当 Result 的错误

```dart
// 信息太少
Result<User>.err('失败');
```

字符串没有类型、没有 code、没有堆栈。调用方无法区分“没找到”和“网络断了”，也没法决定要不要重试。错误用 `AppException` 的子类。

## 练习

1. 写一个 `divide(int a, int b)`，返回 `(int?, String?)`，分别表示商和错误。
2. 用 sealed class 建模一个支付状态：待支付、支付中、成功、失败。
3. 把第 12 章的 `Future.wait` 示例改成返回 Record，调用方解构两个结果。

## 检查点

```bash
cd docs/dart/examples/ch17
dart analyze
dart run main.dart
```

预期：

```text
No issues found!
小明 18
1-5
共 2 本
失败：断网
```

故意给 `LoadState` 加一个子类，再运行 `dart analyze`，应看到 switch 不穷尽的错误。

如果 analyze 没报错，先检查是不是写了 `_` 或 `default`。穷尽检查被兜底分支关掉，是这类代码最常见的问题。

先跑 analyze，再看运行输出。类型层面的问题，编译器比测试更早发现。

编译器先挡一层，测试再挡行为层，两层都省事，也更省时间。
