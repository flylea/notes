import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:quote_card/core/settings/app_settings.dart';
import 'package:quote_card/features/quote/presentation/home_view_model.dart';

class SettingsPage extends StatelessWidget {
  const SettingsPage({
    required this.settings,
    required this.viewModel,
    super.key,
  });

  final AppSettings settings;
  final HomeViewModel viewModel;

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: settings,
      builder: (context, _) {
        return Scaffold(
          appBar: AppBar(title: const Text('设置')),
          body: ListView(
            children: [
              const ListTile(
                leading: Icon(Icons.palette_outlined),
                title: Text('主题'),
                subtitle: Text('跟随系统、浅色或深色'),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: SegmentedButton<ThemeMode>(
                  segments: const [
                    ButtonSegment(
                      value: ThemeMode.system,
                      label: Text('跟随系统'),
                    ),
                    ButtonSegment(value: ThemeMode.light, label: Text('浅色')),
                    ButtonSegment(value: ThemeMode.dark, label: Text('深色')),
                  ],
                  selected: {settings.themeMode},
                  onSelectionChanged: (selection) {
                    settings.setThemeMode(selection.first);
                  },
                ),
              ),
              const Divider(),
              const ListTile(
                leading: Icon(Icons.text_fields),
                title: Text('正文字号'),
                subtitle: Text('影响整个 App，重启后保留'),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: SegmentedButton<double>(
                  segments: const [
                    ButtonSegment(value: 0.9, label: Text('小')),
                    ButtonSegment(value: 1, label: Text('标准')),
                    ButtonSegment(value: 1.15, label: Text('大')),
                  ],
                  selected: {settings.textScale},
                  onSelectionChanged: (selection) {
                    settings.setTextScale(selection.first);
                  },
                ),
              ),
              const Divider(),
              ListTile(
                leading: const Icon(Icons.delete_outline),
                title: const Text('清空历史与收藏'),
                subtitle: Text(
                  '当前 ${viewModel.history.length} 条，'
                  '${viewModel.repository.favoriteIds.length} 条收藏',
                ),
                onTap: () => _confirmClear(context),
              ),
              ListTile(
                leading: const Icon(Icons.info_outline),
                title: const Text('关于'),
                subtitle: const Text('版本与开源许可'),
                onTap: () => context.push('/about'),
              ),
            ],
          ),
        );
      },
    );
  }

  Future<void> _confirmClear(BuildContext context) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('清空历史与收藏？'),
        content: const Text('清空后无法恢复，主题设置会保留。'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('取消'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('清空'),
          ),
        ],
      ),
    );
    if (confirmed ?? false) {
      await viewModel.clearHistory();
    }
  }
}
