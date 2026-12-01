# 19 Isolate 与并发

> 前置：[18 扩展方法与扩展类型](18-扩展方法与扩展类型.md) ｜ 下一章：[20 类型系统深入](20-类型系统深入.md) ｜ 代码：`docs/dart/examples/ch19`

## 异步不等于并行

第 12 章说过，`async/await` 让任务交替执行，但它们仍在同一个线程。一个 500 毫秒的循环，照样会把界面卡住 500 毫秒。

要真正用上多核，得开 Isolate。

![Isolate 不共享内存](assets/images/ch19-isolate.png)

图 19-1 主 Isolate 与工作 Isolate 的消息传递（自绘）

## Isolate 的规则

- 每个 Isolate 有自己的堆和事件循环。
- Isolate 之间不共享可变内存。
- 只能通过 `SendPort` 发消息，消息会被复制。
- 主 Isolate 负责 UI，工作 Isolate 负责计算。

复制意味着大对象传输有成本。传 10 MB 的 `Uint8List`，会复制 10 MB。Dart 提供了 `TransferableTypedData` 做零拷贝转移。

## Isolate.run

一次性计算，用 `Isolate.run` 最省事：

```dart
// Dart 3.14
import 'dart:isolate';

Future<int> sumTo(int limit) {
  return Isolate.run(() {
    var total = 0;
    for (var i = 1; i <= limit; i++) {
      total += i;
    }
    return total;
  });
}

Future<void> main() async {
  final started = DateTime.now();
  final result = await sumTo(100000000);
  print('$result，用时 ${DateTime.now().difference(started).inMilliseconds}ms');
}
```

闭包会被序列化到新 Isolate。闭包捕获的变量必须可发送，不能是打开的文件、Socket、`ReceivePort` 等。

### Flutter 里的 compute

Flutter 提供 `compute`，是 `Isolate.run` 的封装：

```dart
// Flutter 3.50
final result = await compute(_parseLargeJson, rawText);
```

顶层函数或静态函数才能作为入口，闭包在部分平台有限制。

## 双向通信

需要持续通信时，用 `ReceivePort` 和 `SendPort`：

```dart
// Dart 3.14
import 'dart:isolate';

Future<void> main() async {
  final receive = ReceivePort();
  await Isolate.spawn(_worker, receive.sendPort);

  final first = await receive.first;
  print('收到：$first');
  receive.close();
}

void _worker(SendPort port) {
  port.send('工作完成');
}
```

`receive.first` 取第一条消息并自动取消订阅。要持续接收，用 `await for`：

```dart
await for (final message in receive) {
  print(message);
}
```

### 双向端口

工作 Isolate 需要回传多条消息时，把自己的 `SendPort` 发回去：

```dart
// Dart 3.14
void _worker(SendPort reply) {
  for (var i = 1; i <= 3; i++) {
    reply.send(i);
  }
  reply.send(null);
}
```

调用方根据结束标记关闭端口。生产代码里更推荐用 `Stream` 封装，避免手工管理标记。

### 什么能发，什么不能发

Dart 2.15 之后，同一个 Isolate group 内的普通对象可以直接发送，框架会自动深拷贝。能发的：

- `null`、`bool`、数字、`String`、`Type`。
- 由上面这些组成的 `List`、`Map`、`Set`、Record。
- `SendPort`、`Capability`、`TransferableTypedData`。
- 你自己写的类实例，只要字段都是可发送的。

不能发的，都是带原生资源的东西：

- `ReceivePort`（只能发它的 `SendPort`）。
- `DynamicLibrary`、`Pointer`、`NativeCallable`。
- `RandomAccessFile`、Socket 这类打开着的句柄。
- 持有上述对象的容器。

一条容易忽略的规则：同一条消息里的共享引用会被保留，跨消息不会。

```dart
// Dart 3.14
final shared = [1, 2];
port.send([shared, shared]); // 收到后两个元素是同一个 List
```

两条消息各发一次，接收方拿到两个互不相干的副本。别指望用对象身份跨消息做缓存。

### Isolate.exit：省掉最后一次拷贝

工作 Isolate 算完就结束时，最划算的写法是 `Isolate.exit`：

```dart
// Dart 3.14
import 'dart:isolate';

Future<List<int>> parseInBackground(List<int> input) async {
  final result = ReceivePort();
  await Isolate.spawn(_parse, [result.sendPort, input]);
  return await result.first as List<int>;
}

void _parse(List<Object> args) {
  final reply = args[0] as SendPort;
  final input = args[1] as List<int>;
  final output = input.map((value) => value * 2).toList();
  Isolate.exit(reply, output);
}
```

`Isolate.exit` 把结果交给父 Isolate 后立刻终止自己。同一个 group 内，它可以把结果的所有权直接转过去，不必复制。`Isolate.run` 内部就是这么做的。

对比一下：先 `send` 再自然退出，结果要复制一遍；`exit` 省掉这一步。大数据量时差别很明显。

### spawn 的参数

`Isolate.spawn` 除了入口和消息，还有几个实用参数：

| 参数 | 作用 |
| --- | --- |
| `debugName` | 在 DevTools 和日志里标识这个 Isolate |
| `errorsAreFatal` | 默认 `true`，未捕获异常会终止 Isolate |
| `onError` | 接收错误的端口，配合 `errorsAreFatal: false` 使用 |
| `onExit` | Isolate 结束时收到一条消息 |
| `paused` | 创建后先暂停，等父 Isolate 调用 `resume` |

`errorsAreFatal: false` 不会让异常消失，只是不让它杀死 Isolate。错误仍然要通过 `onError` 端口取出来，否则就是静默失败。

### 请求-响应协议

只发不收、只收不发都不够用。真实场景是“发一个任务，等一个结果”，而且可能并发多个任务。这时需要一个带 ID 的协议：

```dart
// Dart 3.14
import 'dart:async';
import 'dart:isolate';

class Worker {
  Worker._(this._toWorker, this._replies, this._isolate);

  final SendPort _toWorker;
  final ReceivePort _replies;
  final Isolate _isolate;
  final _pending = <int, Completer<String>>{};
  var _nextId = 0;
  var _closed = false;

  static Future<Worker> start() async {
    final ready = ReceivePort();
    final replies = ReceivePort();

    final isolate = await Isolate.spawn(
      _workerMain,
      [ready.sendPort, replies.sendPort],
      debugName: 'text-worker',
      onExit: replies.sendPort,
    );

    final toWorker = await ready.first as SendPort;
    ready.close();

    final worker = Worker._(toWorker, replies, isolate);
    replies.listen(worker._handleMessage);
    return worker;
  }

  Future<String> uppercase(String input) {
    if (_closed) return Future.error(StateError('Worker 已关闭'));
    final id = _nextId++;
    final completer = Completer<String>();
    _pending[id] = completer;
    _toWorker.send((id, input));
    return completer.future;
  }

  void _handleMessage(Object? message) {
    if (message == null) {
      _closed = true;
      for (final completer in _pending.values) {
        completer.completeError(StateError('Worker 意外退出'));
      }
      _pending.clear();
      return;
    }
    final (id, result) = message as (int, String);
    _pending.remove(id)?.complete(result);
  }

  Future<void> close() async {
    if (_closed) return;
    _closed = true;
    for (final completer in _pending.values) {
      completer.completeError(StateError('Worker 已关闭'));
    }
    _pending.clear();
    _replies.close();
    _isolate.kill(priority: Isolate.immediate);
  }
}

void _workerMain(List<SendPort> ports) {
  final ready = ports[0];
  final replies = ports[1];
  final inbox = ReceivePort();
  ready.send(inbox.sendPort);
  inbox.listen((message) {
    final (id, text) = message as (int, String);
    replies.send((id, text.toUpperCase()));
  });
}
```

拆开看，握手只有三步：

1. 主 Isolate 建两个端口，把 `SendPort` 通过 `spawn` 的消息传进去。
2. 工作 Isolate 建自己的 `inbox`，把 `inbox.sendPort` 发回 `ready` 端口。
3. 双方开始按 `(id, 内容)` 收发，ID 负责对号入座。

`onExit: replies.sendPort` 是关键的一行。工作 Isolate 因为未捕获异常死掉时，这个端口会收到 `null`，`_handleMessage` 把所有挂起的请求以错误完成。没有这行，调用方的 `await` 会永久卡住。

这套协议解决三件事：

- 并发请求不会串结果，ID 唯一对应。
- 调用方拿到的是 `Future`，可以 `await`，也可以 `Future.wait`。
- Worker 退出时，未完成的请求收到错误，而不是无声挂起。

一个副作用：工作 Isolate 里的未捕获异常仍然会打到 stderr。想接管它，再传一个 `onError` 端口，把错误包装成响应发回去。

## 消息是复制的

`SendPort.send` 会把整个对象图复制一份。成本取决于数据量和嵌套深度，不是取决于消息条数。

发一个包含一万个对象的列表，复制一次；发一万条各含一个对象的消息，复制一万次，还要加上一万次调度。批量发送通常更划算。

同一个消息内部的共享引用会保留：

```dart
// Dart 3.14
final shared = [1, 2];
port.send([shared, shared]);
```

接收方拿到的两个元素指向同一个列表。分成两条消息发，就是两份独立副本。复制是按“这一次 send”做的，不跨消息去重。

同一个 `SendPort` 上的消息按发送顺序到达。多个生产者往同一个端口发，顺序就不确定了。需要全局顺序时，在应用层加序号。

复制也意味着大对象要谨慎。10 MB 的 `Uint8List` 发两次就是 20 MB 的复制和两份内存。能转移就用 `TransferableTypedData`，能分批就分批。

## static 变量不共享

每个 Isolate 有独立的堆，也有独立的顶层变量和静态变量。

```dart
// Dart 3.14
var counter = 0;

Future<void> main() async {
  counter = 1;

  final value = await Isolate.run(() {
    return counter; // 0，不是 1
  });

  print(value);
}
```

工作 Isolate 里，`counter` 是另一份，懒初始化后仍是 0。它看不到主 Isolate 的赋值。

这条规则影响很大：

- 配置、token、数据库连接不能靠全局变量传给 Isolate，必须作为消息显式传入。
- 单例在每个 Isolate 里各有一份，不是跨线程共享的缓存。
- 懒加载的静态字段会在每个 Isolate 里各初始化一次，初始化成本要算进去。

反过来说，这也省掉了锁。Isolate 内部访问自己的静态变量没有竞态，因为只有它在跑。

## 常驻 Worker 的生命周期

一次性任务用 `Isolate.run`。高频小任务用常驻 Worker，但要管好四件事：启动、健康、重启、关闭。

启动阶段完成握手：父 Isolate 发 `SendPort`，子 Isolate 回自己的 `SendPort`。握手超时要失败，不能无限等。

健康检查可以靠心跳。父端定期发一个 ping，超过两个周期没回，就认为卡死：

```dart
// Dart 3.14
Timer.periodic(const Duration(seconds: 5), (timer) {
  if (_awaitingPong) {
    _restart();
    return;
  }
  _awaitingPong = true;
  _toWorker.send('ping');
});
```

重启要有退避。Worker 因为数据问题一启动就崩，立刻重启会变成死循环。按 1 秒、2 秒、4 秒递增，超过次数就停掉并上报。

关闭分三步：

1. 停止接受新任务。
2. 等在途任务完成，或者给一个截止时间。
3. `kill` 掉 Isolate，关闭端口。

顺序反了，调用方会拿到一堆“端口已关闭”的错误。关闭也要幂等，重复调用不能抛。

## 什么时候该用

| 任务 | 是否用 Isolate |
| --- | --- |
| 网络请求 | 否，I/O 本身是异步的 |
| 读小文件 | 否 |
| 解析 5 MB JSON | 是 |
| 图片解码、压缩 | 是 |
| 加密、哈希大文件 | 是 |
| 复杂排序、统计 | 是 |

判断标准：任务是否长时间占用 CPU。占用超过一帧（16 毫秒），就该考虑挪走。

## 用 Isolate 做 map-reduce

一大块数据可以切成几份，分别计算，再合并：

```dart
// Dart 3.14
import 'dart:isolate';
import 'dart:math';

Future<int> parallelSum(List<int> values, {int chunks = 4}) async {
  if (values.isEmpty) return 0;

  final size = max(1, (values.length / chunks).ceil());
  final parts = <Future<int>>[];

  for (var start = 0; start < values.length; start += size) {
    final end = min(start + size, values.length);
    final part = values.sublist(start, end);
    parts.add(Isolate.run(() => part.fold<int>(0, (a, b) => a + b)));
  }

  final results = await Future.wait(parts);
  return results.fold(0, (a, b) => a + b);
}
```

切得太碎，启动和复制开销超过计算；切得太粗，用不满多核。经验值是每份至少几毫秒的计算量，块数接近核心数，再根据测量调整。

`sublist` 本身会复制一份。数据很大时，这一步的成本要算进去。可以改成传索引区间，让工作 Isolate 自己从原列表切片，但原列表还是要复制过去。

一个分片失败，`Future.wait` 整体失败。已经跑完的分片结果会被丢弃，其他分片也不会自动取消。需要部分成功时，让每个分片返回 `Result`，最后统一汇总。

## 取消与超时

`Future.timeout` 只让等待提前结束，Isolate 还在跑：

```dart
// Dart 3.14
try {
  await Isolate.run(heavyTask).timeout(const Duration(seconds: 2));
} on TimeoutException {
  print('调用方不等了，但任务还在烧 CPU');
}
```

要真正停止，必须拿到 `Isolate` 句柄：

```dart
// Dart 3.14
final isolate = await Isolate.spawn(worker, port.sendPort);
// ...
isolate.kill(priority: Isolate.immediate);
```

`Isolate.run` 不暴露句柄，所以它不适合需要取消的任务。需要取消就自己 `spawn`，把句柄存起来。

`kill` 是硬终止。正在执行的代码不会收到通知，`finally` 也不保证执行。不要依赖它关闭文件、提交事务、释放锁。外部资源要由父 Isolate 管理，或者在协议层做补偿。

`priority: Isolate.beforeNextEvent` 会等当前事件处理完再终止，给清理留一点机会；`immediate` 更果断。选择取决于任务是否能安全中断。

协作式取消需要任务自己检查标志：

```dart
// Dart 3.14
var cancelled = false;
ReceivePort()..listen((_) => cancelled = true);

while (hasMore) {
  if (cancelled) break;
  doChunk();
  await Future<void>.delayed(Duration.zero);
}
```

但紧循环不处理消息，标志也收不到。要么定期 `await Future.delayed(Duration.zero)` 让出事件循环，要么直接用 `kill`。

## 错误不会自动传回来

`Isolate.spawn` 启动的 Isolate 抛异常，父 Isolate 收不到：

```dart
// Dart 3.14
final errors = ReceivePort();
await Isolate.spawn(
  worker,
  receive.sendPort,
  onError: errors.sendPort,
  onExit: errors.sendPort,
);
```

要显式传 `onError` 和 `onExit` 端口，否则失败是静默的。`Isolate.run` 简单在这里：它把异常包进返回的 Future，`await` 时能直接 `catch`。

## 零拷贝转移

大块二进制数据默认会被复制。用 `TransferableTypedData` 转移所有权：

```dart
// Dart 3.14
final data = TransferableTypedData.fromList([bytes]);
final result = await Isolate.run(() {
  final view = data.materialize().asUint8List();
  return view.length;
});
```

转移后原 Isolate 不能再使用这份数据。它适合图片、音视频、压缩包这类大块内存。

## Flutter 里的后台 Isolate

`compute` 是最简单的入口：

```dart
// Flutter 3.50
final parsed = await compute(parseLargeJson, rawText);
```

入口必须是顶层函数或静态方法。它不能捕获 `BuildContext`，也不能直接调用平台通道。

Web 上 `compute` 不会开新线程，而是在当前事件循环里执行。用它做重计算，页面照样卡。Web 端的并行要靠 Web Worker，或者把任务切片、主动让出。

需要在新 Isolate 里调用插件（平台通道）时，先初始化消息通道：

```dart
// Flutter 3.50
import 'dart:isolate';
import 'dart:ui' show RootIsolateToken;
import 'package:flutter/services.dart';

Future<String?> _cacheDir(RootIsolateToken token) async {
  BackgroundIsolateBinaryMessenger.ensureInitialized(token);
  return MethodChannel('app/files').invokeMethod<String>('cacheDir');
}

Future<void> loadInBackground() async {
  final token = RootIsolateToken.instance!;
  final dir = await Isolate.run(() => _cacheDir(token));
  print(dir);
}
```

`RootIsolateToken` 只能在主 Isolate 取到，必须显式传给工作 Isolate。`BackgroundIsolateBinaryMessenger.ensureInitialized` 每个工作 Isolate 调用一次。

不是所有插件都支持后台调用。很多插件内部假设自己在主线程，或者依赖 `BuildContext`、Activity。用之前看插件文档，必要时把平台调用留在主 Isolate，只把纯计算挪走。

## Isolate 池

每个 Isolate 都有启动成本。频繁处理小任务时，维护一个池：

```text
任务队列 → 空闲 Isolate → 结果队列 → 下一个任务
```

池的大小通常等于 CPU 核心数。核心数用 `Platform.numberOfProcessors` 获取，不要硬编码。

自己写池要处理空闲回收、任务排队、异常隔离，容易出错。用 `package:pool` 限制并发数就够：

```dart
// Dart 3.14，依赖 pool
import 'dart:isolate';
import 'dart:io';
import 'package:pool/pool.dart';

Future<List<int>> parseAll(List<String> inputs) async {
  final pool = Pool(Platform.numberOfProcessors);
  try {
    return await Future.wait(
      inputs.map(
        (input) => pool.withResource(
          () => Isolate.run(() => input.length),
        ),
      ),
    );
  } finally {
    await pool.close();
  }
}
```

注意这里仍然是一任务一 Isolate，池只限制同时存在多少个。任务量大且单个任务很小时，应该改成“常驻 Worker + 队列”，省掉反复启动。

### 背压要自己做

`SendPort` 没有容量上限。生产速度大于消费速度时，消息会在接收方堆积，内存一路涨到 OOM。

控制方法很简单：限制在途请求数。

```dart
// Dart 3.14
final inFlight = <Future<void>>{};

void submit(String task) {
  final future = runTask(task);
  inFlight.add(future);
  future.whenComplete(() => inFlight.remove(future));
}

Future<void> drain() async {
  while (inFlight.isNotEmpty) {
    await Future.wait(inFlight.toList());
  }
}
```

生产代码里给 `inFlight.length` 设个上限（比如核心数的两倍），到上限就 `await`。这就是最小的背压。

## 启动成本和内存

Isolate 不便宜。桌面端启动一个大约在毫秒级，移动端更慢；每个 Isolate 还有独立堆，基础内存按 MB 算。

几条经验值，具体数字以本机测量为准：

- 单次任务超过几毫秒，才值得开 Isolate。
- 一次 `Isolate.run` 处理一批数据，比循环里跑一千次划算。
- 常驻 Worker 适合高频小任务，但要自己管生命周期。
- 同时存活的 Isolate 数量不要超过核心数太多，内存会先撑不住。

测量方法：

```dart
// Dart 3.14
final stopwatch = Stopwatch()..start();
await Isolate.run(() => 42);
print('spawn 开销：${stopwatch.elapsedMicroseconds}us');
```

先量再优化。很多“以为很慢”的代码，其实是同步 I/O 或界面重建，不是 CPU。

### Web 上没有 Isolate

`dart:isolate` 在 Web 平台不可用。Flutter Web 的 `compute` 会退化成主线程同步执行，写了也不会变快。

Web 端真要并行，只能靠 Web Worker，通过 `package:web` 和 JS interop 自己接。这也是为什么重计算功能在 Web 上通常降级处理：分片、让出事件循环，或者干脆限制数据量。

## 内存与 GC

每个 Isolate 有独立的堆和垃圾回收器。一个 Isolate 里的对象，不会因为另一个 Isolate 还引用着就不能回收。

这带来两个直接后果：

- 同一份数据在两个 Isolate 里各有一份，内存翻倍。大对象传输前先算内存账。
- 一个 Isolate 的 GC 停顿不影响另一个。主 Isolate 的 UI 不会因为工作 Isolate 在回收而掉帧。

Isolate group 共享代码、常量、类型信息，但不共享堆上的可变对象。常量字符串、编译后的代码只有一份，实例各有一份。

`TransferableTypedData` 转移所有权后，原 Isolate 不能再访问。它不是“共享”，是“搬家”。搬家期间只有一方能读写，所以不需要锁。

移动端的内存上限比桌面紧。同时开八个 Isolate，每个都加载一份大列表，很容易被系统杀掉。池的大小按核心数和内存预算一起定，不要只看 CPU。

测量内存用系统工具或 DevTools 的 Memory 面板，看整个进程的 RSS，不要只看单个 Isolate 的堆。

堆分开不等于进程隔离。一个 Isolate 把内存吃光，整个进程还是会被系统杀掉。

## 测试与调试 Isolate

把计算逻辑抽成纯函数，测试就不需要真的开 Isolate：

```dart
// Dart 3.14
int countPrimes(int limit) {
  var count = 0;
  for (var n = 2; n <= limit; n++) {
    if (_isPrime(n)) count++;
  }
  return count;
}

Future<int> countPrimesAsync(int limit) {
  return Isolate.run(() => countPrimes(limit));
}
```

`countPrimes` 直接单测，覆盖边界和小数据；`countPrimesAsync` 只测“能跑通、结果一致、错误能传回”，不要断言具体耗时。

```dart
// Dart 3.14
test('后台计算和前台一致', () async {
  final expected = countPrimes(1000);
  final actual = await countPrimesAsync(1000);
  expect(actual, expected);
});
```

耗时断言在 CI 上必然不稳定。要测性能，用 benchmark，记录趋势，不要把它塞进单元测试。

所有等待 Isolate 的测试都加 timeout，失败时能快速退出，而不是拖住整个 CI。

给 `Isolate.spawn` 加 `debugName`，日志和 DevTools 里能区分是哪个 Worker：

```dart
// Dart 3.14
await Isolate.spawn(
  _worker,
  port.sendPort,
  debugName: 'image-decoder',
);
```

调试卡死时，先看端口有没有关闭、消息有没有发出、`await` 的 Future 有没有完成。Isolate 的问题大多不是计算错，而是协议漏了一条消息。

## 一个批量处理流程

把“读文件、分片、并行解析、按序合并、上报进度”串起来：

```dart
// Dart 3.14
import 'dart:isolate';

Future<List<String>> parseLines(List<String> lines, {int workers = 4}) async {
  if (lines.isEmpty) return [];

  final size = (lines.length / workers).ceil();
  final futures = <Future<List<String>>>[];

  for (var start = 0; start < lines.length; start += size) {
    final end = start + size < lines.length ? start + size : lines.length;
    final chunk = lines.sublist(start, end);
    futures.add(Isolate.run(() => chunk.map(_parseLine).toList()));
  }

  final parts = await Future.wait(futures);
  return [for (final part in parts) ...part];
}
```

`Future.wait` 保持输入顺序，`parts` 的顺序和分片顺序一致，展开后就是原始顺序。工作 Isolate 内部怎么并行，不影响这个结果。

进度上报需要额外端口。父 Isolate 建一个 `ReceivePort`，把 `SendPort` 传给每个 Worker，Worker 每完成一片就 `send((done, total))`。父端维护计数，更新 UI。

错误处理要决定策略：

- 任一片失败就整体失败：简单，适合数据必须完整的场景。
- 跳过坏片继续：适合日志、导入，最后汇总失败条数。
- 重试坏片：适合网络或临时资源问题，不适合格式错误。

批量任务不要一次把所有分片都发出去。分片数远大于 Worker 数时，用信号量或队列控制并发，避免内存里堆着几百个待处理的 Future。

## 什么时候不要用 Isolate

下面这些情况，开 Isolate 只会更慢、更复杂：

- 任务只有几毫秒。启动和复制的开销超过计算本身。
- 任务是 I/O 等待。异步 I/O 已经能让出线程，不需要额外 Isolate。
- 需要频繁读写共享状态。消息复制和同步协议会把代码变复杂。
- 需要访问 UI、`BuildContext`、插件主线程 API。
- 运行在 Web。`dart:isolate` 不可用，`compute` 也退化成主线程。
- 只是想把代码“看起来并发”。先把同步逻辑写对，再谈并行。

判断标准很实际：先用 DevTools 测量主线程卡了多久。超过一帧，再考虑 Isolate；没超过，优先优化算法和减少重建。

Isolate 不是线程池，不要按任务数无限制 spawn。调试时先跑单线程版本，确认算法正确，再切 Isolate；否则并发会把 bug 藏得更深。

## 三种并发模型

| 模型 | 共享内存 | 通信 | 典型问题 |
| --- | --- | --- | --- |
| 线程 | 是 | 共享变量 + 锁 | 数据竞争、死锁 |
| Isolate | 否 | 消息复制 | 复制成本、协议复杂 |
| 异步 Future | 单线程内交替 | 回调 / await | 事件循环被占满 |

Isolate 更像 Actor：每个 Actor 有自己的状态，彼此只发消息。没有共享内存，就没有数据竞争，也不需要锁。

代价是“共享”变贵。一个缓存想在多个 Worker 之间复用，不能直接传引用，要么复制，要么放到一个专门的管理者 Isolate 里，所有读写都走消息。

JavaScript 的 Web Worker 类似，但 Isolate 有几个差别：

- Isolate 有自己的事件循环和微任务队列，和主 Isolate 完全独立。
- Dart 的消息可以是自定义类实例，框架做深拷贝；JS 用结构化克隆，类会丢原型。
- Dart 提供 `TransferableTypedData` 做零拷贝转移。

进程比 Isolate 更重：独立地址空间、独立运行时，崩溃隔离更彻底，但启动和通信成本更高。需要强隔离（比如执行不可信代码）才用进程。

## Isolate 与数据库、文件

数据库连接不能跨 Isolate 共享。每个 Worker 要自己打开连接，用完自己关闭。

SQLite 尤其要注意。多个 Isolate 同时写同一个库，会触发锁冲突，甚至 `database is locked`。常见做法：

- 只用一个写 Worker，所有写操作排队。
- 读操作各自开连接，开启 WAL 模式，允许并发读。
- 不要传 `Database` 对象，传路径，让 Worker 自己打开。

文件也一样。`File` 对象通常只包含路径，可以发送；`RandomAccessFile` 持有系统句柄，不能发送。两个 Isolate 同时写同一个文件，内容会交错，除非用文件锁或者只让一个 Worker 写。

插件的偏好存储、Keychain、SharedPreferences 大多依赖平台通道。后台 Isolate 里用它们，要先初始化 `BackgroundIsolateBinaryMessenger`，并且确认插件支持后台线程。

原则：I/O 资源的所有权归一个 Isolate。其他 Isolate 通过消息请求，不要各自去抢同一个句柄。

## 常见错误

### 捕获不可发送的对象

```dart
// 运行时错误
final file = File('data.txt').openSync();
await Isolate.run(() => file.lengthSync());
```

`RandomAccessFile` 持有系统文件句柄，不能跨 Isolate。`File` 对象本身只存路径，可以发；但打开后的句柄不行。传路径字符串，在工作 Isolate 里重新打开。

### 频繁创建 Isolate

每个 Isolate 都有启动成本。循环里 `Isolate.run` 一千次，开销比计算还大。批量处理一次，或者用 Isolate 池。

### 以为改的是同一个对象

```dart
final list = [1, 2, 3];
await Isolate.run(() {
  list.add(4); // 改的是副本
});
print(list.length); // 3
```

消息是复制的。要拿结果，必须 `return` 回来。

### 在 Isolate 里操作 UI

工作 Isolate 没有 `BuildContext`，不能调用 `setState`。计算结果通过消息回到主 Isolate，再由主 Isolate 更新界面。

### 发送 ReceivePort

```dart
// 运行时错误
port.send(receivePort);
```

能跨 Isolate 发送的是 `SendPort`，不是 `ReceivePort`。接收方要回信，先把自己的 `SendPort` 发过去。

### 端口没关，Isolate 不退出

```dart
final port = ReceivePort();
// 用完忘了 port.close()
```

打开的 `ReceivePort` 会让 Isolate 保持存活。任务结束、页面销毁、Worker 关闭时，都要显式 `close()`。

### 在没有消息的端口上等 first

```dart
final value = await receive.first; // 永远不完成
```

发送方没发、发错端口、或者已经退出，`first` 都会一直等。生产代码要加超时，并在超时后检查 Worker 状态。

### 闭包不小心捕获大对象

```dart
// 可能把整个 this 复制过去
Isolate.run(() => parse(this.state));
```

闭包捕获的每个变量都会被复制。`this` 会带上所有字段，包括不可发送的资源。进闭包前只取需要的局部变量，别把整个对象带进去。

### 以为 spawn 的异常会自动出现

`Isolate.spawn` 默认 `errorsAreFatal: true`，未捕获异常会杀死 Isolate，但父 Isolate 不一定知道。传 `onError` 和 `onExit` 端口，才能把失败变成可处理的信号。

## 练习

1. 用 `Isolate.run` 计算 1 到 1000 万的素数个数，对比主线程耗时。
2. 用 `ReceivePort` 起一个工作 Isolate，连续发送三个数字的平方。
3. 把一张大图的解码放进 `compute`，观察滚动是否还卡顿（需要 Flutter 环境）。

## 检查点

```bash
cd docs/dart/examples/ch19
dart analyze
dart run main.dart
```

预期：

```text
No issues found!
5000000050000000
收到：工作完成
```

耗时因机器而异。重点是主线程没有被计算阻塞。

如果后台版本和主线程耗时差不多，说明任务太小，启动成本抵消了并行收益。把分片调大，或者干脆留在主线程。

先确认结果对不对，再比较耗时。顺序反了，优化的是一个错误答案。
