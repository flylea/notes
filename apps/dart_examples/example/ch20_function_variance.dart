class Animal {
  const Animal(this.name);
  final String name;
}

class Dog extends Animal {
  const Dog(super.name);
}

void takeAnimal(Animal animal) {
  print('动物: ${animal.name}');
}

void callWithDog(void Function(Dog) callback) {
  callback(const Dog('阿黄'));
}

Animal loadAnimal(Animal Function() loader) => loader();

List<String> typeNames(Object? value) => [
  if (value is Animal) 'Animal',
  if (value is Dog) 'Dog',
  if (value is Object) 'Object',
];

void main() {
  callWithDog(takeAnimal);

  final animal = loadAnimal(() => const Dog('小黑'));
  print('返回: ${animal.name}');

  print(typeNames(const Dog('小白')));
}
