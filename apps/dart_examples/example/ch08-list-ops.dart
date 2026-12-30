void main() {
  final numbers = [3, 1, 4, 1, 5];

  numbers.sort();
  print(numbers);

  numbers.remove(1);
  numbers.removeAt(0);
  print(numbers);
  print(numbers.reversed.toList());
  print(numbers.sublist(0, 2));
}
