enum OrderStatus {
  pending('等待支付', 0),
  paid('已支付', 1),
  shipped('已发货', 2),
  cancelled('已取消', 3);

  const OrderStatus(this.label, this.step);

  final String label;
  final int step;
}

class Point {
  const Point(this.x, this.y);

  final int x;
  final int y;
}

String grade(int score) => switch (score) {
  >= 90 => '优秀',
  >= 60 => '及格',
  _ => '不及格',
};

String quadrant(Point point) => switch (point) {
  Point(x: 0, y: 0) => '原点',
  Point(x: > 0, y: > 0) => '第一象限',
  _ => '其他',
};

String describeUser(Map<String, Object?> json) => switch (json) {
  {'name': final String name, 'age': final int age} => '$name，$age 岁',
  _ => '无效用户',
};

String describeList(List<int> values) => switch (values) {
  [] => '空列表',
  [final only] => '只有 1 个元素：$only',
  [final first, ...] => '第一个是 $first',
};

void main() {
  print(OrderStatus.paid.label);
  print(grade(95));
  print(quadrant(const Point(1, 1)));
  print(describeUser({'name': '小明', 'age': 18}));
  print(describeList([7]));
}
