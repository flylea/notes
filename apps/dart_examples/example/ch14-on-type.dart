String describeParse(String raw) {
  try {
    return '成功：${int.parse(raw)}';
  } on FormatException {
    return '不是整数：$raw';
  } on ArgumentError catch (error) {
    return '参数错误：${error.message}';
  }
}

void main() {
  print(describeParse('42'));
  print(describeParse('x'));
}
