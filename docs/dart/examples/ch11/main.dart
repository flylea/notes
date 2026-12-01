class Result<T> {
  Result.success(this.value) : error = null;
  Result.failure(this.error) : value = null;

  final T? value;
  final String? error;

  bool get isSuccess => value != null;
}

T maxOf<T extends num>(T a, T b) => a > b ? a : b;

class Pair<K, V> {
  const Pair(this.key, this.value);

  final K key;
  final V value;

  @override
  String toString() => '($key, $value)';
}

bool isIntList(Object value) => value is List<int>;

void main() {
  final ok = Result<int>.success(42);
  final bad = Result<int>.failure('网络错误');
  print(ok.value);
  print(bad.error);
  print(maxOf(1, 2));
  print(maxOf(1.5, 0.5));
  print(const Pair('age', 18));
  print(isIntList(<int>[1, 2]));
}
