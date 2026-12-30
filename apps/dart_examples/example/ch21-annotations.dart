class ApiNote {
  const ApiNote(this.text);

  final String text;
}

@ApiNote('注解是给工具读取的静态信息')
class NativeBridge {
  static const int pointerBytes = 8;
}

void main() {
  const note = ApiNote('注解随代码编译，但不会自动生成界面');
  print(note.text);
  print(NativeBridge.pointerBytes);
}
