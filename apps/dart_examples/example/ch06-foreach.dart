void printForEach(String fruit) {
  print('forEach：$fruit');
}

void main() {
  final fruits = ['苹果', '香蕉', '橙子'];

  for (final fruit in fruits) {
    print('for-in：$fruit');
  }

  fruits.forEach(printForEach);

  for (var index = 0; index < fruits.length; index++) {
    print('$index：${fruits[index]}');
  }
}
