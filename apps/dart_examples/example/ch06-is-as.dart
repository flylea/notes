void main() {
  Object value = 'Dart';

  print(value is String);
  print(value is! int);
  if (value is String) {
    print(value.length);
  }

  final text = value as String;
  print(text.toUpperCase());

  try {
    print(value as int);
  } on TypeError {
    print('不能转换为 int');
  }
}
