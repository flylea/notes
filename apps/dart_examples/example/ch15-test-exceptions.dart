import 'package:test/test.dart';

int parsePositive(String raw) {
  final value = int.parse(raw);
  if (value <= 0) {
    throw FormatException('必须大于 0');
  }
  return value;
}

void main() {
  test('合法输入返回整数', () {
    expect(parsePositive('3'), 3);
  });

  test('非数字抛出 FormatException', () {
    expect(() => parsePositive('x'), throwsFormatException);
  });

  test('非正数抛出 FormatException', () {
    expect(() => parsePositive('0'), throwsA(isA<FormatException>()));
  });
}
