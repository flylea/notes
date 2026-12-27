void main() {
  const first = (x: 1, y: 2);
  const second = (y: 2, x: 1);
  print(first == second);
  print(first.hashCode == second.hashCode);
  print((1, 2) == (2, 1));

  final listA = [1, 2];
  final listB = [1, 2];
  print((listA,) == (listB,));
  print((listA,) == (listA,));

  final record = (count: 2, label: '页');
  var copied = record;
  copied = (count: copied.count + 1, label: copied.label);
  print(record);
  print(copied);
}
