enum OrderStatus { pending, approved, rejected, cancelled }

void main() {
  const status = OrderStatus.pending;

  print(status);
  print(status.index);
  print(OrderStatus.values);
  print(OrderStatus.values.byName('approved'));

  switch (status) {
    case OrderStatus.pending:
      print('订单待处理');
    case OrderStatus.approved:
      print('订单已批准');
    case OrderStatus.rejected:
      print('订单已拒绝');
    case OrderStatus.cancelled:
      print('订单已取消');
  }
}
