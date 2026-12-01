import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:library_app/features/books/presentation/book_list_controller.dart';
import 'package:library_app/features/loans/presentation/loans_controller.dart';
import 'package:library_app/shared/widgets/empty_view.dart';
import 'package:material_ui/material_ui.dart';

class BookDetailPage extends ConsumerWidget {
  const BookDetailPage({required this.bookId, super.key});

  final String bookId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(bookDetailProvider(bookId));
    return Scaffold(
      appBar: AppBar(title: const Text('图书详情')),
      body: async.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (error, stack) => EmptyView(
          title: '详情加载失败',
          message: error.toString(),
          action: FilledButton(
            onPressed: () => ref.invalidate(bookDetailProvider(bookId)),
            child: const Text('重试'),
          ),
        ),
        data: (book) => ListView(
          padding: const EdgeInsets.all(24),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      book.title,
                      style: Theme.of(context).textTheme.headlineSmall,
                    ),
                    const SizedBox(height: 8),
                    Text(book.author),
                    const SizedBox(height: 16),
                    Text('ISBN：${book.isbn ?? '未登记'}'),
                    const SizedBox(height: 8),
                    Text('可借：${book.stock} 册'),
                    if (book.description.isNotEmpty) ...[
                      const SizedBox(height: 16),
                      Text(book.description),
                    ],
                  ],
                ),
              ),
            ),
            const SizedBox(height: 24),
            FilledButton.icon(
              onPressed: book.isAvailable
                  ? () => _borrow(context, ref, book.id)
                  : null,
              icon: const Icon(Icons.book_outlined),
              label: Text(book.isAvailable ? '借阅' : '暂时无库存'),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _borrow(
    BuildContext context,
    WidgetRef ref,
    String id,
  ) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      final book = await ref.read(bookDetailProvider(id).future);
      await ref.read(loanRepositoryProvider).borrow(book);
      ref
        ..invalidate(bookDetailProvider(id))
        ..invalidate(bookListProvider)
        ..invalidate(loansProvider);
      messenger.showSnackBar(
        const SnackBar(content: Text('借阅成功，30 天后到期')),
      );
    } on Object catch (error) {
      messenger.showSnackBar(
        SnackBar(content: Text(error.toString())),
      );
    }
  }
}
