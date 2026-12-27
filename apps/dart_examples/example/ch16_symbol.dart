void main() {
  // 使用 # 前缀创建 Symbol
  Symbol sym1 = #runoob;
  Symbol sym2 = #helloWorld;

  print('Symbol 1: $sym1'); // Symbol("runoob")
  print('Symbol 2: $sym2'); // Symbol("helloWorld")

  // Symbol 比较
  Symbol sym3 = #runoob;
  print('sym1 == sym3: ${sym1 == sym3}'); // true

  // Symbol 可以用作 Map 的键
  var metadata = {
    #author: 'RUNOOB',
    #version: '1.0.0',
    #description: 'Dart 教程',
  };
  print('作者: ${metadata[#author]}');
}
