class Animal {
  Animal(this.name);

  final String name;

  void speak() => print('$name 发出声音');
}

class Dog extends Animal {
  Dog(super.name);

  @override
  void speak() => print('$name 汪');
}

abstract class Shape {
  double get area;

  String describe() => '面积是 $area';
}

class Circle extends Shape {
  Circle(this.radius);

  final double radius;

  @override
  double get area => 3.14159 * radius * radius;
}

mixin Walker {
  void walk() => print('$runtimeType 在走');
}

mixin Swimmer {
  void swim() => print('$runtimeType 在游');
}

class Duck with Walker, Swimmer {}

mixin A {
  String get label => 'A';
}

mixin B {
  String get label => 'B';
}

class AB with A, B {}

class BA with B, A {}

void main() {
  Dog('旺财').speak();
  print(Circle(2).describe());
  Duck().walk();
  Duck().swim();
  print(AB().label);
  print(BA().label);
}
