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

void main() {
  print(describePoint(const Point(0, 0)));
  print(describePoint(const Point(3, 0)));
  print(describePoint(const Point(0, 4)));
  print(describePoint(const Point(3, 4)));

  print(describeJson({'type': 'text', 'value': '你好'}));
  print(describeJson({'type': 'image', 'url': '/a.png'}));
  print(describeJson({'type': 'video', 'url': '/v.mp4'}));

  final Point(:x, :y) = const Point(0, 0);
  print('解构坐标：$y,$x');

  final json = <String, Object?>{'type': 'text', 'value': '一段文字'};
  if (json case {'type': 'text', 'value': final String text}) {
    print('if-case 绑定：$text');
  }
}
