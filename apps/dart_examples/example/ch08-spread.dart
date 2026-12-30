void main() {
  final pages = [
    ['第一页'],
    ['第二页', '第三页'],
  ];
  final merged = [for (final page in pages) ...page];
  print(merged);

  final nullable = <String?>['Dart', null, 'Flutter'];
  final compact = [for (final item in nullable) ?item];
  print(compact);

  final flags = <int>[1, 2, 3, 4];
  final evenSquares = [
    for (final value in flags)
      if (value.isEven) value * value,
  ];
  print(evenSquares);

  final base = [1, 2];
  final extended = [...base, 3];
  print(extended);

  print(extendWith(null));
  print(extendWith(['附加']));
}

List<String> extendWith(List<String>? extra) => ['默认', ...?extra];
