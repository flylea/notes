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
