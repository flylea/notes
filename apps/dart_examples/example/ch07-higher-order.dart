int applyTwice(int value, int Function(int) transform) =>
    transform(transform(value));

int sumTree(List<Object> values) {
  var total = 0;
  for (final value in values) {
    if (value is int) {
      total += value;
    } else if (value is List<int>) {
      total += value.fold(0, (sum, item) => sum + item);
    }
  }
  return total;
}

void main() {
  print(applyTwice(3, (value) => value * 2));
  print(
    sumTree([
      1,
      [2, 3],
      4,
    ]),
  );
  print([1, 2, 3].map((value) => value * 10).toList());
}
