class Box<T> {
  const Box(this.value);

  final T value;

  Box<U> map<U>(U Function(T value) transform) => Box(transform(value));
}

T largest<T extends Comparable<T>>(List<T> values) {
  var best = values.first;
  for (final value in values) {
    if (value.compareTo(best) > 0) best = value;
  }
  return best;
}

int sumBy<T>(Iterable<T> values, int Function(T value) valueOf) =>
    values.fold(0, (total, value) => total + valueOf(value));

List<String> runtimeTypes(Object value) {
  if (value is List<int>) return ['List<int>'];
  if (value is List<String>) return ['List<String>'];
  return ['其他类型'];
}

class Animal {
  const Animal(this.name);

  final String name;
}

class Dog extends Animal {
  const Dog(super.name);
}

void main() {
  final box = const Box<int>(3);
  print(box.map((value) => value * 2).value);
  print(sumBy(['a', 'bbb'], (value) => value.length));
  print(largest([3, 9, 4]));
  print(largest(['Dart', 'Flutter', 'Go']));
  print(runtimeTypes(<String>['a']));

  final dogs = <Dog>[const Dog('阿黄')];
  final animals = dogs as List<Animal>;
  try {
    animals.add(const Animal('新动物'));
  } on TypeError {
    print('写入被拒绝');
  }
  print(animals.length);
}
