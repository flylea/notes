Future<void> main() async {
  final source = Stream.fromIterable([1, 1, 2, 3, 3]);

  final result = await source.distinct().skip(1).take(2).toList();
  print(result);
}
