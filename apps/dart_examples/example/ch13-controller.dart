import 'dart:async';

Future<void> main() async {
  final controller = StreamController<int>();
  final received = <int>[];
  final finished = Completer<void>();

  controller.stream.listen(received.add, onDone: finished.complete);
  controller.add(10);
  controller.add(20);
  await controller.close();
  await finished.future;

  print(received);
}
