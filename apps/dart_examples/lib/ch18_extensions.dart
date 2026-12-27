extension StringChecks on String {
  bool get isBlank => trim().isEmpty;

  String get shortened => length <= 8 ? this : '${substring(0, 8)}…';
}

extension IterableSorting<T> on Iterable<T> {
  List<T> sortedBy<K extends Comparable<K>>(K Function(T value) keyOf) =>
      toList()..sort((left, right) => keyOf(left).compareTo(keyOf(right)));
}

extension type UserId(String value) {
  UserId.checked(this.value) {
    if (!RegExp(r'^u_\d+$').hasMatch(value)) {
      throw FormatException('非法用户 ID：$value');
    }
  }
}

extension type Meters(double value) implements double {
  Meters operator +(Meters other) => Meters(value + other.value);
}

String fetchUser(UserId id) => '用户 ${id.value.substring(2)}';
