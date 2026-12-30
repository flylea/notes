import 'package:test/test.dart';

class Counter {
  int value = 0;

  void add(int delta) => value += delta;
}

void main() {
  group('Counter', () {
    late Counter counter;

    setUp(() {
      counter = Counter();
    });

    tearDown(() {
      counter.add(-counter.value);
    });

    test('初始值为 0', () {
      expect(counter.value, 0);
    });

    test('累加多次', () {
      counter.add(2);
      counter.add(3);
      expect(counter.value, 5);
    });

    test('异步结果', () async {
      await Future<void>.delayed(const Duration(milliseconds: 5));
      expect(counter.value, 0);
    });
  });
}
