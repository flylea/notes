import 'dart:async';

Stream<int> countdown(int start) async* {
  for (var value = start; value > 0; value--) {
    await Future<void>.delayed(const Duration(milliseconds: 1));
    yield value;
  }
}

Stream<String> cleanLines(Stream<String> source) =>
    source.map((line) => line.trim()).where((line) => line.isNotEmpty);

Stream<int> debounce(Stream<int> source, Duration duration) {
  final controller = StreamController<int>();
  Timer? timer;
  var hasPending = false;
  late int last;

  source.listen(
    (value) {
      last = value;
      hasPending = true;
      timer?.cancel();
      timer = Timer(duration, () {
        hasPending = false;
        controller.add(value);
      });
    },
    onError: controller.addError,
    onDone: () {
      timer?.cancel();
      timer = Timer(duration, () {
        if (hasPending) controller.add(last);
        controller.close();
      });
    },
  );

  return controller.stream;
}

Future<void> main() async {
  print(await countdown(3).toList());
  print(await cleanLines(Stream.fromIterable([' a ', '', 'b'])).toList());
  print(
    await debounce(
      Stream.fromIterable([1, 2]),
      const Duration(milliseconds: 5),
    ).toList(),
  );

  final oddNumbers = <int>[];
  await for (final value in Stream.fromIterable([1, 2, 3, 4])) {
    if (value.isOdd) oddNumbers.add(value);
  }
  print(oddNumbers);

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
