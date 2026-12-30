String load(String raw) {
  try {
    return '结果：${int.parse(raw)}';
  } on FormatException catch (error) {
    print('记录错误：${error.runtimeType}');
    rethrow;
  } finally {
    print('加载结束');
  }
}

void main() {
  try {
    print(load('7'));
    print(load('x'));
  } on FormatException {
    print('调用方处理失败');
  }
}
