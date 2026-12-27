// 定义枚举
enum Status {
  pending, // 待处理
  approved, // 已批准
  rejected, // 已拒绝
  cancelled, // 已取消
}

void main() {
  // 使用枚举值
  Status currentStatus = Status.pending;
  print('当前状态: $currentStatus');

  // 通过 .index 获取索引（从 0 开始）
  print('索引值: ${currentStatus.index}'); // 0

  // 通过 .values 获取所有枚举值
  print('所有状态: ${Status.values}');

  // 遍历所有枚举值
  for (var status in Status.values) {
    print('RUNOOB 状态: $status, 索引: ${status.index}');
  }

  // 通过字符串获取枚举值
  Status parsed = Status.values.byName('approved');
  print('解析出的状态: $parsed');

  // 在 switch 中使用枚举
  switch (currentStatus) {
    case Status.pending:
      print('订单待处理');
      break;
    case Status.approved:
      print('订单已批准');
      break;
    case Status.rejected:
      print('订单被拒绝');
      break;
    case Status.cancelled:
      print('订单已取消');
      break;
  }
}
