import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:library_app/features/auth/data/mock_auth_repository.dart';
import 'package:library_app/features/auth/domain/auth_state.dart';
import 'package:library_app/features/auth/presentation/auth_controller.dart';

void main() {
  test('restores signed out and signs in', () async {
    final container = ProviderContainer(
      overrides: [
        authRepositoryProvider.overrideWithValue(
          MockAuthRepository(latency: Duration.zero),
        ),
      ],
    );
    addTearDown(container.dispose);

    container.read(authControllerProvider);
    await Future<void>.delayed(const Duration(milliseconds: 1));
    expect(container.read(authControllerProvider).status, AuthStatus.signedOut);

    await container.read(authControllerProvider.notifier).signIn(
          email: 'reader@example.com',
          secret: 'demo123',
        );

    final state = container.read(authControllerProvider);
    expect(state.status, AuthStatus.signedIn);
    expect(state.user?.email, 'reader@example.com');
  });

  test('rejects invalid credentials without signing in', () async {
    final container = ProviderContainer(
      overrides: [
        authRepositoryProvider.overrideWithValue(
          MockAuthRepository(latency: Duration.zero),
        ),
      ],
    );
    addTearDown(container.dispose);
    container.read(authControllerProvider);
    await Future<void>.delayed(const Duration(milliseconds: 1));

    await expectLater(
      container.read(authControllerProvider.notifier).signIn(
            email: 'bad',
            secret: '123',
          ),
      throwsFormatException,
    );
    expect(container.read(authControllerProvider).status, AuthStatus.signedOut);
  });
}
