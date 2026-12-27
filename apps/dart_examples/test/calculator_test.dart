import 'package:dart_examples/calculator.dart';
import 'package:test/test.dart';

void main() {
  var calculator = Calculator();

  test('add() 两个正数相加', () {
    var result = calculator.add(3, 5);
    expect(result, equals(8));
  });

  test('add() 包含负数相加', () {
    expect(calculator.add(-3, 5), equals(2));
    expect(calculator.add(-3, -5), equals(-8));
  });

  test('subtract() 减法运算', () {
    expect(calculator.subtract(10, 3), equals(7));
  });

  test('multiply() 乘法运算', () {
    expect(calculator.multiply(4, 5), equals(20));
    expect(calculator.multiply(100, 0), equals(0));
  });

  test('divide() 正常除法', () {
    expect(calculator.divide(10, 2), equals(5.0));
    expect(calculator.divide(7, 2), equals(3.5));
  });

  test('isEven() 偶数判断', () {
    expect(calculator.isEven(4), isTrue);
    expect(calculator.isEven(5), isFalse);
  });
}
