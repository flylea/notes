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
