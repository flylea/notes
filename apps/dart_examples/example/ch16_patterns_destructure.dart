class Point {
  const Point(this.x, this.y);

  final int x;
  final int y;
}

String describePoint(Point point) => switch (point) {
  Point(x: 0, y: 0) => '原点',
  Point(x: final x, y: 0) => '在 x 轴上，x = $x',
  Point(x: 0, y: final y) => '在 y 轴上，y = $y',
  Point(:final x, :final y) => '普通点 ($x, $y)',
};

String describeJson(Object? value) => switch (value) {
  {'type': 'text', 'value': final String text} => '文本：$text',
  {'type': 'image', 'url': final String url} => '图片：$url',
  _ => '未知数据',
};

String describeList(List<int> values) => switch (values) {
  [] => '空列表',
  [final only] => '只有一个元素：$only',
  [final first, ...final rest] => '首项 $first，其余 $rest',
};

void main() {
  print(describePoint(const Point(0, 0)));
  print(describePoint(const Point(3, 0)));
  print(describePoint(const Point(0, 4)));
  print(describePoint(const Point(3, 4)));

  print(describeJson({'type': 'text', 'value': '你好'}));
  print(describeJson({'type': 'image', 'url': '/a.png'}));
  print(describeJson({'type': 'video', 'url': '/v.mp4'}));

  print(describeList([]));
  print(describeList([7]));
  print(describeList([1, 2, 3]));

  final Point(:x, :y) = const Point(0, 0);
  print('解构坐标：$y,$x');

  final (code, text, :ok) = (200, 'Dart', ok: true);
  print('$code $text $ok');

  final json = <String, Object?>{'type': 'text', 'value': '一段文字'};
  if (json case {'type': 'text', 'value': final String text}) {
    print('if-case 绑定：$text');
  }
}
