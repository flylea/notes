import 'package:meta/meta.dart';

@immutable
class Book {
  const Book({
    required this.id,
    required this.title,
    required this.author,
    required this.stock,
    this.isbn,
    this.description = '',
  });

  factory Book.fromJson(Map<String, Object?> json) {
    return Book(
      id: json['id'].toString(),
      title: (json['title'] ?? '').toString(),
      author: (json['author'] ?? '佚名').toString(),
      stock: (json['stock'] as num?)?.toInt() ?? 0,
      isbn: json['isbn']?.toString(),
      description: (json['description'] ?? '').toString(),
    );
  }

  final String id;
  final String title;
  final String author;
  final int stock;
  final String? isbn;
  final String description;

  bool get isAvailable => stock > 0;

  Book copyWith({
    String? title,
    String? author,
    int? stock,
    String? isbn,
    String? description,
  }) {
    return Book(
      id: id,
      title: title ?? this.title,
      author: author ?? this.author,
      stock: stock ?? this.stock,
      isbn: isbn ?? this.isbn,
      description: description ?? this.description,
    );
  }

  Map<String, Object?> toJson() => {
        'id': id,
        'title': title,
        'author': author,
        'stock': stock,
        'isbn': isbn,
        'description': description,
      };

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is Book &&
          other.id == id &&
          other.title == title &&
          other.author == author &&
          other.stock == stock &&
          other.isbn == isbn &&
          other.description == description;

  @override
  int get hashCode =>
      Object.hash(id, title, author, stock, isbn, description);
}

@immutable
class BookPage {
  const BookPage({
    required this.items,
    required this.nextCursor,
    required this.total,
  });

  final List<Book> items;
  final String? nextCursor;
  final int total;
}
