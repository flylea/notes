import 'dart:async';

Stream<int> countdown(int start) async* {
  for (var value = start; value > 0; value--) {
    yield value;
  }
}

Stream<String> trimLines(Stream<String> source) =>
    source.map((line) => line.trim()).where((line) => line.isNotEmpty);

Future<List<T>> collect<T>(Stream<T> stream) => stream.toList();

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
