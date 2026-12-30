extension Upper on String {
  String get format => toUpperCase();
}

extension Lower on String {
  String get format => toLowerCase();
}

extension NumberFormatting on int {
  String get padded => toString().padLeft(3, '0');
}

void main() {
  print(Upper('Dart').format);
  print(Lower('Dart').format);
  print(7.padded);
  print(12.padded);
}
