void main() {
  // 获取字符串的 Unicode 码点
  String text = 'RUNOOB';
  print('字符: $text');
  print('码点列表: ${text.runes.toList()}');

  // 遍历每个字符和它的码点
  for (var char in text.runes) {
    print(
      '${String.fromCharCode(char)} -> U+${char.toRadixString(16).toUpperCase().padLeft(4, '0')}',
    );
  }

  // 从码点创建字符
  var heart = String.fromCharCode(0x2764);
  print('心形: $heart');

  // 处理多码点字符（如某些 emoji）
  var smile = '\u{1F600}'; // 使用 \u{} 语法表示超出 BMP 的字符
  print('笑脸: $smile');

  // 获取多码点字符的码点
  print(
    '笑脸码点: ${smile.runes.map((r) => 'U+${r.toRadixString(16).toUpperCase()}').toList()}',
  );
}
