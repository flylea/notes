Set<String> toTagSet(Iterable<String> values) => values.toSet();

void main() {
  final tags = toTagSet(['Dart', 'Flutter', 'Dart', 'Google']);
  print(tags);
  print(tags.length);

  tags.add('Dart');
  tags.remove('Google');
  print(tags);
  print(tags.contains('Flutter'));

  final left = {1, 2, 3, 4};
  final right = {3, 4, 5, 6};
  print(left.intersection(right));
  print(left.union(right));
  print(left.difference(right));
}
