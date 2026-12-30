import 'package:test/test.dart';

int add(int left, int right) => left + right;

void main() {
  test('整数相加', () {
    expect(add(2, 3), equals(5));
    expect(add(-2, 3), equals(1));
  });

  test('字符串和集合匹配', () {
    expect('Dart 教程', contains('Dart'));
    expect([1, 2, 3], hasLength(3));
  });
}
