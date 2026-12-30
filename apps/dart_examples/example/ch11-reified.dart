void inspect(Object value) {
  print(value is List<int>);
  print(value is List<String>);
}

void main() {
  final Object numbers = <int>[1, 2];
  final Object labels = <String>['a'];

  inspect(numbers);
  inspect(labels);
  print(numbers is List<num>);
}
