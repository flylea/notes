void main() {
  var city = '厦门';
  city = '福州';

  final name = '小明';
  const maxRetries = 3;
  late String token;
  token = 'abc';

  int count = 3;
  double price = 12.5;
  num number = 3.14;

  print('$name / $city / $maxRetries / $token');
  print('$count $price ${number.runtimeType}');
  print('Dart-${2026}');
  print('''第一行
第二行''');
  print(r'C:\notes\dart');
  print('😀'.length);
  print('😀'.runes.length);
  print('${1 / 2} / ${7 ~/ 2} / ${7 % 2}');
}
