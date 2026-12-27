import 'dart:isolate';

int complexCalculation(int n) {
  int result = 0;
  for (int i = 0; i < n; i++) {
    result += i * i;
  }
  return result;
}

Future<void> main() async {
  print('开始计算...');

  var result = await Isolate.run(() => complexCalculation(10000000));
  print('RUNOOB 计算结果: $result');

  print('计算完成');
  print('（如果在主 Isolate 中直接计算，会阻塞其他操作）');
}
