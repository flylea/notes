import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:quote_card/app.dart';
import 'package:quote_card/features/quote/data/quote_repository.dart';
import 'package:quote_card/features/quote/domain/quote.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  testWidgets('renders quote and switches to next quote', (tester) async {
    final repository = MemoryQuoteRepository(
      initial: const [
        Quote(id: '1', text: '第一句', author: '甲'),
        Quote(id: '2', text: '第二句', author: '乙'),
      ],
    );

    await tester.pumpWidget(QuoteApp(repository: repository));
    await tester.pumpAndSettle();

    expect(find.text('名言卡片'), findsOneWidget);
    expect(find.text('第一句'), findsOneWidget);

    await tester.tap(find.text('换一句'));
    await tester.pumpAndSettle();

    expect(find.text('第二句'), findsOneWidget);
  });

  testWidgets('opens settings page', (tester) async {
    await tester.pumpWidget(
      QuoteApp(
        repository: MemoryQuoteRepository(
          initial: const [Quote(id: '1', text: '第一句', author: '甲')],
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byIcon(Icons.settings_outlined));
    await tester.pumpAndSettle();

    expect(find.text('设置'), findsOneWidget);
    expect(find.text('主题'), findsOneWidget);
  });

  testWidgets('toggles favorite from the quote card', (tester) async {
    await tester.pumpWidget(
      QuoteApp(
        repository: MemoryQuoteRepository(
          initial: const [Quote(id: '1', text: '第一句', author: '甲')],
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byIcon(Icons.favorite_border), findsOneWidget);
    await tester.tap(find.byIcon(Icons.favorite_border));
    await tester.pump();

    expect(find.byIcon(Icons.favorite), findsOneWidget);
  });
}
