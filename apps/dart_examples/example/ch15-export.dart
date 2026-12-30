import 'package:dart_examples/ch15_toolkit.dart';

void main() {
  final current = Version.parse('3.14.1');
  print(compatibleWithCaret(current, const Version(3, 14, 0)));
}
