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
