Future<void> main() async {
  final source = Stream.fromIterable([' a ', '', 'b']);
  final cleaned = source
      .map((line) => line.trim())
      .where((line) => line.isNotEmpty);

  print(await cleaned.toList());
}
