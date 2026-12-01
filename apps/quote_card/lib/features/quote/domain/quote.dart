import 'package:meta/meta.dart';

@immutable
class Quote {
  const Quote({
    required this.id,
    required this.text,
    required this.author,
  });

  factory Quote.fromJson(Map<String, Object?> json) {
    final text = (json['hitokoto'] ?? json['text']) as String?;
    if (text == null || text.trim().isEmpty) {
      throw const FormatException('名言内容为空');
    }
    return Quote(
      id: (json['id'] ?? json['uuid'] ?? text.hashCode).toString(),
      text: text.trim(),
      author: (json['from_who'] ?? json['from'] ?? json['author'] ?? '佚名')
          .toString(),
    );
  }

  final String id;
  final String text;
  final String author;

  Map<String, Object?> toJson() => {
    'id': id,
    'text': text,
    'author': author,
  };

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is Quote &&
          other.id == id &&
          other.text == text &&
          other.author == author;

  @override
  int get hashCode => Object.hash(id, text, author);

  @override
  String toString() => 'Quote($id, $text, $author)';
}
