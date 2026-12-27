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
