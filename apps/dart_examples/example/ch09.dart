class User {
  User({required this._name, required this.age});

  final String _name;
  final int age;

  String get name => _name;
  String get summary => '$name，$age 岁';
}

class Point(final int x, final int y) {
  Point.zero() : this(0, 0);

  int get distanceSquared => x * x + y * y;
}

class Age {
  const Age(this.value) : assert(value >= 0);

  final int value;
}

class ParsedUserId {
  factory ParsedUserId.parse(String raw) {
    final value = raw.trim();
    if (value.isEmpty) {
      throw const FormatException('UserId 不能为空');
    }
    return ParsedUserId._(value);
  }

  const ParsedUserId._(this.value);

  final String value;
}

class ValueBox {
  ValueBox(this.value);

  factory ValueBox.same(int value) = ValueBox.new;

  final int value;
}

void main() {
  final user = User(name: '小明', age: 18);
  print(user.summary);
  print(Point(3, 4).distanceSquared);
  print(Point.zero().distanceSquared);
  print(const Age(18).value);
  print(ParsedUserId.parse(' u_42 ').value);
  print(ValueBox.same(2).value);
}
