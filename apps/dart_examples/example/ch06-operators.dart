void main() {
  const left = 7;
  const right = 2;

  print('$left + $right = ${left + right}');
  print('$left / $right = ${left / right}');
  print('$left ~/ $right = ${left ~/ right}');
  print('$left % $right = ${left % right}');

  const value = 1;
  print((value & 2) == 0);

  final scores = <int?>[90, null, 75];
  print(scores[0] ?? 0);
  print(scores[1] ?? 0);

  Object? maybeText = 'Dart';
  print(maybeText is String);
  if (maybeText is String) {
    print(maybeText.length);
  }

  var count = 0;
  count += 2;
  count++;
  print(count);
}
