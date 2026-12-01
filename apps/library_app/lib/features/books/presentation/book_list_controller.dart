import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:library_app/features/books/data/mock_book_repository.dart';
import 'package:library_app/features/books/domain/book.dart';
import 'package:library_app/features/books/domain/book_repository.dart';

final bookRepositoryProvider = Provider<BookRepository>(
  (ref) => MockBookRepository(),
);

final AsyncNotifierProvider<BookListController, BookListState> bookListProvider =
    AsyncNotifierProvider<BookListController, BookListState>(
  BookListController.new,
);

final bookDetailProvider =
    FutureProvider.autoDispose.family<Book, String>((ref, id) {
  return ref.read(bookRepositoryProvider).byId(id);
});

class BookListState {
  const BookListState({
    required this.books,
    required this.query,
    required this.favoriteIds,
    required this.nextCursor,
    required this.hasMore,
    this.isLoadingMore = false,
    this.errorMessage,
  });

  final List<Book> books;
  final String query;
  final Set<String> favoriteIds;
  final String? nextCursor;
  final bool hasMore;
  final bool isLoadingMore;
  final String? errorMessage;

  BookListState copyWith({
    List<Book>? books,
    String? query,
    Set<String>? favoriteIds,
    String? nextCursor,
    bool? hasMore,
    bool? isLoadingMore,
    String? errorMessage,
  }) {
    return BookListState(
      books: books ?? this.books,
      query: query ?? this.query,
      favoriteIds: favoriteIds ?? this.favoriteIds,
      nextCursor: nextCursor ?? this.nextCursor,
      hasMore: hasMore ?? this.hasMore,
      isLoadingMore: isLoadingMore ?? this.isLoadingMore,
      errorMessage: errorMessage,
    );
  }
}

class BookListController extends AsyncNotifier<BookListState> {
  @override
  Future<BookListState> build() => _load('');

  Future<BookListState> _load(String query, {String? cursor}) async {
    final repository = ref.read(bookRepositoryProvider);
    final page = await repository.browse(
      query: query,
      cursor: cursor,
      limit: 8,
    );
    final favorites = await repository.favoriteIds();
    return BookListState(
      books: page.items,
      query: query,
      favoriteIds: favorites,
      nextCursor: page.nextCursor,
      hasMore: page.nextCursor != null,
    );
  }

  Future<void> search(String query) async {
    state = const AsyncLoading<BookListState>();
    state = await AsyncValue.guard(() => _load(query));
  }

  Future<void> refresh() async {
    final current = state.value;
    state = const AsyncLoading<BookListState>();
    state = await AsyncValue.guard(() => _load(current?.query ?? ''));
  }

  Future<void> loadMore() async {
    final current = state.value;
    if (current == null ||
        !current.hasMore ||
        current.isLoadingMore ||
        current.nextCursor == null) {
      return;
    }
    state = AsyncData(current.copyWith(isLoadingMore: true));
    try {
      final page = await ref.read(bookRepositoryProvider).browse(
            query: current.query,
            cursor: current.nextCursor,
            limit: 8,
          );
      state = AsyncData(
        current.copyWith(
          books: [...current.books, ...page.items],
          nextCursor: page.nextCursor,
          hasMore: page.nextCursor != null,
          isLoadingMore: false,
        ),
      );
    } on Object catch (error) {
      state = AsyncData(
        current.copyWith(
          isLoadingMore: false,
          errorMessage: error.toString(),
        ),
      );
    }
  }

  Future<void> toggleFavorite(String id) async {
    final current = state.value;
    if (current == null) {
      return;
    }
    final next = Set<String>.of(current.favoriteIds);
    final wasFavorite = next.contains(id);
    if (wasFavorite) {
      next.remove(id);
    } else {
      next.add(id);
    }
    state = AsyncData(current.copyWith(favoriteIds: next));
    try {
      await ref.read(bookRepositoryProvider).setFavorite(id, !wasFavorite);
    } on Object {
      state = AsyncData(current);
    }
  }
}
