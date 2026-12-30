import 'dart:async';

int fibonacci(int n) {
  if (n <= 1) return n;
  return fibonacci(n - 1) + fibonacci(n - 2);
}

Future<void> main() async {
  final timer = Future<void>.delayed(
    const Duration(milliseconds: 1),
    () => print('定时器回调'),
  );

  print('同步计算开始');
  print('fibonacci(30) = ${fibonacci(30)}');
  print('同步计算结束');
  await timer;
}
