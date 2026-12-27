sealed class Attempt<T> {
  const Attempt();
}

final class Success<T> extends Attempt<T> {
  const Success(this.value);

  final T value;
}

final class Failure<T> extends Attempt<T> {
  const Failure(this.error, this.stackTrace);

  final Object error;
  final StackTrace stackTrace;
}

Attempt<int> parsePositive(String raw) {
  try {
    final value = int.parse(raw);
    if (value <= 0) throw FormatException('需要正整数', raw);
    return Success(value);
  } on FormatException catch (error, stackTrace) {
    return Failure(error, stackTrace);
  }
}

T unpackOr<T>(Attempt<T> attempt, T fallback) => switch (attempt) {
  Success(:final value) => value,
  Failure() => fallback,
};

Future<T> retry<T>(Future<T> Function() action, {int attempts = 3}) async {
  Object? lastError;
  StackTrace? lastStack;
  for (var index = 0; index < attempts; index++) {
    try {
      return await action();
    } catch (error, stackTrace) {
      lastError = error;
      lastStack = stackTrace;
    }
  }
  Error.throwWithStackTrace(lastError!, lastStack!);
}
