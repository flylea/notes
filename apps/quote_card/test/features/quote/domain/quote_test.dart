import 'package:flutter_test/flutter_test.dart';
import 'package:quote_card/features/quote/domain/quote.dart';

void main() {
  group('Quote.fromJson', () {
    test('parses hitokoto response', () {
      final quote = Quote.fromJson(const {
        'id': 42,
        'hitokoto': '简单是可靠的前提。',
        'from': 'Dijkstra',
      });

      expect(quote.id, '42');
      expect(quote.text, '简单是可靠的前提。');
      expect(quote.author, 'Dijkstra');
    });

    test('falls back to anonymous author', () {
      final quote = Quote.fromJson(const {'hitokoto': '保持简单。'});

      expect(quote.author, '佚名');
    });

    test('rejects empty text', () {
      expect(
        () => Quote.fromJson(const {'hitokoto': '   '}),
        throwsFormatException,
      );
    });
  });

  test('value equality supports list and set usage', () {
    const first = Quote(id: '1', text: 'A', author: 'B');
    const second = Quote(id: '1', text: 'A', author: 'B');

    expect(first, second);
    expect(first.hashCode, second.hashCode);
  });
}
