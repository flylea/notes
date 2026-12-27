class Animal {
  const Animal(this.name);

  final String name;
}

class Dog extends Animal {
  const Dog(super.name);
}

int stringLength(Object? value) {
  if (value is String) return value.length;
  return 0;
}

List<Animal> covarianceProbe() {
  final dogs = <Dog>[const Dog('阿黄')];
  final animals = dogs as List<Animal>;
  try {
    animals.add(const Animal('合并后'));
  } on TypeError {
    return dogs;
  }
  return animals;
}

String typeFamily(Object? value) => switch (value) {
  final int number when number > 0 => '正整数',
  final List<String> values => '字符串列表：${values.length}',
  null => '空值',
  _ => '其他',
};

double divide(Object left, Object right) {
  if (left is! num || right is! num) throw ArgumentError('需要数字');
  return left / right;
}
