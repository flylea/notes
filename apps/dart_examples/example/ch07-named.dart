String buildUrl(
  String host, {
  String path = '/',
  int port = 80,
  bool secure = false,
}) {
  final scheme = secure ? 'https' : 'http';
  return '$scheme://$host:$port$path';
}

String introduce(String name, [String city = '厦门']) => '$name 来自$city';

void main() {
  print(buildUrl('dart.dev'));
  print(buildUrl('dart.dev', secure: true, path: '/language'));
  print(introduce('小明'));
  print(introduce('小红', '福州'));
}
