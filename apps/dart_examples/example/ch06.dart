String grade(int score) => switch (score) {
  >= 90 => '优秀',
  >= 60 => '及格',
  _ => '不及格',
};

List<int> evenNumbers(int limit) => [
  for (var value = 0; value <= limit; value++)
    if (value.isEven) value,
];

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

void main() {
  const age = 20;
  print(age >= 18 && age < 60 ? '成人' : '其他');

  print(grade(75));
  print(grade(59));
  print(evenNumbers(7));

  var step = 0;
  while (step < 3) {
    step++;
  }
  do {
    step--;
  } while (step > 1);
  print(step);

  const value = 1;
  print((value & 2) == 0);
  print(loopLabel(3));

  const code = 404;
  print(switch (code) {
    200 => '成功',
    404 => '找不到',
    _ => '其他',
  });
}
