import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:quote_card/features/quote/presentation/home_view_model.dart';
import 'package:quote_card/features/quote/presentation/quote_card.dart';
import 'package:quote_card/shared/widgets/empty_view.dart';

class QuoteDetailPage extends StatelessWidget {
  const QuoteDetailPage({
    required this.viewModel,
    required this.quoteId,
    super.key,
  });

  final HomeViewModel viewModel;
  final String quoteId;

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: viewModel,
      builder: (context, _) {
        final quote = viewModel.findById(quoteId);
        return Scaffold(
          appBar: AppBar(
            title: const Text('详情'),
            leading: IconButton(
              tooltip: '返回',
              onPressed: () {
                if (context.canPop()) {
                  context.pop();
                } else {
                  context.go('/');
                }
              },
              icon: const Icon(Icons.arrow_back),
            ),
          ),
          body: quote == null
              ? const EmptyView(
                  title: '记录不存在',
                  message: '深链打开时历史还没加载完，回首页再试一次。',
                )
              : Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: QuoteCard(
                      text: quote.text,
                      author: quote.author,
                      isFavorite: viewModel.isFavorite(quote.id),
                      onFavorite: () => _toggleFavorite(context),
                    ),
                  ),
                ),
          bottomNavigationBar: quote == null
              ? null
              : SafeArea(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: FilledButton(
                      onPressed: () => context.go('/'),
                      child: const Text('回到首页'),
                    ),
                  ),
                ),
        );
      },
    );
  }

  Future<void> _toggleFavorite(BuildContext context) async {
    final saved = await viewModel.toggleFavorite();
    if (!saved && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('收藏失败，请稍后再试')),
      );
    }
  }
}
