import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:library_app/features/books/domain/book.dart';
import 'package:library_app/features/books/presentation/book_list_controller.dart';
import 'package:library_app/shared/widgets/empty_view.dart';
import 'package:material_ui/material_ui.dart';

class BooksPage extends ConsumerStatefulWidget {
  const BooksPage({super.key});

  @override
  ConsumerState<BooksPage> createState() => _BooksPageState();
}

class _BooksPageState extends ConsumerState<BooksPage> {
  final _searchController = TextEditingController();
  Timer? _debounce;

  @override
  void dispose() {
    _debounce?.cancel();
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(bookListProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('图书馆')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
            child: TextField(
              controller: _searchController,
              onChanged: _onSearchChanged,
              decoration: InputDecoration(
                prefixIcon: const Icon(Icons.search),
                hintText: '搜索书名、作者或 ISBN',
                border: const OutlineInputBorder(),
                suffixIcon: _searchController.text.isEmpty
                    ? null
                    : IconButton(
                        onPressed: () {
                          _searchController.clear();
                          _onSearchChanged('');
                        },
                        icon: const Icon(Icons.clear),
                      ),
              ),
            ),
          ),
          Expanded(
            child: async.when(
              loading: () =>
                  const Center(child: CircularProgressIndicator()),
              error: (error, stack) => EmptyView(
                title: '书单加载失败',
                message: error.toString(),
                action: FilledButton(
                  onPressed: () => ref.invalidate(bookListProvider),
                  child: const Text('重试'),
                ),
              ),
              data: (state) => _buildList(state),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildList(BookListState state) {
    if (state.books.isEmpty) {
      return EmptyView(
        title: state.query.isEmpty ? '书目为空' : '没有找到匹配的书',
        message: state.query.isEmpty ? '换一个后端或稍后重试。' : '换个关键词试试。',
      );
    }
    return RefreshIndicator(
      onRefresh: () => ref.read(bookListProvider.notifier).refresh(),
      child: NotificationListener<ScrollNotification>(
        onNotification: (notification) {
          if (notification.metrics.extentAfter < 240) {
            ref.read(bookListProvider.notifier).loadMore();
          }
          return false;
        },
        child: ListView.separated(
          physics: const AlwaysScrollableScrollPhysics(),
          itemCount: state.books.length + 1,
          separatorBuilder: (_, _) => const Divider(height: 1),
          itemBuilder: (context, index) {
            if (index == state.books.length) {
              return _Footer(state: state);
            }
            final book = state.books[index];
            return _BookTile(
              book: book,
              favorite: state.favoriteIds.contains(book.id),
              onFavorite: () => ref
                  .read(bookListProvider.notifier)
                  .toggleFavorite(book.id),
            );
          },
        ),
      ),
    );
  }

  void _onSearchChanged(String value) {
    _debounce?.cancel();
    setState(() {});
    _debounce = Timer(
      const Duration(milliseconds: 300),
      () => ref.read(bookListProvider.notifier).search(value.trim()),
    );
  }
}

class _BookTile extends StatelessWidget {
  const _BookTile({
    required this.book,
    required this.favorite,
    required this.onFavorite,
  });

  final Book book;
  final bool favorite;
  final VoidCallback onFavorite;

  @override
  Widget build(BuildContext context) {
    return ListTile(
      title: Text(book.title),
      subtitle: Text('${book.author} · 可借 ${book.stock} 册'),
      leading: CircleAvatar(
        child: Text(book.title.characters.first),
      ),
      trailing: IconButton(
        tooltip: favorite ? '取消收藏' : '收藏',
        onPressed: onFavorite,
        icon: Icon(favorite ? Icons.favorite : Icons.favorite_border),
      ),
      onTap: () => context.push('/books/${book.id}'),
    );
  }
}

class _Footer extends StatelessWidget {
  const _Footer({required this.state});

  final BookListState state;

  @override
  Widget build(BuildContext context) {
    if (state.errorMessage != null) {
      return Padding(
        padding: const EdgeInsets.all(16),
        child: Text(
          state.errorMessage!,
          textAlign: TextAlign.center,
          style: TextStyle(color: Theme.of(context).colorScheme.error),
        ),
      );
    }
    if (state.isLoadingMore) {
      return const Padding(
        padding: EdgeInsets.all(16),
        child: Center(child: CircularProgressIndicator()),
      );
    }
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Center(
        child: Text(
          state.hasMore ? '继续下滑加载' : '已经到底了',
          style: Theme.of(context).textTheme.bodySmall,
        ),
      ),
    );
  }
}
