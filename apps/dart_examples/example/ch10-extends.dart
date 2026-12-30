class Animal {
  const Animal(this.name);

  final String name;

  String speak() => '$name 发出声音';
}

class Dog extends Animal {
  const Dog(super.name);

  @override
  String speak() => '$name：汪汪';
}

void main() {
  final dog = const Dog('阿黄');
  final Animal animal = dog;

  print(dog.speak());
  print(animal.speak());
  print(animal is Dog);
}
