Never fail(String message) => throw StateError(message);

int requirePositive(int value) {
  if (value <= 0) fail('必须大于 0');
  return value;
}

void main() {
  Object? first = 'Dart';
  Object? second = 42;
  Object? third;
  print(first);
  print(second);
  print(third);

  print(requirePositive(3));
  try {
    requirePositive(0);
  } on StateError catch (error) {
    print(error.message);
  }

  Object? strict = 'Dart';
  if (strict is String) print(strict.length);

  dynamic loose = 'Dart';
  loose = 42;
  print(loose.runtimeType);
  print(loose + 1);
}
