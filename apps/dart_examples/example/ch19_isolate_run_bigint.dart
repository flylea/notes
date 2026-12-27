import 'dart:isolate';

BigInt complexCalculation(int n) {
  var result = BigInt.zero;
  for (var i = 0; i < n; i++) {
    result += BigInt.from(i) * BigInt.from(i);
  }
  return result;
}

Future<void> main() async {
  print('开始计算...');

  final result = await Isolate.run(() => complexCalculation(10000000));
  print('RUNOOB 计算结果: $result');

  print('计算完成');
  print('（如果在主 Isolate 中直接计算，会阻塞其他操作）');
}
