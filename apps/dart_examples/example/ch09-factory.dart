class ParsedUserId {
  factory ParsedUserId.parse(String raw) {
    final value = raw.trim();
    if (value.isEmpty) {
      throw const FormatException('UserId 不能为空');
    }
    return ParsedUserId._(value);
  }

  const ParsedUserId._(this.value);

  final String value;
}

void main() {
  final id = ParsedUserId.parse(' u_42 ');
  print(id.value);

  try {
    ParsedUserId.parse('  ');
  } on FormatException catch (error) {
    print('解析失败: ${error.message}');
  }
}
