import 'package:native_hooks_example/native_add.dart';
import 'package:test/test.dart';

void main() {
  test('build hook 编译的 C 代码资产可以调用', () {
    expect(addI32(14, 28), 42);
  });
}
