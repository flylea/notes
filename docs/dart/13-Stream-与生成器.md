# 13 Stream 与生成器

> 前置：[12 异步基础](12-异步基础.md) ｜ 下一章：[14 异常处理](14-异常处理.md) ｜ 代码：`docs/dart/examples/ch13`

## Future 只给一个结果，Stream 给一串

`Future` 适合“一次请求，一个结果”。但输入框的每次输入、WebSocket 的每条消息、文件的每一块数据，都是连续事件。

`Stream` 就是异步的序列。

![Stream 的生命周期](assets/images/ch13-stream-lifecycle.png)

图 13-1 Stream 从创建到关闭（自绘）

## 创建与监听

```dart
// Dart 3.14
Stream<int> countDown(int from) async* {
  for (var i = from; i > 0; i--) {
    yield i;
    await Future<void>.delayed(const Duration(milliseconds: 100));
  }
}

Future<void> main() async {
  await for (final value in countDown(3)) {
    print(value);
  }
}
```

`async*` 表示这是一个异步生成器。`yield` 每调用一次，就往流里放一个事件。函数结束，流关闭。

`await for` 依次等待每个事件，代码看起来像同步循环。

## listen

需要手动控制订阅时，用 `listen`：

```dart
// Dart 3.14
void main() {
  final subscription = countDown(3).listen(
    (value) => print('收到 $value'),
    onError: (Object error) => print('出错 $error'),
    onDone: () => print('结束'),
  );

  // 不想听了
  // subscription.cancel();
}
```

`listen` 返回 `StreamSubscription`，可以 `pause()`、`resume()`、`cancel()`。

取消订阅很重要。页面销毁后还持有订阅，回调可能访问已经释放的 `State`，造成内存泄漏或空指针。

## 单订阅与广播

默认的 Stream 是单订阅：只能被 `listen` 一次。

```dart
// Dart 3.14
void main() {
  final stream = countDown(3);
  stream.listen(print);
  // stream.listen(print); // 运行时抛错：Stream has already been listened to.
}
```

多个地方要听同一个流，用广播：

```dart
// Dart 3.14
final controller = StreamController<int>.broadcast();
controller.stream.listen((value) => print('A $value'));
controller.stream.listen((value) => print('B $value'));
controller.add(1);
controller.close();
```

广播流不缓存事件。订阅之前的消息收不到，新订阅者只收到订阅之后的数据。

## StreamController

手动往流里推数据：

```dart
// Dart 3.14
import 'dart:async';

class Counter {
  final _controller = StreamController<int>();
  var _value = 0;

  Stream<int> get stream => _controller.stream;

  void increment() {
    _value++;
    _controller.add(_value);
  }

  Future<void> dispose() => _controller.close();
}
```

`dispose` 里必须 `close()`。忘了关，监听方的 `onDone` 永远不触发，资源也不会释放。

## 生成器

### 同步生成器

```dart
// Dart 3.14
Iterable<int> range(int start, int end) sync* {
  for (var i = start; i < end; i++) {
    yield i;
  }
}

void main() {
  print(range(0, 3).toList()); // [0, 1, 2]
}
```

`sync*` 返回惰性 `Iterable`，不占用异步调度。适合生成大量数据但只遍历一次的场景。

### yield*

把另一个流或集合的元素直接转发出来：

```dart
// Dart 3.14
Stream<int> combined() async* {
  yield* countDown(2);
  yield 0;
}
```

`yield*` 不是 `yield` 一个集合对象，而是把集合里的元素逐个放出。

## 生成器什么时候执行

`async*` 函数被调用时，函数体一行都不执行，只返回一个 Stream 对象。真正的代码在第一个监听者订阅时才开始跑。

```dart
// Dart 3.14
Stream<int> noisy() async* {
  print('生成器启动');
  yield 1;
  print('生成器结束');
}

void main() {
  final stream = noisy();
  print('创建完成');
  stream.listen(print);
}
```

输出顺序是 `创建完成`、`生成器启动`、`1`、`生成器结束`。没订阅就没有副作用，这让 Stream 很适合封装“按需连接”的资源。

每次订阅都会重新执行一遍生成器。广播流可以订多次，每次订阅都是一条独立的执行链，互不共享局部变量。

取消订阅时，生成器会在当前 `yield` 处收到结束信号，`finally` 会执行：

```dart
// Dart 3.14
Stream<int> withCleanup() async* {
  try {
    var i = 0;
    while (true) {
      yield i++;
      await Future<void>.delayed(const Duration(milliseconds: 100));
    }
  } finally {
    print('清理');
  }
}

Future<void> main() async {
  await for (final value in withCleanup()) {
    if (value == 2) break;
  }
}
```

`break` 触发取消，`finally` 打印“清理”。把关闭连接、删除临时文件放在这里，比指望调用方记得取消更可靠。

`sync*` 的惰性发生在迭代时：

```dart
// Dart 3.14
Iterable<int> numbers() sync* {
  print('开始');
  yield 1;
  print('中间');
  yield 2;
}

void main() {
  final iterable = numbers();
  print('创建');
  print(iterable.first);
}
```

输出 `创建`、`开始`、`1`。`first` 拿到第一个值就停止迭代，`中间` 不会打印。惰性不是“更快”，而是“不用的不算”。

`sync*` 返回的 `Iterable` 可以被多次遍历，每次遍历都从头执行一遍函数体。需要缓存结果时先 `toList()`，不要假设集合已经算好。

## 常用转换

```dart
// Dart 3.14
final stream = countDown(5);

final doubled = stream.map((value) => value * 2);
final evens = doubled.where((value) => value.isEven);
final first = await evens.first;

print(first);
```

`map`、`where`、`take`、`skip`、`distinct` 都返回新的 Stream。它们惰性执行，订阅后才开始跑。

### 防抖

搜索框需要防抖。Dart 标准库没有现成的 `debounce`，可以自己写：

```dart
// Dart 3.14
Stream<String> debounce(Stream<String> source, Duration duration) async* {
  String? pending;
  await for (final value in source) {
    pending = value;
    await Future<void>.delayed(duration);
    if (pending == value) {
      yield value;
      pending = null;
    }
  }
}
```

这段实现只保留最后一次输入。生产项目里通常用 `rxdart`，但理解原理更重要。

## 转换链是惰性的

`map`、`where`、`take` 不会立刻处理数据，只是给流套了一层。订阅之后，事件一个个穿过整条链。

这意味着两件事：

- 每条订阅都有自己的转换链状态。`take(3)` 的计数不会在两次订阅之间共享。
- 转换函数里的副作用，执行次数等于事件数，不是调用 `map` 的次数。

```dart
// Dart 3.14
var calls = 0;
final stream = countDown(3).map((value) {
  calls++;
  return value * 2;
});

print(calls); // 0，还没订阅
await stream.toList();
print(calls); // 3
```

不要在 `map` 里发请求。一个事件一次请求，事件多的时候会把服务打满。要异步处理，用 `asyncMap`，它会把每个事件的处理串起来，前一个完成再处理下一个。

`asyncMap` 的串行是特性也是限制。一百个事件、每个处理 100 毫秒，总共就是 10 秒。需要并发时，用 `map` 得到 `Stream<Future<T>>`，再自己控制并发数，或者分批处理。

## 冷流与热流

Stream 分两类，行为差别很大。

冷流：每次订阅都从头开始。生成器、文件读取、HTTP 请求都是冷流。两个订阅者各拿一份完整数据，互不影响。

```dart
// Dart 3.14
final cold = countDown(3);
cold.listen((v) => print('A $v'));
cold.listen((v) => print('B $v')); // 单订阅流会抛错
```

单订阅冷流不能订两次。需要多方消费，先转成广播：

```dart
// Dart 3.14
final shared = countDown(3).asBroadcastStream();
shared.listen((v) => print('A $v'));
shared.listen((v) => print('B $v'));
```

`asBroadcastStream` 只是转发，不重放。第二个订阅者错过的事件不会补发。

热流：事件本来就在产生，订阅只是加入。WebSocket、传感器、全局事件总线都是热流。晚订阅就错过之前的数据。

选择哪种，取决于数据的归属：

- 数据属于“这次请求”，用冷流。每次订阅拿一份新的。
- 数据属于“这个连接”，用热流。连接只有一个，订阅者来去。

热流必须有明确的所有者负责关闭。谁创建的 controller，谁在退出时 `close()`。指望最后一个订阅者关闭，通常会导致连接泄漏。

所有权跨页面时，用依赖注入把同一个实例传下去，不要让每个页面各建一个连接。多建的那一个通常没人关。

## 合并多个流

几个常用构造：

```dart
// Dart 3.14
final ticks = Stream.periodic(const Duration(seconds: 1), (i) => i);
final once = Stream.fromIterable([1, 2, 3]);
final futures = Stream.fromFutures([fetchA(), fetchB()]);
```

- `Stream.periodic`：按间隔产生值，可以暂停和取消。
- `Stream.fromIterable`：把集合转成流，逐个发出。
- `Stream.fromFutures`：谁先完成谁先发，不保证顺序。
- `Stream.empty()` / `Stream.error(e)`：测试和占位用。

合并两个流用 `package:async` 的 `StreamGroup`：

```dart
// Dart 3.14
import 'package:async/async.dart';

final merged = StreamGroup.merge([clicks, keys]);
```

`StreamGroup.merge` 按事件到达顺序转发，不保证来源交替。要保留来源，先把每个流 `map` 成带标签的对象。

需要“两边都到齐再配对”，用 `StreamZip`：

```dart
// Dart 3.14
final zipped = StreamZip([prices, quantities]);
```

任意一个流结束，`StreamZip` 就结束。长度不一致时，短的那边决定总长度。

## Stream 与 Future 互转

一个流只取一个值时，直接当 Future 用：

```dart
// Dart 3.14
final first = await stream.first;
final last = await stream.last;
final all = await stream.toList();
```

`first` 拿到第一个事件就取消订阅。对流来说这是一次完整的生命周期，`finally` 会执行。对单订阅流来说，取消后不能再用同一个流对象。

反过来，Future 转流：

```dart
// Dart 3.14
final one = Stream.fromFuture(fetchName());
final many = Stream.fromFutures([fetchA(), fetchB()]);
```

`Stream.fromFuture` 只发一个值然后关闭。它适合把单个异步结果接进一条需要 Stream 的管道。

不要为了统一类型把一切都包成 Stream。一个结果就是 Future，包装只增加订阅和取消的负担。

## 自定义 StreamTransformer

`StreamTransformer.fromHandlers` 能在不改动上游的情况下插入处理逻辑：

```dart
// Dart 3.14
import 'dart:convert';

Stream<Map<String, Object?>> parseJsonLines(Stream<String> lines) {
  return lines.transform(
    StreamTransformer.fromHandlers(
      handleData: (line, sink) {
        if (line.trim().isEmpty) return;
        try {
          sink.add(jsonDecode(line) as Map<String, Object?>);
        } catch (error, stack) {
          sink.addError(error, stack);
        }
      },
    ),
  );
}
```

要点：

- 一条输入可以产出零条或多条输出。过滤就 `return`，拆分就多次 `sink.add`。
- 解析失败用 `sink.addError`，不要直接 `throw`。直接抛会终止整条流，后面的行都读不到。
- 有缓冲的逻辑要在 `handleDone` 里把剩余数据冲出去，否则最后一批会丢。

需要跨事件保存状态时，`fromHandlers` 的闭包就是状态容器。但每条订阅都会创建一份新的 transformer 实例，状态不会在订阅之间共享。

## 常见数据源

Stream 不只是输入框。文件、进程、网络都能变成流。

### 按行读文件

```dart
// Dart 3.14
import 'dart:convert';
import 'dart:io';

Stream<String> readLines(File file) {
  return file
      .openRead()
      .transform(utf8.decoder)
      .transform(const LineSplitter());
}
```

`openRead` 分块读，不会一次把整个文件塞进内存。处理大日志时，这比 `readAsString` 稳。

### 进程输出

```dart
// Dart 3.14
import 'dart:convert';
import 'dart:io';

Future<void> main() async {
  final process = await Process.start('ls', ['-la']);
  final lines = process.stdout
      .transform(utf8.decoder)
      .transform(const LineSplitter());

  await for (final line in lines) {
    print(line);
  }
  print('退出码 ${await process.exitCode}');
}
```

`stdout` 和 `stderr` 要同时消费，否则缓冲区满了，进程会卡住。用 `StreamGroup.merge` 或分别 `listen`。只读 `stdout`、不管 `stderr`，是子进程卡死的常见原因。

### 网络分块

HTTP 响应的 body 本身就是流。下载大文件时边收边写：

```dart
// Dart 3.14
final response = await client.send(request);
final sink = file.openWrite();
await response.stream.pipe(sink);
```

`pipe` 会把流接到 `IOSink`，结束后关闭 sink。中途取消订阅，连接也会断。

### 定时轮询

```dart
// Dart 3.14
Stream<void> poll(Duration interval) => Stream.periodic(interval);
```

轮询要注意：上一次请求还没回来，下一次又发了。用 `asyncMap` 串行，或者在请求进行中跳过这一拍。跳过比堆积好，堆积会让延迟越来越大。

## 流的顺序与并发

转换操作保不保序，要一个个看：

- `map`、`where`、`take`：保序，事件按原顺序穿过。
- `asyncMap`：保序，但串行。前一个处理完才处理下一个。
- `Stream.fromFutures`：不保序，谁先完成谁先发。
- `StreamGroup.merge`：按到达顺序，不按来源顺序。
- `StreamZip`：按位置配对，以慢的一边为准。

需要并发处理又要求结果顺序，就给每个元素带上下标，处理完再按下标排回去：

```dart
// Dart 3.14
Future<List<R>> mapOrdered<T, R>(
  List<T> items,
  Future<R> Function(T) task, {
  int limit = 5,
}) async {
  final results = List<R?>.filled(items.length, null);
  var next = 0;
  final workers = limit < 1 ? 1 : (limit > items.length ? items.length : limit);

  Future<void> worker() async {
    while (true) {
      final index = next++;
      if (index >= items.length) return;
      results[index] = await task(items[index]);
    }
  }

  await Future.wait(List.generate(workers, (_) => worker()));
  return results.cast<R>();
}
```

`next++` 不需要锁。Dart 单线程执行，`await` 之前的那一行是原子的。这段代码的并发度由 `workers` 控制，结果顺序由下标保证。

流里做同样的事更麻烦：`asyncMap` 会串行，`map` 加 `Future.wait` 会打乱顺序。数据量大时，先 `toList()` 再分批处理，往往比硬拼流操作更清楚。

## 和 Future 的对照

| 维度 | Future | Stream |
| --- | --- | --- |
| 结果数量 | 1 | 0 到多个 |
| 完成时机 | 一次 | 持续 |
| 典型场景 | 网络请求、读文件 | 输入、WebSocket、传感器 |
| 取消 | 不能取消 | `subscription.cancel()` |
| 组合 | `Future.wait` | `StreamGroup`、`merge` |

表里“取消”是两者最大的行为差异：Future 一旦发出就只能等结果，Stream 可以在任意时刻停掉上游。需要“用户离开就停止”的场景，Stream 更合适。

## 广播流的订阅时机

广播流不缓存事件。订阅之前发出的数据，后来者收不到：

```dart
// Dart 3.14
final controller = StreamController<int>.broadcast();

controller.add(1); // 还没有订阅者，丢弃
controller.stream.listen((value) => print('A $value'));
controller.add(2); // A 2
```

需要“新订阅者立刻拿到当前值”时，得自己保存最后一条，或者在订阅时先补发。

### 单订阅流会缓存

和广播流相反，单订阅流在还没有监听者时会先把事件存起来：

```dart
// Dart 3.14
final controller = StreamController<int>();
controller.add(1);
controller.add(2);

controller.stream.listen(print); // 1、2 都会收到
```

这解释了两个常见现象：

- 先 `add` 再 `listen`，数据不会丢。
- 一直不 `listen`，事件会堆在内存里，直到 `close()`。

`StreamBuilder` 晚一帧订阅也能拿到第一批数据，靠的就是这个缓冲。广播流没有这层缓冲，所以事件总线必须在订阅之后再发布。

## 背压：pause 与 resume

数据生产太快，消费跟不上，可以暂停订阅：

```dart
// Dart 3.14
late StreamSubscription<int> subscription;

subscription = source.listen((value) async {
  subscription.pause();
  await save(value);
  subscription.resume();
});
```

`pause` 期间事件会缓存在流里，不会丢。缓存也有上限，生产速度长期高于消费，内存还是会涨。

## StreamController 的 sync

```dart
// Dart 3.14
final controller = StreamController<int>(sync: true);
```

默认是异步投递，`add` 之后监听者在微任务里收到。`sync: true` 会同步调用监听者，适合底层事件转发，但容易在回调里重入，业务代码一般不用。

### 生命周期回调

`StreamController` 可以监听订阅状态，把资源的启停挂上去：

```dart
// Dart 3.14
import 'dart:async';

class Ticker {
  Timer? _timer;
  var _value = 0;

  late final _controller = StreamController<int>(
    onListen: _start,
    onPause: _stop,
    onResume: _start,
    onCancel: _stop,
  );

  Stream<int> get stream => _controller.stream;

  void _start() {
    _timer ??= Timer.periodic(
      const Duration(seconds: 1),
      (_) => _controller.add(_value++),
    );
  }

  void _stop() {
    _timer?.cancel();
    _timer = null;
  }

  Future<void> dispose() async {
    _stop();
    await _controller.close();
  }
}
```

没人订阅时不跑定时器，暂停时也停。这比“创建就开始跑、永不停止”省电得多，也避免后台无谓的计算。

`onCancel` 在订阅被取消或流关闭时调用。两者都可能触发，所以 `_stop` 要写成可重复调用，不能假设只执行一次。

## 用流封装事件总线

页面之间不好直接传回调时，事件总线是个轻量方案：

```dart
// Dart 3.14
import 'dart:async';

sealed class AppEvent {
  const AppEvent();
}

class QuoteSaved extends AppEvent {
  const QuoteSaved(this.id);
  final String id;
}

class UserLoggedOut extends AppEvent {
  const UserLoggedOut();
}

class EventBus {
  final _controller = StreamController<AppEvent>.broadcast();

  Stream<AppEvent> get events => _controller.stream;

  void publish(AppEvent event) {
    if (_controller.isClosed) return;
    _controller.add(event);
  }

  Future<void> dispose() => _controller.close();
}
```

用 sealed class 而不是 `Object`，订阅方可以 `switch` 出所有事件类型，漏写会被分析器提示。字符串事件名看起来简单，改名时全靠搜索，迟早出错。

订阅方只处理关心的事件：

```dart
// Dart 3.14
final subscription = bus.events.listen((event) {
  switch (event) {
    case QuoteSaved(:final id):
      refresh(id);
    case UserLoggedOut():
      clearCache();
  }
});
```

几个约定：

- 订阅在 `initState` 或构造函数里建立，在 `dispose` 里取消。
- `publish` 前检查 `isClosed`，避免退出阶段还在发事件。
- 广播流不重放，新页面订阅后只能收到之后的事件。需要当前状态，另行读取，不要指望事件补发。
- 单个监听者抛错不会影响其他监听者，但错误会进当前 Zone。要么在回调里处理，要么在全局兜底。

事件总线不适合传“状态”。状态有当前值，事件只有发生过的动作。把状态塞进事件，新订阅者永远拿不到完整视图。

## 错误与取消

```dart
// Dart 3.14
source.listen(
  (value) => print(value),
  onError: (Object error) => print('错误 $error'),
  cancelOnError: true,
);
```

`cancelOnError: true` 遇到第一个错误就取消订阅。流里的错误不会自动关闭流，除非生成器抛出未捕获异常。

### 取消会向上游传播

`break` 跳出 `await for`，会自动取消订阅：

```dart
// Dart 3.14
await for (final line in fileLines) {
  if (line.contains('STOP')) break; // 自动 cancel
  print(line);
}
```

`take`、`first`、`any` 这些提前结束的操作也一样。上游如果是文件读取、HTTP 分块或数据库游标，取消会一路传回去，资源随之释放。

反过来说，`listen` 之后忘了 `cancel`，上游就一直在跑。页面里订阅了 WebSocket，退出时不取消，连接会一直留着。

## 错误恢复与重试

流里的错误默认传给 `onError`，流本身不会自动关闭。可以只处理某一类错误：

```dart
// Dart 3.14
source.handleError(
  (Object error) => print('忽略：$error'),
  test: (error) => error is FormatException,
);
```

`test` 返回 false 的错误继续往下游传。不要让 `handleError` 吞掉所有错误，否则上游坏了也看不出来。

需要“出错后换成备用流”，用 `package:async` 的 `onErrorResume`：

```dart
// Dart 3.14
import 'package:async/async.dart';

final robust = primary.onErrorResume((error) => backup);
```

`onErrorResume` 收到错误后订阅备用流，把备用流的事件接上。适合主备接口切换，但要注意：主流出错前已经发出的事件不会重放。

Stream 没有内置的 `retry`。要重试整个流，只能重新订阅：

```dart
// Dart 3.14
Stream<T> retryStream<T>(
  Stream<T> Function() open, {
  int attempts = 3,
}) async* {
  for (var i = 0; i < attempts; i++) {
    try {
      yield* open();
      return;
    } catch (error) {
      if (i == attempts - 1) rethrow;
      await Future<void>.delayed(
        Duration(milliseconds: 300 * (1 << i)),
      );
    }
  }
}
```

这里依赖一个前提：错误在订阅时同步抛出，才能被 `yield*` 接住。如果错误是异步到达的，`try/catch` 抓不到，要在流内部处理，或者用 `StreamTransformer`。

重试整个流还有一个副作用：已经发出去的事件会重发。下游如果做了累加、写库，要保证重复事件是安全的。

## StreamBuilder 的连接状态

Flutter 里用 `StreamBuilder` 时，`snapshot.connectionState` 有四种：

| 状态 | 含义 |
| --- | --- |
| `none` | 还没订阅 |
| `waiting` | 已订阅，等第一个事件 |
| `active` | 收到过数据，流还没结束 |
| `done` | 流已关闭 |

只有 `hasError` 不够。首次加载时 `data` 为空、`connectionState` 是 `waiting`，要显示加载态而不是空态。

## asyncExpand

每个事件还要再异步处理时：

```dart
// Dart 3.14
final detail = ids.asyncExpand((id) => loadItem(id));
```

`map` 会得到 `Stream<Future<T>>`，`asyncExpand` 把内层流展开成 `Stream<T>`，并保持顺序。

## 测试 Stream

`package:test` 提供了流匹配器：

```dart
// Dart 3.14
import 'package:test/test.dart';

void main() {
  test('倒计时依次发出 3 2 1', () {
    expectLater(
      countDown(3),
      emitsInOrder([3, 2, 1, emitsDone]),
    );
  });
}
```

`emitsInOrder` 按顺序比对，`emitsDone` 断言流正常关闭。只想确认前几个事件时，用 `emitsThrough`。

多个断言要读同一个流，用 `StreamQueue`：

```dart
// Dart 3.14
import 'package:async/async.dart';
import 'package:test/test.dart';

test('前两个事件', () async {
  final queue = StreamQueue(countDown(3));
  expect(await queue.next, 3);
  expect(await queue.next, 2);
  await queue.cancel();
});
```

`StreamQueue` 会把事件缓存起来，按需取。用完 `cancel()`，否则上游还在跑。

测定时器仍然用 `fakeAsync`。`Stream.periodic` 的间隔可以被虚拟时间推进，不用真的等。

广播流要测“订阅前的事件收不到”，单订阅流要测“订阅前的事件会缓存”。这两条行为差别很大，值得各写一个用例。取消也要测：`finally` 有没有执行、上游有没有停。

## 背压的边界

`pause()` 会缓冲事件，但缓冲不是无限的。生产速度长期高于消费，内存迟早涨上去。

判断办法：在消费端记录每秒处理量和队列长度。队列持续增长，就说明下游太慢。可选的处理：

- 丢弃旧事件：只保留最新值，适合传感器、位置、搜索建议。
- 丢弃新事件：忙时直接跳过，适合日志采样。
- 分批：积累 N 条一起处理。
- 降速生产：让上游按需拉取，而不是持续推。

`Stream` 本身没有“拉取”语义，只有暂停和恢复。需要严格背压时，用 `StreamController` 配合 `pause`，或者换成请求-响应式的 API。

## 错误沿流传播的三个层级

同一个错误，处理位置不同，结果也不同。

第一层是 `listen` 的 `onError`。它只影响当前订阅：

```dart
// Dart 3.14
source.listen(
  (value) => print(value),
  onError: (Object error, StackTrace stack) {
    print('订阅者处理：$error');
  },
);
```

不传 `onError`，错误会进当前 Zone，通常表现为未捕获异常。Flutter 里可能直接红屏或崩溃。

第二层是流上的 `handleError`。它在订阅之前插入，错误处理完还可以继续发数据：

```dart
// Dart 3.14
final safe = source.handleError(
  (Object error) => print('上游错误：$error'),
);
```

第三层是生成器内部。`async*` 里未捕获的异常会变成一个错误事件，然后流关闭：

```dart
// Dart 3.14
Stream<int> broken() async* {
  yield 1;
  throw StateError('坏了');
}
```

订阅者收到 `1`，然后收到错误，然后 `done`。错误之后不会再有数据，因为函数已经退出。

`StreamController.addError` 不一样：它只发一个错误事件，流仍然开着，后面还能继续 `add`。需要“记录错误但继续处理”时用这个。

`cancelOnError: true` 会在第一个错误后取消订阅。对“一条坏数据就说明整批不可信”的场景合适；对逐行解析日志不合适，应该跳过坏行继续读。

## 在流里加日志与计时

流的问题往往出在“事件到底有没有来”。加一个不改变数据的观察层：

```dart
// Dart 3.14
Stream<T> logged<T>(Stream<T> source, String name) {
  final start = DateTime.now();

  return source.transform(
    StreamTransformer.fromHandlers(
      handleData: (value, sink) {
        final ms = DateTime.now().difference(start).inMilliseconds;
        print('[$name +${ms}ms] data $value');
        sink.add(value);
      },
      handleError: (error, stack, sink) {
        print('[$name] error $error');
        sink.addError(error, stack);
      },
      handleDone: (sink) {
        print('[$name] done');
        sink.close();
      },
    ),
  );
}
```

三个回调都要写。只记录 `data`，会漏掉“流根本没结束”和“错误被吞”这两类问题。

观察层不要做业务判断，也不要 `await`。它应该只转发，否则会改变时序，把原本并发的流变成串行。

定位“为什么没有数据”时，先确认三件事：订阅发生了吗、上游 `add` 了吗、`close` 调用了吗。大部分流的问题在这三处。

## 什么时候不该用 Stream

Stream 不是“更高级的 Future”。下面这些场景用别的工具更合适：

- 只有一个结果：用 Future。包成 Stream 只会多一层订阅和取消。
- 需要“当前值”：用 `ValueNotifier`、`ChangeNotifier` 或状态管理库。它们有 `value`，新监听者能立刻读到。
- 高频 UI 状态：用户拖动、滚动时，每帧只需要最新值。用 `ValueListenableBuilder` 比流更直接。
- 简单的一次性回调：直接传函数。引入流会让调用方多写订阅和释放。
- 严格背压的生产消费：Stream 只有暂停，没有拉取。用请求-响应或队列更合适。

判断标准是“消费者需要历史还是只需要最新”。需要按顺序处理每一条，用 Stream；只关心现在是什么，用可监听的值。

## 一个页面里的流怎么组织

页面里同时有搜索流、WebSocket 流、计时器流时，最容易写成三层嵌套的 `StreamBuilder`。能跑，但每一层重建都会牵动整棵子树，状态也很难对齐。

更稳的做法是先把流收拢成一个状态对象：

```dart
// Dart 3.14
class QuoteState {
  const QuoteState({
    this.query = '',
    this.results = const [],
    this.loading = false,
  });

  final String query;
  final List<String> results;
  final bool loading;

  QuoteState copyWith({
    String? query,
    List<String>? results,
    bool? loading,
  }) {
    return QuoteState(
      query: query ?? this.query,
      results: results ?? this.results,
      loading: loading ?? this.loading,
    );
  }
}
```

每个流只负责更新自己那一部分，UI 只订阅一个状态。`StreamBuilder` 只包真正需要局部刷新的区域，不要包整页。

释放顺序也要固定：

1. 取消订阅。
2. 停掉生产者（定时器、轮询）。
3. 关闭自己创建的 controller。

反过来的顺序会让 `add` 撞上已关闭的 controller，日志里出现一堆 `Bad state`。`dispose` 里也不要再 `setState`，页面已经不在树上了。

流适合传“发生了什么事”，状态适合存“现在是什么样”。两者混着用，页面就会变成一堆互相等待的回调。

## 常见错误

### 对单订阅流 listen 两次

```text
Bad state: Stream has already been listened to.
```

要么改成 `broadcast()`，要么把流缓存成 `Stream` 并只订阅一次。

### 忘记关闭 controller

```dart
// 不推荐
final controller = StreamController<int>();
```

在 `dispose`、`close` 或 `finally` 里调用 `controller.close()`。

### 在 async* 里用 return 返回值

```dart
// 编译错误
Stream<int> bad() async* {
  return 1;
}
```

生成器用 `yield` 产出值，`return` 只能提前结束，不能带值。

### 在 listen 回调里抛错

`onData` 里抛出的异常不会自动进 `onError`。要么在回调里 `try/catch`，要么把处理逻辑放进 `async` 函数并 `await`。

### 在 listen 里写 async 回调

```dart
// 不推荐
stream.listen((value) async {
  await save(value);
});
```

`listen` 不会等回调完成。事件一个接一个进来，`save` 并发执行，顺序无法保证。要串行，用 `await for` 或 `asyncMap`。

### 把广播流当缓存用

广播流不缓存。新页面订阅时拿不到旧数据，得自己保存最后一条，或者改用带重放能力的实现。

### close 之后继续 add

```text
Bad state: Cannot add new events after calling close
```

`close()` 之后不能再 `add`。在 `dispose` 里先停生产者，再关控制器。

### 生成器里吞掉取消

```dart
// 不推荐
while (true) {
  try {
    yield await read();
  } catch (_) {}
}
```

把取消信号也吞了，订阅永远停不下来。`catch` 要分清业务错误和取消，不确定时至少记录一条日志。

### 忘了 await close

```dart
// 可能丢最后一批数据
controller.close();
```

`close()` 返回 Future，等它完成才能保证 `done` 事件已经送达。退出流程里应该 `await controller.close()`。

### 订阅没有保存引用

```dart
// 不推荐
void initState() {
  super.initState();
  stream.listen(_onData);
}
```

没有保存 `StreamSubscription`，`dispose` 里就无法取消。页面销毁后回调还在跑，轻则浪费，重则访问已释放的对象。

### 用 StreamBuilder 包整页

整页都挂在 `StreamBuilder` 下，任何一个事件都会重建所有子组件。把 `StreamBuilder` 缩小到真正变化的那一块，其余部分用 `const` 隔开。

## 练习

1. 写一个 `async*` 生成器，每秒输出当前时间，共 3 次。
2. 用 `StreamController.broadcast()` 实现一个简易事件总线，支持订阅和发布字符串事件。
3. 把一个 `Stream<int>` 过滤出偶数、乘以 10，取前两个值并打印。
4. 用 `Stream.periodic` 写一个倒计时，支持暂停和恢复。
5. 用 `StreamController.broadcast()` 写事件总线，验证订阅前发布的事件会丢。
6. 把按行读文件封装成流，统计包含关键字的行数。
7. 写一个 `debounce`，要求停止输入 300 毫秒后才发一次。
8. 用 `StreamQueue` 测试一个流的前三个事件。

## 检查点

```bash
cd docs/dart/examples/ch13
dart analyze
dart run main.dart
```

预期：

```text
No issues found!
3
2
1
结束
```

事件之间大约间隔 100 毫秒。没有输出，先检查有没有 `await for` 或 `listen`。

如果只输出一次就停了，检查生成器里的循环有没有被 `await` 打断，以及 controller 是不是提前 `close()`。流的调试顺序永远是：有没有订阅、有没有 `add`、有没有关闭。
