import 'dart:async';

Future<int> delayedValue(int value) async {
  await Future<void>.delayed(const Duration(milliseconds: 2));
  return value;
}

Future<List<int>> loadSequential(List<int> inputs) async {
  final results = <int>[];
  for (final input in inputs) {
    results.add(await delayedValue(input));
  }
  return results;
}

Future<List<int>> loadParallel(List<int> inputs) =>
    Future.wait(inputs.map(delayedValue));

Future<String> describeFuture(Future<String> request) async {
  try {
    return '成功：${await request}';
  } on StateError catch (error) {
    return '失败：$error';
  }
}

Future<int> firstCompleted(List<Future<int>> requests) => Future.any(requests);
