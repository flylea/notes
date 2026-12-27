import 'dart:async';
import 'dart:isolate';

Future<int> sumInIsolate(List<int> values) => Isolate.run<int>(() {
  var total = 0;
  for (final value in values) {
    total += value;
  }
  return total;
});

void echoEntry(List<Object> args) {
  final sendPort = args[0] as SendPort;
  sendPort.send('echo:${args[1]}');
}

Future<String> pingPong(String message) async {
  final receivePort = ReceivePort();
  final isolate = await Isolate.spawn(echoEntry, [
    receivePort.sendPort,
    message,
  ]);
  try {
    final reply = await receivePort.first;
    return '$reply';
  } finally {
    receivePort.close();
    isolate.kill();
  }
}

Future<List<List<int>>> mapInPool(List<List<int>> batches) async {
  final futures = batches
      .map(
        (batch) => Isolate.run<List<int>>(
          () => batch.map((value) => value * 2).toList(),
        ),
      )
      .toList();
  return Future.wait(futures);
}

Future<void> main() async {
  print(await sumInIsolate([1, 2, 3]));
  print(await pingPong('你好'));
  print(
    await mapInPool([
      [1, 2],
      [3],
    ]),
  );
}
