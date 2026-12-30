void main() {
  const text = 'Dart';
  print(text.runes.toList());

  for (final rune in text.runes) {
    print(String.fromCharCode(rune));
  }

  const heart = '\u{2764}';
  const smile = '\u{1F600}';
  print(heart);
  print(smile.runes.toList());
}
