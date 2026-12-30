String grade(int score) {
  if (score >= 90) return '优秀';
  if (score >= 60) return '及格';
  if (score >= 0) return '不及格';
  return '分数不合法';
}

String describeCode(int code) => switch (code) {
  200 => '成功',
  404 => '找不到',
  _ => '其他状态',
};

void main() {
  print(grade(75));
  print(grade(-1));
  print(describeCode(404));
  print(describeCode(500));
}
