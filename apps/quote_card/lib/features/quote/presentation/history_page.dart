import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:quote_card/features/quote/domain/quote.dart';
import 'package:quote_card/features/quote/presentation/home_view_model.dart';
import 'package:quote_card/shared/widgets/empty_view.dart';

class HistoryPage extends StatefulWidget {
  const HistoryPage({required this.viewModel, super.key});

  final HomeViewModel viewModel;

  @override
  State<HistoryPage> createState() => _HistoryPageState();
}

class _HistoryPageState extends State<HistoryPage> {
  final _queryController = TextEditingController();
  String _query = '';

  @override
  void dispose() {
    _queryController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: widget.viewModel,
      builder: (context, _) {
        final quotes = _filter(widget.viewModel.history);
        return Scaffold(
          appBar: AppBar(title: const Text('历史记录')),
          body: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
                child: TextField(
                  controller: _queryController,
                  onChanged: (value) => setState(() => _query = value.trim()),
                  decoration: InputDecoration(
                    prefixIcon: const Icon(Icons.search),
                    hintText: '搜索内容或作者',
                    suffixIcon: _query.isEmpty
                        ? null
                        : IconButton(
                            onPressed: () {
                              _queryController.clear();
                              setState(() => _query = '');
                            },
                            icon: const Icon(Icons.clear),
                          ),
                    border: const OutlineInputBorder(),
                  ),
                ),
              ),
              Expanded(
                child: quotes.isEmpty
                    ? EmptyView(
                        title: _query.isEmpty ? '还没有记录' : '没有匹配结果',
                        message: _query.isEmpty
                            ? '回首页换一句，记录会出现在这里。'
                            : '换个关键词试试。',
                      )
                    : ListView.separated(
                        itemCount: quotes.length,
                        separatorBuilder: (_, _) => const Divider(height: 1),
                        itemBuilder: (context, index) {
                          final quote = quotes[index];
                          final isFavorite = widget.viewModel.isFavorite(
                            quote.id,
                          );
                          return ListTile(
                            title: Text(
                              quote.text,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                            ),
                            subtitle: Text(quote.author),
                            trailing: IconButton(
                              tooltip: isFavorite ? '取消收藏' : '收藏',
                              onPressed: () => _toggleFavorite(context, quote),
                              icon: Icon(
                                isFavorite
                                    ? Icons.favorite
                                    : Icons.favorite_border,
                              ),
                            ),
                            onTap: () {
                              widget.viewModel.select(quote);
                              context.pop();
                            },
                          );
                        },
                      ),
              ),
            ],
          ),
        );
      },
    );
  }

  List<Quote> _filter(List<Quote> quotes) {
    if (_query.isEmpty) {
      return quotes;
    }
    final lowered = _query.toLowerCase();
    return quotes
        .where(
          (quote) =>
              quote.text.toLowerCase().contains(lowered) ||
              quote.author.toLowerCase().contains(lowered),
        )
        .toList(growable: false);
  }

  Future<void> _toggleFavorite(BuildContext context, Quote quote) async {
    if (widget.viewModel.current?.id != quote.id) {
      widget.viewModel.select(quote);
    }
    final saved = await widget.viewModel.toggleFavorite();
    if (!saved && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('收藏失败，请稍后再试')),
      );
    }
  }
}
