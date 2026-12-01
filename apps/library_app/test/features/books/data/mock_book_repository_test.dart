import 'package:flutter_test/flutter_test.dart';
import 'package:library_app/core/failures.dart';
import 'package:library_app/features/books/data/mock_book_repository.dart';

void main() {
  test('paginates and reports next cursor', () async {
    final repository = MockBookRepository(latency: Duration.zero);

    final first = await repository.browse();
    final second = await repository.browse(cursor: first.nextCursor);

    expect(first.items, hasLength(8));
    expect(first.nextCursor, '8');
    expect(second.items, isNotEmpty);
    expect(second.items.first.id, isNot(first.items.first.id));
  });

  test('searches by title and author', () async {
    final repository = MockBookRepository(latency: Duration.zero);

    final byTitle = await repository.browse(query: 'Flutter');
    final byAuthor = await repository.browse(query: '林一');

    expect(byTitle.items, isNotEmpty);
    expect(byTitle.items.every((book) => book.title.contains('Flutter')), isTrue);
    expect(byAuthor.items, isNotEmpty);
    expect(byAuthor.items.every((book) => book.author == '林一'), isTrue);
  });

  test('borrow decrements stock and offline rejects writes', () async {
    final repository = MockBookRepository(latency: Duration.zero);
    final before = await repository.byId('book-01');

    await repository.borrow(before.id);
    final after = await repository.byId(before.id);
    expect(after.stock, before.stock - 1);

    repository.online = false;
    await expectLater(
      repository.borrow(before.id),
      throwsA(isA<OfflineFailure>()),
    );
  });

  test('returnBook restores stock', () async {
    final repository = MockBookRepository(latency: Duration.zero);
    final before = await repository.byId('book-01');

    await repository.borrow(before.id);
    await repository.returnBook(before.id);

    expect((await repository.byId(before.id)).stock, before.stock);
  });
}
