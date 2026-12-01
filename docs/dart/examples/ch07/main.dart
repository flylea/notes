String greet({required String name, String city = '厦门'}) {
  return '你好，$name，欢迎来到$city';
}

Function makeCounter() {
  var count = 0;
  return () {
    count++;
    return count;
  };
}

void main() {
  print(greet(name: '小明'));

  final counter = makeCounter();
  print(counter());
  print(counter());

  final numbers = [1, 2, 3];
  print(numbers.map((value) => value * 2).toList());
}
