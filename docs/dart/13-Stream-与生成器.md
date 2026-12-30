# 13 Stream 与生成器

`Future` 只有一次结果，`Stream<T>` 可以连续给出多个 `T` 类型的事件，最后成功结束或失败。
TypeScript 里可以用 `AsyncIterable<T>` 和 `for await...of` 建立第一层直觉：它们都按顺序消费异步值。
Dart 的 `Stream` 还能直接 `listen`，并额外规定单订阅、广播和取消规则。
Node 的 Readable 流和 RxJS Observable 也能帮助理解，但不要直接当作同一种对象。

这一章从 `listen` 和 `await for` 开始，再看 `async*` 生成器、`StreamController`、广播流和转换链。
写 Flutter 时，用户输入、网络分块和数据库监听都会用到这些内容。

![Stream 生命周期](assets/ch13-stream-lifecycle.png)

图 13-1 Stream 可以发出多个事件，最后一个 done 事件表示结束。

## Stream 与 listen

完整示例：[ch13-stream.dart](../../apps/dart_examples/example/ch13-stream.dart)

```dart
void main() {
  final stream = Stream<int>.fromIterable([1, 2, 3]);

  stream.listen((value) => print('收到：$value'), onDone: () => print('结束'));
}
```

运行结果：

```text
收到：1
收到：2
收到：3
结束
```

`Stream.fromIterable` 按顺序发出 1、2、3，最后触发 `onDone`。
`listen` 注册数据回调，返回的订阅对象可以调用 `cancel()` 取消监听。
和单次 Future 不同，Stream 可以在任意时刻继续发事件，也可以一直不结束。

### Stream 适合什么场景

| 场景 | 事件从哪里来 |
| --- | --- |
| 用户输入 | 键盘、鼠标、按钮和表单变化 |
| 网络分块 | WebSocket 消息、流式 HTTP 响应 |
| 文件读取 | 逐行或分块读取大文件 |
| 定时器 | 固定间隔触发的事件 |
| 状态变化 | 页面状态、数据库监听的更新 |

一次请求适合用 Future，持续来的事件适合用 Stream。
如果把所有事件都收集成列表再处理，会失去“边到边处理”的优势，也可能占用大量内存。

### push 和 pull 的差别

JavaScript 的异步可迭代对象靠 `next()` 拉取数据，RxJS Observable 在订阅后推送事件。
Dart Stream 是推送模型，`listen` 更接近浏览器的 `addEventListener`，但默认的 Stream 只有单订阅，第二个 `listen` 会抛错。
`StreamSubscription` 提供 `pause()`、`resume()`、`cancel()` 和 `isPaused`，用来控制消费节奏。
取消订阅后，生产者应该释放资源；使用 `StreamController` 时要确认关闭和取消路径。

## await for 消费流

完整示例：[ch13-await-for.dart](../../apps/dart_examples/example/ch13-await-for.dart)

```dart
Future<void> main() async {
  final oddNumbers = <int>[];
  await for (final value in Stream.fromIterable([1, 2, 3, 4])) {
    if (value.isOdd) oddNumbers.add(value);
  }
  print(oddNumbers);
}
```

运行结果：

```text
[1, 3]
```

`await for` 在 `async` 函数里逐个等待流事件，写法接近 JavaScript 的 `for await...of`。
循环体可以 `break` 提前退出，退出时 Dart 会自动取消流订阅。
流出现错误时，异常会在 `await for` 所在位置抛出，可以用外层 `try` 捕获。

### await for 和 listen 的选择

需要顺序处理每个事件、等全部结束后再继续时，用 `await for`。
需要持续响应事件、同时做多件事，或者需要手动暂停和取消时，用 `listen`。
`await for` 只能在 `async` 函数里使用；普通 `main` 不能直接写，所以示例把入口改成了 `Future<void> main() async`。
如果循环里有耗时操作，下一件事件要等当前循环体完成后再处理，接收速度会被消费速度限制。

## async* 生成器与 yield

完整示例：[ch13-generator.dart](../../apps/dart_examples/example/ch13-generator.dart)

```dart
Stream<int> countdown(int start) async* {
  for (var value = start; value > 0; value--) {
    yield value;
  }
}

Future<void> main() async {
  print(await countdown(3).toList());
}
```

运行结果：

```text
[3, 2, 1]
```

函数带 `async*` 后返回 `Stream<T>`，每次执行 `yield value` 就发出一个事件。
调用 `countdown(3)` 时函数体不会立刻跑完，而是等监听者拉取或订阅时逐步执行。
`yield*` 可以把另一个 Stream 的事件全部转发出去。

### 生成器的执行时机

生成器是惰性的。
调用 `countdown(3)` 只创建 Stream，循环还没有开始；`toList()`、`listen` 或 `await for` 开始消费时，函数体才执行到第一个 `yield`。
每消费一个事件，函数从上次暂停的位置继续，直到循环结束，Stream 自动关闭。
JavaScript 的 `async function*` 用 `yield` 产生异步迭代器，结构几乎一样，只是返回类型是 AsyncGenerator 而不是 Stream。

### 生成器中的 await 和错误

生成器内部可以 `await` 其他异步操作，再 `yield` 结果。
如果生成器抛出异常，这个错误会进入 Stream，`await for` 在对应位置抛出，`listen` 则触发 `onError`。
不要在没有监听者时依赖生成器产生副作用，因为函数体要等消费才开始执行。

## StreamController 手动控制器

完整示例：[ch13-controller.dart](../../apps/dart_examples/example/ch13-controller.dart)

```dart
import 'dart:async';

Future<void> main() async {
  final controller = StreamController<int>();
  final received = <int>[];
  final finished = Completer<void>();

  controller.stream.listen(received.add, onDone: finished.complete);
  controller.add(10);
  controller.add(20);
  await controller.close();
  await finished.future;

  print(received);
}
```

运行结果：

```text
[10, 20]
```

`StreamController` 是 Stream 的写端：调用 `add` 发出事件，`close` 结束流，`stream` 属性给监听者订阅。
`Completer` 类似手工控制的 Promise，`onDone` 触发时调用 `complete`，再 `await finished.future` 等待结束。

### controller 的生命周期

把回调和定时器桥接成 Stream 时，controller 很适合作为适配层。
外部只拿到 `controller.stream` 读取事件，写端留在内部，避免监听者直接调用 `add`。
监听者取消订阅后，`onCancel` 可以用来停止定时器、关闭数据库游标或释放占用。

记得在 `finally` 或 `dispose` 里 `close()`。
不关闭的 controller 会让等待 `onDone` 的代码永远挂着，也会泄漏订阅。
`close()` 之后不能再 `add` 事件；如果需要报告错误，用 `addError`，但要确认监听者已经处理了错误回调。

### Completer 和 Future 的关系

`Completer<T>` 提供一个手动完成的 Future。
调用 `complete(value)` 让 Future 成功，`completeError(error, stackTrace)` 让它失败。
它适合把“外部事件结束时再通知调用方”的 API 包装成 Future。
如果事件可能多次触发，用 Stream 更合适；Completer 只完成一次。

## 单订阅流与广播流

完整示例：[ch13-broadcast.dart](../../apps/dart_examples/example/ch13-broadcast.dart)

```dart
import 'dart:async';

Future<void> main() async {
  final single = StreamController<int>();
  single.stream.listen(print);
  try {
    single.stream.listen(print);
  } on StateError catch (error) {
    print(error.message);
  }
  await single.close();

  final broadcast = StreamController<int>.broadcast();
  final first = <int>[];
  final second = <int>[];
  broadcast.stream.listen(first.add);
  broadcast.stream.listen(second.add);
  broadcast.add(7);
  broadcast.add(8);
  await broadcast.close();
  print(first);
  print(second);
}
```

运行结果：

```text
Stream has already been listened to.
[7, 8]
[7, 8]
```

普通 `StreamController` 创建的流只允许一个监听者。
第二次 `listen` 抛出 `StateError`，错误消息是 `Stream has already been listened to.`。
`StreamController.broadcast()` 创建广播流，可以同时分发给多个监听者。
广播流不会为未订阅的监听者缓存历史事件，事件只在当时有监听者时送达。

### 单订阅和广播流对比

| 特性 | 单订阅流 | 广播流 |
| --- | --- | --- |
| 订阅者数量 | 只能一个 | 可以多个 |
| 历史事件 | 从头消费，适合一次性读取 | 迟到订阅者收不到历史事件 |
| 典型场景 | 文件、HTTP 响应、一次性任务 | 点击事件、状态通知、事件总线 |
| 创建方式 | `StreamController()` 或 `Stream.fromIterable` | `StreamController.broadcast()` |

前端的事件总线、`EventTarget` 和 RxJS Subject 都支持多订阅。
Dart 默认选择单订阅，是为了让每个事件只被消费一次、便于做背压和资源清理。
确实需要多播时才显式使用 broadcast，并确认 UI 组件订阅和取消的时机。
组件销毁时没有取消订阅，广播流仍会继续向旧回调发事件，容易造成内存泄漏和状态错乱。

## map、where 与常用转换

完整示例：[ch13-transform.dart](../../apps/dart_examples/example/ch13-transform.dart)

```dart
Future<void> main() async {
  final source = Stream.fromIterable([' a ', '', 'b']);
  final cleaned = source
      .map((line) => line.trim())
      .where((line) => line.isNotEmpty);

  print(await cleaned.toList());
}
```

运行结果：

```text
[a, b]
```

`Stream` 的 `map` 和 `where` 和 `Iterable` 同名，但处理的是逐个到达的事件。
转换链是惰性的，只有订阅或 `toList()` 才启动数据流。
`toList()` 会等流结束再收集全部结果，只适合有限流；无限流要使用 `listen` 或 `await for`。

### distinct、skip 与 take

完整示例：[ch13-stream-ops.dart](../../apps/dart_examples/example/ch13-stream-ops.dart)

```dart
Future<void> main() async {
  final source = Stream.fromIterable([1, 1, 2, 3, 3]);

  final result = await source.distinct().skip(1).take(2).toList();
  print(result);
}
```

运行结果：

```text
[2, 3]
```

`distinct()` 去掉连续重复值，`skip(1)` 丢弃前 1 个事件，`take(2)` 只接收前 2 个并结束订阅。
源流 `[1, 1, 2, 3, 3]` 先去重得到 `1, 2, 3`，再跳过 `1`，取 `2, 3`。
这类操作对无限流很有用，`take` 达到数量后会自动取消上游订阅。

RxJS 的 `map`、`filter` 操作符概念相近，但 Dart 的 Stream 没有一整套管道操作符。
一个项目要么用标准库方法，要么引入 `rxdart` 之类的包。
选择前先数清需求：只有几个过滤和映射时，标准 Stream 足够，不必额外引入响应式库。

## debounce 用定时器合并事件

完整示例：[ch13-debounce.dart](../../apps/dart_examples/example/ch13-debounce.dart)

```dart
import 'dart:async';

Stream<int> debounce(Stream<int> source, Duration duration) {
  final controller = StreamController<int>();
  Timer? timer;
  var hasPending = false;
  late int last;

  source.listen(
    (value) {
      last = value;
      hasPending = true;
      timer?.cancel();
      timer = Timer(duration, () {
        hasPending = false;
        controller.add(value);
      });
    },
    onError: controller.addError,
    onDone: () {
      timer?.cancel();
      timer = Timer(duration, () {
        if (hasPending) controller.add(last);
        controller.close();
      });
    },
  );

  return controller.stream;
}

Future<void> main() async {
  final values = await debounce(
    Stream.fromIterable([1, 2]),
    const Duration(milliseconds: 5),
  ).toList();
  print(values);
}
```

运行结果：

```text
[2]
```

每来一个值就取消上一个定时器，只有停顿超过 `duration` 才把最后一个值发出。
源流结束后还会再等一个 `duration`，确认是否有待发值，然后关闭控制器。
这个模式对应前端搜索框的输入防抖，和 RxJS 的 `debounceTime` 用途相同。

### 手写防抖的边界

源流结束后定时器可能还没触发，必须补发最后的值再 `close`。
源流报错时要转发 `addError`，否则下游只看到流悄悄结束。
还需要在取消订阅时停掉定时器；生产代码可以复用成熟包，但读得懂这段实现，才能判断取消、关闭和错误传播是否完整。

## 你现在能做什么

- 解释 Future 和 Stream 的区别，知道 Stream 可以发出多次事件。
- 用 `listen` 订阅 Stream，并用 `StreamSubscription` 暂停、恢复或取消。
- 用 `await for` 顺序消费流，知道 `break` 会取消订阅。
- 用 `async*` 和 `yield` 生成事件序列，理解生成器的惰性执行。
- 用 `StreamController` 把回调和定时器桥接成 Stream，并正确关闭。
- 区分单订阅和广播流，避免第二次监听报错。
- 用 `map`、`where`、`take`、`skip`、`distinct` 和定时器实现转换与防抖。

## 参考资料

- [Dart 官方文档：异步编程中的 Stream](https://dart.dev/language/async)
- [Dart 官方文档：Stream 类](https://api.dart.dev/stable/dart-async/Stream-class.html)
- [Dart 官方文档：StreamController 类](https://api.dart.dev/stable/dart-async/StreamController-class.html)
- [MDN：for await...of](https://developer.mozilla.org/zh-CN/docs/Web/JavaScript/Reference/Statements/for-await...of)
