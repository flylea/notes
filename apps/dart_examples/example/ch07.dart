typedef IntOperation = int Function(int left, int right);

int add(int left, int right) => left + right;

String introduce(String name, {String city = '厦门', int? age}) {
  final ageText = age == null ? '' : '，$age 岁';
  return '$name 来自$city$ageText';
}

int applyTwice(int value, int Function(int) transform) =>
    transform(transform(value));

Function makeCounter([int start = 0]) {
  var count = start;
  return () => ++count;
}

int sumTree(List<Object> values) {
  var total = 0;
  for (final value in values) {
    if (value is int) {
      total += value;
    } else if (value is List<int>) {
      total += value.fold(0, add);
    }
  }
  return total;
}

void main() {
  final counter = makeCounter(3);
  print(counter());
  print(counter());

  print(applyTwice(3, (value) => value * 2));

  final IntOperation operation = add;
  print(operation(10, 5));

  print(introduce('小明'));
  print(introduce('小红', city: '福州', age: 20));

  print(
    sumTree([
      1,
      [2, 3],
      4,
    ]),
  );
  print([1, 2, 3].map((value) => value * 10).toList());
}
