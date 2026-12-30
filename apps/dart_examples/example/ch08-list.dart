void main() {
  final fruits = <String>['苹果', '香蕉'];
  fruits.add('橙子');
  fruits.insert(1, '葡萄');
  print(fruits);

  print(fruits[0]);
  print(fruits.length);
  print(fruits.contains('香蕉'));
  print(fruits.indexOf('香蕉'));

  fruits[0] = '梨';
  print(fruits);

  final zeros = List<int>.filled(3, 0);
  print(zeros);
  final squares = List<int>.generate(5, (index) => index * index);
  print(squares);
}
