enum OrderStatus { pending, paid, shipped, cancelled }

int pickMiddle(int first, int second, int third) {
  int pick(int _, int value, int _) => value;
  return pick(first, second, third);
}

OrderStatus initialStatus() {
  OrderStatus status = .pending;
  return status;
}

void main() {
  print(pickMiddle(1, 2, 3));
  print(initialStatus());
  print(OrderStatus.cancelled);
}
