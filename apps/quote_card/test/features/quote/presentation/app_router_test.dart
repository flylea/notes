import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:quote_card/core/router/app_router.dart';
import 'package:quote_card/core/settings/app_settings.dart';
import 'package:quote_card/features/quote/data/quote_repository.dart';
import 'package:quote_card/features/quote/domain/quote.dart';
import 'package:quote_card/features/quote/presentation/home_view_model.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  testWidgets('deep link opens an existing quote', (tester) async {
    final viewModel = HomeViewModel(
      repository: MemoryQuoteRepository(
        initial: const [Quote(id: '1', text: '第一句', author: '甲')],
      ),
    );
    await viewModel.init();
    final settings = AppSettings();
    await settings.init();
    final router = createAppRouter(
      viewModel: viewModel,
      settings: settings,
      initialLocation: '/quote/1',
    );

    await tester.pumpWidget(MaterialApp.router(routerConfig: router));
    await tester.pumpAndSettle();

    expect(find.text('详情'), findsOneWidget);
    expect(find.text('第一句'), findsOneWidget);
  });

  testWidgets('invalid quote id redirects home', (tester) async {
    final viewModel = HomeViewModel(
      repository: MemoryQuoteRepository(
        initial: const [Quote(id: '1', text: '第一句', author: '甲')],
      ),
    );
    await viewModel.init();
    final settings = AppSettings();
    await settings.init();
    final router = createAppRouter(
      viewModel: viewModel,
      settings: settings,
      initialLocation: '/quote/%20',
    );

    await tester.pumpWidget(MaterialApp.router(routerConfig: router));
    await tester.pumpAndSettle();

    expect(find.text('名言卡片'), findsOneWidget);
  });
}
