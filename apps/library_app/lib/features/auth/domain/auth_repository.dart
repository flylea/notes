import 'package:library_app/features/auth/domain/auth_state.dart';

abstract interface class AuthRepository {
  Future<AuthState> restore();

  Future<AuthUser> signIn({
    required String email,
    required String secret,
  });

  Future<void> signOut();
}
