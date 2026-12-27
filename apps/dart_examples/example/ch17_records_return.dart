(int, String, {bool ok}) parseStatus(String raw) {
  final value = int.tryParse(raw);
  if (value == null) return (0, '不是整数', ok: false);
  return (value, '解析成功', ok: true);
}

String describe((int, String, {bool ok}) result) => switch (result) {
  (final code, final message, ok: true) => '成功 $code：$message',
  (final code, final message, ok: false) => '失败 $code：$message',
};

void main() {
  final ok = parseStatus('42');
  final bad = parseStatus('x');
  print(ok);
  print(describe(ok));
  print(describe(bad));
}
