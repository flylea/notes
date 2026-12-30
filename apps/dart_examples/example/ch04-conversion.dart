void main() {
  final parsedInt = int.parse('42');
  final parsedDouble = double.parse('19.99');
  final whole = parsedDouble.toInt();
  final invalid = int.tryParse('12.5');

  print('$parsedInt ${parsedInt.runtimeType}');
  print('$parsedDouble ${parsedDouble.runtimeType}');
  print('$whole / $invalid');
}
