sealed class LoadState<T> {
  const LoadState();
}

final class Loading<T> extends LoadState<T> {
  const Loading();
}

final class Data<T> extends LoadState<T> {
  const Data(this.value);
  final T value;
}

final class LoadError<T> extends LoadState<T> {
  const LoadError(this.message);
  final String message;
}

String describeState(LoadState<String> state) => switch (state) {
  Loading() => '加载中',
  Data(:final value) => '成功：$value',
  LoadError(:final message) => '失败：$message',
};

void main() {
  print(describeState(const Loading<String>()));
  print(describeState(const Data('完成')));
  print(describeState(const LoadError('断网')));
}
