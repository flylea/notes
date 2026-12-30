List<String> tracedCells(int limit) {
  final labels = <String>[];
  outer:
  for (var row = 0; row < limit; row++) {
    for (var column = 0; column < limit; column++) {
      if (row == 1 && column == 1) break outer;
      labels.add('$row-$column');
    }
  }
  return labels;
}

void main() {
  print(tracedCells(3));
  for (var index = 0; index < 5; index++) {
    if (index.isEven) continue;
    print(index);
  }
}
