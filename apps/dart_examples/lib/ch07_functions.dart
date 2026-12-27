typedef IntOperation = int Function(int left, int right);

int add(int left, int right) => left + right;

Function makeCounter([int start = 0]) {
  var count = start;
  return () => ++count;
}

int applyTwice(int value, int Function(int) transform) =>
    transform(transform(value));

String describeCall({required String name, String city = '厦门'}) =>
    '$name 来自$city';

int sumTree(List<Object> values) {
  var total = 0;
  for (final value in values) {
    total += value is List<int> ? value.fold<int>(0, add) : value as int;
  }
  return total;
}
