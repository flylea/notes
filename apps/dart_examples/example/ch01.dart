// 每个 Dart 程序都从 main 函数开始执行。
String greet(String name) => '你好，$name';

int add(int left, int right) {
  return left + right;
}

String describeType(Object value) {
  if (value is int) return '整数';
  if (value is double) return '小数';
  if (value is String) return '字符串';
  return '其他类型';
}

void main() {
  const name = '小明';
  final total = add(12, 30);

  print(greet(name));
  print('12 + 30 = $total');
  print(describeType(2.0));

  const targets = ['JIT', 'AOT', 'JavaScript', 'WebAssembly'];
  print('执行目标：${targets.join('、')}');
}
