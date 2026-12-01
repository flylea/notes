import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:library_app/features/books/data/mock_book_repository.dart';
import 'package:library_app/features/books/presentation/book_list_controller.dart';

void main() {
  test('loads first page, appends next page and searches', () async {
    final container = ProviderContainer(
      overrides: [
        bookRepositoryProvider.overrideWithValue(
          MockBookRepository(latency: Duration.zero),
        ),
      ],
    );
    addTearDown(container.dispose);

    final first = await container.read(bookListProvider.future);
    expect(first.books, hasLength(8));
    expect(first.hasMore, isTrue);

    await container.read(bookListProvider.notifier).loadMore();
    expect(container.read(bookListProvider).value?.books.length, 15);

    await container.read(bookListProvider.notifier).search('Dart');
    final searched = container.read(bookListProvider).value;
    expect(searched?.books, isNotEmpty);
    expect(
      searched?.books.every((book) => book.title.contains('Dart')),
      isTrue,
    );
  });

  test('favorite toggles optimistically', () async {
    final container = ProviderContainer(
      overrides: [
        bookRepositoryProvider.overrideWithValue(
          MockBookRepository(latency: Duration.zero),
        ),
      ],
    );
    addTearDown(container.dispose);

    await container.read(bookListProvider.future);
    await container.read(bookListProvider.notifier).toggleFavorite('book-01');

    expect(
      container.read(bookListProvider).value?.favoriteIds,
      contains('book-01'),
    );
  });
}
