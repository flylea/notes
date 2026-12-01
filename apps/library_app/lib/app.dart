import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:library_app/core/router/app_router.dart';
import 'package:library_app/core/theme/library_theme.dart';
import 'package:library_app/core/theme/theme_mode_controller.dart';
import 'package:material_ui/material_ui.dart';

class LibraryApp extends ConsumerStatefulWidget {
  const LibraryApp({super.key});

  @override
  ConsumerState<LibraryApp> createState() => _LibraryAppState();
}

class _LibraryAppState extends ConsumerState<LibraryApp> {
  late final GoRouter _router;

  @override
  void initState() {
    super.initState();
    _router = createLibraryRouter(ref);
  }

  @override
  void dispose() {
    _router.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final mode = ref.watch(themeModeProvider);
    return MaterialApp.router(
      title: '图书馆',
      theme: buildLibraryTheme(Brightness.light),
      darkTheme: buildLibraryTheme(Brightness.dark),
      themeMode: mode,
      routerConfig: _router,
    );
  }
}
