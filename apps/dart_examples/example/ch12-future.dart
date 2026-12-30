void main() {
  print('开始');

  final request = Future<String>.delayed(
    const Duration(milliseconds: 10),
    () => '小明',
  );

  print('已发出');
  request.then(print);
  print('继续执行');
}
