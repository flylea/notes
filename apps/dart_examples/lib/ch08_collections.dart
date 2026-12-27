List<T> uniqueInOrder<T>(Iterable<T> values) => values.toSet().toList();

Map<int, List<String>> groupByLength(Iterable<String> words) {
  final groups = <int, List<String>>{};
  for (final word in words) {
    groups.putIfAbsent(word.length, () => []).add(word);
  }
  return groups;
}

List<String> mergePages(Iterable<List<String>> pages) => [
  for (final page in pages) ...page,
];

List<int?> compactScores(Iterable<int?> scores) => [
  for (final score in scores) ?score,
];

List<int> sortDescending(Iterable<int> values) =>
    values.toList()..sort((a, b) => b.compareTo(a));
