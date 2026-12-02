import 'dart:math';

class Quote {
  const Quote({required this.text, required this.author});

  final String text;
  final String author;

  @override
  String toString() => '「$text」—— $author';
}

void main() {
  const quotes = [
    Quote(text: '种一棵树最好的时间是十年前，其次是现在。', author: '谚语'),
    Quote(text: '简单是可靠的前提。', author: 'Edsger Dijkstra'),
  ];

  final random = Random();
  for (var i = 0; i < 3; i++) {
    final quote = quotes[random.nextInt(quotes.length)];
    print(quote);
  }
}
