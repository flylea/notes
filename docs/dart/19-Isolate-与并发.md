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

### 事件循环、Future 和 Isolate 的分工

| 层次 | 机制 | 解决什么问题 | 是否真的并行执行 Dart 代码 |
| --- | --- | --- | --- |
| 事件循环 | 单线程任务队列 | I/O 等待、定时器、用户事件 | 不并行，只交替推进 |
| `Future` / `Stream` | 异步值接口 | 把等待写成回调或顺序代码 | 不自动创建新线程 |
| Isolate | 独立堆和事件循环 | CPU 密集计算、隔离失败状态 | 多个 Isolate 可以并行 |

大多数网络和文件操作依靠底层 I/O 完成等待，主 Isolate 只要继续处理事件即可。
只有计算本身长时间占用 CPU，例如大 JSON 解析、图片处理或复杂排序，才需要搬进另一个 Isolate。
把每个网络请求都包进 Isolate，会增加启动和复制成本，收益通常为负。

### 失败隔离

一个 Isolate 里未捕获的错误不会直接破坏另一个 Isolate 的内存。
错误可以通过端口消息或 `Isolate.run` 的 Future 返回，调用方要显式接收并处理。
`Isolate.spawn` 的入口函数如果有未捕获异常，主 Isolate 若没有监听 `onError` 或 `errorsAreFatal` 相关等待，可能只看到子 Isolate 结束而不知道原因。
生产代码应给请求加错误回复和超时，不能假设子任务一定会成功返回。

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

### Isolate 入口和端口

`Isolate.spawn` 的入口函数必须是顶层函数或静态方法，不能直接捕获当前作用域里的局部变量。
需要传给子 Isolate 的数据放在第二个参数里发送，而不是让入口闭包读取外层变量。
主 Isolate 创建 `ReceivePort`，把 `sendPort` 交给子 Isolate；子 Isolate 发回结果后，主 Isolate 等待端口消息。
`receivePort.first` 只取第一条消息并自动结束这次读取，适合一次请求一次响应的任务。
长时间存在的服务要保留端口监听，并在退出时关闭接收端。

子 Isolate 的 `print` 与主 Isolate 的 `print` 没有稳定交错顺序。
示例输出只保证“计算结果”来自消息值，不能把“主 Isolate 继续执行”和子任务开始打印的先后当成协议。
测试并发代码时，断言最终消息和状态，不要依赖日志顺序。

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

### 常驻 Worker 的协议设计

双向端口能让 Worker 常驻并处理多个请求，但只有 `SendPort` 还不够。
真实协议通常给每个请求分配 `id`，回复里带回同一个 `id`，调用方用 `Map<int, Completer>` 把结果对应到等待中的调用。
还要定义超时、取消、错误回复和关闭消息；否则 Worker 崩掉时，调用方的 Future 可能永远不完成。
消息要带版本或类型字段，后续增加新命令时旧 Worker 才能拒绝未知消息，而不是把它误当成数据。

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

### 一次性任务和常驻任务的边界

`Isolate.run` 适合请求进来、算完就结束的任务。
每次调用都会新建 Isolate，启动和复制成本固定，任务太短时不如留在主 Isolate。
它返回的 Future 没有内置取消；用户离开页面或取消请求时，任务仍可能继续跑完，需要任务内部定期检查取消标志，或者把任务拆成可中断的小块。

需要复用线程、保持连接或处理流式输入时，用 `Isolate.spawn` 建立常驻 Worker。
常驻 Worker 也要限制队列长度和同时请求数；无限堆积消息会把内存推高，延迟也会越来越长。
选择哪种方式，取决于任务数量、单个任务时长、是否需要双向协议以及错误恢复要求。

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

### 可发送对象的判断

优先发送 `String`、数字、布尔值、`List`、`Map`、`Set`、`Uint8List` 和 `SendPort`，跨平台和跨版本最稳。
普通自定义对象在 Dart VM 的同一个 Isolate 组内通常可以复制发送，但接收端拿到的是副本，不是共享引用。
函数能不能发送取决于是否是顶层或静态函数、是否捕获了可发送状态，以及目标平台是否支持；不要把它当成所有 Dart 运行时都具备的能力。
`ReceivePort`、打开的 Socket、文件句柄、`Future` 和标记为 `@pragma('vm:isolate-unsendable')` 的对象不能发送。

发送大对象会复制内存。
发送可变对象后，发送方继续修改原对象，接收方看不到后续变化。
需要双方同步修改同一个状态时，应该把状态放在一个 Isolate 里，由它成为所有者，其他 Isolate 只发送命令和读结果。
这比来回传可变对象再合并更可预测。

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

### 转移的适用条件

图片编码、音频解码、压缩包和大型二进制协议适合转移。
小几十字节的数据用普通列表发送更简单，转移包装本身也有成本。
转移后发送方不能再读取原数据，需要保留备份时在转移前复制；接收方 `materialize()` 后得到的视图也不能再跨 Isolate 乱传。
如果业务需要双方同时读同一块数据，应该发送副本或把读取服务放在一个所有者 Isolate 中，不要用转移制造悬空引用。

## 平台边界和使用判断

Dart 的 Isolate 在 Flutter 原生端和服务端 Dart VM 上可用，在 Flutter Web 上不可用；浏览器里要并发计算，需要 Web Worker 这类平台能力。把 CPU 密集计算交给 Isolate 的前提是它占用足够长、能抵消启动和消息复制的成本；几十毫秒以内的小计算留在主 Isolate 通常更简单。

共享可变状态是另一个判断点。Isolate 不共享普通可变内存，所以计数器、缓存和数据库连接都要通过消息交换或放到单一边界管理。把大对象频繁发送会复制内存，把可变状态放在多个 Isolate 里会产生一致性问题；先确认是否真的需要并发，再决定用 `Isolate.run`、长连接端口还是留在主事件循环。

### 和 Web Worker 的对比

| 维度 | Dart Isolate | 浏览器 Web Worker |
| --- | --- | --- |
| 内存 | 独立堆，不共享普通对象 | 独立线程和堆，不共享主线程变量 |
| 通信 | `ReceivePort` / `SendPort` 消息 | `postMessage` 和 `onmessage` |
| 启动 | 创建 Isolate，复制入口和初始消息 | 加载 Worker 脚本 |
| 可发送内容 | VM 支持普通对象和部分函数，跨平台需保守选择 | structured clone，函数不能克隆 |
| 终止 | `Isolate.kill`、关闭端口 | `worker.terminate()` |
| 平台 | 原生 VM、Flutter 原生端、服务端 | 浏览器 |

两者都不共享普通可变内存，但 API 和可发送对象不同。
`dart:isolate` 在浏览器目标上不可用，Flutter Web 需要改用 Web Worker、JS interop 或把计算放到服务端。
写跨平台业务代码时，把纯计算函数放在共享文件里，再分别提供 VM 和 Web 的运行适配层。

### 先测量再并发

启动 Isolate 和复制消息都有成本。
几十毫秒以内的小计算留在主 Isolate 更简单，几百毫秒以上、且会卡住界面的同步计算才值得迁移。
先测量主线程耗时，再决定 Worker 数量、请求队列上限和消息大小。
I/O 等待优先用异步 API，不要为每个网络请求创建一个 Isolate。
并发不是目标，保持界面响应、控制内存和让错误可定位才是目标。

## 你现在能做什么

- 解释同步计算为什么会阻塞事件循环，并判断何时需要 Isolate。
- 用 `Isolate.spawn` 和 `ReceivePort`/`SendPort` 发送和接收消息。
- 建立双向通信，并在结束时关闭端口、结束 Isolate。
- 用 `Isolate.run` 执行一次性重计算，理解闭包捕获限制。
- 判断对象和函数是否可发送，用 `TransferableTypedData` 转移大块字节。
- 区分 Dart VM 的 Isolate 与浏览器 Web Worker 的平台边界。
- 用事件循环、Future 和 Isolate 的分工判断一段任务该放在哪一层。
- 给常驻 Worker 设计请求 ID、错误回复、超时和关闭协议。

## 参考资料

- [Dart 官方文档：Isolate 与并发](https://dart.dev/language/concurrency)
- [Dart 官方文档：dart:isolate](https://api.dart.dev/stable/dart-isolate/dart-isolate-library.html)
- [Dart 官方文档：TransferableTypedData](https://api.dart.dev/stable/dart-isolate/TransferableTypedData-class.html)
- [MDN：使用 Web Worker](https://developer.mozilla.org/zh-CN/docs/Web/API/Web_Workers_API/Using_web_workers)
