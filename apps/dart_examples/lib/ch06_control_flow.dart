String grade(int score) => switch (score) {
  >= 90 => '优秀',
  >= 60 => '及格',
  _ => '不及格',
};

List<int> evenNumbers(int limit) => [
  for (var value = 0; value <= limit; value++)
    if (value.isEven) value,
];

bool samePrecedenceResult() {
  const value = 1;
  return (value & 2) == 0;
}

String loopLabel(int limit) {
  final labels = <String>[];
  outer:
  for (var row = 0; row < limit; row++) {
    for (var column = 0; column < limit; column++) {
      if (row == 1 && column == 1) break outer;
      labels.add('$row-$column');
    }
  }
  return labels.join(',');
}
