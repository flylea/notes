void main() {
  const a = [1, 2, 3];
  const b = [1, 2, 3];
  final c = [1, 2, 3];
  final d = [1, 2, 3];

  print('identical(const): ${identical(a, b)}');
  print('identical(final): ${identical(c, d)}');

  final half = 1 / 2;
  print('half = $half');

  final config = <String, Object>{
    'apiBase': 'https://api.example.com',
    'timeoutSeconds': 10,
  };
  print(config['apiBase']);
}
