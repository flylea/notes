Future<void> main() async {
  final oddNumbers = <int>[];
  await for (final value in Stream.fromIterable([1, 2, 3, 4])) {
    if (value.isOdd) oddNumbers.add(value);
  }
  print(oddNumbers);
}
