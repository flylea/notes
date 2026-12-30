class InvalidAgeException implements Exception {
  const InvalidAgeException(this.message);

  final String message;

  @override
  String toString() => 'InvalidAgeException: $message';
}

int parseAge(String raw) {
  final value = int.parse(raw);
  if (value < 0) {
    throw const InvalidAgeException('年龄不能小于 0');
  }
  return value;
}

void main() {
  print(parseAge('18'));
  try {
    parseAge('-2');
  } on InvalidAgeException catch (error) {
    print(error);
  }
}
