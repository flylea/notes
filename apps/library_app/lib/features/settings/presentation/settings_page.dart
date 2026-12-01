import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:library_app/core/config/app_config.dart';
import 'package:library_app/core/network/online_controller.dart';
import 'package:library_app/core/theme/theme_mode_controller.dart';
import 'package:library_app/features/auth/presentation/auth_controller.dart';
import 'package:library_app/features/books/data/mock_book_repository.dart';
import 'package:library_app/features/books/presentation/book_list_controller.dart';
import 'package:material_ui/material_ui.dart';

class SettingsPage extends ConsumerWidget {
  const SettingsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final mode = ref.watch(themeModeProvider);
    final online = ref.watch(onlineProvider);
    final auth = ref.watch(authControllerProvider);
    final config = ref.watch(appConfigProvider);
    final repository = ref.watch(bookRepositoryProvider);
    final backend = repository is MockBookRepository ? '本地演示数据' : 'Supabase';

    return Scaffold(
      appBar: AppBar(title: const Text('设置')),
      body: ListView(
        children: [
          ListTile(
            leading: const Icon(Icons.person_outline),
            title: Text(auth.user?.email ?? '未登录'),
            subtitle: Text('角色：${auth.user?.role ?? '游客'}'),
            trailing: TextButton(
              onPressed: () =>
                  ref.read(authControllerProvider.notifier).signOut(),
              child: const Text('退出'),
            ),
          ),
          const Divider(),
          const ListTile(
            leading: Icon(Icons.palette_outlined),
            title: Text('主题'),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: SegmentedButton<ThemeMode>(
              segments: const [
                ButtonSegment(value: ThemeMode.system, label: Text('跟随系统')),
                ButtonSegment(value: ThemeMode.light, label: Text('浅色')),
                ButtonSegment(value: ThemeMode.dark, label: Text('深色')),
              ],
              selected: {mode},
              onSelectionChanged: (selection) =>
                  ref.read(themeModeProvider.notifier).setMode(selection.first),
            ),
          ),
          const Divider(),
          SwitchListTile(
            secondary: const Icon(Icons.wifi_outlined),
            title: const Text('模拟在线'),
            subtitle: const Text('关闭后列表仍可读，借阅会失败'),
            value: online,
            onChanged: (value) =>
                ref.read(onlineProvider.notifier).setOnline(value),
          ),
          ListTile(
            leading: const Icon(Icons.storage_outlined),
            title: const Text('当前数据源'),
            subtitle: Text(backend),
          ),
          ListTile(
            leading: const Icon(Icons.cloud_outlined),
            title: const Text('Supabase 配置'),
            subtitle: Text(config.hasSupabase ? '已配置' : '未配置，使用本地演示数据'),
          ),
          const Divider(),
          const ListTile(
            leading: Icon(Icons.info_outline),
            title: Text('关于'),
            subtitle: Text('图书馆应用 1.0.0'),
          ),
        ],
      ),
    );
  }
}
