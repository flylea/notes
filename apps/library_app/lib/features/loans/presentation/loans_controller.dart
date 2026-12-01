import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:library_app/features/books/presentation/book_list_controller.dart';
import 'package:library_app/features/loans/data/mock_loan_repository.dart';
import 'package:library_app/features/loans/domain/loan.dart';
import 'package:library_app/features/loans/domain/loan_repository.dart';

final loanRepositoryProvider = Provider<LoanRepository>(
  (ref) => MockLoanRepository(books: ref.watch(bookRepositoryProvider)),
);

final loansProvider = AsyncNotifierProvider<LoansController, List<Loan>>(
  LoansController.new,
);

class LoansController extends AsyncNotifier<List<Loan>> {
  @override
  Future<List<Loan>> build() => ref.read(loanRepositoryProvider).list();

  Future<void> returnLoan(String loanId) async {
    await ref.read(loanRepositoryProvider).returnLoan(loanId);
    ref
      ..invalidateSelf()
      ..invalidate(bookListProvider);
  }
}
