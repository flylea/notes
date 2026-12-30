void main(List<String> args) {
  final values = args.isEmpty ? ['默认参数'] : args;

  print('参数个数：${args.length}');
  print('处理参数：${values.join('、')}');
}
