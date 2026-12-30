void main() {
  try {
    final value = int.parse('12.5');
    print('解析成功：$value');
  } on FormatException catch (error) {
    print('解析失败：${error.runtimeType}');
  } finally {
    print('解析结束');
  }
}
