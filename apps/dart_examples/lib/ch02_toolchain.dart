class SdkConstraint {
  const SdkConstraint(this.minimum, this.maximumExclusive);

  final String minimum;
  final String maximumExclusive;

  bool accepts(String version) =>
      _compare(version, minimum) >= 0 &&
      _compare(version, maximumExclusive) < 0;

  @override
  String toString() => '>=$minimum <$maximumExclusive';
}

int _compare(String left, String right) {
  final a = left.split('.').map(int.parse).toList();
  final b = right.split('.').map(int.parse).toList();
  for (var index = 0; index < 3; index++) {
    final difference = a[index].compareTo(b[index]);
    if (difference != 0) return difference;
  }
  return 0;
}

List<String> commandFor(String action) => switch (action) {
  'format' => ['dart', 'format', '.'],
  'analyze' => ['dart', 'analyze'],
  'test' => ['dart', 'test'],
  'migrate' => ['dart', 'migrate', '--dry-run'],
  _ => throw ArgumentError.value(action, 'action', '未知命令'),
};

String joinedCommand(List<String> parts) => parts.join(' ');
