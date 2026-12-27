import 'package:test/test.dart';

class StringUtils {
  static String capitalize(String s) {
    if (s.isEmpty) return s;
    return s[0].toUpperCase() + s.substring(1);
  }

  static String reverse(String s) {
    return s.split('').reversed.join('');
  }

  static bool isPalindrome(String s) {
    var clean = s.toLowerCase().replaceAll(' ', '');
    return clean == reverse(clean);
  }

  static int countWords(String s) {
    if (s.trim().isEmpty) return 0;
    return s.trim().split(RegExp(r'\s+')).length;
  }
}

void main() {
  group('StringUtils', () {
    group('capitalize()', () {
      test('正常单词首字母大写', () {
        expect(StringUtils.capitalize('hello'), equals('Hello'));
      });

      test('已大写的单词不变', () {
        expect(StringUtils.capitalize('Hello'), equals('Hello'));
      });

      test('空字符串返回空字符串', () {
        expect(StringUtils.capitalize(''), equals(''));
      });

      test('单个字符', () {
        expect(StringUtils.capitalize('a'), equals('A'));
      });
    });

    group('reverse()', () {
      test('反转正常字符串', () {
        expect(StringUtils.reverse('RUNOOB'), equals('BOONUR'));
      });

      test('反转回文字符串不变', () {
        expect(StringUtils.reverse('aba'), equals('aba'));
      });

      test('空字符串', () {
        expect(StringUtils.reverse(''), equals(''));
      });
    });

    group('isPalindrome()', () {
      test('回文字符串返回 true', () {
        expect(StringUtils.isPalindrome('racecar'), isTrue);
        expect(StringUtils.isPalindrome('A man a plan a canal Panama'), isTrue);
      });

      test('非回文字符串返回 false', () {
        expect(StringUtils.isPalindrome('hello'), isFalse);
      });

      test('空字符串视为回文', () {
        expect(StringUtils.isPalindrome(''), isTrue);
      });
    });

    group('countWords()', () {
      test('正常句子', () {
        expect(StringUtils.countWords('Hello World Dart'), equals(3));
      });

      test('多余空格', () {
        expect(StringUtils.countWords('  Hello   World  '), equals(2));
      });

      test('空字符串', () {
        expect(StringUtils.countWords(''), equals(0));
        expect(StringUtils.countWords('   '), equals(0));
      });
    });
  });
}
