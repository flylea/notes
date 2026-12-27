# 17 Record 与 sealed class

函数有时要同时返回结果和错误信息，状态有时只可能是加载中、成功或失败。为这些短小的数据结构各写一个类当然可以，但字段、构造函数、`toString` 和相等比较会迅速增加样板代码。

Record 用一个表达式组合多个位置或命名字段，适合临时返回多个值。sealed class 描述固定且互斥的类型家族，让 `switch` 检查是否覆盖所有状态。完整源码在 `apps/dart_examples/example/`。

![代数数据类型](assets/ch17-adt.png)

图 17-1 sealed 类型把状态限定在固定分支内，模式匹配逐一处理。

## Record 是什么

Record 是带固定字段的匿名复合值。它不需要提前定义类，字段在创建时确定，可以只有位置字段、只有命名字段，也可以两者同时存在。每个字段本身是 `final`，创建后不能重新赋值。

完整代码：[ch17_records_basics.dart](../../apps/dart_examples/example/ch17_records_basics.dart)

```dart
typedef GridPoint = ({int x, int y});

GridPoint move(GridPoint point, {int dx = 0, int dy = 0}) =>
    (x: point.x + dx, y: point.y + dy);

void main() {
  const point = (x: 1, y: 2);
  const moved = (x: 3, y: 2);

  print(point);
  print(move(point, dx: 2));
  print(moved == (x: 3, y: 2));
  print(point.x);
  print(point.y);

  final (:x, :y) = point;
  print('$x,$y');

  const pair = (200, 'Dart', ok: true);
  print(pair.$1);
  print(pair.$2);
  print(pair.ok);

  final (code, text, :ok) = pair;
  print('$code $text $ok');
}
```

运行结果：

```text
(x: 1, y: 2)
(x: 3, y: 2)
true
1
2
1,2
200
Dart
true
200 Dart true
```

`(x: 1, y: 2)` 是带命名字段的 Record。`typedef GridPoint = ({int x, int y})` 给这个 Record 形状起了一个名字，类型里的花括号表示字段是命名的。`move` 读取 `point.x` 和 `point.y`，再返回新的 Record，原值保持不变。

`(200, 'Dart', ok: true)` 同时包含两个位置字段和一个命名字段。位置字段按声明顺序用 `$1`、`$2` 读取，命名字段用 `.ok` 读取。`final (code, text, :ok) = pair` 把位置字段依次绑定给 `code`、`text`，`:ok` 是 `ok: final ok` 的简写，把命名字段绑定到同名局部变量。

位置字段和命名字段的形状属于类型的一部分。`(int, String)` 和 `(String, int)` 是两个不同的类型，`({int x, int y})` 和 `({int y, int x})` 的字段顺序不同，但按名字读取时仍然是同一种命名字段形状。给 Record 起 `typedef` 能让函数签名更易读，也能避免重复书写完整形状。

## Record 的相等性和不可变性

Record 的 `==` 逐个比较字段值，字段数量、位置或名字不同都会返回 `false`。两个 Record 的所有字段相等时，它们的 `hashCode` 也相等，因此可以把 Record 用作 `Set` 的元素或 `Map` 的键。

完整代码：[ch17_records_equality.dart](../../apps/dart_examples/example/ch17_records_equality.dart)

```dart
void main() {
  const first = (x: 1, y: 2);
  const second = (y: 2, x: 1);
  print(first == second);
  print(first.hashCode == second.hashCode);
  print((1, 2) == (2, 1));

  final listA = [1, 2];
  final listB = [1, 2];
  print((listA,) == (listB,));
  print((listA,) == (listA,));

  final record = (count: 2, label: '页');
  var copied = record;
  copied = (count: copied.count + 1, label: copied.label);
  print(record);
  print(copied);
}
```

运行结果：

```text
true
true
false
false
true
(count: 2, label: 页)
(count: 3, label: 页)
```

命名字段的书写顺序不影响相等性，`(x: 1, y: 2)` 和 `(y: 2, x: 1)` 的字段名和值都相同，所以第一行输出 `true`。位置字段按位置比较，`(1, 2)` 和 `(2, 1)` 返回 `false`。

Record 的相等比较只比较字段值本身，字段之间不会再递归比较集合内容。两个不同的 `List` 即使里面都是 `[1, 2]`，它们仍然引用不同对象，所以 `(listA,) == (listB,)` 是 `false`；同一个列表对象与自身比较才是 `true`。需要按内容比较列表或 Record 嵌套值的时候，先把列表转成不可变值或自己写比较函数。

`record` 的字段不能赋值，代码通过创建 `(count: 3, label: '页')` 得到新对象。这种不可变更新让旧快照仍然可用，在状态管理和界面刷新中更容易追踪变化来源。

## 用 Record 返回多个值

函数返回两个或三个相关值时，Record 比临时类更轻。位置字段适合含义由函数名就能说明的结果，命名字段适合调用方需要按语义读取的数据。

完整代码：[ch17_records_return.dart](../../apps/dart_examples/example/ch17_records_return.dart)

```dart
(int, String, {bool ok}) parseStatus(String raw) {
  final value = int.tryParse(raw);
  if (value == null) return (0, '不是整数', ok: false);
  return (value, '解析成功', ok: true);
}

String describe((int, String, {bool ok}) result) => switch (result) {
  (final code, final message, ok: true) => '成功 $code：$message',
  (final code, final message, ok: false) => '失败 $code：$message',
};

void main() {
  final ok = parseStatus('42');
  final bad = parseStatus('x');
  print(ok);
  print(describe(ok));
  print(describe(bad));
}
```

运行结果：

```text
(42, 解析成功, ok: true)
成功 42：解析成功
失败 0：不是整数
```

`parseStatus` 返回 `(int, String, {bool ok})`。成功时 `int.tryParse` 得到 42，失败时返回 0、错误消息和 `ok: false`。调用方通过 `ok` 判断是否成功，不需要捕获异常，也不会在失败时读取一个不存在的值。

`describe` 的 `switch` 对 Record 做模式匹配。`(final code, final message, ok: true)` 同时检查位置字段、命名字段的字面量，并把可读取的部分绑定到局部变量。两个模式覆盖 `ok` 的布尔值，分析器能够确认分支完整。若以后把 `ok` 的类型改成三态枚举，分析器会提示补全分支。

Record 适合函数内部和短距离传递。它没有业务方法、字段校验、继承和协议序列化名。返回值一旦进入公开 API，调用方会依赖字段顺序和名字；这时定义命名类、给它添加 `toJson`、校验和文档，维护成本通常更低。

## sealed class 封闭类型家族

sealed class 是一类只能由同一个库中的直接子类扩展的父类。它把所有可能的状态集中在一个地方，`switch` 可以据此进行穷尽检查。

完整代码：[ch17_sealed_load_state.dart](../../apps/dart_examples/example/ch17_sealed_load_state.dart)

```dart
sealed class LoadState<T> {
  const LoadState();
}

final class Loading<T> extends LoadState<T> {
  const Loading();
}

final class Data<T> extends LoadState<T> {
  const Data(this.value);
  final T value;
}

final class LoadError<T> extends LoadState<T> {
  const LoadError(this.message);
  final String message;
}

String describeState(LoadState<String> state) => switch (state) {
  Loading() => '加载中',
  Data(:final value) => '成功：$value',
  LoadError(:final message) => '失败：$message',
};

void main() {
  print(describeState(const Loading<String>()));
  print(describeState(const Data('完成')));
  print(describeState(const LoadError('断网')));
}
```

运行结果：

```text
加载中
成功：完成
失败：断网
```

`LoadState<T>` 是封闭父类，`Loading<T>`、`Data<T>` 和 `LoadError<T>` 是它的直接子类。`describeState` 只接受 `LoadState<String>`，`switch` 的三个对象模式分别处理不同子类。`Data(:final value)` 从 `Data` 对象上读取 `value` 字段，`LoadError(:final message)` 读取错误消息。

`sealed` 限制直接子类必须和父类在同一个库中，外部库无法增加新的状态。子类用 `final class` 声明，表示它们自身也不能再被继承。这两层限制一起保证状态集合完整：分析器看过这个库，就知道 `LoadState` 只有三种直接子类。

如果在这个库中新增 `final class Cancelled<T> extends LoadState<T>`，所有没有处理 `Cancelled` 的 `switch` 都会在分析阶段报错。这种错误发生在发布前，不会等到用户进入取消状态才暴露。普通父类做不到这一点，因为任何库都能随时新增子类，分析器无法穷尽。

## 用 sealed 表达结果和状态

结果类型常用 `Success` 和 `Failure` 表示两种互斥情况。把成功数据和错误对象分别放在两个子类里，可以避免一个类同时保存 `value` 和 `error` 却只允许其中一项有效的尴尬状态。

完整代码：[ch17_sealed_result.dart](../../apps/dart_examples/example/ch17_sealed_result.dart)

```dart
sealed class Result<T> {
  const Result();
}

final class Success<T> extends Result<T> {
  const Success(this.value);
  final T value;
}

final class Failure<T> extends Result<T> {
  const Failure(this.error);
  final Object error;
}

T valueOr<T>(Result<T> result, T fallback) => switch (result) {
  Success(:final value) => value,
  Failure() => fallback,
};

String describe<T>(Result<T> result) => switch (result) {
  Success(:final value) => '成功：$value',
  Failure(:final error) => '失败：$error',
};

void main() {
  const ok = Success(42);
  const failed = Failure<int>('服务器错误');
  print(valueOr(ok, 0));
  print(valueOr(failed, 0));
  print(describe(ok));
  print(describe(failed));
}
```

运行结果：

```text
42
0
成功：42
失败：服务器错误
```

`Success<int>` 和 `Failure<int>` 都继承 `Result<int>`。`valueOr` 收到成功时返回内部值，收到失败时返回调用方提供的默认值。`describe` 需要两种分支都返回字符串，因此分析器再次要求覆盖 `Success` 和 `Failure`。

`Failure` 保存 `Object error`，调用方可以在里面放 `Exception`、错误码或消息。公开 API 如果约定错误总是某种异常类型，可以把字段类型收窄成 `Object` 的子类型，或者定义一个单独的 `AppError`。不要让错误字段变成 `dynamic`，否则读取错误消息时又会失去静态检查。

Record、sealed class 和 enum 解决不同问题。临时返回两三个值用 Record，返回值需要长期保存、序列化或带方法时用普通类。状态选项只有名字时用 enum；每个状态携带不同数据时用 sealed class。一个状态家族也可以内部使用 enum 表示某个字段，工具之间并不冲突。

走到这里，你可以用 Record 返回多个值并按结构解构，利用 Record 的值相等比较，写出带穷尽检查的 sealed 状态，再把成功和失败分支分别建模。下一章会给已有类型补充扩展成员，并了解扩展类型的静态包装方式。

## 参考资料

- [Dart Record](https://dart.dev/language/records)
- [Dart 模式匹配](https://dart.dev/language/patterns)
- [Dart 类修饰符](https://dart.dev/language/class-modifiers)
- [Dart 枚举](https://dart.dev/language/enums)
