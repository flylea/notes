import 'package:library_app/features/books/domain/book.dart';

abstract interface class BookRepository {
  Future<BookPage> browse({
    String query,
    String? cursor,
    int limit,
  });

  Future<Book> byId(String id);

  Future<void> borrow(String id);

  Future<void> returnBook(String id);

  Future<Set<String>> favoriteIds();

  Future<void> setFavorite(String id, bool favorite);

  Stream<void> get changes;
}
