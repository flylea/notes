import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:quote_card/core/settings/app_settings.dart';
import 'package:quote_card/features/quote/presentation/home_view_model.dart';
import 'package:quote_card/features/quote/presentation/quote_card.dart';
import 'package:quote_card/shared/widgets/empty_view.dart';

class HomePage extends StatelessWidget {
  const HomePage({
    required this.viewModel,
    required this.settings,
    super.key,
  });

  final HomeViewModel viewModel;
  final AppSettings settings;

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: Listenable.merge([viewModel, settings]),
      builder: (context, _) {
        return Scaffold(
          appBar: AppBar(
            title: const Text('名言卡片'),
            actions: [
              IconButton(
                tooltip: '历史记录',
                onPressed: () => context.push('/history'),
                icon: const Icon(Icons.history),
              ),
              IconButton(
                tooltip: '切换主题',
                onPressed: settings.toggle,
                icon: Icon(
                  switch (settings.themeMode) {
                    ThemeMode.dark => Icons.dark_mode,
                    ThemeMode.light => Icons.light_mode,
                    ThemeMode.system => Icons.brightness_auto,
                  },
                ),
              ),
              IconButton(
                tooltip: '设置',
                onPressed: () => context.push('/settings'),
                icon: const Icon(Icons.settings_outlined),
              ),
            ],
          ),
          body: LayoutBuilder(
            builder: (context, constraints) {
              final horizontal = constraints.maxWidth >= 840
                  ? 48.0
                  : constraints.maxWidth >= 600
                  ? 32.0
                  : 16.0;
              return Padding(
                padding: EdgeInsets.symmetric(
                  horizontal: horizontal,
                  vertical: 24,
                ),
                child: _body(context),
              );
            },
          ),
          floatingActionButton: FloatingActionButton.extended(
            onPressed: viewModel.isLoading ? null : viewModel.loadNext,
            icon: const Icon(Icons.refresh),
            label: const Text('换一句'),
          ),
        );
      },
    );
  }

  Widget _body(BuildContext context) {
    return switch (viewModel.state) {
      QuoteInitial() || QuoteLoading(previous: null) => const Center(
        child: CircularProgressIndicator(),
      ),
      QuoteEmpty() => EmptyView(
        title: '还没有名言',
        message: '点“换一句”加载一条。',
        action: FilledButton.icon(
          onPressed: viewModel.loadNext,
          icon: const Icon(Icons.refresh),
          label: const Text('加载'),
        ),
      ),
      QuoteError(:final message, previous: null) => EmptyView(
        title: '这一句没拿到',
        message: message,
        action: FilledButton.icon(
          onPressed: viewModel.loadNext,
          icon: const Icon(Icons.refresh),
          label: const Text('重试'),
        ),
      ),
      final QuoteViewState state => _quoteBody(context, state),
    };
  }

  Widget _quoteBody(BuildContext context, QuoteViewState state) {
    final quote = switch (state) {
      QuoteData(:final quote) => quote,
      QuoteLoading(:final previous) => previous!,
      QuoteError(:final previous) => previous!,
      QuoteInitial() || QuoteEmpty() => throw StateError('没有可显示的名言'),
    };
    final isFavorite = switch (state) {
      QuoteData(:final isFavorite) => isFavorite,
      _ => viewModel.isFavorite(quote.id),
    };
    final error = state is QuoteError ? state.message : null;
    final loading = state is QuoteLoading;
    return Column(
      children: [
        if (error != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 16),
            child: MaterialBanner(
              content: Text(error),
              actions: [
                TextButton(
                  onPressed: viewModel.loadNext,
                  child: const Text('重试'),
                ),
              ],
            ),
          ),
        if (loading) const LinearProgressIndicator(minHeight: 2),
        Expanded(
          child: Center(
            child: SingleChildScrollView(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 680),
                child: AnimatedSwitcher(
                  duration: const Duration(milliseconds: 300),
                  switchInCurve: Curves.easeOut,
                  switchOutCurve: Curves.easeIn,
                  child: InkWell(
                    key: ValueKey(quote.id),
                    borderRadius: BorderRadius.circular(20),
                    onTap: () => context.push('/quote/${quote.id}'),
                    child: QuoteCard(
                      text: quote.text,
                      author: quote.author,
                      isFavorite: isFavorite,
                      onFavorite: () => _toggleFavorite(context),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
        Text(
          '点卡片看详情',
          style: Theme.of(context).textTheme.bodySmall,
        ),
      ],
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
