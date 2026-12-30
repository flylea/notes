class Animal {
  const Animal(this.name);

  final String name;
}

class Dog extends Animal {
  const Dog(super.name);
}

void main() {
  final dogs = <Dog>[const Dog('阿黄')];
  final List<Animal> animals = dogs;

  print(animals.first.name);
  try {
    animals.add(const Animal('新动物'));
  } on TypeError {
    print('写入被拒绝');
  }
  print(dogs.length);

  final copy = List<Animal>.from(dogs);
  copy.add(const Animal('新动物'));
  print(copy.map((animal) => animal.name).toList());
}
