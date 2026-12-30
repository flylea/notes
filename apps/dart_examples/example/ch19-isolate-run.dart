import 'dart:isolate';

int sumSquares(int limit) {
  var total = 0;
  for (var value = 1; value <= limit; value++) {
    total += value * value;
  }
  return total;
}

Future<void> main() async {
  print('开始计算');
  final result = await Isolate.run(() => sumSquares(1000));
  print('计算结果：$result');
}
