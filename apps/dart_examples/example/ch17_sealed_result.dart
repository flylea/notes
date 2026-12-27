sealed class Result<T> {
  const Result();
}

final class Success<T> extends Result<T> {
  const Success(this.value);
  final T value;
}

final class Failure<T> extends Result<T> {
  const Failure(this.error);
  final Object error;
}

T valueOr<T>(Result<T> result, T fallback) => switch (result) {
  Success(:final value) => value,
  Failure() => fallback,
};

String describe<T>(Result<T> result) => switch (result) {
  Success(:final value) => '成功：$value',
  Failure(:final error) => '失败：$error',
};

void main() {
  const ok = Success(42);
  const failed = Failure<int>('服务器错误');
  print(valueOr(ok, 0));
  print(valueOr(failed, 0));
  print(describe(ok));
  print(describe(failed));
}
