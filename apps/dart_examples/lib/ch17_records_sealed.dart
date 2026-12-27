typedef GridPoint = ({int x, int y});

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

GridPoint move(GridPoint point, {int dx = 0, int dy = 0}) =>
    (x: point.x + dx, y: point.y + dy);

String describeState(LoadState<String> state) => switch (state) {
  Loading() => '加载中',
  Data(:final value) => '成功：$value',
  LoadError(:final message) => '失败：$message',
};

int maxOf(GridPoint left, GridPoint right) =>
    left.x > right.x ? left.x : right.x;
