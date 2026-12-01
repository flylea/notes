import 'package:library_app/features/books/domain/book.dart';
import 'package:library_app/features/books/domain/book_repository.dart';
import 'package:library_app/features/loans/domain/loan.dart';
import 'package:library_app/features/loans/domain/loan_repository.dart';

class MockLoanRepository implements LoanRepository {
  MockLoanRepository({
    required this.books,
    this.latency = const Duration(milliseconds: 150),
  });

  final BookRepository books;
  final Duration latency;
  final List<Loan> _loans = [];

  @override
  Future<List<Loan>> list() async {
    await _wait();
    return List.unmodifiable(_loans);
  }

  @override
  Future<Loan> borrow(Book book) async {
    await _wait();
    await books.borrow(book.id);
    final now = DateTime.now();
    final loan = Loan(
      id: 'loan-${now.microsecondsSinceEpoch}',
      bookId: book.id,
      bookTitle: book.title,
      borrowedAt: now,
      dueAt: now.add(const Duration(days: 30)),
    );
    _loans.insert(0, loan);
    return loan;
  }

  @override
  Future<void> returnLoan(String loanId) async {
    await _wait();
    final index = _loans.indexWhere((loan) => loan.id == loanId);
    if (index == -1) {
      return;
    }
    final loan = _loans[index];
    if (!loan.isActive) {
      return;
    }
    await books.returnBook(loan.bookId);
    _loans[index] = loan.copyWith(returnedAt: DateTime.now());
  }

  Future<void> _wait() async {
    if (latency > Duration.zero) {
      await Future<void>.delayed(latency);
    }
  }
}
