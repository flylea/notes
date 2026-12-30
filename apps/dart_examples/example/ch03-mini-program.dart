void main() {
  final score = 86;
  final passed = score >= 60;
  const label = '成绩';

  print('$label：$score');
  print(passed ? '通过' : '未通过');

  final nextTarget = passed ? score + 5 : score;
  print('下一阶段目标：$nextTarget');
}
