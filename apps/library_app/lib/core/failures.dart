sealed class AppFailure implements Exception {
  const AppFailure(this.message);

  final String message;

  @override
  String toString() => message;
}

class OfflineFailure extends AppFailure {
  const OfflineFailure() : super('网络不可用，已显示本地数据');
}

class ConflictFailure extends AppFailure {
  const ConflictFailure(super.message);
}

class NotFoundFailure extends AppFailure {
  const NotFoundFailure(super.message);
}

class ValidationFailure extends AppFailure {
  const ValidationFailure(super.message);
}
