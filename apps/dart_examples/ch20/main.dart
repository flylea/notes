class Animal {}

class Dog extends Animal {}

void describe(Object? value) {
  switch (value) {
    case null:
      print('空值');
    case final String text:
      print('字符串：${text.length}');
    case final int number:
      print('数字：${number + 1}');
    case final List<Object?> items:
      print('列表：${items.length}');
    default:
      print('其他');
  }
}

void main() {
  describe('abc');
  describe(42);

  print('List<int> 是 List<num>：${isIntList(<int>[1])}');
  print('List<num> 是 List<int>：${isNumList(<num>[1])}');

  List<Animal> animals = <Dog>[];
  print(animals.length);
}

bool isIntList(Object value) => value is List<num>;

bool isNumList(Object value) => value is List<int>;
