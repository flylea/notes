int sumSquares(int limit) {
  var total = 0;
  for (var value = 1; value <= limit; value++) {
    total += value * value;
  }
  return total;
}

void main() {
  print('Wasm 计算结果: ${sumSquares(100)}');
}
