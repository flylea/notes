String describeType(Object value) => switch (value) {
  int() => '整数',
  double() => '小数',
  String() => '字符串',
  _ => '其他类型',
};

void main() {
  final targets = <String>['JIT', 'AOT', 'JavaScript', 'WebAssembly'];

  print(describeType(2.0));
  print(describeType(2));
  print('执行目标：${targets.join('、')}');
}
