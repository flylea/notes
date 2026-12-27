class User {
  User({required this._name, required this.age});

  final String _name;
  final int age;

  String get name => _name;
}

class Point(final int x, final int y) {
  Point.zero() : this(0, 0);

  int get distanceSquared => x * x + y * y;
}

class ValueBox {
  ValueBox(this.value);

  factory ValueBox.same(int value) = ValueBox.new;

  final int value;
}

class Age {
  const Age(this.value) : assert(value >= 0);

  final int value;
}

class ParsedUserId {
  factory ParsedUserId.parse(String raw) {
    final value = raw.trim();
    if (value.isEmpty) throw const FormatException('UserId 不能为空');
    return ParsedUserId._(value);
  }

  const ParsedUserId._(this.value);

  final String value;
}
