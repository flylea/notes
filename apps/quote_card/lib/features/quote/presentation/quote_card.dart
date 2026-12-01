import 'package:material_ui/material_ui.dart';

class QuoteCard extends StatelessWidget {
  const QuoteCard({
    required this.text,
    required this.author,
    this.isFavorite = false,
    this.onFavorite,
    super.key,
  });

  final String text;
  final String author;
  final bool isFavorite;
  final VoidCallback? onFavorite;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              text,
              style: theme.textTheme.headlineSmall?.copyWith(height: 1.6),
            ),
            const SizedBox(height: 20),
            Row(
              children: [
                Expanded(
                  child: Text(
                    '—— $author',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                ),
                if (onFavorite != null)
                  IconButton(
                    tooltip: isFavorite ? '取消收藏' : '收藏',
                    onPressed: onFavorite,
                    icon: Icon(
                      isFavorite ? Icons.favorite : Icons.favorite_border,
                      color: isFavorite ? theme.colorScheme.primary : null,
                    ),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
