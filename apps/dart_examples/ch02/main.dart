void main(List<String> args) {
  if (args.length < 2) {
    print('用法: dart run main.dart <a> <b>');
    return;
  }

  final a = int.tryParse(args[0]);
  final b = int.tryParse(args[1]);
  if (a == null || b == null) {
    print('两个参数都必须是整数');
    return;
  }

  print(a + b);
}
