class Animal {
  Animal(this.name);

  final String name;

  String speak() => '$name 发出声音';
}

class Dog extends Animal {
  Dog(super.name, this.breed);

  final String breed;

  @override
  String speak() => '${super.speak()}，品种是$breed';
}

void main() {
  final dog = Dog('阿黄', '中华田园犬');
  print(dog.speak());
}
