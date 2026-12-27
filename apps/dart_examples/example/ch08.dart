List<T> unique<T>(Iterable<T> values) => values.toSet().toList();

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

List<int> compactScores(Iterable<int?> scores) => [
  for (final score in scores) ?score,
];

void main() {
  print(unique([2, 1, 2, 3]));
  print(groupByLength(['a', 'bb', 'cc']));
  print(compactScores([1, null, 3]));
  print(
    mergePages([
      ['第一页'],
      ['第二页', '第三页'],
    ]),
  );

  final people = {'小明': '厦门', '小红': '福州'};
  people['小刚'] = '泉州';
  print(people.keys.join('、'));

  print(
    [1, 2, 3, 4]
        .where((number) => number.isEven)
        .map((number) => number * number)
        .toList(),
  );

  final numbers = {1, 2, 3};
  numbers.add(2);
  print(numbers);
}
