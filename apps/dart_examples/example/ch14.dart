class InvalidAgeException implements Exception {
  const InvalidAgeException(this.message);

  final String message;

  @override
  String toString() => 'InvalidAgeException: $message';
}

int parseAge(String raw) {
  final value = int.parse(raw);
  if (value < 0) {
    throw const InvalidAgeException('年龄不能小于 0');
  }
  return value;
}

String describeParse(String raw) {
  try {
    return '成功：${parseAge(raw)} 岁';
  } on FormatException {
    return '不是整数：$raw';
  } on InvalidAgeException catch (error) {
    return '范围错误：${error.message}';
  }
}

String parseWithFinally(String raw) {
  var stage = '开始';
  try {
    stage = '解析';
    return '结果：${int.parse(raw)}';
  } on FormatException {
    stage = '失败';
    return '解析失败';
  } finally {
    print('finally：$stage');
  }
}

Future<T> retry<T>(Future<T> Function() action, {int attempts = 3}) async {
  Object? lastError;
  StackTrace? lastStack;

  for (var index = 0; index < attempts; index++) {
    try {
      return await action();
    } catch (error, stackTrace) {
      lastError = error;
      lastStack = stackTrace;
    }
  }

  Error.throwWithStackTrace(lastError!, lastStack!);
}

Future<void> main() async {
  print(describeParse('18'));
  print(describeParse('x'));
  print(describeParse('-2'));

  print(parseWithFinally('7'));
  print(parseWithFinally('x'));

  var attempts = 0;
  final result = await retry(() async {
    attempts++;
    if (attempts < 3) throw StateError('暂时失败');
    return 42;
  });
  print('重试 $attempts 次后得到 $result');

  try {
    await retry(() async => throw StateError('仍然失败'), attempts: 2);
  } on StateError catch (error) {
    print('最终错误：$error');
  }
}
