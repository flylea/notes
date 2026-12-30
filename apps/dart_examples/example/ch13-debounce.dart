import 'dart:async';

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
  final values = await debounce(
    Stream.fromIterable([1, 2]),
    const Duration(milliseconds: 5),
  ).toList();
  print(values);
}
