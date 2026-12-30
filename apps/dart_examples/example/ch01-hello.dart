String greet(String name) => '你好，$name';

int add(int left, int right) {
  return left + right;
}

void main() {
  const name = '小明';
  final total = add(12, 30);

  print(greet(name));
  print('12 + 30 = $total');
}
