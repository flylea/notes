import 'dart:async';

Future<int> fetchValue(int value, {int delay = 20}) async {
  await Future<void>.delayed(Duration(milliseconds: delay));
  return value * 10;
}

Future<List<int>> loadSequential(List<int> inputs) async {
  final results = <int>[];
  for (final input in inputs) {
    results.add(await fetchValue(input));
  }
  return results;
}

Future<List<int>> loadParallel(List<int> inputs) =>
    Future.wait(inputs.map(fetchValue));

Future<String> describeError(Future<String> request) async {
  try {
    return '成功：${await request}';
  } on StateError catch (error) {
    return '失败：$error';
  }
}

Future<String> waitWithTimeout() async {
  try {
    await Future<String>.delayed(
      const Duration(milliseconds: 50),
      () => '迟到',
    ).timeout(const Duration(milliseconds: 5));
    return '按时完成';
  } on TimeoutException {
    return '等待超时';
  }
}

Future<void> main() async {
  print(await loadSequential([1, 2]));
  print(await loadParallel([1, 2]));
  print(await describeError(Future<String>.error(StateError('离线'))));

  final first = await Future.any<int>([
    Future<int>.delayed(const Duration(milliseconds: 30), () => 1),
    Future<int>.delayed(const Duration(milliseconds: 5), () => 2),
  ]);
  print(first);
  print(await waitWithTimeout());
}
