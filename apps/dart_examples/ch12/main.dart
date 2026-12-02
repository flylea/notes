import 'dart:async';

Future<String> fetchName() {
  return Future.delayed(
    const Duration(milliseconds: 300),
    () => '小明',
  );
}

Future<void> main() async {
  print('A');
  Future(() => print('B'));
  Future.microtask(() => print('C'));
  scheduleMicrotask(() => print('D'));
  print('E');

  final name = await fetchName();
  print('名字是 $name');

  final results = await Future.wait([
    fetchName(),
    Future.delayed(const Duration(milliseconds: 200), () => 18),
  ]);
  print(results);
}
