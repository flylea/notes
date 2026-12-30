void main() {
  final stream = Stream<int>.fromIterable([1, 2, 3]);

  stream.listen((value) => print('收到：$value'), onDone: () => print('结束'));
}
