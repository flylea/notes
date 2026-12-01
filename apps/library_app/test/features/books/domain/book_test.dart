import 'package:flutter_test/flutter_test.dart';
import 'package:library_app/features/books/domain/book.dart';

void main() {
  test('parses book JSON and keeps stock as int', () {
    final book = Book.fromJson(const {
      'id': 'book-1',
      'title': 'Dart',
      'author': '林一',
      'stock': 3,
      'isbn': '9787000000011',
    });

    expect(book.id, 'book-1');
    expect(book.stock, 3);
    expect(book.isAvailable, isTrue);
  });

  test('copyWith keeps identity and updates stock', () {
    const book = Book(id: '1', title: 'A', author: 'B', stock: 2);
    final updated = book.copyWith(stock: 1);

    expect(updated.id, book.id);
    expect(updated.stock, 1);
    expect(book.stock, 2);
  });
}
