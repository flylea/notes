import 'dart:async';

import 'package:library_app/core/failures.dart';
import 'package:library_app/features/books/domain/book.dart';
import 'package:library_app/features/books/domain/book_repository.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class SupabaseBookRepository implements BookRepository {
  SupabaseBookRepository(this._client);

  final SupabaseClient _client;
  final _changes = StreamController<void>.broadcast();

  @override
  Stream<void> get changes => _changes.stream;

  @override
  Future<BookPage> browse({
    String query = '',
    String? cursor,
    int limit = 8,
  }) async {
    try {
      final offset = int.tryParse(cursor ?? '0') ?? 0;
      var request = _client.from('books').select();
      if (query.trim().isNotEmpty) {
        request = request.ilike('title', '%${query.trim()}%');
      }
      final rows = await request
          .order('title')
          .range(offset, offset + limit - 1);
      final books = rows.map(Book.fromJson).toList(growable: false);
      return BookPage(
        items: books,
        nextCursor: books.length == limit ? '${offset + limit}' : null,
        total: books.length,
      );
    } on PostgrestException catch (error) {
      throw ValidationFailure(error.message);
    } on Object {
      throw const OfflineFailure();
    }
  }

  @override
  Future<Book> byId(String id) async {
    try {
      final row =
          await _client.from('books').select().eq('id', id).single();
      return Book.fromJson(row);
    } on PostgrestException catch (error) {
      throw ValidationFailure(error.message);
    }
  }

  @override
  Future<void> borrow(String id) async {
    try {
      await _client.rpc<void>(
        'borrow_book',
        params: {'p_book_id': id},
      );
      _changes.add(null);
    } on PostgrestException catch (error) {
      throw ConflictFailure(error.message);
    }
  }

  @override
  Future<void> returnBook(String id) async {
    try {
      await _client.rpc<void>(
        'return_book',
        params: {'p_book_id': id},
      );
      _changes.add(null);
    } on PostgrestException catch (error) {
      throw ConflictFailure(error.message);
    }
  }

  @override
  Future<Set<String>> favoriteIds() async {
    final rows = await _client.from('favorites').select('book_id');
    return rows
        .map((row) => row['book_id'].toString())
        .toSet();
  }

  @override
  Future<void> setFavorite(String id, bool favorite) async {
    final userId = _client.auth.currentUser?.id;
    if (userId == null) {
      throw const ValidationFailure('请先登录');
    }
    if (favorite) {
      await _client.from('favorites').upsert({
        'user_id': userId,
        'book_id': id,
      });
    } else {
      await _client
          .from('favorites')
          .delete()
          .eq('user_id', userId)
          .eq('book_id', id);
    }
    _changes.add(null);
  }
}
