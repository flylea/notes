void main() {
  print(7 / 3);
  print(7 ~/ 3);

  const score = 95;
  if (score >= 90) {
    print('优秀');
  } else if (score >= 60) {
    print('及格');
  } else {
    print('不及格');
  }

  for (var i = 1; i <= 15; i++) {
    if (i % 15 == 0) {
      print('FizzBuzz');
    } else if (i % 3 == 0) {
      print('Fizz');
    } else if (i % 5 == 0) {
      print('Buzz');
    }
  }

  final buffer = StringBuffer()
    ..write('Hello')
    ..write(' ')
    ..write('Dart');
  print(buffer.toString());
}
