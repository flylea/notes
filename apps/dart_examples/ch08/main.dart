void main() {
  final numbers = [1, 2, 3, 4, 5];
  print(numbers.map((n) => n * 2).toList());
  print(numbers.where((n) => n.isEven).toList());
  print(numbers.fold<int>(0, (total, n) => total + n));

  final tags = <String>{'dart', 'flutter'};
  tags.add('dart');
  print(tags);

  final scores = <String, int>{'小明': 90};
  scores.update('小明', (value) => value + 5, ifAbsent: () => 0);
  for (final entry in scores.entries) {
    print('${entry.key}: ${entry.value}');
  }
}
