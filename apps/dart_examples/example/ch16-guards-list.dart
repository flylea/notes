String describeValue(Object? value) => switch (value) {
  final int number when number.isEven => '偶数：$number',
  final int number => '奇数：$number',
  final List<int> values when values.isEmpty => '空列表',
  [final first, ...final rest] => '首项：$first，其余：$rest',
  _ => '其他值',
};

void main() {
  for (final value in [
    4,
    3,
    <int>[],
    [1, 2, 3],
    'Dart',
  ]) {
    print(describeValue(value));
  }
}
