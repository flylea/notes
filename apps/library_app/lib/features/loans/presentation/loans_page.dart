import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:library_app/features/loans/domain/loan.dart';
import 'package:library_app/features/loans/presentation/loans_controller.dart';
import 'package:library_app/shared/widgets/empty_view.dart';
import 'package:material_ui/material_ui.dart';

class LoansPage extends ConsumerWidget {
  const LoansPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(loansProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('我的借阅')),
      body: async.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (error, stack) => EmptyView(
          title: '借阅记录加载失败',
          message: error.toString(),
          action: FilledButton(
            onPressed: () => ref.invalidate(loansProvider),
            child: const Text('重试'),
          ),
        ),
        data: (loans) => loans.isEmpty
            ? const EmptyView(
                title: '还没有借阅',
                message: '去书单挑一本，借阅记录会出现在这里。',
              )
            : ListView.separated(
                itemCount: loans.length,
                separatorBuilder: (_, _) => const Divider(height: 1),
                itemBuilder: (context, index) {
                  final loan = loans[index];
                  return _LoanTile(loan: loan);
                },
              ),
      ),
    );
  }
}

class _LoanTile extends ConsumerWidget {
  const _LoanTile({required this.loan});

  final Loan loan;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final status = loan.returnedAt != null
        ? '已归还'
        : loan.isOverdue
            ? '已超期'
            : '借阅中';
    return ListTile(
      leading: Icon(
        loan.returnedAt != null ? Icons.check_circle_outline : Icons.schedule,
      ),
      title: Text(loan.bookTitle),
      subtitle: Text(
        '${_date(loan.borrowedAt)} 借出 · 应还 ${_date(loan.dueAt)} · $status',
      ),
      trailing: loan.isActive
          ? TextButton(
              onPressed: () => _return(context, ref),
              child: const Text('归还'),
            )
          : null,
    );
  }

  Future<void> _return(BuildContext context, WidgetRef ref) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ref.read(loansProvider.notifier).returnLoan(loan.id);
      messenger.showSnackBar(const SnackBar(content: Text('归还成功')));
    } on Object catch (error) {
      messenger.showSnackBar(SnackBar(content: Text(error.toString())));
    }
  }

  String _date(DateTime value) =>
      '${value.year}-${value.month.toString().padLeft(2, '0')}-${value.day.toString().padLeft(2, '0')}';
}
