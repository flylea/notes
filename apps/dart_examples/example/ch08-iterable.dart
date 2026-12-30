void main() {
  final numbers = [1, 2, 3, 4];
  final query = numbers.map((number) {
    print('map $number');
    return number * 2;
  });

  print('查询已创建');
  print(query.toList());

  final highScores = numbers
      .where((number) => number >= 3)
      .map((number) => '高分：$number')
      .toList();
  print(highScores);

  print(numbers.any((number) => number > 3));
  print(numbers.every((number) => number > 0));
  print(numbers.reduce((sum, number) => sum + number));
  print(numbers.fold<int>(10, (sum, number) => sum + number));
}
