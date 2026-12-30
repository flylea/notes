String greet(String name) => '你好，$name';

int multiply(int left, int right) {
  return left * right;
}

void logMessage(String message) {
  print('[日志] $message');
}

void main() {
  print(greet('小明'));
  print(multiply(3, 5));
  logMessage('函数示例完成');
}
