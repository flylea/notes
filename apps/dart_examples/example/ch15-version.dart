import 'package:dart_examples/ch15_packages.dart';

void main() {
  final current = Version.parse('3.14.1');
  const minimum = Version(3, 14, 0);

  print(current.isAtLeast(minimum));
  print(compatibleWithCaret(const Version(3, 15, 0), minimum));
  print(compatibleWithCaret(const Version(4, 0, 0), minimum));
}
