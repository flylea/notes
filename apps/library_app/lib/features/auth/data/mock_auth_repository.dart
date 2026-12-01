import 'package:library_app/features/auth/domain/auth_repository.dart';
import 'package:library_app/features/auth/domain/auth_state.dart';

class MockAuthRepository implements AuthRepository {
  MockAuthRepository({
    this.latency = const Duration(milliseconds: 200),
    AuthUser? initialUser,
  }) : _user = initialUser;

  final Duration latency;
  AuthUser? _user;

  @override
  Future<AuthState> restore() async {
    await _wait();
    final user = _user;
    return user == null
        ? const AuthState.signedOut()
        : AuthState.signedIn(user);
  }

  @override
  Future<AuthUser> signIn({
    required String email,
    required String secret,
  }) async {
    await _wait();
    if (!email.contains('@')) {
      throw const FormatException('邮箱格式不正确');
    }
    if (secret.length < 6) {
      throw const FormatException('密码至少 6 位');
    }
    final user = AuthUser(
      id: email,
      email: email,
      role: email.startsWith('librarian') ? 'librarian' : 'reader',
    );
    _user = user;
    return user;
  }

  @override
  Future<void> signOut() async {
    await _wait();
    _user = null;
  }

  Future<void> _wait() async {
    if (latency > Duration.zero) {
      await Future<void>.delayed(latency);
    }
  }
}
