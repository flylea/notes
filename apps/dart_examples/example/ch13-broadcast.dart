import 'dart:async';

Future<void> main() async {
  final single = StreamController<int>();
  single.stream.listen(print);
  try {
    single.stream.listen(print);
  } on StateError catch (error) {
    print(error.message);
  }
  await single.close();

  final broadcast = StreamController<int>.broadcast();
  final first = <int>[];
  final second = <int>[];
  broadcast.stream.listen(first.add);
  broadcast.stream.listen(second.add);
  broadcast.add(7);
  broadcast.add(8);
  await broadcast.close();
  print(first);
  print(second);
}
