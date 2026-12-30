Future<String> loadProfile(int userId) async {
  await Future<void>.delayed(const Duration(milliseconds: 5));
  if (userId <= 0) {
    throw ArgumentError('用户 ID 必须大于 0');
  }
  return '用户 $userId 的资料';
}

Future<void> main() async {
  try {
    print(await loadProfile(1));
    print(await loadProfile(-1));
  } on ArgumentError catch (error) {
    print('加载失败: ${error.message}');
  }
}
