void main() {
  final count = 3;
  final price = 12.5;
  final flexible = num.parse('3');

  print('$count ${count.runtimeType}');
  print('$price ${price.runtimeType}');
  print('$flexible ${flexible.runtimeType}');
  print('${price.round()} ${price.floor()} ${price.ceil()}');
}
