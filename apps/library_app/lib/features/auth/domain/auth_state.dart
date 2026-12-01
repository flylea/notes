import 'package:meta/meta.dart';

enum AuthStatus { restoring, signedOut, signedIn }

@immutable
class AuthUser {
  const AuthUser({
    required this.id,
    required this.email,
    required this.role,
  });

  final String id;
  final String email;
  final String role;

  bool get isLibrarian => role == 'librarian' || role == 'admin';
}

@immutable
class AuthState {
  const AuthState({
    required this.status,
    this.user,
    this.errorMessage,
  });

  const AuthState.restoring()
      : status = AuthStatus.restoring,
        user = null,
        errorMessage = null;

  const AuthState.signedOut({this.errorMessage})
      : status = AuthStatus.signedOut,
        user = null;

  const AuthState.signedIn(AuthUser this.user)
      : status = AuthStatus.signedIn,
        errorMessage = null;

  final AuthStatus status;
  final AuthUser? user;
  final String? errorMessage;

  bool get isSignedIn => status == AuthStatus.signedIn;
}
