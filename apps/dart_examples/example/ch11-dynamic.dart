void main() {
  Object? strict = 'Dart';
  dynamic loose = 'Dart';

  print(strict);
  print(strict is String);
  if (strict is String) {
    print(strict.length);
  }

  loose = 42;
  print(loose.runtimeType);
  print(loose + 1);
  print(loose.isEven);

  loose = 'Dart';
  try {
    print(loose.isEven);
  } catch (error) {
    print(error.runtimeType);
  }
}
