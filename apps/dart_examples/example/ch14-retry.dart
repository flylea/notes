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
  var calls = 0;
  final result = await retry(() async {
    calls++;
    if (calls < 3) throw StateError('暂时失败');
    return 42;
  });
  print('重试 $calls 次后得到 $result');

  try {
    await retry(() async => throw StateError('仍然失败'), attempts: 2);
  } on StateError catch (error) {
    print('最终错误：${error.message}');
  }
}
