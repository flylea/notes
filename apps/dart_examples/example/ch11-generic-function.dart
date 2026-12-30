T largest<T extends Comparable<T>>(List<T> values) {
  var best = values.first;
  for (final value in values) {
    if (value.compareTo(best) > 0) best = value;
  }
  return best;
}

int sumBy<T>(Iterable<T> values, int Function(T value) valueOf) =>
    values.fold(0, (total, value) => total + valueOf(value));

void main() {
  print(largest([3, 9, 4]));
  print(largest(['Dart', 'Flutter']));
  print(sumBy(['a', 'bbb'], (value) => value.length));
}
