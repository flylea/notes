sealed class LoadState {}

class Loading extends LoadState {}

class Success extends LoadState {
  Success(this.books);

  final List<String> books;
}

class Failure extends LoadState {
  Failure(this.message);

  final String message;
}

(int, int) minMax(List<int> values) {
  var min = values.first;
  var max = values.first;
  for (final value in values) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return (min, max);
}

String describe(LoadState state) => switch (state) {
  Loading() => '加载中',
  Success(:final books) => '共 ${books.length} 本',
  Failure(:final message) => '失败：$message',
};

void main() {
  final (:name, :age) = (age: 18, name: '小明');
  print('$name $age');

  final (min, max) = minMax([3, 1, 4, 1, 5]);
  print('$min-$max');

  print(describe(Success(['Dart', 'Flutter'])));
  print(describe(Failure('断网')));
}
