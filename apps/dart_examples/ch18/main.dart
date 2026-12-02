extension StringExt on String {
  bool get isBlank => trim().isEmpty;

  String get capitalized =>
      isEmpty ? this : '${this[0].toUpperCase()}${substring(1)}';
}

extension NumberFormat on int {
  String get withComma => toString().replaceAllMapped(
        RegExp(r'(\d)(?=(\d{3})+$)'),
        (match) => '${match[1]},',
      );
}

extension type UserId(String value) {
  bool get isValid => value.startsWith('u_');
}

void main() {
  print('  '.isBlank);
  print('dart'.capitalized);
  print(1234567.withComma);
  print(UserId('u_001').isValid);
}
