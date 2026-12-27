enum Status { pending, approved, rejected, cancelled }

String describeStatus(Status? status) => switch (status) {
  Status.pending => '订单等待处理',
  Status.approved || Status.rejected => '订单已有结果',
  Status.cancelled => '订单已取消',
  null => '还没有订单',
};

String grade(int score) => switch (score) {
  >= 90 => '优秀',
  >= 60 && < 90 => '及格',
  >= 0 && < 60 => '不及格',
  _ => '分数不合法',
};

String describeNumber(Object? value) => switch (value) {
  final int number when number.isEven => '偶数：$number',
  final int number => '奇数：$number',
  final double number => '小数：$number',
  null => '空值',
  _ => '其他值',
};

void main() {
  for (final status in [Status.pending, Status.approved, null]) {
    print(describeStatus(status));
  }
  print(grade(95));
  print(grade(75));
  print(grade(40));
  print(grade(-1));
  print(describeNumber(4));
  print(describeNumber(3));
  print(describeNumber(1.5));
  print(describeNumber(null));
  print(describeNumber('Dart'));
}
