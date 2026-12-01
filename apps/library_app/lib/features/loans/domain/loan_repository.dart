import 'package:library_app/features/books/domain/book.dart';
import 'package:library_app/features/loans/domain/loan.dart';

abstract interface class LoanRepository {
  Future<List<Loan>> list();

  Future<Loan> borrow(Book book);

  Future<void> returnLoan(String loanId);
}
