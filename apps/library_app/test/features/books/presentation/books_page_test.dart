import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:library_app/app.dart';
import 'package:library_app/features/auth/data/mock_auth_repository.dart';
import 'package:library_app/features/auth/domain/auth_state.dart';
import 'package:library_app/features/auth/presentation/auth_controller.dart';
import 'package:library_app/features/books/data/mock_book_repository.dart';
import 'package:library_app/features/books/presentation/book_list_controller.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  testWidgets('signed-in user sees books and can search', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          bookRepositoryProvider.overrideWithValue(
            MockBookRepository(latency: Duration.zero),
          ),
          authRepositoryProvider.overrideWithValue(
            MockAuthRepository(
              latency: Duration.zero,
              initialUser: const AuthUser(
                id: 'reader@example.com',
                email: 'reader@example.com',
                role: 'reader',
              ),
            ),
          ),
        ],
        child: const LibraryApp(),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('图书馆'), findsWidgets);
    expect(find.text('Dart 语言精讲'), findsOneWidget);

    await tester.enterText(find.byType(TextField).first, 'Flutter');
    await tester.pump(const Duration(milliseconds: 350));
    await tester.pumpAndSettle();

    expect(find.text('Flutter 布局与渲染'), findsOneWidget);
  });
}
