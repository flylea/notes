import 'package:meta/meta.dart';

@immutable
class Loan {
  const Loan({
    required this.id,
    required this.bookId,
    required this.bookTitle,
    required this.borrowedAt,
    required this.dueAt,
    this.returnedAt,
  });

  final String id;
  final String bookId;
  final String bookTitle;
  final DateTime borrowedAt;
  final DateTime dueAt;
  final DateTime? returnedAt;

  bool get isActive => returnedAt == null;

  bool get isOverdue =>
      isActive && DateTime.now().isAfter(dueAt);

  Loan copyWith({DateTime? returnedAt}) {
    return Loan(
      id: id,
      bookId: bookId,
      bookTitle: bookTitle,
      borrowedAt: borrowedAt,
      dueAt: dueAt,
      returnedAt: returnedAt ?? this.returnedAt,
    );
  }
}
