import 'package:greet_cli/greet_cli.dart';
import 'package:test/test.dart';

void main() {
  test('默认后缀是感叹号', () {
    expect(greet('小明'), '你好，小明！');
  });

  test('可以自定义后缀', () {
    expect(greet('小明', suffix: '。'), '你好，小明。');
  });
}
