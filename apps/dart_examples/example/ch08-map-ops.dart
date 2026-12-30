void main() {
  final scores = {'小明': 90, '小红': 75};

  for (final entry in scores.entries) {
    print('${entry.key}：${entry.value}');
  }

  scores['小刚'] = 88;
  scores.remove('小红');
  print(scores.containsKey('小红'));
  print(scores);
}
