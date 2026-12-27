enum OrderStatus {
  pending('待支付', 1),
  paid('已支付', 2),
  shipped('已发货', 3),
  cancelled('已取消', 4);

  const OrderStatus(this.label, this.code);

  final String label;
  final int code;

  static OrderStatus fromCode(String code) => switch (code) {
    'P' => pending,
    'A' => paid,
    'S' => shipped,
    'C' => cancelled,
    _ => throw FormatException('未知状态：$code'),
  };

  OrderStatus next() => switch (this) {
    pending => paid,
    paid => shipped,
    shipped => cancelled,
    cancelled => pending,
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

String readText(Object? value) {
  if (value case {'type': 'text', 'value': final String text}) {
    return text;
  }
  return '';
}

String firstAndCount(Iterable<int> values) {
  final (first, count) = (values.isEmpty ? null : values.first, values.length);
  return '${first ?? '无'} / $count';
}

int pickMiddle(int first, int second, int third) {
  int pick(int _, int value, int _) => value;
  return pick(first, second, third);
}

OrderStatus initialStatus() {
  OrderStatus status = .pending;
  return status;
}

void main() {
  print(OrderStatus.fromCode('A').label);
  print(OrderStatus.paid.next().label);
  print(describeJson({'type': 'text', 'value': '你好', 'extra': true}));
  print(readText({'type': 'text', 'value': '一段文字'}));
  print(describeStatus(null));
  print(firstAndCount([4, 5, 6]));
  print(firstAndCount(<int>[]));
  print(pickMiddle(1, 2, 3));
  print(initialStatus().label);
}
