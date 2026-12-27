enum OrderStatus {
  pending('待支付', 1),
  paid('已支付', 2),
  shipped('已发货', 3),
  cancelled('已取消', 4);

  const OrderStatus(this.label, this.order);

  final String label;
  final int order;

  static OrderStatus fromCode(String code) => switch (code) {
    'P' => pending,
    'A' => paid,
    'S' => shipped,
    'C' => cancelled,
    _ => throw FormatException('未知状态：$code'),
  };
}

String describeJson(Object? value) => switch (value) {
  {'type': 'text', 'value': final String text} => '文本：$text',
  {'type': 'image', 'url': final String url} => '图片：$url',
  _ => '未知数据',
};

String describeStatus(OrderStatus? status) => switch (status) {
  OrderStatus.pending => '等待支付',
  OrderStatus.paid || OrderStatus.shipped => '处理中',
  OrderStatus.cancelled => '已取消',
  null => '未选择',
};

String firstAndCount(Iterable<int> values) {
  final (first, count) = (values.isEmpty ? null : values.first, values.length);
  return '${first ?? '无'} / $count';
}

int ignoreTwo(int first, int second) => first + second;

int addWildcardDemo(int first, int second, int third) {
  int sum(int _, int value, int _) => value;
  return sum(first, second, third);
}
