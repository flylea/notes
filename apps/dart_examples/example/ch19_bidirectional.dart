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
