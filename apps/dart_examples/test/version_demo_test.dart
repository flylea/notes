import 'package:dart_examples/dart_examples.dart';
import 'package:test/test.dart';

void main() {
  group('Version', () {
    test('解析三段版本', () {
      final version = Version.parse('3.14.1');
      expect(version.minor, 14);
      expect(version.toString(), '3.14.1');
    });

    test('caret 不跨主版本', () {
      final minimum = Version.parse('3.14.0');
      expect(compatibleWithCaret(const Version(3, 14, 1), minimum), isTrue);
      expect(compatibleWithCaret(const Version(4, 0, 0), minimum), isFalse);
    });

    test('选择候选列表中的第一个版本', () {
      expect(
        cheapestResolution({
          'http': ['1.6.0', '2.0.0'],
        }),
        ['http:1.6.0'],
      );
    });
  });
}
