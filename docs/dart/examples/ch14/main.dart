class NetworkException implements Exception {
  const NetworkException(this.message);

  final String message;

  @override
  String toString() => 'NetworkException: $message';
}

Future<void> load() async {
  throw const NetworkException('断网了');
}

Future<void> main() async {
  try {
    throw const FormatException('缺少 name 字段');
  } on FormatException catch (error) {
    print('数据格式不对：${error.message}');
  } finally {
    print('清理资源');
  }

  try {
    await load();
  } on NetworkException catch (error) {
    print(error.message);
  }
}
