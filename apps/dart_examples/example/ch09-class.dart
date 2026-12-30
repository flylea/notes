class User {
  final String name;
  final int age;

  User(this.name, this.age);

  bool get isAdult => age >= 18;

  String get summary => '$name，$age 岁';
}

void main() {
  final user = User('小明', 18);
  print(user.summary);
  print(user.isAdult);
}
