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
