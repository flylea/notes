Future<int> loadScore(int id, {required int milliseconds}) async {
  await Future<void>.delayed(Duration(milliseconds: milliseconds));
  return 10 + id;
}

Future<int> failLoad() async {
  await Future<void>.delayed(const Duration(milliseconds: 5));
  throw StateError('加载失败');
}

Future<void> main() async {
  final results = await Future.wait([
    loadScore(1, milliseconds: 20),
    loadScore(2, milliseconds: 10),
  ]);
  print(results);

  final first = await Future.any([
    loadScore(1, milliseconds: 20),
    loadScore(2, milliseconds: 10),
  ]);
  print(first);

  try {
    await Future.wait([loadScore(1, milliseconds: 5), failLoad()]);
  } on StateError catch (error) {
    print(error.message);
  }
}
