class Box<T> {
  const Box(this.value);
  final T value;
}

void main() {
  final Object list = <int>[1, 2];
  print(list is List<int>);
  print(list is List<num>);
  print(list is List<String>);

  final Object strings = <String>['a'];
  print(strings is List<String>);
  print(strings is List<Object?>);

  final Object record = (1, name: 'Dart');
  print(record is (int, {String name}));
  print(record is (String, {String name}));

  final Object box = const Box<int>(3);
  print(box is Box<int>);
  print(box is Box<num>);
}
