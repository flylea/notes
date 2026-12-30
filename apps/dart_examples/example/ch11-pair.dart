class Pair<K, V> {
  const Pair(this.first, this.second);

  final K first;
  final V second;

  @override
  String toString() => 'Pair($first, $second)';
}

void main() {
  const pair = Pair('score', 95);

  print(pair.first);
  print(pair.second);
  print(pair);
}
