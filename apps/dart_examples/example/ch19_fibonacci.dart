int fibonacci(int n) {
  if (n <= 1) return n;
  return fibonacci(n - 1) + fibonacci(n - 2);
}

void main() {
  var startTime = DateTime.now();
  var result = fibonacci(40);
  var elapsed = DateTime.now().difference(startTime);

  print('RUNOOB 斐波那契(40) = $result');
  print('耗时: ${elapsed.inMilliseconds}ms');
  print('（注意：在计算期间，主 Isolate 无法处理其他任务）');
}
