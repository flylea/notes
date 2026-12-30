# 17 Record 与 sealed class

TypeScript 用元组和对象返回多个值，用判别联合描述互斥状态，再用 `never` 做穷尽检查。Dart 的 `Record` 提供不可变的结构值，`sealed class` 在编译期封闭子类型，`switch` 要求覆盖所有状态。

这一章先学 Record 的创建、相等性和返回多值，再看 sealed class 如何表达加载状态和结果类型。读完后，你会知道什么时候用轻量 Record，什么时候应当定义完整类型。

![代数数据类型](assets/ch17-adt.png)

图 17-1 sealed class 限定子类型集合，让 switch 可以穷尽检查。

## Record 是结构化的值

完整示例：[ch17-record-basics.dart](../../apps/dart_examples/example/ch17-record-basics.dart)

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

Record 用括号组合多个字段，可以有位置字段 `(200, 'Dart')`、命名字段 `(x: 1, y: 2)`，也可以两者混用。位置字段通过 `.$1`、`.$2` 访问，命名字段通过 `.x`、`.y` 访问；`typedef GridPoint = ({int x, int y})` 给 Record 类型起名字，避免每次重复写字段结构。

TypeScript 的元组 `[number, string]` 在运行时是数组，命名字段对象是普通对象，二者都需要自己保证字段数量和含义。Dart 的 Record 在类型系统里固定了字段名、顺序和类型，函数签名写 `GridPoint` 后，少传一个字段或字段类型不对会在分析阶段报错。Record 是不可变的，更新字段要用解构或创建新值，这和 React 里的不可变对象更新一致。

## Record 的相等性比较字段值

完整示例：[ch17-record-equality.dart](../../apps/dart_examples/example/ch17-record-equality.dart)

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

Record 的 `==` 按字段值比较：命名字段的书写顺序不影响相等，`(x: 1, y: 2)` 和 `(y: 2, x: 1)` 相等；位置字段顺序不同则不相等。字段内部使用各自的 `==`，所以两个内容相同但不同实例的 `List` 仍按引用比较，结果为 `false`，而同一个列表引用为 `true`。`hashCode` 与字段值保持一致。

TypeScript 的元组和对象默认没有结构相等，`[1, 2] === [1, 2]` 为 `false`，要用 Vitest 的 `toEqual` 或手写深比较。Dart Record 内置结构相等，适合当 Map 键或做状态对比；但只要字段包含 List、Set、Map 这类按引用比较的对象，就要明确区分“同一引用”和“内容相等”，不会自动深度比较。

## 用 Record 返回多个值

完整示例：[ch17-record-return.dart](../../apps/dart_examples/example/ch17-record-return.dart)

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

函数返回一个位置字段加命名字段的 Record，调用方可以用 `switch` 解构，也可以直接访问字段。返回类型写成 `(int, String, {bool ok})` 后，调用方不必猜测字段含义，`ok` 这个命名让布尔值的用途更清楚。

TypeScript 常用 `[value, error]` 元组或对象字面量返回多个值，Dart 的 Record 两者都支持，并且没有额外的堆分配包装类。简单工具函数或短生命周期结果适合 Record；一旦状态需要方法、不同变体携带不同类型的数据，或会被跨模块长期使用，就应当定义类或 sealed class，避免字段越加越难维护。

## sealed class 封闭类型家族

完整示例：[ch17-sealed-state.dart](../../apps/dart_examples/example/ch17-sealed-state.dart)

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

`sealed class LoadState<T>` 限定子类型只能在同一个库中出现，`Loading`、`Data`、`LoadError` 覆盖所有可能状态。`switch` 表达式不写通配分支也能通过检查；以后新增一个子类，所有没有更新分支的 `switch` 会在分析阶段报错。`Data(:final value)` 直接解构字段，省掉类型判断和强制转换。

TypeScript 的判别联合同样能表达这三种状态，但 `switch` 的穷尽性依赖额外 `never` 检查和团队纪律，子类型也没有库级封闭约束。Dart 的 `final class` 禁止再被继承，配合 `sealed` 把状态集合固定下来。若状态可能由其他包扩展，就不要使用 `sealed`，否则扩展方无法定义新子类。

## 用 sealed 表达结果与失败

完整示例：[ch17-sealed-result.dart](../../apps/dart_examples/example/ch17-sealed-result.dart)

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

`Result<T>` 把成功值和失败原因都变成返回值的一部分，调用方必须用 `switch` 处理两个分支，不能忘记失败路径。`valueOr` 提供默认值，`describe` 生成可读文本；两个函数都不需要用 `try/catch`。这和 TypeScript 的 `type Result<T> = { ok: true; value: T } | { ok: false; error: unknown }` 是同一套思路。

业务上可预期的失败用 sealed 结果表达，意外异常仍交给 `throw` 和 `try/catch`。如果所有错误都塞进 `Failure`，调用方容易忘记哪些是程序错误；如果所有失败都抛异常，正常的分支控制会被异常吞掉。分界线是：调用方需要恢复并分支处理的用结果类型，表示 bug 或外部系统故障的用异常。

## 你现在能做什么

- 创建位置、命名和混合字段的 Record，并访问或解构字段。
- 解释 Record 的结构相等与 List 字段引用相等的差异。
- 用 Record 返回多个值，并判断何时改用类。
- 用 `sealed class` 定义封闭状态，让 `switch` 自动检查穷尽性。
- 使用 `Result<T>` 表达可预期失败，区分异常与结果类型。

## 参考资料

- [Dart 官方文档：Record](https://dart.dev/language/records)
- [Dart 官方文档：类修饰符](https://dart.dev/language/class-modifiers)
- [Dart 官方文档：模式匹配](https://dart.dev/language/pattern-matching)
- [TypeScript 手册：联合类型](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html#union-types)
