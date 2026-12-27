# 19 Isolate 与并发

并发是指程序同时推进多个任务。一个网络请求等待响应时，界面仍然可以响应点击；一个大型数据解析正在计算时，另一个任务仍然可以更新进度。

Dart 用事件循环处理等待，用 Isolate 处理需要独立执行的计算。

Isolate 是 Dart 的并发单元。每个 Isolate 拥有自己的内存堆、事件循环和消息队列，Isolate 之间不共享普通对象，只能通过端口传递消息。

完整源码位于 `apps/dart_examples/example/`。

![Isolate 独立内存](assets/ch19-isolate.png)

图 19-1 每个 Isolate 拥有独立堆和事件循环，通过消息端口通信。

## Dart 的并发模型

很多语言用共享内存多线程实现并发，多个线程读取和修改同一块内存。共享内存需要锁、原子操作和内存屏障来避免竞态条件，也需要小心处理死锁。

Dart 在 VM 上用 Isolate 隔离内存，普通对象不会跨 Isolate 共享，数据竞争因此不会发生。消息协议仍然可能互相等待，所以“没有共享内存竞争”不等于程序不会死锁。

Dart 的并发能力可以分成三层：

| 层次 | 机制 | 适用场景 |
| --- | --- | --- |
| 事件循环 | 单线程异步（Event Loop） | I/O 操作、定时器、用户交互 |
| Isolate | 独立内存 + 消息传递 | CPU 密集型计算 |
| Future/Stream | 异步编程语法 | 大多数日常开发场景 |

大多数 Dart 程序的并发需求用 `async`、`await` 和 `Future`、`Stream` 就能满足。读取文件、请求网络、查询数据库时，底层在等待 I/O，事件循环可以继续处理其他事件。

只有同步计算长时间占用 CPU 时，才需要把任务移进另一个 Isolate。过早引入 Isolate 会增加复制、通信和生命周期管理的成本。

同步计算会卡住当前事件循环。下面的斐波那契递归全部在主 Isolate 中执行，计算期间定时器和点击事件都无法处理。

完整代码：[ch19_fibonacci.dart](../../apps/dart_examples/example/ch19_fibonacci.dart)

```dart
int fibonacci(int n) {
  if (n <= 1) return n;
  return fibonacci(n - 1) + fibonacci(n - 2);
}

void main() {
  var startTime = DateTime.now();
  var result = fibonacci(40);
  var elapsed = DateTime.now().difference(startTime);

  print('RUNOOB 斐波那契(40) = $result');
  print('耗时: ${elapsed.inMilliseconds}ms');
  print('（注意：在计算期间，主 Isolate 无法处理其他任务）');
}
```

运行结果：

```text
RUNOOB 斐波那契(40) = 102334155
耗时: 497ms
（注意：在计算期间，主 Isolate 无法处理其他任务）
```

斐波那契第 40 项是 102334155。`elapsed` 记录的是本次机器上的实际耗时，换成其他电脑或负载不同，毫秒数会变化；结果 102334155 不变。

在 Flutter 应用里，如果主 Isolate 执行几百毫秒的同步计算，界面会在这段时间停止刷新，动画和点击都没有响应。把计算移到新 Isolate 后，主 Isolate 继续处理事件，结果通过端口回来再更新界面。

## 用 Isolate.spawn 创建新 Isolate

`Isolate.spawn` 接收一个入口函数和一条初始消息。入口函数在新 Isolate 中运行，初始消息通常包含主 Isolate 的 `SendPort`，让新 Isolate 能发回结果。

完整代码：[ch19_spawn_sum.dart](../../apps/dart_examples/example/ch19_spawn_sum.dart)

```dart
import 'dart:isolate';

void heavyComputation(SendPort sendPort) {
  print('新 Isolate 开始计算...');

  int sum = 0;
  for (int i = 1; i <= 10000000; i++) {
    sum += i;
  }

  sendPort.send(sum);
  print('新 Isolate 计算完成，结果已发送');
}

Future<void> main() async {
  print('主 Isolate 启动');

  var receivePort = ReceivePort();
  await Isolate.spawn(heavyComputation, receivePort.sendPort);

  print('主 Isolate 在等待结果的同时可以做其他事情...');

  var result = await receivePort.first;
  print('RUNOOB 计算结果: 1 到 10000000 的和 = $result');

  receivePort.close();
  print('主 Isolate 结束');
}
```

运行结果：

```text
主 Isolate 启动
新 Isolate 开始计算...
主 Isolate 在等待结果的同时可以做其他事情...
新 Isolate 计算完成，结果已发送
RUNOOB 计算结果: 1 到 10000000 的和 = 50000005000000
主 Isolate 结束
```

主 Isolate 创建 `ReceivePort`，把它的 `sendPort` 交给新 Isolate。新 Isolate 计算 1 到 10000000 的和，调用 `sendPort.send(sum)`，主 Isolate 通过 `receivePort.first` 收到 50000005000000。

`receivePort.first` 只取第一条消息，取完会自动取消订阅。主 Isolate 调用 `close()` 关闭端口，释放资源。如果忘记关闭长期存在的 `ReceivePort`，接收端会一直保持事件源，程序可能无法按预期退出。

`print` 在两个 Isolate 之间没有共享打印顺序的保证，所以“新 Isolate 开始计算”和“主 Isolate 在等待结果”的先后不固定。

上面的输出只是本次运行顺序，程序只依赖消息值，不依赖打印顺序。

## 双向通信

一次性计算只需要把结果发回主 Isolate。常驻 Worker 需要先把自己的 `SendPort` 发给主 Isolate，之后双方都能主动发送消息。

下面给 Worker 发送两组数字，Worker 返回每组平方，最后发送 `exit` 关闭。

完整代码：[ch19_bidirectional.dart](../../apps/dart_examples/example/ch19_bidirectional.dart)

```dart
import 'dart:async';
import 'dart:isolate';

void workerIsolate(SendPort mainSendPort) {
  final workerReceivePort = ReceivePort();
  mainSendPort.send(workerReceivePort.sendPort);
  print('Worker Isolate: 等待任务...');

  workerReceivePort.listen((message) {
    if (message is List<int>) {
      print('Worker Isolate: 收到数据 $message');
      final result = message.map((n) => n * n).toList();
      mainSendPort.send(result);
    } else if (message == 'exit') {
      print('Worker Isolate: 收到退出信号，关闭');
      workerReceivePort.close();
      mainSendPort.send('goodbye');
    }
  });
}

Future<void> main() async {
  print('主 Isolate: 启动');
  final mainReceivePort = ReceivePort();
  final iterator = StreamIterator<Object?>(mainReceivePort);
  final isolate = await Isolate.spawn(workerIsolate, mainReceivePort.sendPort);

  await iterator.moveNext();
  final workerSendPort = iterator.current as SendPort;
  print('主 Isolate: 已建立与 Worker 的双向通信');

  workerSendPort.send([1, 2, 3, 4, 5]);
  workerSendPort.send([10, 20, 30]);

  await iterator.moveNext();
  print('主 Isolate: 收到结果 ${iterator.current}');
  await iterator.moveNext();
  print('主 Isolate: 收到结果 ${iterator.current}');

  workerSendPort.send('exit');
  await iterator.moveNext();
  print('主 Isolate: Worker 已回复 ${iterator.current}');

  await iterator.cancel();
  mainReceivePort.close();
  isolate.kill();
  print('主 Isolate: 双向通信演示结束');
}
```

运行结果：

```text
主 Isolate: 启动
Worker Isolate: 等待任务...
主 Isolate: 已建立与 Worker 的双向通信
Worker Isolate: 收到数据 [1, 2, 3, 4, 5]
Worker Isolate: 收到数据 [10, 20, 30]
主 Isolate: 收到结果 [1, 4, 9, 16, 25]
主 Isolate: 收到结果 [100, 400, 900]
Worker Isolate: 收到退出信号，关闭
主 Isolate: Worker 已回复 goodbye
主 Isolate: 双向通信演示结束
```

Worker 创建自己的 `workerReceivePort`，先把 `sendPort` 发回主 Isolate。主 Isolate 用 `StreamIterator` 逐个读取端口消息，第一个消息就是 `SendPort`。

拿到 `workerSendPort` 后，主 Isolate 发送两个数字列表，Worker 分别计算平方并返回。发送 `exit` 后，Worker 关闭自己的接收端口，回复 `goodbye`，主 Isolate 取消迭代、关闭端口并结束子 Isolate。

`ReceivePort` 是单订阅流，同一个端口只能被监听一次。若把上面的 `StreamIterator` 换成多次 `await for (final message in mainReceivePort)`，第二次监听会抛出 `Bad state: Stream has already been listened to.`。

需要反复读取同一个端口时，保留一个 `StreamIterator`，或者只调用一次 `listen` 并在回调里按消息类型分派。这个坑在旧版本双向通信示例中很常见，修复方式是保持单一订阅，不再重新进入 `await for`。

`Iterable` 的 `whereType`、`map` 和 `forEach` 都能直接处理同一订阅内的消息，但常驻 Worker 通常要带请求 ID，才能把回复和请求对应起来。

请求表、超时、错误回复和关闭消息构成完整协议；缺少这些字段时，一个失败请求可能让调用方永久等待。

## 用 Isolate.run 执行一次性计算

Dart 3 的 `Isolate.run` 自动创建后台 Isolate、执行函数、把返回值送回主 Isolate，然后结束它。一次计算只返回一个结果时，用 `Isolate.run` 比手写端口更短。

完整代码：[ch19_isolate_run.dart](../../apps/dart_examples/example/ch19_isolate_run.dart)

```dart
import 'dart:isolate';

int complexCalculation(int n) {
  int result = 0;
  for (int i = 0; i < n; i++) {
    result += i * i;
  }
  return result;
}

Future<void> main() async {
  print('开始计算...');

  var result = await Isolate.run(() => complexCalculation(10000000));
  print('RUNOOB 计算结果: $result');

  print('计算完成');
  print('（如果在主 Isolate 中直接计算，会阻塞其他操作）');
}
```

运行结果：

```text
开始计算...
RUNOOB 计算结果: 1291890006563070912
计算完成
（如果在主 Isolate 中直接计算，会阻塞其他操作）
```

这个结果看起来和数学上的平方和不同。Dart VM 的 `int` 是 64 位有符号整数，累加超过最大值后会按补码回绕，`1291890006563070912` 是溢出后的结果。

旧教程给出的 `333333283333335000000` 需要大整数才能表示，不能直接赋给 `int`。

需要精确的大整数结果时，把累加器改成 `BigInt`：

完整代码：[ch19_isolate_run_bigint.dart](../../apps/dart_examples/example/ch19_isolate_run_bigint.dart)

```dart
import 'dart:isolate';

BigInt complexCalculation(int n) {
  var result = BigInt.zero;
  for (var i = 0; i < n; i++) {
    result += BigInt.from(i) * BigInt.from(i);
  }
  return result;
}

Future<void> main() async {
  print('开始计算...');

  final result = await Isolate.run(() => complexCalculation(10000000));
  print('RUNOOB 计算结果: $result');

  print('计算完成');
  print('（如果在主 Isolate 中直接计算，会阻塞其他操作）');
}
```

运行结果：

```text
开始计算...
RUNOOB 计算结果: 333333283333335000000
计算完成
（如果在主 Isolate 中直接计算，会阻塞其他操作）
```

`BigInt` 不限制位数，结果 333333283333335000000 可以精确保存。Isolate 传回的对象需要可发送，`BigInt` 可以作为返回值。

计算时注意 `BigInt.from(i)` 在循环中重复创建，大规模数据可以改成累加方式减少临时对象。

`Isolate.run` 适合单个请求对应一个结果的任务。执行函数抛出异常时，异常会随 Future 回到调用方，可以正常用 `try`、`catch` 捕获。

需要持续接收多个请求、双向消息或复用 Worker 时，使用 `Isolate.spawn` 和端口协议。`Isolate.run` 返回的 Future 没有内置取消能力，长时间任务需要自己在任务内部检查取消标志。

## 消息类型和发送边界

旧教程常把消息限制写成“只能传基本类型和列表，函数和自定义对象都不能传”。Dart 的消息规则随运行时和 Isolate 组变化，比较稳妥的做法是：普通可变对象会被复制，`SendPort`、`Capability` 和部分不可变对象可以直接发送，`Future`、`ReceivePort`、文件句柄和带 `@pragma('vm:isolate-unsendable')` 的对象不能发送。

构建跨平台代码时，优先发送 `List`、`Map`、`String`、数字、`Uint8List` 和 `SendPort`，可移植性最好。

完整代码：[ch19_send_allowed.dart](../../apps/dart_examples/example/ch19_send_allowed.dart)

```dart
import 'dart:async';
import 'dart:isolate';

class Box {
  const Box(this.value);
  final int value;
}

@pragma('vm:isolate-unsendable')
class Unsendable {}

int addOne(int value) => value + 1;

void worker(SendPort mainSendPort) {
  final receivePort = ReceivePort();
  mainSendPort.send(receivePort.sendPort);
  receivePort.listen((message) {
    if (message is List<Object?>) {
      final box = message[0] as Box;
      final transform = message[1] as int Function(int);
      mainSendPort.send(transform(box.value));
    }
  });
}

Future<void> main() async {
  final mainReceivePort = ReceivePort();
  final iterator = StreamIterator<Object?>(mainReceivePort);
  final isolate = await Isolate.spawn(worker, mainReceivePort.sendPort);

  await iterator.moveNext();
  final workerSendPort = iterator.current as SendPort;

  final box = const Box(41);
  workerSendPort.send([box, addOne]);
  await iterator.moveNext();
  print('自定义对象和闭包: ${iterator.current}');

  try {
    workerSendPort.send(Unsendable());
  } catch (error) {
    print('不可发送对象: ${error.runtimeType}');
  }

  await iterator.cancel();
  mainReceivePort.close();
  isolate.kill();
}
```

运行结果：

```text
自定义对象和闭包: 42
不可发送对象: ArgumentError
```

Dart 3.14.1 VM 上，`Box` 和顶层函数 `addOne` 在同一个 Isolate 组之间可以发送，Worker 收到 `42`。带 `vm:isolate-unsendable` 标记的对象在发送时抛出 `ArgumentError`。

这个示例验证当前 VM 的行为，不把“函数一定能发送”写成跨平台保证；Web、不同编译模式和不同运行时版本应单独验证。

大量二进制数据如果按普通消息复制，会产生时间和内存开销。`TransferableTypedData` 把缓冲区所有权转移给接收方，转移后发送方不能再读取原缓冲区。

完整代码：[ch19_transferable.dart](../../apps/dart_examples/example/ch19_transferable.dart)

```dart
import 'dart:isolate';
import 'dart:typed_data';

void worker(List<Object> args) {
  final mainSendPort = args[0] as SendPort;
  final data = args[1] as TransferableTypedData;
  final bytes = data.materialize().asUint8List();
  mainSendPort.send(bytes.length);
}

Future<void> main() async {
  final bytes = Uint8List.fromList(List<int>.filled(1024 * 1024, 7));
  final transferable = TransferableTypedData.fromList([bytes]);
  final receivePort = ReceivePort();
  final isolate = await Isolate.spawn(worker, [
    receivePort.sendPort,
    transferable,
  ]);

  print('收到字节数: ${await receivePort.first}');

  try {
    transferable.materialize();
  } catch (error) {
    print('转移后再次读取: ${error.runtimeType}');
  }

  receivePort.close();
  isolate.kill();
}
```

运行结果：

```text
收到字节数: 1048576
转移后再次读取: ArgumentError
```

`TransferableTypedData.fromList` 把 1 MB 字节列表包装成可转移数据，经 `Isolate.spawn` 发送后，Worker 通过 `materialize()` 得到字节视图，长度是 1048576。

主 Isolate 再次 `materialize()` 会抛出 `ArgumentError`，因为所有权已经转走。转移是一次性的，需要保留副本时在转移前复制。

## 平台边界和使用判断

`dart:isolate` 只在 Dart VM 和 Flutter 原生目标可用，浏览器目标不能导入它。浏览器里的 Web Worker、Dart 编译后的 JavaScript 任务和 WebAssembly 执行环境有各自的 API 与调度规则。

写跨平台代码时，把重计算定义成纯 Dart 函数，再分别为 VM 和 Web 提供运行入口，业务层不直接依赖 `Isolate`。

Isolate 的并发模型对比传统多线程如下：

| 特性 | Dart Isolate | 传统多线程（如 Java） |
| --- | --- | --- |
| 内存模型 | 独立内存，不共享普通对象 | 共享内存 |
| 通信方式 | 消息传递（SendPort） | 共享变量 + 锁 |
| 数据竞争 | 不共享普通状态 | 需要锁和原子操作 |
| 死锁风险 | 协议仍可能互相等待 | 锁和等待可能造成死锁 |
| 创建开销 | 相对较大 | 相对较小 |
| 适用场景 | CPU 密集型并行计算 | 通用并发 |

创建 Isolate 有启动成本，消息复制也有成本。几个大任务可以并行，成千上万个微小任务会让调度和复制比计算本身更慢。

先测量主线程耗时，确认它确实是 CPU 密集计算，再设置 Worker 数量和请求队列上限。I/O 等待优先用异步 API，不要为每个网络请求创建一个 Isolate。

走到这里，你可以判断同步计算是否阻塞事件循环，用 `Isolate.spawn` 建立端口通信，用 `Isolate.run` 返回一次性结果，也能处理双向协议、消息不可发送和 `TransferableTypedData` 的所有权转移。

下一章回到类型系统，解释这些并发边界背后的类型关系。

## 参考资料

- [菜鸟教程：Dart 并发与 Isolate](https://www.runoob.com/dart/dart-isolates.html)
- [Dart 并发](https://dart.dev/language/concurrency)
- [dart:isolate](https://dart.dev/libraries/dart-isolate)
- [Dart Isolate 迁移与限制](https://dart.dev/language/isolates)
