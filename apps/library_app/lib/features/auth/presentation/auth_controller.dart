import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:library_app/features/auth/data/mock_auth_repository.dart';
import 'package:library_app/features/auth/domain/auth_repository.dart';
import 'package:library_app/features/auth/domain/auth_state.dart';
import 'package:material_ui/material_ui.dart';

final authRepositoryProvider = Provider<AuthRepository>(
  (ref) => MockAuthRepository(),
);

final authControllerProvider =
    NotifierProvider<AuthController, AuthState>(AuthController.new);

class AuthController extends Notifier<AuthState> {
  @override
  AuthState build() {
    Future<void>.microtask(_restore);
    return const AuthState.restoring();
  }

  Future<void> _restore() async {
    try {
      state = await ref.read(authRepositoryProvider).restore();
    } on Object catch (error) {
      state = AuthState.signedOut(errorMessage: error.toString());
    }
  }

  Future<void> signIn({
    required String email,
    required String secret,
  }) async {
    try {
      final user = await ref.read(authRepositoryProvider).signIn(
            email: email,
            secret: secret,
          );
      state = AuthState.signedIn(user);
    } on Object catch (error) {
      state = AuthState.signedOut(errorMessage: error.toString());
      rethrow;
    }
  }

  Future<void> signOut() async {
    await ref.read(authRepositoryProvider).signOut();
    state = const AuthState.signedOut();
  }
}

class AuthListenable extends ChangeNotifier {
  AuthState _state = const AuthState.restoring();

  AuthState get state => _state;

  void update(AuthState next) {
    _state = next;
    notifyListeners();
  }
}

final authListenableProvider = Provider<AuthListenable>((ref) {
  final listenable = AuthListenable();
  ref
    ..onDispose(listenable.dispose)
    ..listen<AuthState>(
      authControllerProvider,
      (_, next) => listenable.update(next),
      fireImmediately: true,
    );
  return listenable;
});
