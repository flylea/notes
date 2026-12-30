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
