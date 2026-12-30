import 'package:test/test.dart';

void main() {
  test('各种断言示例', () {
    expect(2 + 2, equals(4));

    expect('hello'.contains('h'), isTrue);
    expect(''.isEmpty, isTrue);

    String? name;
    expect(name, isNull);
    name = 'demo';
    expect(name, isNotNull);

    expect('demo', isA<String>());
    expect(42, isA<int>());

    expect([1, 2, 3], contains(2));
    expect('Hello, demo!', contains('demo'));

    expect([1, 2, 3], hasLength(3));
    expect('Dart', hasLength(4));

    expect(100, greaterThan(50));
    expect(30, lessThan(60));
    expect(75, greaterThanOrEqualTo(60));

    expect(0.1 + 0.2, closeTo(0.3, 0.001));

    expect([1, 2], isNotEmpty);
    expect([1, 2, 3], equals([1, 2, 3]));

    var user = {'name': 'demo', 'age': 10};
    expect(user, containsPair('name', 'demo'));
    expect(user.keys, contains('age'));
  });
}
