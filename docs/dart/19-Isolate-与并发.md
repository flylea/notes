# 19 Isolate 与并发

前端的并发模型通常是一个主线程事件循环，加上 Web Worker 做后台计算。Dart 的 Isolate 和 Web Worker 很像：各自有独立内存，通过消息通信，不共享普通可变对象；但 Dart 的 API、消息可发送类型和平台限制有自己的规则。

这一章先证明同步计算会阻塞事件循环，再学 `Isolate.spawn`、双向端口、`Isolate.run`、消息边界和大块字节转移。读完后，你应该能判断一段计算该不该搬进 Isolate。

![Isolate 模型](assets/ch19-isolate.png)

图 19-1 每个 Isolate 有独立堆和事件循环，通过端口发送消息。

## 一个 Isolate 只有一个事件循环

完整示例：[ch19-event-loop.dart](../../apps/dart_examples/example/ch19-event-loop.dart)

```dart
import 'dart:async';

int fibonacci(int n) {
  if (n <= 1) return n;
  return fibonacci(n - 1) + fibonacci(n - 2);
}

Future<void> main() async {
  final timer = Future<void>.delayed(
    const Duration(milliseconds: 1),
    () => print('定时器回调'),
  );

  print('同步计算开始');
  print('fibonacci(30) = ${fibonacci(30)}');
  print('同步计算结束');
  await timer;
}
```

运行结果：

```text
同步计算开始
fibonacci(30) = 832040
同步计算结束
定时器回调
```

定时器在 1 毫秒后就该触发，但同步递归占用了主 Isolate，事件循环无法处理其他任务，所以“定时器回调”只能等到“同步计算结束”之后出现。JavaScript 主线程也有同样现象：一段长循环会卡住点击和定时器。

区别是前端可以用 Web Worker 把计算搬到另一条线程，主线程通过 `postMessage` 收结果；Dart 对应物是 Isolate。`async`/`await` 只让出事件循环，不能让多个线程同时执行 Dart 代码；要并行计算，必须创建新的 Isolate。

## Isolate.spawn 创建独立 Isolate

完整示例：[ch19-spawn.dart](../../apps/dart_examples/example/ch19-spawn.dart)

```dart
import 'dart:isolate';

void sum(SendPort sendPort) {
  var total = 0;
  for (var value = 1; value <= 1000000; value++) {
    total += value;
  }
  sendPort.send(total);
}

Future<void> main() async {
  final receivePort = ReceivePort();
  print('主 Isolate 启动');
  await Isolate.spawn(sum, receivePort.sendPort);
  print('主 Isolate 继续执行');
  print('计算结果：${await receivePort.first}');
  receivePort.close();
}
```

运行结果：

```text
主 Isolate 启动
主 Isolate 继续执行
计算结果：500000500000
```

`Isolate.spawn` 启动新 Isolate，把入口函数和参数传过去；两个 Isolate 通过 `ReceivePort`/`SendPort` 收发消息。主 Isolate 调用 `spawn` 后可以继续执行，不必等计算结束，最后 `await receivePort.first` 才等待结果。新 Isolate 拥有独立的堆，不能直接读写主 Isolate 的变量。

Web Worker 用 `new Worker(url)` 加载脚本，再通过 `worker.postMessage` 和 `onmessage` 通信；Dart 的入口是函数和消息端口。两者都不共享普通可变内存，但消息模型不同：Web Worker 使用结构化克隆，函数、类实例的方法和某些宿主对象有严格限制；Dart VM 的 Isolate 组可以深拷贝大多数普通对象和函数，原生资源、端口和标记为不可发送的对象除外。

## 双向通信与关闭

完整示例：[ch19-bidirectional.dart](../../apps/dart_examples/example/ch19-bidirectional.dart)

```dart
import 'dart:async';
import 'dart:isolate';

void worker(SendPort mainSendPort) {
  final workerReceivePort = ReceivePort();
  mainSendPort.send(workerReceivePort.sendPort);
  workerReceivePort.listen((message) {
    if (message is List<int>) {
      mainSendPort.send(message.map((n) => n * n).toList());
    } else if (message == 'exit') {
      workerReceivePort.close();
      mainSendPort.send('goodbye');
    }
  });
}

Future<void> main() async {
  final mainReceivePort = ReceivePort();
  final iterator = StreamIterator<Object?>(mainReceivePort);
  final isolate = await Isolate.spawn(worker, mainReceivePort.sendPort);

  await iterator.moveNext();
  final workerSendPort = iterator.current as SendPort;
  print('已建立双向通信');

  workerSendPort.send([1, 2, 3]);
  await iterator.moveNext();
  print('收到：${iterator.current}');

  workerSendPort.send([4, 5]);
  await iterator.moveNext();
  print('收到：${iterator.current}');

  workerSendPort.send('exit');
  await iterator.moveNext();
  print('收到：${iterator.current}');

  await iterator.cancel();
  mainReceivePort.close();
  isolate.kill();
}
```

运行结果：

```text
已建立双向通信
收到：[1, 4, 9]
收到：[16, 25]
收到：goodbye
```

主 Isolate 把自己的 `sendPort` 作为参数传给新 Isolate，新 Isolate 创建自己的 `ReceivePort`，再把它的 `sendPort` 发回来。双方都有对方的发送端，就能来回传消息。`StreamIterator` 把 `ReceivePort` 的消息按顺序取出，收到退出回复后取消迭代、关闭端口并 `kill` Isolate。

Web Worker 用 `postMessage` 双向通信，最后调用 `terminate()`；Dart 要自己关闭 `ReceivePort` 和结束 Isolate，否则端口或后台任务会阻止程序退出、造成泄漏。把通信循环放在 `try/finally` 里，确保异常路径也会清理资源，是比一次性示例更重要的工程习惯。

## Isolate.run 执行一次性计算

完整示例：[ch19-isolate-run.dart](../../apps/dart_examples/example/ch19-isolate-run.dart)

```dart
import 'dart:isolate';

int sumSquares(int limit) {
  var total = 0;
  for (var value = 1; value <= limit; value++) {
    total += value * value;
  }
  return total;
}

Future<void> main() async {
  print('开始计算');
  final result = await Isolate.run(() => sumSquares(1000));
  print('计算结果：$result');
}
```

运行结果：

```text
开始计算
计算结果：333833500
```

`Isolate.run` 启动一个短生命周期 Isolate，执行传入的闭包，把返回值作为 Future 结果送回，然后自动结束。它适合一次性重计算，不需要维护长连接端口。`await Isolate.run(...)` 的写法和 `await` 一个异步函数一样，调用方不用管理 `ReceivePort`。

Web Worker 做一次性任务通常仍要加载脚本、监听 message、再 terminate；`Isolate.run` 相当于把“创建、发送、等待、清理”封装成一个调用。它返回 Future，错误也会传播为 Future 错误，可以配合 `try/catch`。边界是闭包捕获的变量必须可发送；捕获 `ReceivePort`、打开的文件句柄或不可发送对象会在启动时失败。

## 消息类型和发送边界

完整示例：[ch19-send-boundary.dart](../../apps/dart_examples/example/ch19-send-boundary.dart)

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

  workerSendPort.send([const Box(41), addOne]);
  await iterator.moveNext();
  print('自定义对象和函数：${iterator.current}');

  try {
    workerSendPort.send(Unsendable());
  } on ArgumentError catch (error) {
    print('不可发送：${error.runtimeType}');
  }

  await iterator.cancel();
  mainReceivePort.close();
  isolate.kill();
}
```

运行结果：

```text
自定义对象和函数：42
不可发送：ArgumentError
```

自定义对象 `Box` 和顶层函数 `addOne` 可以被发送，接收端拿到的是副本，函数在另一端执行后把结果 42 发回。标记了 `@pragma('vm:isolate-unsendable')` 的对象发送时抛出 `ArgumentError`，端口、原生资源等也不能直接跨 Isolate 传递。

这与 Web Worker 的 structured clone 有相似目标，但边界不同：Web Worker 完全不能克隆函数，Dart VM 的 Isolate 可以发送顶层或静态函数和大多数可发送闭包。因此同一段依赖“发送函数”的 Dart 代码不能直接假设在 Web 上也有同样能力；`dart:isolate` API 本身面向 Dart VM，编译到 Web 的代码应使用 Web Worker 或通过 JS interop 接入平台方案。

## TransferableTypedData 转移大块字节

完整示例：[ch19-transferable.dart](../../apps/dart_examples/example/ch19-transferable.dart)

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

  print('收到字节数：${await receivePort.first}');

  try {
    transferable.materialize();
  } on ArgumentError catch (error) {
    print('转移后再次读取：${error.runtimeType}');
  }

  receivePort.close();
  isolate.kill();
}
```

运行结果：

```text
收到字节数：1048576
转移后再次读取：ArgumentError
```

`TransferableTypedData.fromList` 把 1 MB 字节包成可转移对象，发送方只把所有权交给接收方，接收方 `materialize()` 后得到 `Uint8List`，打印长度 1048576。发送方再次 `materialize()` 会抛出 `ArgumentError`，因为数据已经不属于它。这适合大图片、音频和二进制协议，不适合需要双方同时读取的数据。

前端 `postMessage` 的 transfer list 也能转移 `ArrayBuffer`，转移后原缓冲区被分离（detached）。Dart 的 `TransferableTypedData` 是一样的一次性所有权转移，但 API 绑定在 Dart VM 的 Isolate 消息上。普通字节数组用深拷贝发送会多一次内存复制，大块数据才值得评估转移的收益和“原端不能再读”的约束。

## 平台边界和使用判断

Dart 的 Isolate 在 Flutter 原生端和服务端 Dart VM 上可用，在 Flutter Web 上不可用；浏览器里要并发计算，需要 Web Worker 这类平台能力。把 CPU 密集计算交给 Isolate 的前提是它占用足够长、能抵消启动和消息复制的成本；几十毫秒以内的小计算留在主 Isolate 通常更简单。

共享可变状态是另一个判断点。Isolate 不共享普通可变内存，所以计数器、缓存和数据库连接都要通过消息交换或放到单一边界管理。把大对象频繁发送会复制内存，把可变状态放在多个 Isolate 里会产生一致性问题；先确认是否真的需要并发，再决定用 `Isolate.run`、长连接端口还是留在主事件循环。

## 你现在能做什么

- 解释同步计算为什么会阻塞事件循环，并判断何时需要 Isolate。
- 用 `Isolate.spawn` 和 `ReceivePort`/`SendPort` 发送和接收消息。
- 建立双向通信，并在结束时关闭端口、结束 Isolate。
- 用 `Isolate.run` 执行一次性重计算，理解闭包捕获限制。
- 判断对象和函数是否可发送，用 `TransferableTypedData` 转移大块字节。
- 区分 Dart VM 的 Isolate 与浏览器 Web Worker 的平台边界。

## 参考资料

- [Dart 官方文档：Isolate 与并发](https://dart.dev/language/concurrency)
- [Dart 官方文档：dart:isolate](https://api.dart.dev/stable/dart-isolate/dart-isolate-library.html)
- [Dart 官方文档：TransferableTypedData](https://api.dart.dev/stable/dart-isolate/TransferableTypedData-class.html)
- [MDN：使用 Web Worker](https://developer.mozilla.org/zh-CN/docs/Web/API/Web_Workers_API/Using_web_workers)
