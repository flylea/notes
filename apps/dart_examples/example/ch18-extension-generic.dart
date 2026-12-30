extension IterableSorting<T> on Iterable<T> {
  List<T> sortedBy<K extends Comparable<K>>(K Function(T value) keyOf) =>
      toList()..sort((left, right) => keyOf(left).compareTo(keyOf(right)));
}

class User {
  const User(this.name, this.age);
  final String name;
  final int age;
}

void main() {
  print([3, 1, 2].sortedBy((value) => value));
  final users = [
    const User('小王', 28),
    const User('小李', 21),
    const User('小张', 25),
  ];
  final byAge = users.sortedBy((user) => user.age);
  print(byAge.map((user) => user.name).toList());
}
