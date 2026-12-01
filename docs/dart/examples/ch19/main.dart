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

void worker(SendPort port) {
  port.send('工作完成');
}

Future<void> main() async {
  print(await sumTo(100000000));

  final receive = ReceivePort();
  await Isolate.spawn(worker, receive.sendPort);
  print('收到：${await receive.first}');
  receive.close();
}
