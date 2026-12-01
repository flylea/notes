import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:quote_card/core/settings/app_settings.dart';
import 'package:quote_card/features/quote/presentation/history_page.dart';
import 'package:quote_card/features/quote/presentation/home_page.dart';
import 'package:quote_card/features/quote/presentation/home_view_model.dart';
import 'package:quote_card/features/quote/presentation/quote_detail_page.dart';
import 'package:quote_card/features/settings/presentation/about_page.dart';
import 'package:quote_card/features/settings/presentation/settings_page.dart';

GoRouter createAppRouter({
  required HomeViewModel viewModel,
  required AppSettings settings,
  String initialLocation = '/',
}) {
  return GoRouter(
    initialLocation: initialLocation,
    refreshListenable: settings,
    routes: [
      GoRoute(
        path: '/',
        name: 'home',
        builder: (context, state) =>
            HomePage(viewModel: viewModel, settings: settings),
        routes: [
          GoRoute(
            path: 'quote/:id',
            name: 'quoteDetail',
            redirect: (context, state) {
              final id = state.pathParameters['id'];
              final valid =
                  id != null && RegExp(r'^[a-zA-Z0-9_-]+$').hasMatch(id);
              return valid ? null : '/';
            },
            builder: (context, state) => QuoteDetailPage(
              viewModel: viewModel,
              quoteId: state.pathParameters['id']!,
            ),
          ),
          GoRoute(
            path: 'history',
            name: 'history',
            builder: (context, state) => HistoryPage(viewModel: viewModel),
          ),
        ],
      ),
      GoRoute(
        path: '/settings',
        name: 'settings',
        builder: (context, state) => SettingsPage(
          settings: settings,
          viewModel: viewModel,
        ),
      ),
      GoRoute(
        path: '/about',
        name: 'about',
        builder: (context, state) => const AboutPage(),
      ),
    ],
    errorBuilder: (context, state) => const NotFoundPage(),
  );
}

class NotFoundPage extends StatelessWidget {
  const NotFoundPage({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('页面不存在')),
      body: Center(
        child: FilledButton(
          onPressed: () => context.go('/'),
          child: const Text('回到首页'),
        ),
      ),
    );
  }
}
