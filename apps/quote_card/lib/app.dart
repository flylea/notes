import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:quote_card/core/router/app_router.dart';
import 'package:quote_card/core/settings/app_settings.dart';
import 'package:quote_card/core/theme/app_theme.dart';
import 'package:quote_card/features/quote/data/quote_api.dart';
import 'package:quote_card/features/quote/data/quote_repository.dart';
import 'package:quote_card/features/quote/presentation/home_view_model.dart';
import 'package:quote_card/shared/widgets/empty_view.dart';

class QuoteApp extends StatefulWidget {
  const QuoteApp({this.repository, super.key});

  final QuoteRepository? repository;

  @override
  State<QuoteApp> createState() => _QuoteAppState();
}

class _QuoteAppState extends State<QuoteApp> {
  late final AppSettings _settings;
  HomeViewModel? _viewModel;
  GoRouter? _router;
  Object? _startupError;

  @override
  void initState() {
    super.initState();
    _settings = AppSettings();
    _bootstrap();
  }

  Future<void> _bootstrap() async {
    try {
      await _settings.init();
      final repository =
          widget.repository ??
          QuoteRepositoryImpl(
            source: QuoteApi(),
            store: _settings.preferences == null
                ? null
                : SharedPreferencesQuoteStore(_settings.preferences!),
          );
      final viewModel = HomeViewModel(repository: repository);
      await viewModel.init();
      if (!mounted) {
        viewModel.dispose();
        return;
      }
      setState(() {
        _viewModel = viewModel;
        _router = createAppRouter(viewModel: viewModel, settings: _settings);
      });
    } on Object catch (error) {
      if (mounted) {
        setState(() => _startupError = error);
      }
    }
  }

  @override
  void dispose() {
    _router?.dispose();
    _viewModel?.dispose();
    _settings.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final router = _router;
    if (router == null) {
      return MaterialApp(
        theme: buildAppTheme(Brightness.light),
        darkTheme: buildAppTheme(Brightness.dark),
        builder: _mediaQueryBuilder,
        home: Scaffold(
          body: _startupError == null
              ? const Center(child: CircularProgressIndicator())
              : EmptyView(
                  title: '启动失败',
                  message: _startupError.toString(),
                ),
        ),
      );
    }
    return AnimatedBuilder(
      animation: _settings,
      builder: (context, _) => MaterialApp.router(
        title: '名言卡片',
        theme: buildAppTheme(Brightness.light),
        darkTheme: buildAppTheme(Brightness.dark),
        themeMode: _settings.themeMode,
        builder: _mediaQueryBuilder,
        routerConfig: router,
      ),
    );
  }

  Widget _mediaQueryBuilder(BuildContext context, Widget? child) {
    return MediaQuery(
      data: MediaQuery.of(context).copyWith(
        textScaler: TextScaler.linear(_settings.textScale),
      ),
      child: child ?? const SizedBox.shrink(),
    );
  }
}
