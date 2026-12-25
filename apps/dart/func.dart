String printName(String name) {
  return '你好，$name, 欢迎来到首页';
}

// 无返回值的函数使用 void
void printWelcome() {
  return print('欢迎回来');
}

void main() {
  // 调用函数并接收返回值
  // final text = printName('李明');

  // print(text);

  // 无返回值的可直接调用
  // printWelcome();
  
  // 返回值
  // 如果没有显示的 return 函数隐式返回 null 空安全下会导致类型不匹配，所以通常使用 void 表示无返回值
}
