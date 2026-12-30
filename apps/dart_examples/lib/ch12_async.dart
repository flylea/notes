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

Future<String> loadUserName(int id) async {
  await Future<void>.delayed(const Duration(milliseconds: 20));
  return '用户$id';
}

Future<int> loadUserAge(int id) async {
  await Future<void>.delayed(const Duration(milliseconds: 10));
  return 18 + id;
}

Future<int> loadScore(int id) async {
  await Future<void>.delayed(const Duration(milliseconds: 5));
  return 10 + id;
}

Future<String> loadProfile(int userId) async {
  await Future<void>.delayed(const Duration(milliseconds: 5));
  if (userId <= 0) {
    throw ArgumentError('用户 ID 必须大于 0');
  }
  return '用户 $userId 的资料';
}

Future<String> slowRequest() async {
  await Future<void>.delayed(const Duration(milliseconds: 50));
  return '迟到';
}

Future<String> fetchData(String url) => Future<String>.value('来自 $url 的数据');
