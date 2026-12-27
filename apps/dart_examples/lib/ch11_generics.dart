class Box<T> {
  const Box(this.value);

  final T value;

  Box<U> map<U>(U Function(T value) transform) => Box(transform(value));
}

int sumBy<T>(Iterable<T> values, int Function(T value) valueOf) =>
    values.fold(0, (total, value) => total + valueOf(value));

List<String> runtimeTypes(Object value) => switch (value) {
  List<int>() => ['List<int>'],
  List<String>() => ['List<String>'],
  _ => ['other'],
};

String firstString(Object value) {
  if (value is List<String>) return value.first;
  throw ArgumentError('需要 List<String>');
}
