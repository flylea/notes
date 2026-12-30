Future<String> loadUserName(int id) async {
  await Future<void>.delayed(const Duration(milliseconds: 20));
  return '用户$id';
}

Future<int> loadUserAge(int id) async {
  await Future<void>.delayed(const Duration(milliseconds: 10));
  return 18 + id;
}

Future<void> main() async {
  final name = await loadUserName(1);
  final age = await loadUserAge(1);
  print('$name，$age 岁');
}
