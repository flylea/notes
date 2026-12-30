extension StringChecks on String {
  bool get isBlank => trim().isEmpty;

  String get shortened => length <= 8 ? this : '${substring(0, 8)}…';
}

extension NullableStringChecks on String? {
  bool get isMissing => this == null || this!.trim().isEmpty;
}

void main() {
  print('   '.isBlank);
  print('Dart'.isBlank);
  print('0123456789'.shortened);
  print('Dart'.shortened);
  String? missing;
  print(missing.isMissing);
  print('Dart'.isMissing);
}
