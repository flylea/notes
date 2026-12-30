void loadName(String id, void Function(String message) onDone) {
  if (id.isEmpty) {
    onDone('加载失败：id 不能为空');
    return;
  }
  onDone('加载成功：$id');
}

void main() {
  loadName('u1', (message) => print('回调结果：$message'));
  loadName('', (message) => print('回调结果：$message'));
}
