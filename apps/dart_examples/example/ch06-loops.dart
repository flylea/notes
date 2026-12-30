void main() {
  final labels = <String>[];
  for (var index = 0; index < 3; index++) {
    labels.add('步骤 $index');
  }
  print(labels);

  for (final value in ['a', 'b']) {
    print(value);
  }

  var step = 0;
  while (step < 2) {
    step++;
  }
  do {
    step--;
  } while (step > 1);
  print(step);
}
