import 'package:test/test.dart';

int divide(int a, int b) {
  if (b == 0) throw ArgumentError('除数不能为 0');
  return a ~/ b;
}

void main() {
  test('divide() 除零应该抛出异常', () {
    // ArgumentError 属于 Error，不属于 Exception
    expect(() => divide(10, 0), throwsA(isA<ArgumentError>()));

    // 验证抛出特定类型的错误
    expect(() => divide(10, 0), throwsArgumentError);

    // 验证错误消息
    expect(
      () => divide(10, 0),
      throwsA(predicate((e) => e is ArgumentError && e.message.contains('除数'))),
    );
  });

  test('divide() 正常情况不抛异常', () {
    expect(() => divide(10, 2), returnsNormally);
    expect(divide(10, 2), equals(5));
  });
}
