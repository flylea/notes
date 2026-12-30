void main() {
  final sites = <String, String>{'name': 'Dart', 'url': 'https://dart.dev'};

  print(sites['name']);
  print(sites['missing']);

  sites['type'] = '文档';
  print(sites.keys.join('、'));
  print(sites.values.join('、'));

  final groups = <int, List<String>>{};
  for (final word in ['a', 'bb', 'cc', 'ddd']) {
    groups.putIfAbsent(word.length, () => []).add(word);
  }
  print(groups);

  sites.remove('url');
  print(sites.containsKey('url'));
}
