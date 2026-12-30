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

  OrderStatus next() => switch (this) {
    pending => paid,
    paid => shipped,
    shipped => cancelled,
    cancelled => pending,
  };
}

void main() {
  print(OrderStatus.fromCode('A').label);
  print(OrderStatus.paid.next().label);
  print(OrderStatus.shipped.order);
}
