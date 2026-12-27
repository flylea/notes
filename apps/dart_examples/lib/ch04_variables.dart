import 'package:characters/characters.dart';

String declarationFor({required bool changes, required bool compileTime}) {
  if (compileTime) return 'const';
  if (changes) return 'var';
  return 'final';
}

String numberKind(String raw) {
  final number = num.parse(raw);
  return number is int ? 'int' : 'double';
}

Map<String, Object> inspectText(String value) => {
  'length': value.length,
  'runes': value.runes.length,
  'graphemes': value.characters.length,
};

int wrapInt64(int value) => (value + 1) & 0x7fffffffffffffff;

double nanExample() => double.nan;
