T firstOf<T>(List<T> values) {
  if (values.isEmpty) {
    throw StateError('列表为空');
  }
  return values.first;
}

void main() {
  print(firstOf([1, 2, 3]) + 1);
  print(firstOf(['Dart', 'Flutter']).toUpperCase());
  print(firstOf([1, 2, 3]).runtimeType);
}
